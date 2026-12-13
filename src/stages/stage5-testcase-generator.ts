import fs from "node:fs";
import { BaseChatModel } from "@langchain/core/language_models/chat_models";
import { HumanMessage, SystemMessage } from "@langchain/core/messages";
import { loadPromptTemplate } from "../config/config-loader.js";
import { SpecInput } from "../schemas/spec.schema.js";
import { Stage4Result, WorkPackage } from "../schemas/plan.schema.js";
import {
  GeneratedSliceOutput,
  LLMGeneratedTestCaseBatchSchema,
  Stage5Result,
  TestCase,
} from "../schemas/testcase.schema.js";
import {
  getSliceOutputPath,
  readCompletedSliceIfExists,
  writeStage5SlicePacket,
} from "../agent-bridge/packet-manager.js";

export interface Stage5Options {
  runDir: string;
  mode: "api" | "agent";
  spec: SpecInput;
  stage4: Stage4Result;
  llm?: BaseChatModel;
  maxConcurrency?: number;
  forceRegenerate?: boolean;
}

function buildWorkPackagePromptMessage(spec: SpecInput, wp: WorkPackage): string {
  return JSON.stringify(
    {
      applicationType: spec.applicationType,
      featureName: spec.featureName,
      module: spec.module,
      featurePlans: spec.featurePlans,
      roles: spec.roles,
      globalBusinessRules: spec.globalBusinessRules ?? [],
      slice: {
        sliceId: wp.sliceId,
        passType: wp.passType,
        page: wp.page,
        subPage: wp.subPage,
        scenarioId: wp.scenarioId,
        scenarioTitle: wp.scenarioTitle,
        scenarioDescription: wp.scenarioDescription,
        plannedSubScenarios: wp.plannedSubScenarios,
        requirements: wp.requirements,
        targetTechniques: wp.targetTechniques,
        targetDimensions: wp.targetDimensions,
        targetMinCases: wp.targetMinCases,
        relevantFileChunks: wp.relevantFileChunks,
        relevantImages: wp.relevantImages,
      },
      instruction: `Generate at least ${wp.targetMinCases} thorough, non-duplicate, strictly grounded test cases for this slice. Cite exact REQ-* and img:* sourceRefs.`,
    },
    null,
    2,
  );
}

async function generateSliceViaApi(
  llm: BaseChatModel,
  spec: SpecInput,
  wp: WorkPackage,
): Promise<GeneratedSliceOutput> {
  const templateName =
    wp.passType === "functional"
      ? "stage5a-functional.md"
      : wp.passType === "dimensions"
        ? "stage5b-dimensions.md"
        : "stage5c-ui-addons.md";

  const systemPrompt = loadPromptTemplate(templateName);
  const humanPrompt = buildWorkPackagePromptMessage(spec, wp);

  const structured = llm.withStructuredOutput(LLMGeneratedTestCaseBatchSchema);

  let lastError: unknown;
  for (let attempt = 1; attempt <= 2; attempt++) {
    try {
      const rawBatch = await structured.invoke([
        new SystemMessage(systemPrompt),
        new HumanMessage(
          attempt === 1
            ? humanPrompt
            : `${humanPrompt}\n\nPrevious attempt failed schema validation. Return strictly valid JSON with all required fields populated.`,
        ),
      ]);
      const batch = LLMGeneratedTestCaseBatchSchema.parse(rawBatch);

      const testCases: TestCase[] = batch.testCases.map((tc, idx) => ({
        page: wp.page,
        subPage: wp.subPage,
        scenarioId: wp.scenarioId,
        scenario: wp.scenarioTitle,
        subScenarioId: tc.subScenarioId || wp.plannedSubScenarios[0]?.subScenarioId || `${wp.scenarioId}.1`,
        subScenario: tc.subScenario || wp.plannedSubScenarios[0]?.title || wp.scenarioTitle,
        caseId: `TEMP_${wp.sliceId}_${idx + 1}`,
        caseTitle: tc.caseTitle.trim(),
        subCase: tc.subCase.trim(),
        description: tc.description.trim(),
        testData: tc.testData.trim(),
        expectedResult: tc.expectedResult.trim(),
        sourceRefs: tc.sourceRefs ?? [],
        designTechnique: tc.designTechnique || wp.targetTechniques[0] || "UC",
        coverageDimension: tc.coverageDimension || wp.targetDimensions[0] || "DIM_01",
        passType: wp.passType,
        sliceId: wp.sliceId,
      }));

      return {
        sliceId: wp.sliceId,
        scenarioId: wp.scenarioId,
        passType: wp.passType,
        testCases,
      };
    } catch (err) {
      lastError = err;
    }
  }

  throw new Error(
    `Failed generating slice ${wp.sliceId} after 2 attempts: ${lastError instanceof Error ? lastError.message : String(lastError)}`,
  );
}

/**
 * Sorts test cases into clean canonical hierarchy order so vertical cell merging in Excel
 * groups contiguous Page -> Sub Page -> Scenario ID -> Sub Scenario ID blocks cleanly,
 * then assigns sequential Case IDs (TC_001, TC_002, ...).
 */
export function canonicalizeAndNumberTestCases(
  cases: TestCase[],
  scenarioOrder: string[],
): TestCase[] {
  const scnIndex = new Map(scenarioOrder.map((id, idx) => [id, idx]));
  const passOrder: Record<string, number> = {
    functional: 0,
    dimensions: 1,
    "ui-addons": 2,
    existing: 3,
  };

  const sorted = [...cases].sort((a, b) => {
    const pCmp = a.page.localeCompare(b.page);
    if (pCmp !== 0) return pCmp;
    const spCmp = a.subPage.localeCompare(b.subPage);
    if (spCmp !== 0) return spCmp;

    const aScnIdx = scnIndex.get(a.scenarioId) ?? Number.MAX_SAFE_INTEGER;
    const bScnIdx = scnIndex.get(b.scenarioId) ?? Number.MAX_SAFE_INTEGER;
    if (aScnIdx !== bScnIdx) return aScnIdx - bScnIdx;
    const sCmp = a.scenarioId.localeCompare(b.scenarioId, undefined, { numeric: true });
    if (sCmp !== 0) return sCmp;

    const subCmp = a.subScenarioId.localeCompare(b.subScenarioId, undefined, { numeric: true });
    if (subCmp !== 0) return subCmp;

    return (passOrder[a.passType] ?? 9) - (passOrder[b.passType] ?? 9);
  });

  const width = Math.max(3, String(sorted.length).length);
  return sorted.map((tc, i) => ({
    ...tc,
    caseId: `TC_${String(i + 1).padStart(width, "0")}`,
  }));
}

async function runWithConcurrency<T, R>(
  items: T[],
  limit: number,
  worker: (item: T) => Promise<R>,
): Promise<R[]> {
  const results: R[] = new Array(items.length);
  let cursor = 0;

  async function next(): Promise<void> {
    while (cursor < items.length) {
      const idx = cursor++;
      results[idx] = await worker(items[idx]);
    }
  }

  const workers = Array.from({ length: Math.min(limit, items.length) }, () => next());
  await Promise.all(workers);
  return results;
}

export async function runStage5TestCaseGeneration(options: Stage5Options): Promise<Stage5Result> {
  const start = Date.now();
  const workPackages = options.stage4.workPackages;
  const scenarioOrder = options.spec.scenarios.map((s) => s.scenarioId);

  if (workPackages.length === 0) {
    return {
      stage: "stage5_testcase_generation",
      status: "BLOCKED",
      mode: options.mode,
      slicesCompleted: 0,
      slicesTotal: 0,
      pendingAgentPackets: [],
      testCases: [],
      durationMs: Date.now() - start,
    };
  }

  if (options.mode === "agent") {
    const completedSlices: GeneratedSliceOutput[] = [];
    const pendingAgentPackets: string[] = [];

    for (const wp of workPackages) {
      const existing = options.forceRegenerate
        ? null
        : readCompletedSliceIfExists(options.runDir, wp.sliceId);

      if (existing && existing.testCases.length > 0) {
        completedSlices.push(existing);
      } else {
        const { packetPath } = writeStage5SlicePacket(options.runDir, options.spec, wp);
        pendingAgentPackets.push(packetPath);
      }
    }

    const allCases = canonicalizeAndNumberTestCases(
      completedSlices.flatMap((s) => s.testCases),
      scenarioOrder,
    );

    return {
      stage: "stage5_testcase_generation",
      status: pendingAgentPackets.length > 0 ? "AWAITING_AGENT" : "PASS",
      mode: "agent",
      slicesCompleted: completedSlices.length,
      slicesTotal: workPackages.length,
      pendingAgentPackets,
      testCases: allCases,
      durationMs: Date.now() - start,
    };
  }

  // API Mode
  if (!options.llm) {
    throw new Error("Stage 5 API mode requires an initialized LLM client.");
  }

  const llm = options.llm;
  const maxConcurrency = Math.max(1, options.maxConcurrency ?? 3);

  const slices = await runWithConcurrency(workPackages, maxConcurrency, async (wp) => {
    if (!options.forceRegenerate) {
      const cached = readCompletedSliceIfExists(options.runDir, wp.sliceId);
      if (cached && cached.testCases.length > 0) {
        return cached;
      }
    }

    const generated = await generateSliceViaApi(llm, options.spec, wp);
    const outPath = getSliceOutputPath(options.runDir, wp.sliceId);
    fs.writeFileSync(outPath, JSON.stringify(generated, null, 2), "utf-8");
    return generated;
  });

  const allCases = canonicalizeAndNumberTestCases(
    slices.flatMap((s) => s.testCases),
    scenarioOrder,
  );

  return {
    stage: "stage5_testcase_generation",
    status: allCases.length > 0 ? "PASS" : "BLOCKED",
    mode: "api",
    slicesCompleted: slices.length,
    slicesTotal: workPackages.length,
    pendingAgentPackets: [],
    testCases: allCases,
    durationMs: Date.now() - start,
  };
}
