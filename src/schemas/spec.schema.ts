import { z } from "zod";

export const SubScenarioInputSchema = z.object({
  subScenarioId: z.string().min(1, "subScenarioId is required"),
  title: z.string().min(3, "subScenario title must be at least 3 chars"),
  details: z.string().optional().default(""),
  acceptanceCriteria: z.array(z.string()).optional().default([]),
});

export const ScenarioInputSchema = z.object({
  scenarioId: z.string().min(1, "scenarioId is required"),
  title: z.string().min(3, "scenario title must be at least 3 chars"),
  page: z.string().optional(),
  subPage: z.string().optional(),
  description: z.string().min(10, "scenario description must be at least 10 chars"),
  acceptanceCriteria: z.array(z.string()).min(1, "At least 1 acceptance criterion is required"),
  businessRules: z.array(z.string()).optional().default([]),
  exactValues: z.array(z.string()).optional().default([]),
  relatedFiles: z.array(z.string()).optional().default([]),
  relatedImages: z.array(z.string()).optional().default([]),
  subScenarios: z.array(SubScenarioInputSchema).optional().default([]),
});

export const SpecInputSchema = z.object({
  applicationType: z.string().min(2, "applicationType is required"),
  featureName: z.string().min(2, "featureName is required"),
  module: z.string().min(2, "module is required"),
  page: z.string().min(1, "page is required"),
  subPage: z.string().min(1, "subPage is required"),
  featurePlans: z.array(z.string()).default([]),
  roles: z.array(z.string()).default([]),
  includeUiAddons: z.boolean().default(true),
  testingScope: z.array(z.string()).min(1, "At least 1 testingScope item is required"),
  globalBusinessRules: z.array(z.string()).optional().default([]),
  referenceFiles: z.array(z.string()).optional().default([]),
  referenceImages: z.array(z.string()).optional().default([]),
  scenarios: z.array(ScenarioInputSchema).min(1, "At least 1 scenario is required"),
});

export type SpecInput = z.infer<typeof SpecInputSchema>;
export type ScenarioInput = z.infer<typeof ScenarioInputSchema>;
export type SubScenarioInput = z.infer<typeof SubScenarioInputSchema>;

export const SpecIssueSchema = z.object({
  id: z.string(),
  severity: z.enum(["ERROR", "WARNING", "INFO"]),
  field: z.string(),
  message: z.string(),
  suggestion: z.string().optional(),
});

export const SpecConstraintSchema = z.object({
  id: z.string(),
  scenarioId: z.string(),
  kind: z.enum(["numeric", "quoted_copy", "limit", "percentage", "rule"]),
  value: z.string(),
  context: z.string(),
});

export const Stage1ResultSchema = z.object({
  stage: z.literal("stage1_spec_validation"),
  status: z.enum(["PASS", "PASS_WITH_WARNINGS", "BLOCKED"]),
  sourcePath: z.string(),
  parsedSpec: SpecInputSchema.nullable(),
  issues: z.array(SpecIssueSchema),
  extractedConstraints: z.array(SpecConstraintSchema),
  aiReviewPerformed: z.boolean(),
  summary: z.object({
    scenarioCount: z.number(),
    subScenarioCount: z.number(),
    errorCount: z.number(),
    warningCount: z.number(),
    infoCount: z.number(),
  }),
  durationMs: z.number(),
});

export type SpecIssue = z.infer<typeof SpecIssueSchema>;
export type SpecConstraint = z.infer<typeof SpecConstraintSchema>;
export type Stage1Result = z.infer<typeof Stage1ResultSchema>;
