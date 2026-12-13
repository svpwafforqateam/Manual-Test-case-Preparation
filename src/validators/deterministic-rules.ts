import { PipelineConfig } from "../config/config-loader.js";
import { Stage1Result } from "../schemas/spec.schema.js";
import { Stage3Result } from "../schemas/assets.schema.js";
import { Stage4Result } from "../schemas/plan.schema.js";
import { TestCase } from "../schemas/testcase.schema.js";
import {
  RequirementTrace,
  ScenarioCoverageItem,
  ValidationDefect,
} from "../schemas/validation.schema.js";
import { detectNearDuplicateCases } from "./similarity.js";

export interface DeterministicAuditInput {
  testCases: TestCase[];
  stage1: Stage1Result;
  stage3: Stage3Result;
  stage4: Stage4Result;
  config: PipelineConfig;
}

export interface DeterministicAuditOutput {
  defects: ValidationDefect[];
  scenarioCoverage: ScenarioCoverageItem[];
  requirementTraceability: RequirementTrace[];
  techniqueCounts: Record<string, number>;
  dimensionCounts: Record<string, number>;
  duplicateCount: number;
  scenarioCoveragePct: number;
  requirementCoveragePct: number;
  techniqueCoveragePct: number;
  dimensionCoveragePct: number;
}

const REQUIRED_FIELDS: Array<keyof TestCase> = [
  "page",
  "subPage",
  "scenarioId",
  "scenario",
  "subScenarioId",
  "subScenario",
  "caseId",
  "caseTitle",
  "subCase",
  "description",
  "testData",
  "expectedResult",
];

function extractKeywords(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter((w) => w.length >= 4);
}

/**
 * Fallback semantic keyword matcher used when validating external Excel files
 * that do not include explicit REQ-001 sourceRefs metadata.
 */
function inferRequirementMatch(reqText: string, tc: TestCase): boolean {
  const reqWords = extractKeywords(reqText);
  if (reqWords.length === 0) return false;
  const tcCorpus = `${tc.caseTitle} ${tc.subCase} ${tc.description} ${tc.testData} ${tc.expectedResult}`.toLowerCase();
  const hits = reqWords.filter((w) => tcCorpus.includes(w));
  return hits.length / reqWords.length >= 0.4;
}

export function runDeterministicValidationRules(
  input: DeterministicAuditInput,
): DeterministicAuditOutput {
  const { testCases, stage1, stage3, stage4, config } = input;
  const defects: ValidationDefect[] = [];
  let defectSeq = 1;

  const pushDefect = (d: Omit<ValidationDefect, "defectId">) => {
    defects.push({
      defectId: `DEF-${String(defectSeq++).padStart(4, "0")}`,
      ...d,
    });
  };

  const bannedTitles = new Set(config.bannedCaseTitles.map((s) => s.toLowerCase().trim()));
  const bannedTestData = new Set(config.bannedTestDataPlaceholders.map((s) => s.toLowerCase().trim()));
  const vagueExpectedRegexes = config.vagueExpectedResultPatterns.map((p) => new RegExp(p, "i"));

  const validUiRefs = new Set<string>();
  for (const img of stage3.images) {
    for (const el of img.uiElements) {
      validUiRefs.add(el.evidenceRef);
    }
  }
  const validReqIds = new Set(stage4.requirements.map((r) => r.reqId));

  const seenCaseIds = new Set<string>();
  const techniqueCounts: Record<string, number> = {};
  const dimensionCounts: Record<string, number> = {};

  // --- Per-Test-Case Rules (VAL-001 through VAL-006, VAL-012) ---
  for (const tc of testCases) {
    // VAL-001: Mandatory 12 fields non-empty
    for (const field of REQUIRED_FIELDS) {
      const val = String(tc[field] ?? "").trim();
      if (!val) {
        pushDefect({
          ruleId: "VAL-001",
          layer: "deterministic",
          category: "schema",
          severity: "ERROR",
          scenarioId: tc.scenarioId || undefined,
          sliceId: tc.sliceId,
          caseId: tc.caseId,
          field,
          message: `Mandatory column "${field}" is empty in test case ${tc.caseId}.`,
          remediation: `Populate "${field}" with complete, descriptive content.`,
        });
      }
    }

    // VAL-002: Unique Case ID & clean Sub Scenario ID linkage
    if (seenCaseIds.has(tc.caseId)) {
      pushDefect({
        ruleId: "VAL-002",
        layer: "deterministic",
        category: "hierarchy",
        severity: "ERROR",
        scenarioId: tc.scenarioId,
        sliceId: tc.sliceId,
        caseId: tc.caseId,
        field: "caseId",
        message: `Duplicate Case ID "${tc.caseId}" detected.`,
        remediation: "Ensure every test case has a unique sequential Case ID.",
      });
    }
    seenCaseIds.add(tc.caseId);

    // VAL-003: Banned generic Case labels ("Functional", "UI", "Positive", "Negative", etc.)
    const normTitle = tc.caseTitle.toLowerCase().trim();
    if (
      bannedTitles.has(normTitle) ||
      /^(functional|ui|ux|regression|positive|negative|test case)\s*[-:#0-9]*$/i.test(normTitle) ||
      normTitle.length < 12
    ) {
      pushDefect({
        ruleId: "VAL-003",
        layer: "deterministic",
        category: "placeholder",
        severity: "ERROR",
        scenarioId: tc.scenarioId,
        sliceId: tc.sliceId,
        caseId: tc.caseId,
        field: "caseTitle",
        message: `Generic or under-descriptive Case title "${tc.caseTitle}" violates Template v2 rules.`,
        evidence: tc.caseTitle,
        remediation:
          'Write a specific descriptive title starting with an action verb (e.g., "Verify saving feedback settings with valid email notifications enabled").',
      });
    }

    // VAL-004: Banned lazy Test Data placeholders ("valid data", "test user", "N/A", etc.)
    const normData = tc.testData.toLowerCase().trim();
    const isExactLazy = bannedTestData.has(normData);
    const hasLazyPhrase =
      /\b(valid data|invalid data|test user|dummy data|sample data|enter valid|appropriate data)\b/i.test(
        tc.testData,
      ) || /^(n\/a|na|tbd|todo|none|-+)$/i.test(normData);

    if (isExactLazy || hasLazyPhrase) {
      pushDefect({
        ruleId: "VAL-004",
        layer: "deterministic",
        category: "placeholder",
        severity: "ERROR",
        scenarioId: tc.scenarioId,
        sliceId: tc.sliceId,
        caseId: tc.caseId,
        field: "testData",
        message: `Lazy or generic Test Data placeholder detected: "${tc.testData.slice(0, 80)}".`,
        evidence: tc.testData,
        remediation:
          "Replace generic placeholders with concrete, realistic, scenario-specific input values (exact emails, numbers, lengths, roles, or plan names).",
      });
    }

    // VAL-005: Actionable step-by-step Description
    const desc = tc.description.trim();
    const hasSteps = /(?:^|\n)\s*(?:1\.|step\s*1|- )/i.test(desc) || desc.split(/\n|\.\s+/).length >= 2;
    if (desc.length < 30 || !hasSteps) {
      pushDefect({
        ruleId: "VAL-005",
        layer: "deterministic",
        category: "quality",
        severity: "WARNING",
        scenarioId: tc.scenarioId,
        sliceId: tc.sliceId,
        caseId: tc.caseId,
        field: "description",
        message: `Description in ${tc.caseId} appears too brief or lacks step-by-step execution steps.`,
        evidence: desc.slice(0, 100),
        remediation: "Format Description as numbered step-by-step execution actions (1., 2., 3.).",
      });
    }

    // VAL-006: Observable, unambiguous Expected Result
    const exp = tc.expectedResult.trim();
    const isVagueExpected =
      exp.length < 18 || vagueExpectedRegexes.some((rx) => rx.test(exp));
    if (isVagueExpected) {
      pushDefect({
        ruleId: "VAL-006",
        layer: "deterministic",
        category: "quality",
        severity: "WARNING",
        scenarioId: tc.scenarioId,
        sliceId: tc.sliceId,
        caseId: tc.caseId,
        field: "expectedResult",
        message: `Expected Result in ${tc.caseId} is too vague or generic: "${exp}".`,
        evidence: exp,
        remediation:
          "State the exact expected UI state, validation message, toast copy, calculation output, or database state.",
      });
    }

    // VAL-012: Verify cited sourceRefs actually exist (prevents fabricated citations)
    for (const ref of tc.sourceRefs ?? []) {
      if (ref.startsWith("img:") && validUiRefs.size > 0 && !validUiRefs.has(ref)) {
        pushDefect({
          ruleId: "VAL-012",
          layer: "deterministic",
          category: "ui_grounding",
          severity: "ERROR",
          scenarioId: tc.scenarioId,
          sliceId: tc.sliceId,
          caseId: tc.caseId,
          field: "sourceRefs",
          message: `Test case ${tc.caseId} cites non-existent UI screenshot element "${ref}" (hallucinated UI reference).`,
          evidence: ref,
          remediation: "Reference only verified evidenceRef IDs from Stage 3 UI inventory or remove ungrounded UI claim.",
        });
      }
      if (ref.startsWith("REQ-") && validReqIds.size > 0 && !validReqIds.has(ref)) {
        pushDefect({
          ruleId: "VAL-012",
          layer: "deterministic",
          category: "hallucination",
          severity: "WARNING",
          scenarioId: tc.scenarioId,
          sliceId: tc.sliceId,
          caseId: tc.caseId,
          field: "sourceRefs",
          message: `Test case ${tc.caseId} cites unknown requirement ID "${ref}".`,
          evidence: ref,
          remediation: "Map test case to actual REQ-* IDs from Stage 4 execution plan.",
        });
      }
    }

    if (tc.designTechnique && tc.designTechnique !== "UNKNOWN") {
      techniqueCounts[tc.designTechnique] = (techniqueCounts[tc.designTechnique] ?? 0) + 1;
    }
    if (tc.coverageDimension && tc.coverageDimension !== "UNKNOWN") {
      dimensionCounts[tc.coverageDimension] = (dimensionCounts[tc.coverageDimension] ?? 0) + 1;
    }
  }

  // --- VAL-007 & VAL-008: Scenario Zero-Omission & Requirement Traceability ---
  const spec = stage1.parsedSpec;
  const requirementTraceability: RequirementTrace[] = stage4.requirements.map((req) => {
    const scenarioCases = testCases.filter((tc) => tc.scenarioId === req.scenarioId);
    const covering = scenarioCases.filter((tc) => {
      if (tc.sourceRefs.includes(req.reqId)) return true;
      if (tc.passType === "existing") return inferRequirementMatch(req.text, tc);
      return false;
    });
    return {
      reqId: req.reqId,
      scenarioId: req.scenarioId,
      sourceRef: req.sourceRef,
      text: req.text,
      coveringCaseIds: covering.map((c) => c.caseId),
      status: covering.length > 0 ? "COVERED" : "GAP",
    };
  });

  for (const trace of requirementTraceability) {
    if (trace.status === "GAP") {
      pushDefect({
        ruleId: "VAL-008",
        layer: "deterministic",
        category: "coverage",
        severity: "ERROR",
        scenarioId: trace.scenarioId,
        message: `Uncovered requirement ${trace.reqId} (${trace.sourceRef}): "${trace.text.slice(0, 120)}"`,
        evidence: trace.reqId,
        remediation: `Add concrete test case(s) covering ${trace.reqId} and cite "${trace.reqId}" in sourceRefs.`,
      });
    }
  }

  const scenarioCoverage: ScenarioCoverageItem[] = (spec?.scenarios ?? []).map((scn) => {
    const scnCases = testCases.filter((tc) => tc.scenarioId === scn.scenarioId);
    const scnReqs = requirementTraceability.filter((r) => r.scenarioId === scn.scenarioId);
    const coveredReqs = scnReqs.filter((r) => r.status === "COVERED").map((r) => r.reqId);
    const uncoveredReqs = scnReqs.filter((r) => r.status === "GAP").map((r) => r.reqId);
    const uniqueSubScns = new Set(scnCases.map((c) => c.subScenarioId));
    const techs = Array.from(new Set(scnCases.map((c) => c.designTechnique).filter((x) => x !== "UNKNOWN")));
    const dims = Array.from(new Set(scnCases.map((c) => c.coverageDimension).filter((x) => x !== "UNKNOWN")));

    const status: ScenarioCoverageItem["status"] =
      scnCases.length === 0 ? "MISSING" : uncoveredReqs.length > 0 ? "PARTIAL" : "COVERED";

    if (scnCases.length === 0) {
      pushDefect({
        ruleId: "VAL-007",
        layer: "deterministic",
        category: "coverage",
        severity: "ERROR",
        scenarioId: scn.scenarioId,
        message: `Zero test cases generated for Scenario ${scn.scenarioId} ("${scn.title}").`,
        remediation: `Generate complete test cases covering all sub-scenarios and acceptance criteria for ${scn.scenarioId}.`,
      });
    }

    return {
      scenarioId: scn.scenarioId,
      title: scn.title,
      caseCount: scnCases.length,
      subScenarioCount: uniqueSubScns.size,
      coveredRequirementIds: coveredReqs,
      uncoveredRequirementIds: uncoveredReqs,
      techniquesCovered: techs,
      dimensionsCovered: dims,
      status,
    };
  });

  // --- VAL-009: Exact Spec Constraint Values Check ---
  for (const con of stage1.extractedConstraints) {
    const scnCases = testCases.filter((tc) => tc.scenarioId === con.scenarioId);
    if (scnCases.length === 0) continue;
    const corpus = scnCases
      .map((tc) => `${tc.caseTitle} ${tc.subCase} ${tc.description} ${tc.testData} ${tc.expectedResult}`)
      .join("\n")
      .toLowerCase();
    if (!corpus.includes(con.value.toLowerCase())) {
      pushDefect({
        ruleId: "VAL-009",
        layer: "deterministic",
        category: "coverage",
        severity: "WARNING",
        scenarioId: con.scenarioId,
        message: `Exact value/copy "${con.value}" from spec (${con.id}) was not explicitly verified in any test case for ${con.scenarioId}.`,
        evidence: con.context,
        remediation: `Include exact value "${con.value}" in Test Data or Expected Result for ${con.scenarioId}.`,
      });
    }
  }

  // --- VAL-010: Duplicate / Near-Duplicate Detection ---
  const duplicatePairs = detectNearDuplicateCases(
    testCases,
    config.qualityGates.duplicateSimilarityThreshold,
  );
  for (const pair of duplicatePairs) {
    pushDefect({
      ruleId: "VAL-010",
      layer: "deterministic",
      category: "duplicate",
      severity: "WARNING",
      scenarioId: pair.scenarioId,
      caseId: pair.caseIdB,
      message: `Near-duplicate test case detected (${Math.round(pair.similarity * 100)}% similarity) between ${pair.caseIdA} and ${pair.caseIdB}.`,
      evidence: `${pair.caseIdA}: "${pair.titleA}" vs ${pair.caseIdB}: "${pair.titleB}"`,
      remediation: "Merge or differentiate these two test cases so every row tests a distinct condition.",
    });
  }

  // --- VAL-011: Applicable Design Technique & Coverage Dimension Check ---
  const isExistingWithoutTags =
    testCases.length > 0 && testCases.every((t) => t.passType === "existing");

  const missingTechs = isExistingWithoutTags
    ? []
    : stage4.applicableTechniques.filter((t) => !techniqueCounts[t]);
  for (const t of missingTechs) {
    pushDefect({
      ruleId: "VAL-011",
      layer: "deterministic",
      category: "coverage",
      severity: "WARNING",
      message: `Planned design technique "${t}" has 0 tagged test cases across the suite.`,
      remediation: `Ensure test cases exercising technique ${t} are included where applicable.`,
    });
  }

  const missingDims = isExistingWithoutTags
    ? []
    : stage4.applicableDimensions.filter((d) => !dimensionCounts[d]);
  for (const d of missingDims) {
    pushDefect({
      ruleId: "VAL-011",
      layer: "deterministic",
      category: "coverage",
      severity: "WARNING",
      message: `Applicable coverage dimension "${d}" has 0 tagged test cases across the suite.`,
      remediation: `Add grounded test case coverage for dimension ${d}.`,
    });
  }

  // --- Grounded Screenshot UI Element Coverage Check ---
  const citedUiRefs = new Set(testCases.flatMap((tc) => tc.sourceRefs).filter((r) => r.startsWith("img:")));
  for (const img of stage3.images) {
    for (const el of img.uiElements) {
      if (["heading", "badge"].includes(el.kind)) continue;
      const mentionedInText = testCases.some((tc) =>
        `${tc.caseTitle} ${tc.description} ${tc.expectedResult}`
          .toLowerCase()
          .includes(el.label.toLowerCase()),
      );
      if (!citedUiRefs.has(el.evidenceRef) && !mentionedInText) {
        pushDefect({
          ruleId: "VAL-012",
          layer: "deterministic",
          category: "ui_grounding",
          severity: "WARNING",
          message: `Visible UI control "${el.label}" (${el.kind}, ${el.evidenceRef}) in screenshot "${img.filename}" is not covered by any test case.`,
          evidence: el.evidenceRef,
          remediation: `Add a UI validation test case covering "${el.label}" citing ${el.evidenceRef}.`,
        });
      }
    }
  }

  const totalScenarios = scenarioCoverage.length;
  const coveredScenarios = scenarioCoverage.filter((s) => s.caseCount > 0).length;
  const scenarioCoveragePct =
    totalScenarios === 0 ? 100 : Math.round((coveredScenarios / totalScenarios) * 100);

  const totalReqs = requirementTraceability.length;
  const coveredReqs = requirementTraceability.filter((r) => r.status === "COVERED").length;
  const requirementCoveragePct =
    totalReqs === 0 ? 100 : Math.round((coveredReqs / totalReqs) * 100);

  const totalTechs = stage4.applicableTechniques.length;
  const coveredTechs = totalTechs - missingTechs.length;
  const techniqueCoveragePct =
    totalTechs === 0 ? 100 : Math.round((coveredTechs / totalTechs) * 100);

  const totalDims = stage4.applicableDimensions.length;
  const coveredDims = totalDims - missingDims.length;
  const dimensionCoveragePct =
    totalDims === 0 ? 100 : Math.round((coveredDims / totalDims) * 100);

  return {
    defects,
    scenarioCoverage,
    requirementTraceability,
    techniqueCounts,
    dimensionCounts,
    duplicateCount: duplicatePairs.length,
    scenarioCoveragePct,
    requirementCoveragePct,
    techniqueCoveragePct,
    dimensionCoveragePct,
  };
}
