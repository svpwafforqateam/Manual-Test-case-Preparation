import path from "node:path";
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
import { readExistingTestCasesExcel } from "../src/validators/excel-reader.js";
import { TestCase } from "../src/schemas/testcase.schema.js";

const EXAMPLE_ROOT = path.resolve("examples/feedback-settings");
const CONFIG = loadPipelineConfig();

async function loadExampleStages1to4() {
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
    agentInventoryMap: {
      "feedback_settings_screen.png": {
        screenTitle: "Customer Feedback Notification Settings",
        screenSummary: "Feedback toggle, recipient email input, subject, SMS delay, Save Changes & Cancel buttons",
        uiElements: [
          {
            elementId: "el_01",
            evidenceRef: "img:feedback_settings_screen.png#el_01",
            kind: "toggle",
            label: "Enable Feedback Notification",
            state: "checked",
          },
          {
            elementId: "el_02",
            evidenceRef: "img:feedback_settings_screen.png#el_02",
            kind: "button_primary",
            label: "Save Changes",
            state: "enabled",
          },
        ],
      },
    },
  });
  const s4 = runStage4InputSplitting({
    stage1: s1,
    stage2: s2,
    stage3: s3,
    techniques: loadDesignTechniques(),
    dimensions: loadCoverageDimensions().dimensions,
  });
  return { s1, s2, s3, s4 };
}

describe("Stage 6 — Verification & Validation Engine + Existing Excel Reader", () => {
  it("catches banned Case titles, lazy Test Data, missing scenarios, hallucinated UI refs & duplicates", async () => {
    const { s1, s3, s4 } = await loadExampleStages1to4();

    const defectiveCases: TestCase[] = [
      {
        page: "Settings",
        subPage: "Feedback Settings",
        scenarioId: "SCN_01",
        scenario: "Enable & Configure Feedback Email Notification",
        subScenarioId: "SCN_01.1",
        subScenario: "Feedback Master Toggle & Persistence",
        caseId: "TC_001",
        caseTitle: "Functional", // BANNED VAL-003
        subCase: "Valid email entry",
        description: "Test email.", // TOO BRIEF VAL-005
        testData: "valid data", // LAZY PLACEHOLDER VAL-004
        expectedResult: "works properly", // VAGUE VAL-006
        sourceRefs: ["REQ-001", "img:feedback_settings_screen.png#el_99"], // HALLUCINATED REF VAL-012
        designTechnique: "EP",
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
        caseTitle: "Verify saving email feedback notification with valid single address",
        subCase: "Single valid recipient email entered",
        description: "1. Enable toggle.\n2. Enter owner@salon.com.\n3. Click Save Changes.",
        testData: "Email: owner@salon.com | Subject: How was your visit?",
        expectedResult: 'Toast "Feedback settings saved successfully" is displayed and saved.',
        sourceRefs: ["REQ-001"],
        designTechnique: "EP",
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
        caseId: "TC_003",
        caseTitle: "Verify saving email feedback notification with valid single address",
        subCase: "Single valid recipient email entered",
        description: "1. Enable toggle.\n2. Enter owner@salon.com.\n3. Click Save Changes.",
        testData: "Email: owner@salon.com | Subject: How was your visit?",
        expectedResult: 'Toast "Feedback settings saved successfully" is displayed and saved.',
        sourceRefs: ["REQ-001"],
        designTechnique: "EP",
        coverageDimension: "DIM_01",
        passType: "functional",
      },
    ];

    const res = await runStage6TestCaseValidation({
      testCases: defectiveCases,
      stage1: s1,
      stage3: s3,
      stage4: s4,
      config: CONFIG,
      repairAttempt: 0,
    });

    expect(res.status).toBe("FAIL");
    expect(res.defects.some((d) => d.ruleId === "VAL-003")).toBe(true);
    expect(res.defects.some((d) => d.ruleId === "VAL-004")).toBe(true);
    expect(res.defects.some((d) => d.ruleId === "VAL-005")).toBe(true);
    expect(res.defects.some((d) => d.ruleId === "VAL-006")).toBe(true);
    expect(res.defects.some((d) => d.ruleId === "VAL-007" && d.scenarioId === "SCN_02")).toBe(true);
    expect(res.defects.some((d) => d.ruleId === "VAL-010")).toBe(true);
    expect(res.defects.some((d) => d.ruleId === "VAL-012" && d.severity === "ERROR")).toBe(true);
    expect(res.scores.hallucinationRiskCount).toBeGreaterThanOrEqual(1);
    expect(res.failingScenarioIds).toContain("SCN_01");
    expect(res.failingScenarioIds).toContain("SCN_02");
  });

  it("reads and unmerges an existing vertically merged Excel workbook cleanly", async () => {
    const excelPath = path.join(EXAMPLE_ROOT, "existing-testcases", "sample_feedback_cases.xlsx");
    const loaded = await readExistingTestCasesExcel(excelPath);

    expect(loaded.missingHeaders).toEqual([]);
    expect(loaded.testCases.length).toBe(5);
    // Verify vertically merged parent hierarchy cells resolved onto every child row
    expect(loaded.testCases.every((t) => t.page === "Settings")).toBe(true);
    expect(loaded.testCases.every((t) => t.subPage === "Feedback Settings")).toBe(true);
    expect(loaded.testCases[2].scenarioId).toBe("SCN_01");
    expect(loaded.testCases[2].subScenarioId).toBe("SCN_01.2");
    expect(loaded.testCases[4].scenarioId).toBe("SCN_02");
  });
});
