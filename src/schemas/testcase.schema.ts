import { z } from "zod";

/**
 * Strict 12-column Test Case schema matching Test case Prompt Template_v2.md
 * plus internal traceability & classification metadata for Stage 6 verification.
 */
export const TestCaseSchema = z.object({
  // Mandatory 12 Excel columns (left to right)
  page: z.string().min(1),
  subPage: z.string().min(1),
  scenarioId: z.string().min(1),
  scenario: z.string().min(1),
  subScenarioId: z.string().min(1),
  subScenario: z.string().min(1),
  caseId: z.string().min(1),
  caseTitle: z.string().min(1),
  subCase: z.string().min(1),
  description: z.string().min(1),
  testData: z.string().min(1),
  expectedResult: z.string().min(1),

  // Traceability & QA audit metadata (kept in JSON & Sheet 2 Traceability Matrix)
  sourceRefs: z.array(z.string()).default([]),
  designTechnique: z.string().default("UC"),
  coverageDimension: z.string().default("DIM_01"),
  passType: z.enum(["functional", "dimensions", "ui-addons", "existing"]).default("functional"),
  sliceId: z.string().optional(),
});

export const GeneratedSliceOutputSchema = z.object({
  sliceId: z.string(),
  scenarioId: z.string(),
  passType: z.enum(["functional", "dimensions", "ui-addons"]),
  testCases: z.array(TestCaseSchema),
});

export const LLMGeneratedTestCaseBatchSchema = z.object({
  testCases: z.array(
    z.object({
      subScenarioId: z.string().describe("Sub Scenario ID, e.g. SCN_01.1"),
      subScenario: z.string().describe("Sub Scenario title"),
      caseTitle: z.string().describe("Descriptive test case title — NEVER generic like Functional, UI, Positive, Negative"),
      subCase: z.string().describe("Specific condition or variant being evaluated"),
      description: z.string().describe("Numbered step-by-step execution steps"),
      testData: z.string().describe("Concrete, realistic, scenario-specific values — NEVER valid data, test user, or N/A"),
      expectedResult: z.string().describe("Unambiguous observable outcome, exact copy, state change, or calculation"),
      sourceRefs: z.array(z.string()).describe("Grounded IDs like REQ-001, img:file.png#el_01"),
      designTechnique: z.string().describe("One of: EP, BVA, DT, ST, UC, EG, PW, DA, CRUD, CTM"),
      coverageDimension: z.string().describe("Dimension ID DIM_01 through DIM_19"),
    }),
  ),
});

export const Stage5ResultSchema = z.object({
  stage: z.literal("stage5_testcase_generation"),
  status: z.enum(["PASS", "PASS_WITH_WARNINGS", "AWAITING_AGENT", "BLOCKED"]),
  mode: z.enum(["api", "agent", "existing"]),
  slicesCompleted: z.number(),
  slicesTotal: z.number(),
  pendingAgentPackets: z.array(z.string()).default([]),
  testCases: z.array(TestCaseSchema),
  durationMs: z.number(),
});

export type TestCase = z.infer<typeof TestCaseSchema>;
export type GeneratedSliceOutput = z.infer<typeof GeneratedSliceOutputSchema>;
export type Stage5Result = z.infer<typeof Stage5ResultSchema>;
