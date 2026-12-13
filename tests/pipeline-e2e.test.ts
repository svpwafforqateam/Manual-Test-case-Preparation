import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { BaseChatModel } from "@langchain/core/language_models/chat_models";
import { executePipeline } from "../src/graph/workflow.js";

const EXAMPLE_ROOT = path.resolve("examples/feedback-settings");

/**
 * Deterministic Mock LLM implementing LangChain's withStructuredOutput() contract.
 * - Stage 3 Vision: returns grounded UI elements for feedback_settings_screen.png
 * - Stage 5 Generation: intentionally returns a defective case (lazy Test Data "valid data")
 *   on SCN_02 to exercise the LangGraph Stage 6 -> Targeted Repair -> Re-validate loop!
 * - Stage 6B Semantic Judge: returns clean audit findings
 * - Stage 6 Repair: fixes the defective SCN_02 cases so Attempt 1 passes 100%!
 */
function createMockLangChainModel(): BaseChatModel {
  let repairCalls = 0;

  const mock = {
    withStructuredOutput() {
      return {
        async invoke(messages: Array<{ content: unknown }>) {
          const sys = String(messages[0]?.content ?? "");
          const hum = typeof messages[1]?.content === "string"
            ? messages[1].content
            : JSON.stringify(messages[1]?.content ?? "");

          // Stage 3 Vision Inventory
          if (sys.includes("Grounded Screenshot UI Element Inventory")) {
            return {
              screenTitle: "Customer Feedback Notification Settings",
              screenSummary: "Feedback notification settings card with toggle, email fields, SMS delay, Save Changes and Cancel buttons.",
              elements: [
                { kind: "toggle", label: "Enable Feedback Notification", state: "checked" },
                { kind: "input", label: "Recipient Emails", placeholderOrValue: "manager@salon.com, owner@salon.com (max 5)", required: true },
                { kind: "input", label: "Email Subject", placeholderOrValue: "How was your visit at {{SalonName}}?" },
                { kind: "input", label: "SMS Dispatch Delay", placeholderOrValue: "2" },
                { kind: "button_primary", label: "Save Changes", state: "enabled" },
                { kind: "button_secondary", label: "Cancel", state: "enabled" },
              ],
            };
          }

          // Stage 6B Semantic Judge
          if (sys.includes("Anti-Hallucination QA Judge")) {
            return { findings: [] };
          }

          // Stage 6 Targeted Repair Node
          if (sys.includes("Targeted Test Case Repair Node")) {
            repairCalls++;
            const payload = JSON.parse(hum);
            const scnId: string = payload.scenario.scenarioId;
            const reqIds: string[] = payload.requirements.map((r: { reqId: string }) => r.reqId);
            const sub1 = payload.plannedSubScenarios[0];
            const sub2 = payload.plannedSubScenarios[1] ?? sub1;

            return {
              testCases: [
                {
                  subScenarioId: sub1.subScenarioId,
                  subScenario: sub1.title,
                  caseTitle: `Verify ${scnId} SMS dispatch delay accepts 0 and 72 hours and blocks 73 hours`,
                  subCase: "BVA limits 0, 72, and 73 hours",
                  description: "1. Log in as Admin on Standard plan.\n2. Enter 0, 72, and 73 in SMS Dispatch Delay.\n3. Click Save Changes and observe responses.",
                  testData: "Role: Admin | Plan: Standard | Delay Values: 0, 72, 73 hours | Endpoint: PUT /api/v1/settings/feedback",
                  expectedResult: 'Values 0 and 72 hours save cleanly; value 73 hours displays inline error "Delay must be between 0 and 72 hours".',
                  sourceRefs: reqIds,
                  designTechnique: "BVA",
                  coverageDimension: "DIM_04",
                },
                {
                  subScenarioId: sub2.subScenarioId,
                  subScenario: sub2.title,
                  caseTitle: `Verify ${scnId} Lite plan lock, Receptionist 403 Forbidden, double-click debounce, and Cancel modal`,
                  subCase: "Plan gating, RBAC 403, concurrency & dirty-form Cancel",
                  description: "1. Open page on Lite plan and verify SMS lock banner.\n2. Send PUT /api/v1/settings/feedback as Receptionist.\n3. As Admin, double-click Save Changes and also test Cancel with unsaved edits.",
                  testData: "Plan: Lite vs Enterprise | Roles: Receptionist, Staff, Admin | Edit: Subject changed to \"Updated Visit Survey\"",
                  expectedResult: "Lite plan locks SMS with upgrade CTA; Receptionist/Staff receive HTTP 403 Forbidden; Save Changes sends only 1 PUT request; Cancel opens unsaved-changes confirmation modal.",
                  sourceRefs: [...reqIds, "img:feedback_settings_screen.png#el_05", "img:feedback_settings_screen.png#el_06"],
                  designTechnique: "DT",
                  coverageDimension: "DIM_07",
                },
              ],
            };
          }

          // Stage 5 Generation (Pass A / B / C)
          const payload = JSON.parse(hum);
          const slice = payload.slice;
          const reqIds: string[] = slice.requirements.map((r: { reqId: string }) => r.reqId);
          const sub = slice.plannedSubScenarios[0];
          const isScn2Func = slice.scenarioId === "SCN_02" && slice.passType === "functional";

          if (isScn2Func) {
            // Intentional defect on attempt 0 to trigger LangGraph auto-repair loop!
            return {
              testCases: [
                {
                  subScenarioId: sub.subScenarioId,
                  subScenario: sub.title,
                  caseTitle: "Verify SMS dispatch delay configuration",
                  subCase: "Out-of-range delay",
                  description: "1. Open Feedback Settings.\n2. Enter delay.\n3. Click Save Changes.",
                  testData: "valid data", // Intentional VAL-004 trigger!
                  expectedResult: 'Inline error "Delay must be between 0 and 72 hours" is shown.',
                  sourceRefs: [reqIds[0]], // Intentionally misses remaining SCN_02 REQs (VAL-008 trigger!)
                  designTechnique: "BVA",
                  coverageDimension: "DIM_04",
                },
              ],
            };
          }

          return {
            testCases: [
              {
                subScenarioId: sub.subScenarioId,
                subScenario: sub.title,
                caseTitle: `Verify ${slice.scenarioId} ${slice.passType} flow across grounded requirements and UI controls`,
                subCase: `${slice.passType} primary scenario coverage`,
                description:
                  "1. Log in as Admin on Enterprise plan.\n2. Navigate to Settings -> Feedback Settings.\n3. Toggle Enable Feedback Notification ON, enter emails and subject, then click Save Changes.\n4. Reload with F5.",
                testData:
                  slice.scenarioId === "SCN_01"
                    ? 'Role: Admin | Plan: Enterprise | Emails: " a1@salon.com , a2@salon.com " (up to 5; 6th triggers overflow) | Subject: 120 characters vs 121 chars'
                    : 'Role: Admin | Plan: Standard | Delay: 0 to 72 hours | Lite plan check | Receptionist 403 Forbidden',
                expectedResult:
                  slice.scenarioId === "SCN_01"
                    ? 'Toast "Feedback settings saved successfully" appears on valid save; 6 emails shows "Maximum 5 recipient email addresses allowed"; 121 chars shows "Subject cannot exceed 120 characters"; duplicate email shows "Duplicate email address detected".'
                    : 'Delay out of 0-72 shows "Delay must be between 0 and 72 hours"; Lite locks SMS; Receptionist gets 403 Forbidden; Cancel shows unsaved confirmation.',
                sourceRefs: [
                  ...reqIds,
                  ...(slice.relevantImages[0]?.uiElements.map((e: { evidenceRef: string }) => e.evidenceRef) ?? []),
                ],
                designTechnique: slice.targetTechniques[0] ?? "EP",
                coverageDimension: slice.targetDimensions[0] ?? "DIM_01",
              },
            ],
          };
        },
      };
    },
    getRepairCallCount: () => repairCalls,
  };

  return mock as unknown as BaseChatModel;
}

describe("Full 7-Stage LangGraph End-to-End Pipeline", () => {
  it("executes all 7 stages in API mode, triggers Stage 6 -> Repair -> Re-validate loop, and generates Excel + HTML", async () => {
    const tmpRuns = fs.mkdtempSync(path.join(os.tmpdir(), "qa-e2e-api-"));
    const tmpOutputs = path.join(tmpRuns, "explicit_outputs");
    const mockLlm = createMockLangChainModel();

    const finalState = await executePipeline({
      runId: "e2e_api_test",
      runsRootDir: tmpRuns,
      outputDir: tmpOutputs,
      mode: "api",
      specPath: path.join(EXAMPLE_ROOT, "spec.yaml"),
      filesDir: path.join(EXAMPLE_ROOT, "files"),
      imagesDir: path.join(EXAMPLE_ROOT, "images"),
      textLlm: mockLlm,
      visionLlm: mockLlm,
      enableSemanticAudit: true,
      maxRepairAttempts: 2,
      onLog: () => {},
    });

    expect(finalState.haltedReason).toBeNull();
    expect(finalState.stage1?.status).toBe("PASS");
    expect(finalState.stage2?.status).toBe("PASS");
    expect(finalState.stage3?.summary.totalUiElements).toBe(6);
    expect(finalState.stage4?.summary.totalWorkPackages).toBe(6);
    // Verify conditional self-healing loop executed and fixed SCN_02!
    expect(finalState.repairAttempt).toBe(1);
    expect(finalState.stage6?.counts.errorCount).toBe(0);
    expect(finalState.stage6?.scores.scenarioCoveragePct).toBe(100);
    expect(finalState.stage6?.scores.requirementCoveragePct).toBe(100);
    expect(finalState.stage6?.scores.hallucinationRiskCount).toBe(0);
    expect(finalState.stage6?.scores.qualityScore).toBeGreaterThanOrEqual(80);
    expect(finalState.stage7?.status).toBe("PASS");
    expect(finalState.stage7?.outputsDir).toBe(tmpOutputs);
    expect(fs.existsSync(finalState.stage7!.excelPath)).toBe(true);
    expect(fs.existsSync(finalState.stage7!.htmlReportPath)).toBe(true);
    // Verify history archive copy inside outputs/history/<runId>/
    expect(
      fs.existsSync(path.join(tmpOutputs, "history", "e2e_api_test", "validation-report.html")),
    ).toBe(true);

    fs.rmSync(tmpRuns, { recursive: true, force: true });
  });

  it("pauses cleanly in Agent Mode with generated Stage 3 + Stage 5 prompt packets", async () => {
    const tmpRuns = fs.mkdtempSync(path.join(os.tmpdir(), "qa-e2e-agent-"));

    const state = await executePipeline({
      runId: "e2e_agent_test",
      runsRootDir: tmpRuns,
      outputDir: path.join(tmpRuns, "explicit_outputs"),
      mode: "agent",
      specPath: path.join(EXAMPLE_ROOT, "spec.yaml"),
      filesDir: path.join(EXAMPLE_ROOT, "files"),
      imagesDir: path.join(EXAMPLE_ROOT, "images"),
      onLog: () => {},
    });

    expect(state.stage1?.status).toBe("PASS");
    expect(state.stage2?.status).toBe("PASS");
    expect(state.stage3?.status).toBe("PASS");
    expect(state.stage4?.summary.totalWorkPackages).toBe(6);
    expect(state.stage5?.status).toBe("AWAITING_AGENT");
    expect(state.agentPacketsGenerated.length).toBe(7); // 1 vision packet + 6 stage5 slice packets
    expect(state.agentPacketsGenerated.every((p) => fs.existsSync(p))).toBe(true);

    fs.rmSync(tmpRuns, { recursive: true, force: true });
  });

  it("validates an existing prepared .xlsx workbook end-to-end (validate-existing mode)", async () => {
    const tmpRuns = fs.mkdtempSync(path.join(os.tmpdir(), "qa-e2e-existing-"));
    const tmpOutputs = path.join(tmpRuns, "explicit_outputs");

    const state = await executePipeline({
      runId: "e2e_existing_test",
      runsRootDir: tmpRuns,
      outputDir: tmpOutputs,
      mode: "existing",
      specPath: path.join(EXAMPLE_ROOT, "spec.yaml"),
      filesDir: path.join(EXAMPLE_ROOT, "files"),
      imagesDir: path.join(EXAMPLE_ROOT, "images"),
      existingExcelPath: path.join(EXAMPLE_ROOT, "existing-testcases", "sample_feedback_cases.xlsx"),
      onLog: () => {},
    });

    expect(state.haltedReason).toBeNull();
    expect(state.testCases.length).toBe(5);
    expect(state.stage6?.scores.scenarioCoveragePct).toBe(100);
    expect(state.stage7?.status).toBe("PASS");
    expect(fs.existsSync(state.stage7!.htmlReportPath)).toBe(true);

    fs.rmSync(tmpRuns, { recursive: true, force: true });
  });
});
