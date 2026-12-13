import fs from "node:fs";
import path from "node:path";
import {
  CoverageDimensionConfig,
  DesignTechniqueConfig,
  PipelineConfig,
} from "../config/config-loader.js";
import { Stage1Result } from "../schemas/spec.schema.js";
import { Stage2Result, Stage3Result } from "../schemas/assets.schema.js";
import { Stage4Result } from "../schemas/plan.schema.js";
import { Stage5Result, TestCase } from "../schemas/testcase.schema.js";
import { Stage6Result, Stage7Result } from "../schemas/validation.schema.js";
import { buildStyledExcelWorkbook } from "../builders/excel-builder.js";
import { buildHtmlValidationReport } from "../builders/html-report-builder.js";

export interface Stage7Options {
  runDir: string;
  runId: string;
  mode: string;
  /** Explicit output directory (e.g., workspace/outputs). Defaults to <runDir>/outputs if omitted. */
  outputDir?: string;
  /** Optional archive directory (e.g., workspace/outputs/history/<runId>) to preserve past runs. */
  archiveDir?: string;
  stage1: Stage1Result;
  stage2: Stage2Result;
  stage3: Stage3Result;
  stage4: Stage4Result;
  stage5: Stage5Result;
  stage6: Stage6Result;
  testCases: TestCase[];
  config: PipelineConfig;
  techniques: DesignTechniqueConfig[];
  dimensions: CoverageDimensionConfig[];
}

function slugifyFeature(name: string): string {
  return (
    name
      .replace(/[^a-zA-Z0-9]+/g, "_")
      .replace(/^_+|_+$/g, "")
      .slice(0, 60) || "TestCases"
  );
}

export async function runStage7ReportGeneration(options: Stage7Options): Promise<Stage7Result> {
  const start = Date.now();
  const outputsDir = options.outputDir ? path.resolve(options.outputDir) : path.join(options.runDir, "outputs");
  fs.mkdirSync(outputsDir, { recursive: true });

  const featureSlug = slugifyFeature(options.stage1.parsedSpec?.featureName ?? "Feature");
  const excelFilename = `${featureSlug}_TestCases.xlsx`;
  const excelPath = path.join(outputsDir, excelFilename);
  const htmlReportPath = path.join(outputsDir, "validation-report.html");
  const jsonReportPath = path.join(outputsDir, "validation-report.json");
  const auditSummaryPath = path.join(outputsDir, "audit-summary.md");

  // 1. Build Template v2 Compliant Styled Excel Workbook (.xlsx)
  await buildStyledExcelWorkbook({
    outputPath: excelPath,
    runId: options.runId,
    mode: options.mode,
    stage1: options.stage1,
    stage6: options.stage6,
    testCases: options.testCases,
    config: options.config,
  });

  // 2. Build Self-Contained Interactive HTML Coverage & Validation Report
  buildHtmlValidationReport({
    outputPath: htmlReportPath,
    runId: options.runId,
    mode: options.mode,
    excelFilename,
    stage1: options.stage1,
    stage2: options.stage2,
    stage3: options.stage3,
    stage4: options.stage4,
    stage5: options.stage5,
    stage6: options.stage6,
    techniques: options.techniques,
    dimensions: options.dimensions,
  });

  // 3. Write Machine-Readable Audit JSON
  const jsonPayload = {
    runId: options.runId,
    generatedAt: new Date().toISOString(),
    mode: options.mode,
    featureName: options.stage1.parsedSpec?.featureName ?? "Unknown",
    deliverables: {
      excelPath,
      htmlReportPath,
      auditSummaryPath,
    },
    stages: {
      stage1: { status: options.stage1.status, summary: options.stage1.summary, issues: options.stage1.issues },
      stage2: { status: options.stage2.status, summary: options.stage2.summary },
      stage3: { status: options.stage3.status, summary: options.stage3.summary },
      stage4: { status: options.stage4.status, summary: options.stage4.summary },
      stage5: {
        status: options.stage5.status,
        slicesCompleted: options.stage5.slicesCompleted,
        slicesTotal: options.stage5.slicesTotal,
        testCaseCount: options.testCases.length,
      },
      stage6: options.stage6,
    },
  };
  fs.writeFileSync(jsonReportPath, JSON.stringify(jsonPayload, null, 2), "utf-8");

  // 4. Write Concise Executive Audit Summary (NO Markdown table of test cases!)
  const summaryLines = [
    `# QA Verification & Validation Audit Summary`,
    ``,
    `- **Feature:** ${options.stage1.parsedSpec?.featureName ?? "Unknown"}`,
    `- **Run ID:** \`${options.runId}\``,
    `- **Execution Mode:** \`${options.mode}\``,
    `- **Quality Gate:** **${options.stage6.status}**`,
    `- **Overall Quality Score:** **${options.stage6.scores.qualityScore} / 100**`,
    `- **Excel Deliverable (Test Cases):** \`${excelFilename}\``,
    `- **Interactive HTML Report:** \`validation-report.html\``,
    ``,
    `## Pipeline Stage Results`,
    `- **Stage 1 (Spec Validation):** ${options.stage1.status} (${options.stage1.summary.scenarioCount} scenarios, ${options.stage1.summary.errorCount} errors, ${options.stage1.summary.warningCount} warnings)`,
    `- **Stage 2 (File Validation):** ${options.stage2.status} (${options.stage2.summary.totalFiles} files, ${options.stage2.summary.totalChunks} chunks)`,
    `- **Stage 3 (Image Validation):** ${options.stage3.status} (${options.stage3.summary.totalImages} images, ${options.stage3.summary.totalUiElements} UI elements)`,
    `- **Stage 4 (Input Splitting):** ${options.stage4.status} (${options.stage4.summary.totalWorkPackages} slices, ${options.stage4.summary.totalRequirements} REQ-* items)`,
    `- **Stage 5 (Test Case Generation):** ${options.stage5.status} (${options.testCases.length} test cases)`,
    `- **Stage 6 (Verification & Validation):** ${options.stage6.status} (Repair loops: ${options.stage6.repairAttempt})`,
    ``,
    `## Coverage & Quality Telemetry`,
    `- Scenario Coverage: **${options.stage6.scores.scenarioCoveragePct}%**`,
    `- Requirement Traceability: **${options.stage6.scores.requirementCoveragePct}%**`,
    `- Technique Coverage: **${options.stage6.scores.techniqueCoveragePct}%**`,
    `- Dimension Coverage: **${options.stage6.scores.dimensionCoveragePct}%**`,
    `- Blocking Errors: **${options.stage6.counts.errorCount}**`,
    `- Warnings: **${options.stage6.counts.warningCount}**`,
    `- Hallucination Risk Flags: **${options.stage6.scores.hallucinationRiskCount}**`,
    `- Duplicate Pairs: **${options.stage6.scores.duplicateCount}**`,
    ``,
    `> Note: Per Template v2 rules, all test cases are delivered exclusively in the styled Excel workbook (\`${excelFilename}\`) — never as a Markdown table.`,
  ];

  if (options.stage6.defects.length > 0) {
    summaryLines.push(``, `## Top Validation Findings`);
    for (const d of options.stage6.defects.slice(0, 20)) {
      summaryLines.push(
        `- **[${d.severity}] ${d.ruleId}** (${[d.scenarioId, d.caseId].filter(Boolean).join("/") || "Global"}): ${d.message}`,
      );
    }
  }

  fs.writeFileSync(auditSummaryPath, summaryLines.join("\n"), "utf-8");

  // 5. Optional archive copy so previous runs are preserved under outputs/history/<runId>/
  if (options.archiveDir) {
    const absArchive = path.resolve(options.archiveDir);
    if (absArchive !== outputsDir) {
      fs.mkdirSync(absArchive, { recursive: true });
      for (const filePath of [excelPath, htmlReportPath, jsonReportPath, auditSummaryPath]) {
        fs.copyFileSync(filePath, path.join(absArchive, path.basename(filePath)));
      }
    }
  }

  return {
    stage: "stage7_report_generation",
    status: "PASS",
    outputsDir,
    excelPath,
    htmlReportPath,
    jsonReportPath,
    auditSummaryPath,
    durationMs: Date.now() - start,
  };
}
