import { Annotation } from "@langchain/langgraph";
import { Stage1Result } from "../schemas/spec.schema.js";
import { Stage2Result, Stage3Result } from "../schemas/assets.schema.js";
import { Stage4Result } from "../schemas/plan.schema.js";
import { Stage5Result, TestCase } from "../schemas/testcase.schema.js";
import { Stage6Result, Stage7Result } from "../schemas/validation.schema.js";

export type PipelineMode = "api" | "agent" | "existing";

export const PipelineAnnotation = Annotation.Root({
  runId: Annotation<string>(),
  runDir: Annotation<string>(),
  outputDir: Annotation<string>(),
  archiveDir: Annotation<string | undefined>(),
  mode: Annotation<PipelineMode>(),
  specPath: Annotation<string>(),
  filesDir: Annotation<string>(),
  imagesDir: Annotation<string>(),
  existingExcelPath: Annotation<string | undefined>(),

  // Stage outputs
  stage1: Annotation<Stage1Result | null>({
    reducer: (_, next) => next,
    default: () => null,
  }),
  stage2: Annotation<Stage2Result | null>({
    reducer: (_, next) => next,
    default: () => null,
  }),
  stage3: Annotation<Stage3Result | null>({
    reducer: (_, next) => next,
    default: () => null,
  }),
  stage4: Annotation<Stage4Result | null>({
    reducer: (_, next) => next,
    default: () => null,
  }),
  stage5: Annotation<Stage5Result | null>({
    reducer: (_, next) => next,
    default: () => null,
  }),
  testCases: Annotation<TestCase[]>({
    reducer: (_, next) => next,
    default: () => [],
  }),
  stage6: Annotation<Stage6Result | null>({
    reducer: (_, next) => next,
    default: () => null,
  }),
  stage7: Annotation<Stage7Result | null>({
    reducer: (_, next) => next,
    default: () => null,
  }),

  // Loop & lifecycle control
  repairAttempt: Annotation<number>({
    reducer: (_, next) => next,
    default: () => 0,
  }),
  haltedReason: Annotation<string | null>({
    reducer: (_, next) => next,
    default: () => null,
  }),
  agentPacketsGenerated: Annotation<string[]>({
    reducer: (prev, next) => [...prev, ...next],
    default: () => [],
  }),
});

export type PipelineState = typeof PipelineAnnotation.State;
