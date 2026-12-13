import fs from "node:fs";
import path from "node:path";
import { loadPromptTemplate } from "../config/config-loader.js";
import { SpecInput } from "../schemas/spec.schema.js";
import { ValidatedImage } from "../schemas/assets.schema.js";
import { WorkPackage } from "../schemas/plan.schema.js";
import { GeneratedSliceOutput, GeneratedSliceOutputSchema, TestCase } from "../schemas/testcase.schema.js";
import { ValidationDefect } from "../schemas/validation.schema.js";

export function ensureDir(dirPath: string): void {
  fs.mkdirSync(dirPath, { recursive: true });
}

export function getAgentPacketsDir(runDir: string): string {
  const dir = path.join(runDir, "agent_packets");
  ensureDir(dir);
  return dir;
}

export function getSliceOutputPath(runDir: string, sliceId: string): string {
  const dir = path.join(runDir, "05_generated_cases");
  ensureDir(dir);
  return path.join(dir, `${sliceId}.json`);
}

export function writeStage3VisionPacket(runDir: string, image: ValidatedImage): string {
  const dir = getAgentPacketsDir(runDir);
  const packetPath = path.join(dir, `stage3_vision_${image.filename}.md`);
  const targetJsonPath = path.join(dir, `stage3_vision_${image.filename}.result.json`);
  const prompt = loadPromptTemplate("stage3-image-inventory.md");

  const content = `${prompt}

---

## Agent Execution Instructions
1. Inspect the screenshot image at: \`${image.absolutePath}\`
2. Extract ONLY visibly rendered UI elements (zero hallucination).
3. Save the resulting JSON to: \`${targetJsonPath}\`

## Required JSON Output Schema
\`\`\`json
{
  "filename": "${image.filename}",
  "screenTitle": "Exact visible heading/title",
  "screenSummary": "1-2 sentence factual summary of the rendered screen",
  "uiElements": [
    {
      "elementId": "el_01",
      "evidenceRef": "img:${image.filename}#el_01",
      "kind": "toggle | input | dropdown | button_primary | button_secondary | button_destructive | ...",
      "label": "Exact visible label",
      "placeholderOrValue": "Visible placeholder or state",
      "required": false,
      "state": "enabled"
    }
  ]
}
\`\`\`
`;

  fs.writeFileSync(packetPath, content, "utf-8");
  return packetPath;
}

export function writeStage5SlicePacket(
  runDir: string,
  spec: SpecInput,
  wp: WorkPackage,
): { packetPath: string; targetJsonPath: string } {
  const dir = getAgentPacketsDir(runDir);
  const packetPath = path.join(dir, `stage5_${wp.sliceId}.md`);
  const targetJsonPath = getSliceOutputPath(runDir, wp.sliceId);

  const templateName =
    wp.passType === "functional"
      ? "stage5a-functional.md"
      : wp.passType === "dimensions"
        ? "stage5b-dimensions.md"
        : "stage5c-ui-addons.md";

  const prompt = loadPromptTemplate(templateName);

  const content = `${prompt}

---

## Grounded Slice Context (\`${wp.sliceId}\`)

- **Application Type**: ${spec.applicationType}
- **Feature**: ${spec.featureName} (${spec.module})
- **Page ➔ Sub Page**: ${wp.page} ➔ ${wp.subPage}
- **Scenario**: \`${wp.scenarioId}\` — ${wp.scenarioTitle}
- **Plans**: ${spec.featurePlans.join(", ") || "Not specified"}
- **Roles**: ${spec.roles.join(", ") || "Not specified"}
- **Target Design Techniques**: ${wp.targetTechniques.join(", ")}
- **Target Coverage Dimensions**: ${wp.targetDimensions.join(", ")}
- **Target Minimum Test Cases**: ${wp.targetMinCases}

### Scenario Description
${wp.scenarioDescription}

### Global Business Rules
${(spec.globalBusinessRules ?? []).map((r) => `- ${r}`).join("\n") || "- None"}

### Planned Sub Scenarios
${JSON.stringify(wp.plannedSubScenarios, null, 2)}

### Atomic Requirements (Must Cite \`reqId\` in \`sourceRefs\`)
${JSON.stringify(wp.requirements, null, 2)}

### Supporting File Excerpts
${wp.relevantFileChunks.length > 0 ? JSON.stringify(wp.relevantFileChunks, null, 2) : "None"}

### Grounded UI Screenshot Inventory (Must Cite \`evidenceRef\` in \`sourceRefs\`)
${wp.relevantImages.length > 0 ? JSON.stringify(wp.relevantImages, null, 2) : "None"}

---

## Agent Output Instructions
Write valid JSON matching the schema below to:
\`${targetJsonPath}\`

\`\`\`json
{
  "sliceId": "${wp.sliceId}",
  "scenarioId": "${wp.scenarioId}",
  "passType": "${wp.passType}",
  "testCases": [
    {
      "page": "${wp.page}",
      "subPage": "${wp.subPage}",
      "scenarioId": "${wp.scenarioId}",
      "scenario": "${wp.scenarioTitle}",
      "subScenarioId": "${wp.plannedSubScenarios[0]?.subScenarioId ?? `${wp.scenarioId}.1`}",
      "subScenario": "${wp.plannedSubScenarios[0]?.title ?? wp.scenarioTitle}",
      "caseId": "TEMP_001",
      "caseTitle": "Verify ...",
      "subCase": "Specific variant condition",
      "description": "1. Navigate to...\\n2. Enter...\\n3. Click Save.",
      "testData": "Concrete realistic values grounded in spec",
      "expectedResult": "Exact observable result, toast, state or calculation",
      "sourceRefs": ["REQ-001"],
      "designTechnique": "${wp.targetTechniques[0] ?? "UC"}",
      "coverageDimension": "${wp.targetDimensions[0] ?? "DIM_01"}",
      "passType": "${wp.passType}",
      "sliceId": "${wp.sliceId}"
    }
  ]
}
\`\`\`
`;

  fs.writeFileSync(packetPath, content, "utf-8");
  return { packetPath, targetJsonPath };
}

export function readCompletedSliceIfExists(runDir: string, sliceId: string): GeneratedSliceOutput | null {
  const filePath = getSliceOutputPath(runDir, sliceId);
  if (!fs.existsSync(filePath)) return null;
  const raw = JSON.parse(fs.readFileSync(filePath, "utf-8"));
  return GeneratedSliceOutputSchema.parse(raw);
}

export function writeStage6RepairPacket(
  runDir: string,
  wp: WorkPackage,
  existingCases: TestCase[],
  defects: ValidationDefect[],
): string {
  const dir = getAgentPacketsDir(runDir);
  const packetPath = path.join(dir, `stage6_repair_${wp.sliceId}.md`);
  const targetJsonPath = getSliceOutputPath(runDir, wp.sliceId);
  const prompt = loadPromptTemplate("stage6-repair.md");

  const content = `${prompt}

---

## Failing Slice: \`${wp.sliceId}\` (${wp.scenarioId} — ${wp.scenarioTitle})

### Validation Defects To Fix
${JSON.stringify(defects, null, 2)}

### Requirements Blueprint
${JSON.stringify(wp.requirements, null, 2)}

### Grounded UI Inventory
${JSON.stringify(wp.relevantImages, null, 2)}

### Current Test Cases In This Slice
${JSON.stringify(existingCases, null, 2)}

---

## Agent Output Instructions
Write the repaired \`GeneratedSliceOutput\` JSON directly to:
\`${targetJsonPath}\`
Then resume the pipeline with:
\`npm run pipeline -- resume --run-id ${path.basename(runDir)} --from stage6\`
`;

  fs.writeFileSync(packetPath, content, "utf-8");
  return packetPath;
}
