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

const EXAMPLE_ROOT = path.resolve("examples/feedback-settings");
const CONFIG = loadPipelineConfig();

describe("Stage 4 — Multi-Stage Input Splitting & Coverage Blueprint", () => {
  it("splits 2 scenarios into 6 focused Pass A/B/C work packages with REQ-* traceability", async () => {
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

    expect(s4.status).toBe("PASS");
    expect(s4.summary.totalScenarios).toBe(2);
    expect(s4.summary.totalWorkPackages).toBe(6); // 2 scenarios x (Pass A + Pass B + Pass C)
    expect(s4.summary.totalRequirements).toBeGreaterThanOrEqual(12);
    expect(s4.applicableDimensions).toContain("DIM_07"); // RBAC & Subscription Tiers
    expect(s4.applicableDimensions).toContain("DIM_09"); // UI/UX
    expect(s4.applicableDimensions).toContain("DIM_14"); // Plan Gating
    expect(s4.applicableDimensions).toContain("DIM_17"); // Omnichannel Notifications
    expect(s4.workPackages.every((wp) => wp.relevantFileChunks.length >= 2)).toBe(true);
    expect(s4.workPackages.every((wp) => wp.relevantImages.length === 1)).toBe(true);
  });
});
