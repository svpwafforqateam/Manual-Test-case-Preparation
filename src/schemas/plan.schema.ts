import { z } from "zod";

export const RequirementItemSchema = z.object({
  reqId: z.string(), // e.g., REQ-001
  scenarioId: z.string(),
  subScenarioId: z.string().optional(),
  sourceType: z.enum(["acceptance_criterion", "business_rule", "global_rule", "exact_value", "ui_element"]),
  sourceRef: z.string(),
  text: z.string(),
});

export const PlannedSubScenarioSchema = z.object({
  subScenarioId: z.string(),
  title: z.string(),
  details: z.string(),
  requirementIds: z.array(z.string()),
});

export const WorkPackageSchema = z.object({
  sliceId: z.string(), // e.g., SCN_01__passA_functional
  passType: z.enum(["functional", "dimensions", "ui-addons"]),
  page: z.string(),
  subPage: z.string(),
  scenarioId: z.string(),
  scenarioTitle: z.string(),
  scenarioDescription: z.string(),
  plannedSubScenarios: z.array(PlannedSubScenarioSchema),
  requirements: z.array(RequirementItemSchema),
  targetTechniques: z.array(z.string()), // e.g., ["EP", "BVA", "CRUD"]
  targetDimensions: z.array(z.string()), // e.g., ["DIM_01", "DIM_03"]
  relevantFileChunks: z.array(
    z.object({
      chunkId: z.string(),
      filename: z.string(),
      content: z.string(),
    }),
  ),
  relevantImages: z.array(
    z.object({
      filename: z.string(),
      screenTitle: z.string().optional(),
      screenSummary: z.string().optional(),
      uiElements: z.array(
        z.object({
          elementId: z.string(),
          evidenceRef: z.string(),
          kind: z.string(),
          label: z.string(),
          placeholderOrValue: z.string().optional(),
          required: z.boolean().optional(),
          state: z.string().optional(),
        }),
      ),
    }),
  ),
  targetMinCases: z.number(),
});

export const Stage4ResultSchema = z.object({
  stage: z.literal("stage4_input_splitting"),
  status: z.enum(["PASS", "PASS_WITH_WARNINGS", "BLOCKED"]),
  featureName: z.string(),
  page: z.string(),
  subPage: z.string(),
  requirements: z.array(RequirementItemSchema),
  applicableTechniques: z.array(z.string()),
  applicableDimensions: z.array(z.string()),
  workPackages: z.array(WorkPackageSchema),
  summary: z.object({
    totalScenarios: z.number(),
    totalPlannedSubScenarios: z.number(),
    totalRequirements: z.number(),
    totalWorkPackages: z.number(),
    estimatedMinTestCases: z.number(),
  }),
  durationMs: z.number(),
});

export type RequirementItem = z.infer<typeof RequirementItemSchema>;
export type PlannedSubScenario = z.infer<typeof PlannedSubScenarioSchema>;
export type WorkPackage = z.infer<typeof WorkPackageSchema>;
export type Stage4Result = z.infer<typeof Stage4ResultSchema>;
