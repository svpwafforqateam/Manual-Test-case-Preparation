import fs from "node:fs";
import { z } from "zod";
import { BaseChatModel } from "@langchain/core/language_models/chat_models";
import { HumanMessage, SystemMessage } from "@langchain/core/messages";
import { PipelineConfig, loadPromptTemplate } from "../config/config-loader.js";
import { Stage1Result } from "../schemas/spec.schema.js";
import { Stage3Result } from "../schemas/assets.schema.js";
import { Stage4Result } from "../schemas/plan.schema.js";
import {
  GeneratedSliceOutput,
  LLMGeneratedTestCaseBatchSchema,
  TestCase,
} from "../schemas/testcase.schema.js";
import { Stage6Result, ValidationDefect } from "../schemas/validation.schema.js";
import { runDeterministicValidationRules } from "../validators/deterministic-rules.js";
import { canonicalizeAndNumberTestCases } from "./stage5-testcase-generator.js";
import { getSliceOutputPath } from "../agent-bridge/packet-manager.js";

const SemanticAuditOutputSchema = z.object({
  findings: z.array(
    z.object({
      ruleId: z.enum(["HAL-001", "LOG-001", "COV-001"]),
      category: z.enum(["hallucination", "consistency", "coverage"]),
      severity: z.enum(["ERROR", "WARNING", "INFO"]),
      caseId: z.string().optional(),
      field: z.string().optional(),
      message: z.string(),
      evidence: z.string().optional(),
      remediation: z.string(),
    }),
  ),
});

export interface Stage6Options {
  testCases: TestCase[];
  stage1: Stage1Result;
  stage3: Stage3Result;
  stage4: Stage4Result;
  config: PipelineConfig;
  repairAttempt: number;
  llm?: BaseChatModel;
  enableSemanticAudit?: boolean;
}

function computeQualityScore(
  scenarioCovPct: number,
  reqCovPct: number,
  errorCount: number,
  warningCount: number,
  hallucinationCount: number,
  totalCases: number,
): number {
  if (totalCases === 0) return 0;
  let score = 100;
  // Weighted coverage impact (up to 40 pts)
  score -= Math.round((100 - scenarioCovPct) * 0.25);
  score -= Math.round((100 - reqCovPct) * 0.15);
  // Defect penalties
  score -= errorCount * 8;
  score -= hallucinationCount * 12;
  score -= Math.min(20, warningCount * 2);
  return Math.max(0, Math.min(100, score));
}

export async function runStage6TestCaseValidation(options: Stage6Options): Promise<Stage6Result> {
  const start = Date.now();
  const det = runDeterministicValidationRules({
    testCases: options.testCases,
    stage1: options.stage1,
    stage3: options.stage3,
    stage4: options.stage4,
    config: options.config,
  });

  const allDefects: ValidationDefect[] = [...det.defects];
  let semanticAuditPerformed = false;

  // Layer 6B: Independent Semantic & Anti-Hallucination Audit per Scenario
  if (options.enableSemanticAudit && options.llm && options.stage1.parsedSpec) {
    const systemPrompt = loadPromptTemplate("stage6b-semantic-judge.md");
    const structured = options.llm.withStructuredOutput(SemanticAuditOutputSchema);

    for (const scn of options.stage1.parsedSpec.scenarios) {
      const scnCases = options.testCases.filter((tc) => tc.scenarioId === scn.scenarioId);
      if (scnCases.length === 0) continue;

      const scnReqs = options.stage4.requirements.filter((r) => r.scenarioId === scn.scenarioId);
      const scnWorkPkg = options.stage4.workPackages.find((w) => w.scenarioId === scn.scenarioId);

      try {
        const rawRes = await structured.invoke([
          new SystemMessage(systemPrompt),
          new HumanMessage(
            JSON.stringify(
              {
                scenario: scn,
                requirements: scnReqs,
                groundedUiInventory: scnWorkPkg?.relevantImages ?? [],
                supportingExcerpts: (scnWorkPkg?.relevantFileChunks ?? []).map((c) => ({
                  chunkId: c.chunkId,
                  excerpt: c.content.slice(0, 2000),
                })),
                testCasesToAudit: scnCases,
              },
              null,
              2,
            ),
          ),
        ]);
        const res = SemanticAuditOutputSchema.parse(rawRes);
        semanticAuditPerformed = true;

        for (const f of res.findings) {
          allDefects.push({
            defectId: `SEM-${String(allDefects.length + 1).padStart(4, "0")}`,
            ruleId: f.ruleId,
            layer: "semantic",
            category: f.category,
            severity: f.severity,
            scenarioId: scn.scenarioId,
            caseId: f.caseId,
            field: f.field,
            message: f.message,
            evidence: f.evidence,
            remediation: f.remediation,
          });
        }
      } catch (err) {
        allDefects.push({
          defectId: `SEM-ERR-${allDefects.length + 1}`,
          ruleId: "SEM-SKIP",
          layer: "semantic",
          category: "consistency",
          severity: "WARNING",
          scenarioId: scn.scenarioId,
          message: `Semantic audit failed for ${scn.scenarioId}: ${err instanceof Error ? err.message : String(err)}`,
          remediation: "Re-run semantic audit or review this scenario manually.",
        });
      }
    }
  }

  const errorCount = allDefects.filter((d) => d.severity === "ERROR").length;
  const warningCount = allDefects.filter((d) => d.severity === "WARNING").length;
  const infoCount = allDefects.filter((d) => d.severity === "INFO").length;
  const hallucinationRiskCount = allDefects.filter(
    (d) => d.category === "hallucination" || d.ruleId === "HAL-001" || (d.ruleId === "VAL-012" && d.severity === "ERROR"),
  ).length;

  const qualityScore = computeQualityScore(
    det.scenarioCoveragePct,
    det.requirementCoveragePct,
    errorCount,
    warningCount,
    hallucinationRiskCount,
    options.testCases.length,
  );

  const failingScenarioSet = new Set<string>();
  for (const d of allDefects) {
    if (d.severity === "ERROR" && d.scenarioId) {
      failingScenarioSet.add(d.scenarioId);
    }
  }

  const gates = options.config.qualityGates;
  const gateFailed =
    errorCount > gates.maxBlockingErrors ||
    hallucinationRiskCount > gates.maxConfirmedHallucinations ||
    det.scenarioCoveragePct < gates.minScenarioCoveragePct ||
    det.requirementCoveragePct < gates.minRequirementCoveragePct ||
    qualityScore < gates.minQualityScore;

  const status: Stage6Result["status"] = gateFailed
    ? "FAIL"
    : warningCount > 0
      ? "PASS_WITH_WARNINGS"
      : "PASS";

  return {
    stage: "stage6_testcase_validation",
    status,
    repairAttempt: options.repairAttempt,
    semanticAuditPerformed,
    scores: {
      qualityScore,
      scenarioCoveragePct: det.scenarioCoveragePct,
      requirementCoveragePct: det.requirementCoveragePct,
      techniqueCoveragePct: det.techniqueCoveragePct,
      dimensionCoveragePct: det.dimensionCoveragePct,
      hallucinationRiskCount,
      duplicateCount: det.duplicateCount,
    },
    counts: {
      totalTestCases: options.testCases.length,
      errorCount,
      warningCount,
      infoCount,
    },
    failingScenarioIds: Array.from(failingScenarioSet),
    defects: allDefects,
    scenarioCoverage: det.scenarioCoverage,
    requirementTraceability: det.requirementTraceability,
    techniqueCounts: det.techniqueCounts,
    dimensionCounts: det.dimensionCounts,
    durationMs: Date.now() - start,
  };
}

export interface Stage6RepairOptions {
  runDir: string;
  testCases: TestCase[];
  stage1: Stage1Result;
  stage4: Stage4Result;
  stage6: Stage6Result;
  llm: BaseChatModel;
}

/**
 * Targeted Self-Healing Node: repairs ONLY scenarios with ERROR/hallucination defects,
 * preserving all passing scenarios untouched.
 */
export async function runStage6TargetedRepair(
  options: Stage6RepairOptions,
): Promise<TestCase[]> {
  const spec = options.stage1.parsedSpec;
  if (!spec || options.stage6.failingScenarioIds.length === 0) {
    return options.testCases;
  }

  const systemPrompt = loadPromptTemplate("stage6-repair.md");
  const structured = options.llm.withStructuredOutput(LLMGeneratedTestCaseBatchSchema);

  const failingSet = new Set(options.stage6.failingScenarioIds);
  const preservedCases = options.testCases.filter((tc) => !failingSet.has(tc.scenarioId));
  const repairedCases: TestCase[] = [...preservedCases];

  for (const scenarioId of options.stage6.failingScenarioIds) {
    const scn = spec.scenarios.find((s) => s.scenarioId === scenarioId);
    const wp = options.stage4.workPackages.find((w) => w.scenarioId === scenarioId);
    if (!scn || !wp) continue;

    const currentScnCases = options.testCases.filter((tc) => tc.scenarioId === scenarioId);
    const scnDefects = options.stage6.defects.filter(
      (d) => d.scenarioId === scenarioId && (d.severity === "ERROR" || d.category === "hallucination"),
    );

    const rawRes = await structured.invoke([
      new SystemMessage(systemPrompt),
      new HumanMessage(
        JSON.stringify(
          {
            scenario: scn,
            plannedSubScenarios: wp.plannedSubScenarios,
            requirements: wp.requirements,
            groundedUiInventory: wp.relevantImages,
            defectsToFix: scnDefects,
            existingTestCases: currentScnCases,
          },
          null,
          2,
        ),
      ),
    ]);
    const res = LLMGeneratedTestCaseBatchSchema.parse(rawRes);

    const fixedForScn: TestCase[] = res.testCases.map((tc, idx) => ({
      page: wp.page,
      subPage: wp.subPage,
      scenarioId: wp.scenarioId,
      scenario: wp.scenarioTitle,
      subScenarioId: tc.subScenarioId || wp.plannedSubScenarios[0]?.subScenarioId || `${wp.scenarioId}.1`,
      subScenario: tc.subScenario || wp.plannedSubScenarios[0]?.title || wp.scenarioTitle,
      caseId: `REPAIRED_${scenarioId}_${idx + 1}`,
      caseTitle: tc.caseTitle.trim(),
      subCase: tc.subCase.trim(),
      description: tc.description.trim(),
      testData: tc.testData.trim(),
      expectedResult: tc.expectedResult.trim(),
      sourceRefs: tc.sourceRefs ?? [],
      designTechnique: tc.designTechnique || "UC",
      coverageDimension: tc.coverageDimension || "DIM_01",
      passType: "functional",
      sliceId: `${scenarioId}__repaired`,
    }));

    // Persist repaired slice checkpoint
    const outPath = getSliceOutputPath(options.runDir, `${scenarioId}__repaired`);
    const slicePayload: GeneratedSliceOutput = {
      sliceId: `${scenarioId}__repaired`,
      scenarioId,
      passType: "functional",
      testCases: fixedForScn,
    };
    fs.writeFileSync(outPath, JSON.stringify(slicePayload, null, 2), "utf-8");

    repairedCases.push(...fixedForScn);
  }

  return canonicalizeAndNumberTestCases(
    repairedCases,
    spec.scenarios.map((s) => s.scenarioId),
  );
}
