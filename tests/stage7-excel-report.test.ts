import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import ExcelJS from "exceljs";
import { describe, expect, it } from "vitest";
import {
  loadCoverageDimensions,
  loadDesignTechniques,
  loadPipelineConfig,
} from "../src/config/config-loader.js";
import { runStage1SpecValidation } from "../src/stages/stage1-spec-validator.js";
import { runStage2FileValidation } from "../src/stages/stage2-file-validator.js";
import { runStage3ImageValidation } from "../src/stages/stage3-image-validator.js";
import { runStage4InputSplitting } from "../src/stages/stage4-input-splitter.js";
import { runStage6TestCaseValidation } from "../src/stages/stage6-testcase-validator.js";
import { runStage7ReportGeneration } from "../src/stages/stage7-report-generator.js";
import { MANDATORY_EXCEL_HEADERS } from "../src/validators/excel-reader.js";
import { TestCase } from "../src/schemas/testcase.schema.js";

const EXAMPLE_ROOT = path.resolve("examples/feedback-settings");
const CONFIG = loadPipelineConfig();

describe("Stage 7 — Styled Excel (.xlsx) Cell Merging & Interactive HTML Report", () => {
  it("generates a 3-sheet styled Excel workbook with exact 12 headers, vertical cell merges, and offline HTML report", async () => {
    const tmpRun = fs.mkdtempSync(path.join(os.tmpdir(), "qa-stage7-"));
    const s1 = await runStage1SpecValidation({
      specPath: path.join(EXAMPLE_ROOT, "spec.yaml"),
      filesDir: path.join(EXAMPLE_ROOT, "files"),
      imagesDir: path.join(EXAMPLE_ROOT, "images"),
    });
    const s2 = await runStage2FileValidation({
      filesDir: path.join(EXAMPLE_ROOT, "files"),
      spec: s1.parsedSpec,
      config: CONFIG,
    });
    const s3 = await runStage3ImageValidation({
      imagesDir: path.join(EXAMPLE_ROOT, "images"),
      spec: s1.parsedSpec,
      config: CONFIG,
    });
    const s4 = runStage4InputSplitting({
      stage1: s1,
      stage2: s2,
      stage3: s3,
      techniques: loadDesignTechniques(),
      dimensions: loadCoverageDimensions().dimensions,
    });

    const cases: TestCase[] = [
      {
        page: "Settings",
        subPage: "Feedback Settings",
        scenarioId: "SCN_01",
        scenario: "Enable & Configure Feedback Email Notification",
        subScenarioId: "SCN_01.1",
        subScenario: "Feedback Master Toggle & Persistence",
        caseId: "TC_001",
        caseTitle: "Verify enabling master feedback toggle reveals email section and saves",
        subCase: "Toggle switched ON",
        description: "1. Open Feedback Settings.\n2. Toggle ON.\n3. Enter owner@salon.com and click Save Changes.",
        testData: "Toggle: ON | Email: owner@salon.com | Subject: How was your visit?",
        expectedResult: 'Email section appears and toast "Feedback settings saved successfully" is displayed.',
        sourceRefs: ["REQ-001"],
        designTechnique: "UC",
        coverageDimension: "DIM_01",
        passType: "functional",
      },
      {
        page: "Settings",
        subPage: "Feedback Settings",
        scenarioId: "SCN_01",
        scenario: "Enable & Configure Feedback Email Notification",
        subScenarioId: "SCN_01.1",
        subScenario: "Feedback Master Toggle & Persistence",
        caseId: "TC_002",
        caseTitle: "Verify disabling master feedback toggle hides email fields after save",
        subCase: "Toggle switched OFF",
        description: "1. Open Feedback Settings with toggle ON.\n2. Switch toggle OFF.\n3. Click Save Changes and press F5.",
        testData: "Toggle: OFF | Role: Admin | Plan: Enterprise",
        expectedResult: "Email notification fields collapse and toggle remains OFF after F5 reload.",
        sourceRefs: ["REQ-001"],
        designTechnique: "ST",
        coverageDimension: "DIM_08",
        passType: "functional",
      },
      {
        page: "Settings",
        subPage: "Feedback Settings",
        scenarioId: "SCN_02",
        scenario: "SMS Feedback Trigger & Plan/Role Access Control",
        subScenarioId: "SCN_02.1",
        subScenario: "SMS Dispatch Delay Boundaries & Checkout Trigger",
        caseId: "TC_003",
        caseTitle: "Verify SMS dispatch delay accepts maximum boundary value 72 hours",
        subCase: "Boundary Max (72 hours)",
        description: "1. Log in as Admin on Enterprise plan.\n2. Enter 72 in SMS Dispatch Delay.\n3. Click Save Changes.",
        testData: "Role: Admin | Plan: Enterprise | SMS Delay Hours: 72",
        expectedResult: "Value 72 hours is accepted and persisted with toast confirmation.",
        sourceRefs: ["REQ-011"],
        designTechnique: "BVA",
        coverageDimension: "DIM_04",
        passType: "functional",
      },
    ];

    const s6 = await runStage6TestCaseValidation({
      testCases: cases,
      stage1: s1,
      stage3: s3,
      stage4: s4,
      config: CONFIG,
      repairAttempt: 0,
    });

    const s7 = await runStage7ReportGeneration({
      runDir: tmpRun,
      runId: "test_run_01",
      mode: "api",
      stage1: s1,
      stage2: s2,
      stage3: s3,
      stage4: s4,
      stage5: {
        stage: "stage5_testcase_generation",
        status: "PASS",
        mode: "api",
        slicesCompleted: 6,
        slicesTotal: 6,
        pendingAgentPackets: [],
        testCases: cases,
        durationMs: 100,
      },
      stage6: s6,
      testCases: cases,
      config: CONFIG,
      techniques: loadDesignTechniques(),
      dimensions: loadCoverageDimensions().dimensions,
    });

    expect(fs.existsSync(s7.excelPath)).toBe(true);
    expect(fs.existsSync(s7.htmlReportPath)).toBe(true);
    expect(fs.existsSync(s7.jsonReportPath)).toBe(true);
    expect(fs.existsSync(s7.auditSummaryPath)).toBe(true);

    // Re-read generated Excel workbook programmatically to verify Template v2 compliance
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.readFile(s7.excelPath);
    expect(wb.worksheets.map((w) => w.name)).toEqual([
      "Test Cases",
      "Traceability Matrix",
      "Validation Summary",
    ]);

    const tcSheet = wb.getWorksheet("Test Cases")!;
    const headerVals = MANDATORY_EXCEL_HEADERS.map((_, idx) =>
      String(tcSheet.getRow(1).getCell(idx + 1).value ?? ""),
    );
    expect(headerVals).toEqual([...MANDATORY_EXCEL_HEADERS]);

    // Verify vertical merges on Page (A2:A4), Sub Page (B2:B4), Scenario 1 (C2:C3, D2:D3), SubScenario 1.1 (E2:E3, F2:F3)
    const merges = (tcSheet.model.merges ?? []) as string[];
    expect(merges).toContain("A2:A4");
    expect(merges).toContain("B2:B4");
    expect(merges).toContain("C2:C3");
    expect(merges).toContain("D2:D3");
    expect(merges).toContain("E2:E3");
    expect(merges).toContain("F2:F3");

    // Verify HTML report is well-formed & self-contained
    const html = fs.readFileSync(s7.htmlReportPath, "utf-8");
    expect(html).toContain("<!DOCTYPE html>");
    expect(html).toContain("Customer Feedback Notification Settings");
    expect(html).toContain("Defect &amp; Hallucination Explorer".replace("&amp;", "&"));

    // Verify audit-summary.md has NO Markdown test case table
    const summaryMd = fs.readFileSync(s7.auditSummaryPath, "utf-8");
    expect(summaryMd).not.toContain("| Page | Sub Page |");

    fs.rmSync(tmpRun, { recursive: true, force: true });
  });
});
