import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
export const WORKSPACE_ROOT = path.resolve(__dirname, "../..");

export interface PipelineConfig {
  version: string;
  paths?: {
    defaultInputDir: string;
    defaultOutputDir: string;
    defaultRunsDir: string;
  };
  qualityGates: {
    minScenarioCoveragePct: number;
    minRequirementCoveragePct: number;
    minQualityScore: number;
    maxBlockingErrors: number;
    maxConfirmedHallucinations: number;
    duplicateSimilarityThreshold: number;
  };
  limits: {
    maxFileSizeMb: number;
    maxImageSizeMb: number;
    minImageWidthPx: number;
    minImageHeightPx: number;
    maxConcurrency: number;
    maxRepairAttempts: number;
    maxChunkChars: number;
  };
  supportedFileExtensions: string[];
  supportedImageExtensions: string[];
  bannedCaseTitles: string[];
  bannedTestDataPlaceholders: string[];
  vagueExpectedResultPatterns: string[];
  excel: {
    sheetNames: {
      testCases: string;
      traceability: string;
      validationSummary: string;
    };
    headerColor: string;
    headerFontColor: string;
    subScenarioTintA: string;
    subScenarioTintB: string;
    borderColor: string;
  };
}

export interface DesignTechniqueConfig {
  id: string;
  code: string;
  name: string;
  description: string;
  defaultPass: "functional" | "dimensions" | "ui-addons";
}

export interface CoverageDimensionConfig {
  id: string;
  name: string;
  pass: "functional" | "dimensions" | "ui-addons";
  alwaysApplicable: boolean;
  keywords: string[];
  description: string;
}

export interface CoverageDimensionsFile {
  dimensions: CoverageDimensionConfig[];
  uiAddonGroups: string[];
}

export function loadPipelineConfig(root = WORKSPACE_ROOT): PipelineConfig {
  const filePath = path.join(root, "config", "pipeline.config.json");
  return JSON.parse(fs.readFileSync(filePath, "utf-8")) as PipelineConfig;
}

export function loadDesignTechniques(root = WORKSPACE_ROOT): DesignTechniqueConfig[] {
  const filePath = path.join(root, "config", "design-techniques.json");
  return JSON.parse(fs.readFileSync(filePath, "utf-8")) as DesignTechniqueConfig[];
}

export function loadCoverageDimensions(root = WORKSPACE_ROOT): CoverageDimensionsFile {
  const filePath = path.join(root, "config", "coverage-dimensions.json");
  return JSON.parse(fs.readFileSync(filePath, "utf-8")) as CoverageDimensionsFile;
}

export function loadPromptTemplate(templateName: string, root = WORKSPACE_ROOT): string {
  const filePath = path.join(root, "templates", "prompts", templateName);
  return fs.readFileSync(filePath, "utf-8");
}
