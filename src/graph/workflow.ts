import fs from "node:fs";
import path from "node:path";
import { END, START, StateGraph } from "@langchain/langgraph";
import { BaseChatModel } from "@langchain/core/language_models/chat_models";
import {
  loadCoverageDimensions,
  loadDesignTechniques,
  loadPipelineConfig,
  PipelineConfig,
} from "../config/config-loader.js";
import { loadRuntimeEnv, LLMProvider } from "../config/env.js";
import { createLLMClients } from "../config/llm-factory.js";
import { UIElement } from "../schemas/assets.schema.js";
import { PipelineAnnotation, PipelineMode, PipelineState } from "./state.js";
import { runStage1SpecValidation } from "../stages/stage1-spec-validator.js";
import { runStage2FileValidation } from "../stages/stage2-file-validator.js";
import { runStage3ImageValidation } from "../stages/stage3-image-validator.js";
import { runStage4InputSplitting } from "../stages/stage4-input-splitter.js";
import { runStage5TestCaseGeneration } from "../stages/stage5-testcase-generator.js";
import {
  runStage6TargetedRepair,
  runStage6TestCaseValidation,
} from "../stages/stage6-testcase-validator.js";
import { runStage7ReportGeneration } from "../stages/stage7-report-generator.js";
import { readExistingTestCasesExcel } from "../validators/excel-reader.js";
import {
  getAgentPacketsDir,
  writeStage3VisionPacket,
  writeStage6RepairPacket,
} from "../agent-bridge/packet-manager.js";

export interface WorkflowRuntimeDeps {
  config?: PipelineConfig;
  providerOverride?: LLMProvider;
  textLlm?: BaseChatModel;
  visionLlm?: BaseChatModel;
  enableAiSpecReview?: boolean;
  enableSemanticAudit?: boolean;
  maxRepairAttempts?: number;
  maxConcurrency?: number;
  onLog?: (msg: string) => void;
}

function writeCheckpoint(runDir: string, filename: string, data: unknown): void {
  fs.mkdirSync(runDir, { recursive: true });
  fs.writeFileSync(path.join(runDir, filename), JSON.stringify(data, null, 2), "utf-8");
}

function loadAgentVisionInventories(
  runDir: string,
): Record<string, { screenTitle?: string; screenSummary?: string; uiElements: UIElement[] }> {
  const dir = getAgentPacketsDir(runDir);
  const map: Record<string, { screenTitle?: string; screenSummary?: string; uiElements: UIElement[] }> = {};
  if (!fs.existsSync(dir)) return map;
  for (const file of fs.readdirSync(dir)) {
    if (file.startsWith("stage3_vision_") && file.endsWith(".result.json")) {
      try {
        const parsed = JSON.parse(fs.readFileSync(path.join(dir, file), "utf-8"));
        if (parsed.filename && Array.isArray(parsed.uiElements)) {
          map[parsed.filename] = {
            screenTitle: parsed.screenTitle,
            screenSummary: parsed.screenSummary,
            uiElements: parsed.uiElements,
          };
        }
      } catch {
        // Ignore malformed optional packet result; validation will warn cleanly
      }
    }
  }
  return map;
}

export function createPipelineWorkflow(deps: WorkflowRuntimeDeps = {}) {
  const config = deps.config ?? loadPipelineConfig();
  const techniques = loadDesignTechniques();
  const { dimensions } = loadCoverageDimensions();
  const env = loadRuntimeEnv(deps.providerOverride ? { provider: deps.providerOverride } : undefined);
  const maxRepairAttempts = deps.maxRepairAttempts ?? env.maxRepairAttempts ?? config.limits.maxRepairAttempts;
  const maxConcurrency = deps.maxConcurrency ?? env.maxConcurrency ?? config.limits.maxConcurrency;
  const log = deps.onLog ?? ((msg: string) => console.log(msg));

  let cachedClients: { textModel: BaseChatModel; visionModel: BaseChatModel } | null = null;
  const getModels = (mode: PipelineMode): { text?: BaseChatModel; vision?: BaseChatModel } => {
    if (deps.textLlm || deps.visionLlm) {
      return { text: deps.textLlm, vision: deps.visionLlm ?? deps.textLlm };
    }
    if (mode !== "api") return {};
    if (!cachedClients) {
      const bundle = createLLMClients(env);
      cachedClients = { textModel: bundle.textModel, visionModel: bundle.visionModel };
    }
    return { text: cachedClients.textModel, vision: cachedClients.visionModel };
  };

  const stage1Node = async (state: PipelineState) => {
    log("▶ Stage 1: Validating input specification...");
    const models = getModels(state.mode);
    const result = await runStage1SpecValidation({
      specPath: state.specPath,
      filesDir: state.filesDir,
      imagesDir: state.imagesDir,
      llm: models.text,
      enableAiReview: Boolean(deps.enableAiSpecReview && models.text),
    });
    writeCheckpoint(state.runDir, "01_spec_validation.json", result);
    log(`  ✔ Stage 1: ${result.status} (${result.summary.scenarioCount} scenarios, ${result.summary.errorCount} errors, ${result.summary.warningCount} warnings)`);
    return {
      stage1: result,
      haltedReason: result.status === "BLOCKED" ? "Stage 1 blocked due to input specification errors." : null,
    };
  };

  const stage2Node = async (state: PipelineState) => {
    log("▶ Stage 2: Validating supporting input files...");
    const result = await runStage2FileValidation({
      filesDir: state.filesDir,
      spec: state.stage1?.parsedSpec ?? null,
      config,
    });
    writeCheckpoint(state.runDir, "02_file_validation.json", result);
    log(`  ✔ Stage 2: ${result.status} (${result.summary.totalFiles} files, ${result.summary.totalChunks} extracted chunks)`);
    return {
      stage2: result,
      haltedReason: result.status === "BLOCKED" ? "Stage 2 blocked due to invalid or missing input files." : null,
    };
  };

  const stage3Node = async (state: PipelineState) => {
    log("▶ Stage 3: Validating UI screenshots & extracting grounded UI inventory...");
    const models = getModels(state.mode);
    const agentInventoryMap = loadAgentVisionInventories(state.runDir);
    const result = await runStage3ImageValidation({
      imagesDir: state.imagesDir,
      spec: state.stage1?.parsedSpec ?? null,
      config,
      visionLlm: models.vision,
      enableVisionExtraction: state.mode === "api" && Boolean(models.vision),
      agentInventoryMap,
    });

    const newPackets: string[] = [];
    if (state.mode === "agent") {
      for (const img of result.images) {
        if (img.status !== "INVALID" && !img.visionInspected) {
          newPackets.push(writeStage3VisionPacket(state.runDir, img));
        }
      }
    }

    writeCheckpoint(state.runDir, "03_image_validation.json", result);
    log(`  ✔ Stage 3: ${result.status} (${result.summary.totalImages} images, ${result.summary.totalUiElements} UI elements)`);
    return {
      stage3: result,
      agentPacketsGenerated: newPackets,
      haltedReason: result.status === "BLOCKED" ? "Stage 3 blocked due to invalid or missing screenshots." : null,
    };
  };

  const stage4Node = async (state: PipelineState) => {
    log("▶ Stage 4: Splitting inputs into bounded multi-stage work packages...");
    const result = runStage4InputSplitting({
      stage1: state.stage1!,
      stage2: state.stage2!,
      stage3: state.stage3!,
      techniques,
      dimensions,
    });
    writeCheckpoint(state.runDir, "04_execution_plan.json", result);
    log(`  ✔ Stage 4: ${result.status} (${result.summary.totalWorkPackages} slices, ${result.summary.totalRequirements} atomic REQ-* items)`);
    return {
      stage4: result,
      haltedReason: result.status === "BLOCKED" ? "Stage 4 blocked: unable to create work packages." : null,
    };
  };

  const stage5Node = async (state: PipelineState) => {
    if (state.mode === "existing") {
      log(`▶ Stage 5 (Existing Excel Mode): Loading prepared test cases from ${state.existingExcelPath}...`);
      const start = Date.now();
      const loaded = await readExistingTestCasesExcel(state.existingExcelPath!);
      const stage5Res = {
        stage: "stage5_testcase_generation" as const,
        status: loaded.testCases.length > 0 ? ("PASS" as const) : ("BLOCKED" as const),
        mode: "existing" as const,
        slicesCompleted: 1,
        slicesTotal: 1,
        pendingAgentPackets: [],
        testCases: loaded.testCases,
        durationMs: Date.now() - start,
      };
      writeCheckpoint(state.runDir, "05_loaded_existing_cases.json", stage5Res);
      log(`  ✔ Loaded ${loaded.testCases.length} test cases from sheet "${loaded.sheetName}"`);
      return {
        stage5: stage5Res,
        testCases: loaded.testCases,
        haltedReason:
          loaded.missingHeaders.length > 0
            ? `Existing Excel missing mandatory Template v2 headers: ${loaded.missingHeaders.join(", ")}`
            : null,
      };
    }

    log(`▶ Stage 5 (${state.mode.toUpperCase()} Mode): Generating multi-stage test cases...`);
    const models = getModels(state.mode);
    const result = await runStage5TestCaseGeneration({
      runDir: state.runDir,
      mode: state.mode,
      spec: state.stage1!.parsedSpec!,
      stage4: state.stage4!,
      llm: models.text,
      maxConcurrency,
    });

    log(`  ✔ Stage 5: ${result.status} (${result.slicesCompleted}/${result.slicesTotal} slices, ${result.testCases.length} test cases)`);

    return {
      stage5: result,
      testCases: result.testCases,
      agentPacketsGenerated: result.pendingAgentPackets,
      haltedReason:
        result.status === "AWAITING_AGENT"
          ? `Awaiting Agent completion of ${result.pendingAgentPackets.length} Stage 5 packet(s) in ${path.join(state.runDir, "agent_packets")}`
          : result.status === "BLOCKED"
            ? "Stage 5 blocked: 0 test cases generated."
            : null,
    };
  };

  const stage6Node = async (state: PipelineState) => {
    log(`▶ Stage 6 (Attempt ${state.repairAttempt}): Running deterministic + semantic verification...`);
    const wantsSemantic = Boolean(
      deps.enableSemanticAudit && (Boolean(deps.textLlm) || state.mode === "api" || state.mode === "existing"),
    );
    const models = wantsSemantic ? getModels(state.mode === "existing" ? "api" : state.mode) : {};
    const useSemantic = Boolean(wantsSemantic && models.text);

    const result = await runStage6TestCaseValidation({
      testCases: state.testCases,
      stage1: state.stage1!,
      stage3: state.stage3!,
      stage4: state.stage4!,
      config,
      repairAttempt: state.repairAttempt,
      llm: useSemantic ? models.text : undefined,
      enableSemanticAudit: useSemantic,
    });

    writeCheckpoint(state.runDir, "06_validation_results.json", result);
    log(
      `  ✔ Stage 6: ${result.status} | Quality Score: ${result.scores.qualityScore}/100 | Scenario Cov: ${result.scores.scenarioCoveragePct}% | Req Cov: ${result.scores.requirementCoveragePct}% | Errors: ${result.counts.errorCount} | Hallucinations: ${result.scores.hallucinationRiskCount}`,
    );

    // In agent mode, if defects fail gate, export targeted repair packets for easy agent remediation
    const repairPackets: string[] = [];
    if (state.mode === "agent" && result.status === "FAIL" && state.stage4) {
      for (const scnId of result.failingScenarioIds) {
        const wp = state.stage4.workPackages.find((w) => w.scenarioId === scnId);
        if (wp) {
          const scnCases = state.testCases.filter((tc) => tc.scenarioId === scnId);
          const scnDefects = result.defects.filter((d) => d.scenarioId === scnId);
          repairPackets.push(writeStage6RepairPacket(state.runDir, wp, scnCases, scnDefects));
        }
      }
    }

    return {
      stage6: result,
      agentPacketsGenerated: repairPackets,
    };
  };

  const repairNode = async (state: PipelineState) => {
    const nextAttempt = state.repairAttempt + 1;
    log(
      `▶ Stage 6 Repair Loop (${nextAttempt}/${maxRepairAttempts}): Repairing ${state.stage6!.failingScenarioIds.length} failing scenario(s) [${state.stage6!.failingScenarioIds.join(", ")}]...`,
    );
    const models = getModels(state.mode);
    const repaired = await runStage6TargetedRepair({
      runDir: state.runDir,
      testCases: state.testCases,
      stage1: state.stage1!,
      stage4: state.stage4!,
      stage6: state.stage6!,
      llm: models.text!,
    });
    log(`  ✔ Repair complete. Suite now contains ${repaired.length} canonical test cases.`);
    return {
      testCases: repaired,
      repairAttempt: nextAttempt,
    };
  };

  const stage7Node = async (state: PipelineState) => {
    log("▶ Stage 7: Compiling styled Excel (.xlsx) workbook & interactive HTML validation report...");
    const result = await runStage7ReportGeneration({
      runDir: state.runDir,
      runId: state.runId,
      mode: state.mode,
      outputDir: state.outputDir,
      archiveDir: state.archiveDir,
      stage1: state.stage1!,
      stage2: state.stage2!,
      stage3: state.stage3!,
      stage4: state.stage4!,
      stage5: state.stage5!,
      stage6: state.stage6!,
      testCases: state.testCases,
      config,
      techniques,
      dimensions,
    });
    writeCheckpoint(state.runDir, "07_report_manifest.json", result);
    log(`  ✔ Output folder: ${result.outputsDir}`);
    log(`  ✔ Excel saved:   ${result.excelPath}`);
    log(`  ✔ HTML report:   ${result.htmlReportPath}`);
    return { stage7: result };
  };

  const graph = new StateGraph(PipelineAnnotation)
    .addNode("run_stage1", stage1Node)
    .addNode("run_stage2", stage2Node)
    .addNode("run_stage3", stage3Node)
    .addNode("run_stage4", stage4Node)
    .addNode("run_stage5", stage5Node)
    .addNode("run_stage6", stage6Node)
    .addNode("run_repair", repairNode)
    .addNode("run_stage7", stage7Node)
    .addEdge(START, "run_stage1")
    .addConditionalEdges("run_stage1", (s) => (s.haltedReason ? END : "run_stage2"), {
      run_stage2: "run_stage2",
      [END]: END,
    })
    .addConditionalEdges("run_stage2", (s) => (s.haltedReason ? END : "run_stage3"), {
      run_stage3: "run_stage3",
      [END]: END,
    })
    .addConditionalEdges("run_stage3", (s) => (s.haltedReason ? END : "run_stage4"), {
      run_stage4: "run_stage4",
      [END]: END,
    })
    .addConditionalEdges("run_stage4", (s) => (s.haltedReason ? END : "run_stage5"), {
      run_stage5: "run_stage5",
      [END]: END,
    })
    .addConditionalEdges("run_stage5", (s) => (s.haltedReason ? END : "run_stage6"), {
      run_stage6: "run_stage6",
      [END]: END,
    })
    .addConditionalEdges(
      "run_stage6",
      (s) => {
        const canAutoRepair =
          s.mode === "api" &&
          s.stage6?.status === "FAIL" &&
          s.stage6.failingScenarioIds.length > 0 &&
          s.repairAttempt < maxRepairAttempts;
        return canAutoRepair ? "run_repair" : "run_stage7";
      },
      {
        run_repair: "run_repair",
        run_stage7: "run_stage7",
      },
    )
    .addEdge("run_repair", "run_stage6")
    .addEdge("run_stage7", END);

  return graph.compile();
}

export interface ExecutePipelineOptions extends WorkflowRuntimeDeps {
  runId?: string;
  runsRootDir?: string;
  /** Explicit output directory for final Excel & HTML deliverables. Defaults to <cwd>/outputs */
  outputDir?: string;
  /** Archive each run under <outputDir>/history/<runId> (default: true) */
  archiveHistory?: boolean;
  mode: PipelineMode;
  specPath: string;
  filesDir: string;
  imagesDir: string;
  existingExcelPath?: string;
}

export async function executePipeline(options: ExecutePipelineOptions): Promise<PipelineState> {
  const config = options.config ?? loadPipelineConfig();
  const runId =
    options.runId ??
    `run_${new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19)}`;
  const runsRoot = options.runsRootDir ?? path.resolve(process.cwd(), config.paths?.defaultRunsDir ?? "runs");
  const runDir = path.join(runsRoot, runId);
  const outputDir = options.outputDir
    ? path.resolve(options.outputDir)
    : path.resolve(process.cwd(), config.paths?.defaultOutputDir ?? "outputs");
  const archiveDir =
    options.archiveHistory === false ? undefined : path.join(outputDir, "history", runId);

  fs.mkdirSync(runDir, { recursive: true });
  fs.mkdirSync(outputDir, { recursive: true });

  const app = createPipelineWorkflow(options);
  const finalState = await app.invoke({
    runId,
    runDir,
    outputDir,
    archiveDir,
    mode: options.mode,
    specPath: path.resolve(options.specPath),
    filesDir: path.resolve(options.filesDir),
    imagesDir: path.resolve(options.imagesDir),
    existingExcelPath: options.existingExcelPath ? path.resolve(options.existingExcelPath) : undefined,
  });

  return finalState;
}
