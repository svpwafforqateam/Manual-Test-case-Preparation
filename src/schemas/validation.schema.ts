import { z } from "zod";

export const ValidationDefectSchema = z.object({
  defectId: z.string(),
  ruleId: z.string(), // VAL-001..VAL-012, HAL-001, LOG-001, COV-001
  layer: z.enum(["deterministic", "semantic"]),
  category: z.enum([
    "schema",
    "hierarchy",
    "placeholder",
    "quality",
    "coverage",
    "duplicate",
    "hallucination",
    "consistency",
    "ui_grounding",
  ]),
  severity: z.enum(["ERROR", "WARNING", "INFO"]),
  scenarioId: z.string().optional(),
  sliceId: z.string().optional(),
  caseId: z.string().optional(),
  field: z.string().optional(),
  message: z.string(),
  evidence: z.string().optional(),
  remediation: z.string(),
});

export const ScenarioCoverageItemSchema = z.object({
  scenarioId: z.string(),
  title: z.string(),
  caseCount: z.number(),
  subScenarioCount: z.number(),
  coveredRequirementIds: z.array(z.string()),
  uncoveredRequirementIds: z.array(z.string()),
  techniquesCovered: z.array(z.string()),
  dimensionsCovered: z.array(z.string()),
  status: z.enum(["COVERED", "PARTIAL", "MISSING"]),
});

export const RequirementTraceSchema = z.object({
  reqId: z.string(),
  scenarioId: z.string(),
  sourceRef: z.string(),
  text: z.string(),
  coveringCaseIds: z.array(z.string()),
  status: z.enum(["COVERED", "GAP"]),
});

export const Stage6ResultSchema = z.object({
  stage: z.literal("stage6_testcase_validation"),
  status: z.enum(["PASS", "PASS_WITH_WARNINGS", "FAIL"]),
  repairAttempt: z.number(),
  semanticAuditPerformed: z.boolean(),
  scores: z.object({
    qualityScore: z.number(), // 0-100
    scenarioCoveragePct: z.number(), // 0-100
    requirementCoveragePct: z.number(), // 0-100
    techniqueCoveragePct: z.number(), // 0-100
    dimensionCoveragePct: z.number(), // 0-100
    hallucinationRiskCount: z.number(),
    duplicateCount: z.number(),
  }),
  counts: z.object({
    totalTestCases: z.number(),
    errorCount: z.number(),
    warningCount: z.number(),
    infoCount: z.number(),
  }),
  failingScenarioIds: z.array(z.string()),
  defects: z.array(ValidationDefectSchema),
  scenarioCoverage: z.array(ScenarioCoverageItemSchema),
  requirementTraceability: z.array(RequirementTraceSchema),
  techniqueCounts: z.record(z.string(), z.number()),
  dimensionCounts: z.record(z.string(), z.number()),
  durationMs: z.number(),
});

export const Stage7ResultSchema = z.object({
  stage: z.literal("stage7_report_generation"),
  status: z.enum(["PASS", "BLOCKED"]),
  outputsDir: z.string(),
  excelPath: z.string(),
  htmlReportPath: z.string(),
  jsonReportPath: z.string(),
  auditSummaryPath: z.string(),
  durationMs: z.number(),
});

export type ValidationDefect = z.infer<typeof ValidationDefectSchema>;
export type ScenarioCoverageItem = z.infer<typeof ScenarioCoverageItemSchema>;
export type RequirementTrace = z.infer<typeof RequirementTraceSchema>;
export type Stage6Result = z.infer<typeof Stage6ResultSchema>;
export type Stage7Result = z.infer<typeof Stage7ResultSchema>;
