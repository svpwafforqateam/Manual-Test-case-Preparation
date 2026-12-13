import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { runStage1SpecValidation } from "../src/stages/stage1-spec-validator.js";

const EXAMPLE_ROOT = path.resolve("examples/feedback-settings");

describe("Stage 1 — Input Spec Validation", () => {
  it("passes cleanly on the realistic Feedback Settings spec and extracts exact constraints", async () => {
    const res = await runStage1SpecValidation({
      specPath: path.join(EXAMPLE_ROOT, "spec.yaml"),
      filesDir: path.join(EXAMPLE_ROOT, "files"),
      imagesDir: path.join(EXAMPLE_ROOT, "images"),
    });

    expect(res.status).toBe("PASS");
    expect(res.summary.scenarioCount).toBe(2);
    expect(res.summary.subScenarioCount).toBe(4);
    expect(res.summary.errorCount).toBe(0);
    expect(res.extractedConstraints.some((c) => c.value.includes("120 characters"))).toBe(true);
    expect(
      res.extractedConstraints.some((c) => c.value === "Maximum 5 recipient email addresses allowed"),
    ).toBe(true);
  });

  it("blocks specs containing unfilled template placeholders or missing referenced files", async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "qa-stage1-"));
    const specPath = path.join(tmpDir, "spec.yaml");
    fs.mkdirSync(path.join(tmpDir, "files"));
    fs.mkdirSync(path.join(tmpDir, "images"));

    fs.writeFileSync(
      specPath,
      `applicationType: "Web App"
featureName: "Feature Name Here"
module: "Settings"
page: "Settings"
subPage: "Feedback"
featurePlans: ["Enterprise"]
roles: ["Admin"]
testingScope: ["Validate fields"]
referenceFiles: ["nonexistent_prd.pdf"]
scenarios:
  - scenarioId: "SCN_01"
    title: "Main Scenario Title"
    description: "[PASTE SCENARIOS / REQUIREMENTS HERE]"
    acceptanceCriteria: ["TBD"]
`,
      "utf-8",
    );

    const res = await runStage1SpecValidation({
      specPath,
      filesDir: path.join(tmpDir, "files"),
      imagesDir: path.join(tmpDir, "images"),
    });

    expect(res.status).toBe("BLOCKED");
    expect(res.summary.errorCount).toBeGreaterThanOrEqual(4);
    expect(res.issues.some((i) => i.id.startsWith("SPEC-PH-"))).toBe(true);
    expect(res.issues.some((i) => i.id.startsWith("SPEC-TOP-FILE-"))).toBe(true);

    fs.rmSync(tmpDir, { recursive: true, force: true });
  });
});
