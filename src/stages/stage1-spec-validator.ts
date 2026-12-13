import fs from "node:fs";
import path from "node:path";
import YAML from "yaml";
import { z } from "zod";
import { BaseChatModel } from "@langchain/core/language_models/chat_models";
import { HumanMessage, SystemMessage } from "@langchain/core/messages";
import {
  SpecConstraint,
  SpecInput,
  SpecInputSchema,
  SpecIssue,
  Stage1Result,
} from "../schemas/spec.schema.js";
import { loadPromptTemplate } from "../config/config-loader.js";

const PLACEHOLDER_PATTERNS: RegExp[] = [
  /\[PASTE\s+SCENARIOS/i,
  /\[e\.g\.,/i,
  /^feature name here$/i,
  /^main scenario title$/i,
  /\bTBD\b/,
  /\bTODO\b/,
  /lorem ipsum/i,
];

const AISpecReviewSchema = z.object({
  issues: z.array(
    z.object({
      severity: z.enum(["ERROR", "WARNING", "INFO"]),
      field: z.string(),
      message: z.string(),
      suggestion: z.string().optional(),
    }),
  ),
});

export interface Stage1Options {
  specPath: string;
  filesDir: string;
  imagesDir: string;
  llm?: BaseChatModel;
  enableAiReview?: boolean;
}

function parseRawSpec(specPath: string): unknown {
  const ext = path.extname(specPath).toLowerCase();
  const raw = fs.readFileSync(specPath, "utf-8");

  if (ext === ".json") {
    return JSON.parse(raw);
  }
  if (ext === ".yaml" || ext === ".yml") {
    return YAML.parse(raw);
  }
  if (ext === ".md") {
    // Support YAML frontmatter inside markdown OR fenced ```yaml block
    const frontmatter = raw.match(/^---\n([\s\S]*?)\n---/);
    if (frontmatter) {
      return YAML.parse(frontmatter[1]);
    }
    const yamlBlock = raw.match(/```ya?ml\n([\s\S]*?)\n```/i);
    if (yamlBlock) {
      return YAML.parse(yamlBlock[1]);
    }
    throw new Error(
      "Markdown spec must contain YAML frontmatter (--- ... ---) or a ```yaml fenced spec block matching templates/spec.template.yaml.",
    );
  }
  throw new Error(`Unsupported spec file extension "${ext}". Use .yaml, .yml, .json, or .md.`);
}

function scanForPlaceholders(obj: unknown, currentPath: string, issues: SpecIssue[]): void {
  if (typeof obj === "string") {
    for (const pattern of PLACEHOLDER_PATTERNS) {
      if (pattern.test(obj.trim())) {
        issues.push({
          id: `SPEC-PH-${issues.length + 1}`,
          severity: "ERROR",
          field: currentPath,
          message: `Unfilled template placeholder detected in "${currentPath}": "${obj.slice(0, 80)}"`,
          suggestion: "Replace placeholder text with real feature requirements before generating test cases.",
        });
        break;
      }
    }
    return;
  }
  if (Array.isArray(obj)) {
    obj.forEach((item, idx) => scanForPlaceholders(item, `${currentPath}[${idx}]`, issues));
    return;
  }
  if (obj && typeof obj === "object") {
    for (const [k, v] of Object.entries(obj)) {
      scanForPlaceholders(v, currentPath ? `${currentPath}.${k}` : k, issues);
    }
  }
}

function extractConstraints(spec: SpecInput): SpecConstraint[] {
  const constraints: SpecConstraint[] = [];
  let counter = 1;

  const pushUnique = (
    scenarioId: string,
    kind: SpecConstraint["kind"],
    value: string,
    context: string,
  ) => {
    const normalized = value.trim();
    if (!normalized) return;
    if (constraints.some((c) => c.scenarioId === scenarioId && c.value === normalized)) return;
    constraints.push({
      id: `CON-${String(counter++).padStart(3, "0")}`,
      scenarioId,
      kind,
      value: normalized,
      context: context.slice(0, 140),
    });
  };

  for (const scn of spec.scenarios) {
    // Explicit exactValues listed by author
    for (const val of scn.exactValues ?? []) {
      pushUnique(scn.scenarioId, "rule", val, `Explicit exactValue in ${scn.scenarioId}`);
    }

    const texts = [scn.description, ...scn.acceptanceCriteria, ...(scn.businessRules ?? [])];
    for (const text of texts) {
      // Quoted exact strings (error messages, labels, status codes)
      const quoted = text.matchAll(/["']([^"']{4,120})["']/g);
      for (const m of quoted) {
        pushUnique(scn.scenarioId, "quoted_copy", m[1], text);
      }

      // Numeric limits & percentages (e.g., 255 chars, 10%, 1500, 5 MB, 30 days)
      const limits = text.matchAll(
        /\b(\d+(?:\.\d+)?\s*(?:%|chars?|characters?|digits?|MB|KB|days?|hours?|mins?|minutes?|seconds?|items?|emails?|stars?|px))\b/gi,
      );
      for (const m of limits) {
        const val = m[1];
        pushUnique(
          scn.scenarioId,
          val.includes("%") ? "percentage" : "limit",
          val,
          text,
        );
      }
    }
  }

  return constraints;
}

export async function runStage1SpecValidation(options: Stage1Options): Promise<Stage1Result> {
  const start = Date.now();
  const issues: SpecIssue[] = [];

  if (!fs.existsSync(options.specPath)) {
    issues.push({
      id: "SPEC-001",
      severity: "ERROR",
      field: "specPath",
      message: `Specification file not found at: ${options.specPath}`,
      suggestion: "Create inputs/spec.yaml from templates/spec.template.yaml or run `npm run init-example`.",
    });
    return {
      stage: "stage1_spec_validation",
      status: "BLOCKED",
      sourcePath: options.specPath,
      parsedSpec: null,
      issues,
      extractedConstraints: [],
      aiReviewPerformed: false,
      summary: { scenarioCount: 0, subScenarioCount: 0, errorCount: 1, warningCount: 0, infoCount: 0 },
      durationMs: Date.now() - start,
    };
  }

  let rawObj: unknown;
  try {
    rawObj = parseRawSpec(options.specPath);
  } catch (err) {
    issues.push({
      id: "SPEC-002",
      severity: "ERROR",
      field: "syntax",
      message: `Failed to parse specification file: ${err instanceof Error ? err.message : String(err)}`,
      suggestion: "Verify YAML/JSON indentation and syntax.",
    });
    return {
      stage: "stage1_spec_validation",
      status: "BLOCKED",
      sourcePath: options.specPath,
      parsedSpec: null,
      issues,
      extractedConstraints: [],
      aiReviewPerformed: false,
      summary: { scenarioCount: 0, subScenarioCount: 0, errorCount: 1, warningCount: 0, infoCount: 0 },
      durationMs: Date.now() - start,
    };
  }

  const parsed = SpecInputSchema.safeParse(rawObj);
  if (!parsed.success) {
    for (const err of parsed.error.issues) {
      issues.push({
        id: `SPEC-SCHEMA-${issues.length + 1}`,
        severity: "ERROR",
        field: err.path.join(".") || "root",
        message: err.message,
        suggestion: "Check templates/spec.template.yaml for required structure and fields.",
      });
    }
    return {
      stage: "stage1_spec_validation",
      status: "BLOCKED",
      sourcePath: options.specPath,
      parsedSpec: null,
      issues,
      extractedConstraints: [],
      aiReviewPerformed: false,
      summary: {
        scenarioCount: 0,
        subScenarioCount: 0,
        errorCount: issues.length,
        warningCount: 0,
        infoCount: 0,
      },
      durationMs: Date.now() - start,
    };
  }

  const spec = parsed.data;

  // 1. Scan for template placeholders
  scanForPlaceholders(spec, "", issues);

  // 2. Check unique scenarioIds and subScenarioIds
  const seenScenarioIds = new Set<string>();
  let totalSubScenarios = 0;

  for (const scn of spec.scenarios) {
    if (seenScenarioIds.has(scn.scenarioId)) {
      issues.push({
        id: `SPEC-DUP-SCN-${issues.length + 1}`,
        severity: "ERROR",
        field: `scenarios.${scn.scenarioId}`,
        message: `Duplicate scenarioId "${scn.scenarioId}" found.`,
        suggestion: "Ensure every scenario has a unique ID (e.g., SCN_01, SCN_02).",
      });
    }
    seenScenarioIds.add(scn.scenarioId);

    const seenSubIds = new Set<string>();
    for (const sub of scn.subScenarios ?? []) {
      totalSubScenarios++;
      if (seenSubIds.has(sub.subScenarioId)) {
        issues.push({
          id: `SPEC-DUP-SUB-${issues.length + 1}`,
          severity: "ERROR",
          field: `scenarios.${scn.scenarioId}.subScenarios.${sub.subScenarioId}`,
          message: `Duplicate subScenarioId "${sub.subScenarioId}" under ${scn.scenarioId}.`,
          suggestion: "Ensure subScenarioIds are unique (e.g., SCN_01.1, SCN_01.2).",
        });
      }
      seenSubIds.add(sub.subScenarioId);
    }

    if ((scn.subScenarios ?? []).length === 0) {
      issues.push({
        id: `SPEC-INFO-SUB-${issues.length + 1}`,
        severity: "INFO",
        field: `scenarios.${scn.scenarioId}.subScenarios`,
        message: `No explicit subScenarios provided for ${scn.scenarioId}; Stage 4 will synthesize structured sub-scenarios from its acceptance criteria.`,
      });
    }

    // Verify scenario-level file/image references exist
    for (const refFile of scn.relatedFiles ?? []) {
      if (!fs.existsSync(path.join(options.filesDir, refFile))) {
        issues.push({
          id: `SPEC-REF-FILE-${issues.length + 1}`,
          severity: "ERROR",
          field: `scenarios.${scn.scenarioId}.relatedFiles`,
          message: `Referenced supporting file "${refFile}" does not exist in ${options.filesDir}.`,
          suggestion: `Place "${refFile}" inside inputs/files/ or fix the filename.`,
        });
      }
    }
    for (const refImg of scn.relatedImages ?? []) {
      if (!fs.existsSync(path.join(options.imagesDir, refImg))) {
        issues.push({
          id: `SPEC-REF-IMG-${issues.length + 1}`,
          severity: "ERROR",
          field: `scenarios.${scn.scenarioId}.relatedImages`,
          message: `Referenced screenshot "${refImg}" does not exist in ${options.imagesDir}.`,
          suggestion: `Place "${refImg}" inside inputs/images/ or fix the filename.`,
        });
      }
    }
  }

  // 3. Check top-level reference files & images
  for (const refFile of spec.referenceFiles ?? []) {
    if (!fs.existsSync(path.join(options.filesDir, refFile))) {
      issues.push({
        id: `SPEC-TOP-FILE-${issues.length + 1}`,
        severity: "ERROR",
        field: "referenceFiles",
        message: `Top-level referenced file "${refFile}" does not exist in ${options.filesDir}.`,
        suggestion: `Place "${refFile}" inside inputs/files/ or update referenceFiles.`,
      });
    }
  }
  for (const refImg of spec.referenceImages ?? []) {
    if (!fs.existsSync(path.join(options.imagesDir, refImg))) {
      issues.push({
        id: `SPEC-TOP-IMG-${issues.length + 1}`,
        severity: "ERROR",
        field: "referenceImages",
        message: `Top-level referenced image "${refImg}" does not exist in ${options.imagesDir}.`,
        suggestion: `Place "${refImg}" inside inputs/images/ or update referenceImages.`,
      });
    }
  }

  // 4. Warn if plans or roles are empty
  if (spec.featurePlans.length === 0) {
    issues.push({
      id: `SPEC-WARN-PLANS`,
      severity: "WARNING",
      field: "featurePlans",
      message: "featurePlans is empty; Plan Gating & Subscription Tier coverage (DIM_07/DIM_14) will be skipped.",
      suggestion: "List applicable plans (e.g., Enterprise, Premium, Standard, Lite).",
    });
  }
  if (spec.roles.length === 0) {
    issues.push({
      id: `SPEC-WARN-ROLES`,
      severity: "WARNING",
      field: "roles",
      message: "roles is empty; RBAC coverage (DIM_07/DIM_15) will be limited.",
      suggestion: "List applicable user roles (e.g., Admin, Manager, Staff, Receptionist).",
    });
  }

  // 5. Extract exact values & constraints for downstream exact-value verification
  const extractedConstraints = extractConstraints(spec);

  // 6. Optional AI Ambiguity & Completeness Review
  let aiReviewPerformed = false;
  const deterministicErrors = issues.filter((i) => i.severity === "ERROR").length;
  if (options.enableAiReview && options.llm && deterministicErrors === 0) {
    try {
      const systemPrompt = loadPromptTemplate("stage1-spec-review.md");
      const structured = options.llm.withStructuredOutput(AISpecReviewSchema);
      const rawRes = await structured.invoke([
        new SystemMessage(systemPrompt),
        new HumanMessage(
          `Review the following specification JSON and return concrete ambiguity or missing-rule findings:\n\n${JSON.stringify(spec, null, 2)}`,
        ),
      ]);
      const aiRes = AISpecReviewSchema.parse(rawRes);
      aiReviewPerformed = true;
      for (const aiIssue of aiRes.issues) {
        issues.push({
          id: `SPEC-AI-${issues.length + 1}`,
          severity: aiIssue.severity,
          field: aiIssue.field,
          message: aiIssue.message,
          suggestion: aiIssue.suggestion,
        });
      }
    } catch (err) {
      issues.push({
        id: `SPEC-AI-WARN`,
        severity: "WARNING",
        field: "aiReview",
        message: `Optional AI spec review skipped due to error: ${err instanceof Error ? err.message : String(err)}`,
      });
    }
  }

  const errorCount = issues.filter((i) => i.severity === "ERROR").length;
  const warningCount = issues.filter((i) => i.severity === "WARNING").length;
  const infoCount = issues.filter((i) => i.severity === "INFO").length;

  const status: Stage1Result["status"] =
    errorCount > 0 ? "BLOCKED" : warningCount > 0 ? "PASS_WITH_WARNINGS" : "PASS";

  return {
    stage: "stage1_spec_validation",
    status,
    sourcePath: options.specPath,
    parsedSpec: spec,
    issues,
    extractedConstraints,
    aiReviewPerformed,
    summary: {
      scenarioCount: spec.scenarios.length,
      subScenarioCount: totalSubScenarios,
      errorCount,
      warningCount,
      infoCount,
    },
    durationMs: Date.now() - start,
  };
}
