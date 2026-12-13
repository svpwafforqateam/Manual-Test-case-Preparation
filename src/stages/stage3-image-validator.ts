import fs from "node:fs";
import path from "node:path";
import { z } from "zod";
import { BaseChatModel } from "@langchain/core/language_models/chat_models";
import { HumanMessage, SystemMessage } from "@langchain/core/messages";
import { PipelineConfig, loadPromptTemplate } from "../config/config-loader.js";
import { SpecInput } from "../schemas/spec.schema.js";
import { FileIssue, Stage3Result, UIElement, UIElementSchema, ValidatedImage } from "../schemas/assets.schema.js";
import { computeSha256, inspectImageFile } from "../validators/magic-bytes.js";

const VisionInventoryOutputSchema = z.object({
  screenTitle: z.string(),
  screenSummary: z.string(),
  elements: z.array(
    z.object({
      kind: UIElementSchema.shape.kind,
      label: z.string(),
      placeholderOrValue: z.string().optional(),
      required: z.boolean().optional(),
      state: z.string().optional(),
      notes: z.string().optional(),
    }),
  ),
});

export interface Stage3Options {
  imagesDir: string;
  spec: SpecInput | null;
  config: PipelineConfig;
  visionLlm?: BaseChatModel;
  enableVisionExtraction?: boolean;
  /** Optional pre-populated inventory loaded from Agent Mode packet results */
  agentInventoryMap?: Record<
    string,
    { screenTitle?: string; screenSummary?: string; uiElements: UIElement[] }
  >;
}

function getMimeFromFormat(format: string): string {
  if (format === "png") return "image/png";
  if (format === "webp") return "image/webp";
  return "image/jpeg";
}

export async function runStage3ImageValidation(options: Stage3Options): Promise<Stage3Result> {
  const start = Date.now();
  const images: ValidatedImage[] = [];

  const referencedSet = new Set<string>();
  if (options.spec) {
    for (const img of options.spec.referenceImages ?? []) referencedSet.add(img);
    for (const scn of options.spec.scenarios) {
      for (const img of scn.relatedImages ?? []) referencedSet.add(img);
    }
  }

  const dirExists = fs.existsSync(options.imagesDir);
  const diskImages = dirExists
    ? fs
        .readdirSync(options.imagesDir)
        .filter((name) => !name.startsWith(".") && fs.statSync(path.join(options.imagesDir, name)).isFile())
        .sort()
    : [];

  const diskSet = new Set(diskImages);
  const missingReferencedImages = Array.from(referencedSet).filter((ref) => !diskSet.has(ref));

  const maxBytes = options.config.limits.maxImageSizeMb * 1024 * 1024;
  const hashMap = new Map<string, string[]>();

  for (const filename of diskImages) {
    const absPath = path.join(options.imagesDir, filename);
    const ext = path.extname(filename).toLowerCase();
    const stat = fs.statSync(absPath);
    const issues: FileIssue[] = [];
    const referencedInSpec = referencedSet.has(filename);

    const sha256 = computeSha256(absPath);
    hashMap.set(sha256, [...(hashMap.get(sha256) ?? []), filename]);

    if (!options.config.supportedImageExtensions.includes(ext)) {
      issues.push({
        severity: "ERROR",
        code: "IMG-UNSUPPORTED-EXT",
        message: `Extension "${ext}" is not supported (${options.config.supportedImageExtensions.join(", ")}).`,
      });
    }

    if (stat.size === 0) {
      issues.push({
        severity: "ERROR",
        code: "IMG-EMPTY",
        message: `Image "${filename}" is 0 bytes.`,
      });
    } else if (stat.size > maxBytes) {
      issues.push({
        severity: "ERROR",
        code: "IMG-TOO-LARGE",
        message: `Image "${filename}" is ${(stat.size / (1024 * 1024)).toFixed(2)} MB, exceeding limit ${options.config.limits.maxImageSizeMb} MB.`,
      });
    }

    const inspection = await inspectImageFile(absPath, ext);
    if (!inspection.isValid) {
      issues.push({
        severity: "ERROR",
        code: "IMG-CORRUPT",
        message: inspection.error ?? `Image "${filename}" is corrupt or unreadable.`,
      });
    } else {
      if (inspection.error) {
        issues.push({
          severity: "WARNING",
          code: "IMG-FORMAT-MISMATCH",
          message: inspection.error,
        });
      }
      if (
        inspection.width !== null &&
        inspection.height !== null &&
        (inspection.width < options.config.limits.minImageWidthPx ||
          inspection.height < options.config.limits.minImageHeightPx)
      ) {
        issues.push({
          severity: "WARNING",
          code: "IMG-LOW-RES",
          message: `Image "${filename}" resolution (${inspection.width}x${inspection.height}px) is below recommended minimum ${options.config.limits.minImageWidthPx}x${options.config.limits.minImageHeightPx}px; text/controls may be unclear.`,
        });
      }
    }

    if (!referencedInSpec) {
      issues.push({
        severity: "INFO",
        code: "IMG-UNREFERENCED",
        message: `Screenshot "${filename}" is in inputs/images/ but not mapped to a specific scenario; it will be shared across UI passes.`,
      });
    }

    let visionInspected = false;
    let screenTitle: string | undefined;
    let screenSummary: string | undefined;
    let uiElements: UIElement[] = [];

    const hasBlockingError = issues.some((i) => i.severity === "ERROR");

    // 1. Check Agent Mode supplied inventory first
    const preSupplied = options.agentInventoryMap?.[filename];
    if (!hasBlockingError && preSupplied) {
      visionInspected = true;
      screenTitle = preSupplied.screenTitle;
      screenSummary = preSupplied.screenSummary;
      uiElements = preSupplied.uiElements;
    } else if (!hasBlockingError && options.enableVisionExtraction && options.visionLlm) {
      // 2. Live multimodal Vision inspection in API mode
      try {
        const systemPrompt = loadPromptTemplate("stage3-image-inventory.md");
        const base64 = fs.readFileSync(absPath).toString("base64");
        const mime = getMimeFromFormat(inspection.detectedFormat);
        const structured = options.visionLlm.withStructuredOutput(VisionInventoryOutputSchema);
        const rawRes = await structured.invoke([
          new SystemMessage(systemPrompt),
          new HumanMessage({
            content: [
              {
                type: "text",
                text: `Extract the grounded UI element inventory for screenshot filename "${filename}" (dimensions: ${inspection.width}x${inspection.height}px).`,
              },
              {
                type: "image_url",
                image_url: { url: `data:${mime};base64,${base64}` },
              },
            ],
          }),
        ]);
        const res = VisionInventoryOutputSchema.parse(rawRes);
        visionInspected = true;
        screenTitle = res.screenTitle;
        screenSummary = res.screenSummary;
        uiElements = res.elements.map((el, i) => {
          const elId = `el_${String(i + 1).padStart(2, "0")}`;
          return {
            elementId: elId,
            evidenceRef: `img:${filename}#${elId}`,
            ...el,
          };
        });
      } catch (err) {
        issues.push({
          severity: "WARNING",
          code: "IMG-VISION-FAILED",
          message: `Multimodal UI extraction failed for "${filename}": ${err instanceof Error ? err.message : String(err)}`,
        });
      }
    }

    const imgStatus: ValidatedImage["status"] = issues.some((i) => i.severity === "ERROR")
      ? "INVALID"
      : issues.some((i) => i.severity === "WARNING")
        ? "WARNING"
        : "VALID";

    images.push({
      filename,
      absolutePath: absPath,
      extension: ext,
      detectedFormat: inspection.detectedFormat,
      width: inspection.width,
      height: inspection.height,
      aspectRatio: inspection.aspectRatio,
      sizeBytes: stat.size,
      sha256,
      status: imgStatus,
      referencedInSpec,
      visionInspected,
      screenTitle,
      screenSummary,
      uiElements,
      issues,
    });
  }

  const duplicateHashes = Array.from(hashMap.entries())
    .filter(([, names]) => names.length > 1)
    .map(([sha256, filenames]) => ({ sha256, filenames }));

  for (const dup of duplicateHashes) {
    for (const img of images.filter((x) => dup.filenames.includes(x.filename))) {
      img.issues.push({
        severity: "WARNING",
        code: "IMG-DUPLICATE",
        message: `Duplicate screenshot detected (identical SHA-256) with: ${dup.filenames.join(", ")}`,
      });
      if (img.status === "VALID") img.status = "WARNING";
    }
  }

  const validImages = images.filter((i) => i.status === "VALID").length;
  const warningImages = images.filter((i) => i.status === "WARNING").length;
  const invalidImages = images.filter((i) => i.status === "INVALID").length;
  const visionInspectedImages = images.filter((i) => i.visionInspected).length;
  const totalUiElements = images.reduce((acc, i) => acc + i.uiElements.length, 0);

  const status: Stage3Result["status"] =
    invalidImages > 0 || missingReferencedImages.length > 0
      ? "BLOCKED"
      : warningImages > 0
        ? "PASS_WITH_WARNINGS"
        : "PASS";

  return {
    stage: "stage3_image_validation",
    status,
    imagesDir: options.imagesDir,
    images,
    missingReferencedImages,
    duplicateHashes,
    summary: {
      totalImages: images.length,
      validImages,
      warningImages,
      invalidImages,
      visionInspectedImages,
      totalUiElements,
    },
    durationMs: Date.now() - start,
  };
}
