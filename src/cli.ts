#!/usr/bin/env node
import fs from "node:fs";
import path from "node:path";
import { Command } from "commander";
import { WORKSPACE_ROOT, loadCoverageDimensions, loadDesignTechniques, loadPipelineConfig } from "./config/config-loader.js";
import { LLMProvider } from "./config/env.js";
import { executePipeline } from "./graph/workflow.js";
import { runStage1SpecValidation } from "./stages/stage1-spec-validator.js";
import { runStage2FileValidation } from "./stages/stage2-file-validator.js";
import { runStage3ImageValidation } from "./stages/stage3-image-validator.js";
import { runStage4InputSplitting } from "./stages/stage4-input-splitter.js";

const program = new Command();

program
  .name("qa-testcase-pipeline")
  .description("Dual-Mode 7-Stage Test Case Generation, Verification & Validation CLI (Template v2)")
  .version("1.0.0");

function resolveInputDirs(specPath: string, filesOpt?: string, imagesOpt?: string) {
  const absSpec = path.resolve(specPath);
  const baseDir = path.dirname(absSpec);
  return {
    specPath: absSpec,
    filesDir: path.resolve(filesOpt ?? path.join(baseDir, "files")),
    imagesDir: path.resolve(imagesOpt ?? path.join(baseDir, "images")),
  };
}

program
  .command("run")
  .description("Run the full 7-stage LangGraph test case generation & validation pipeline")
  .option("-i, --input <path>", "Path to input spec (.yaml/.json/.md)", "inputs/spec.yaml")
  .option("-o, --output <dir>", "Explicit output directory for Excel & reports", "outputs")
  .option("--files <dir>", "Path to supporting files directory (default: <specDir>/files)")
  .option("--images <dir>", "Path to UI screenshots directory (default: <specDir>/images)")
  .option("-m, --mode <mode>", "Execution mode: api | agent", "agent")
  .option("-p, --provider <provider>", "LLM provider override: gemini | openai | anthropic")
  .option("--run-id <id>", "Reuse an existing run ID (useful for resuming agent-mode runs)")
  .option("--ai-spec-review", "Enable optional AI ambiguity review in Stage 1 (api mode)", false)
  .option("--semantic-audit", "Enable Layer 6B semantic & anti-hallucination audit (api mode)", true)
  .option("--max-repairs <n>", "Maximum Stage 6 auto-repair attempts", "2")
  .action(async (opts) => {
    const dirs = resolveInputDirs(opts.input, opts.files, opts.images);
    const outputDir = path.resolve(opts.output);
    const mode = opts.mode === "api" ? "api" : "agent";
    console.log(`\n🚀 Starting 7-Stage QA Test Case Pipeline [mode=${mode}]`);
    console.log(`   Spec:   ${dirs.specPath}`);
    console.log(`   Files:  ${dirs.filesDir}`);
    console.log(`   Images: ${dirs.imagesDir}`);
    console.log(`   Output: ${outputDir}\n`);

    try {
      const state = await executePipeline({
        runId: opts.runId,
        mode,
        specPath: dirs.specPath,
        filesDir: dirs.filesDir,
        imagesDir: dirs.imagesDir,
        outputDir,
        providerOverride: opts.provider as LLMProvider | undefined,
        enableAiSpecReview: Boolean(opts.aiSpecReview),
        enableSemanticAudit: Boolean(opts.semanticAudit),
        maxRepairAttempts: Number(opts.maxRepairs),
      });

      console.log("\n======================================================================");
      console.log(`Run ID:        ${state.runId}`);
      console.log(`Output Folder: ${state.outputDir}`);
      console.log(`Run Checkpts:  ${state.runDir}`);
      if (state.haltedReason) {
        console.log(`⏸ Pipeline Paused / Halted: ${state.haltedReason}`);
        if (state.agentPacketsGenerated.length > 0) {
          console.log(`\n📦 Agent Packets Ready (${state.agentPacketsGenerated.length}):`);
          state.agentPacketsGenerated.forEach((p) => console.log(`   - ${p}`));
          console.log(
            `\nNext step: Complete packets in Antigravity, then run:\n  npm run pipeline -- run --input "${opts.input}" --mode agent --run-id "${state.runId}"`,
          );
        }
        process.exitCode = state.stage5?.status === "AWAITING_AGENT" ? 0 : 1;
      } else {
        console.log(`✅ Pipeline Finished | Gate: ${state.stage6?.status} | Score: ${state.stage6?.scores.qualityScore}/100`);
        console.log(`📊 Styled Excel:       ${state.stage7?.excelPath}`);
        console.log(`🌐 Interactive Report: ${state.stage7?.htmlReportPath}`);
        console.log(`🧾 Audit JSON:         ${state.stage7?.jsonReportPath}`);
        console.log(`📝 Audit Summary:      ${state.stage7?.auditSummaryPath}`);
        if (state.stage6?.status === "FAIL") {
          process.exitCode = 2;
        }
      }
      console.log("======================================================================\n");
    } catch (err) {
      console.error(`\n❌ Pipeline Error: ${err instanceof Error ? err.message : String(err)}\n`);
      process.exitCode = 1;
    }
  });

program
  .command("validate-existing")
  .description("Validate an ALREADY-PREPARED Excel (.xlsx) test case workbook against input specs, files, and screenshots")
  .requiredOption("-e, --excel <path>", "Path to existing prepared .xlsx test case workbook")
  .option("-i, --input <path>", "Path to input spec (.yaml/.json/.md)", "inputs/spec.yaml")
  .option("-o, --output <dir>", "Explicit output directory for Excel & reports", "outputs")
  .option("--files <dir>", "Path to supporting files directory")
  .option("--images <dir>", "Path to UI screenshots directory")
  .option("--semantic-audit", "Also run LLM Layer 6B semantic & anti-hallucination audit (requires .env key)", false)
  .option("-p, --provider <provider>", "LLM provider override: gemini | openai | anthropic")
  .action(async (opts) => {
    const dirs = resolveInputDirs(opts.input, opts.files, opts.images);
    const outputDir = path.resolve(opts.output);
    console.log(`\n🔎 Validating Existing Test Case Workbook: ${path.resolve(opts.excel)}`);
    console.log(`   Output Folder: ${outputDir}`);
    try {
      const state = await executePipeline({
        mode: "existing",
        specPath: dirs.specPath,
        filesDir: dirs.filesDir,
        imagesDir: dirs.imagesDir,
        outputDir,
        existingExcelPath: opts.excel,
        providerOverride: opts.provider as LLMProvider | undefined,
        enableSemanticAudit: Boolean(opts.semanticAudit),
      });

      console.log("\n======================================================================");
      console.log(`Run ID:        ${state.runId}`);
      console.log(`Output Folder: ${state.outputDir}`);
      if (state.haltedReason) {
        console.log(`❌ Validation Blocked: ${state.haltedReason}`);
        process.exitCode = 1;
      } else {
        console.log(`Gate Status:   ${state.stage6?.status}`);
        console.log(`Quality Score: ${state.stage6?.scores.qualityScore}/100`);
        console.log(`Scenarios:     ${state.stage6?.scores.scenarioCoveragePct}% | Requirements: ${state.stage6?.scores.requirementCoveragePct}%`);
        console.log(`Defects:       ${state.stage6?.counts.errorCount} Errors, ${state.stage6?.counts.warningCount} Warnings`);
        console.log(`🌐 HTML Report: ${state.stage7?.htmlReportPath}`);
        console.log(`📊 Audited XLSX: ${state.stage7?.excelPath}`);
        if (state.stage6?.status === "FAIL") process.exitCode = 2;
      }
      console.log("======================================================================\n");
    } catch (err) {
      console.error(`\n❌ Validation Error: ${err instanceof Error ? err.message : String(err)}\n`);
      process.exitCode = 1;
    }
  });

program
  .command("stage <num>")
  .description("Run an individual preparation stage (1, 2, 3, or 4) for fast pre-flight inspection")
  .option("-i, --input <path>", "Path to input spec", "inputs/spec.yaml")
  .option("--files <dir>", "Path to supporting files directory")
  .option("--images <dir>", "Path to UI screenshots directory")
  .action(async (num, opts) => {
    const dirs = resolveInputDirs(opts.input, opts.files, opts.images);
    const config = loadPipelineConfig();
    const s1 = await runStage1SpecValidation({
      specPath: dirs.specPath,
      filesDir: dirs.filesDir,
      imagesDir: dirs.imagesDir,
    });
    if (num === "1") {
      console.log(JSON.stringify(s1, null, 2));
      return;
    }
    const s2 = await runStage2FileValidation({
      filesDir: dirs.filesDir,
      spec: s1.parsedSpec,
      config,
    });
    if (num === "2") {
      console.log(JSON.stringify(s2, null, 2));
      return;
    }
    const s3 = await runStage3ImageValidation({
      imagesDir: dirs.imagesDir,
      spec: s1.parsedSpec,
      config,
    });
    if (num === "3") {
      console.log(JSON.stringify(s3, null, 2));
      return;
    }
    if (num === "4") {
      const s4 = runStage4InputSplitting({
        stage1: s1,
        stage2: s2,
        stage3: s3,
        techniques: loadDesignTechniques(),
        dimensions: loadCoverageDimensions().dimensions,
      });
      console.log(JSON.stringify(s4, null, 2));
      return;
    }
    console.error(`Unsupported individual stage "${num}". Choose 1, 2, 3, or 4.`);
    process.exitCode = 1;
  });

program
  .command("init-example")
  .description("Copy the realistic Feedback Settings example (spec + PRD + screenshot + sample .xlsx) into inputs/")
  .action(() => {
    const srcRoot = path.join(WORKSPACE_ROOT, "examples", "feedback-settings");
    const dstRoot = path.join(WORKSPACE_ROOT, "inputs");
    fs.mkdirSync(path.join(dstRoot, "files"), { recursive: true });
    fs.mkdirSync(path.join(dstRoot, "images"), { recursive: true });
    fs.mkdirSync(path.join(dstRoot, "existing-testcases"), { recursive: true });
    fs.mkdirSync(path.join(WORKSPACE_ROOT, "outputs"), { recursive: true });

    fs.cpSync(srcRoot, dstRoot, { recursive: true });
    console.log(`✅ Copied example workspace from ${srcRoot} -> ${dstRoot}`);
    console.log(`   Try validating the sample existing Excel right now:`);
    console.log(`   npm run pipeline -- validate-existing --excel inputs/existing-testcases/sample_feedback_cases.xlsx --input inputs/spec.yaml`);
    console.log(`   Or run the agent-mode splitter & packet generator:`);
    console.log(`   npm run pipeline -- run --input inputs/spec.yaml --mode agent`);
  });

program.parse();
