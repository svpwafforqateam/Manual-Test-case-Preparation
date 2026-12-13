import { z } from "zod";

export const FileIssueSchema = z.object({
  severity: z.enum(["ERROR", "WARNING", "INFO"]),
  code: z.string(),
  message: z.string(),
});

export const ValidatedFileSchema = z.object({
  filename: z.string(),
  absolutePath: z.string(),
  extension: z.string(),
  detectedMime: z.string(),
  sizeBytes: z.number(),
  sha256: z.string(),
  status: z.enum(["VALID", "WARNING", "INVALID"]),
  referencedInSpec: z.boolean(),
  extractedText: z.string(),
  extractedChars: z.number(),
  chunks: z.array(
    z.object({
      chunkId: z.string(),
      filename: z.string(),
      index: z.number(),
      content: z.string(),
    }),
  ),
  issues: z.array(FileIssueSchema),
});

export const Stage2ResultSchema = z.object({
  stage: z.literal("stage2_file_validation"),
  status: z.enum(["PASS", "PASS_WITH_WARNINGS", "BLOCKED"]),
  filesDir: z.string(),
  files: z.array(ValidatedFileSchema),
  missingReferencedFiles: z.array(z.string()),
  duplicateHashes: z.array(
    z.object({
      sha256: z.string(),
      filenames: z.array(z.string()),
    }),
  ),
  summary: z.object({
    totalFiles: z.number(),
    validFiles: z.number(),
    warningFiles: z.number(),
    invalidFiles: z.number(),
    totalChunks: z.number(),
  }),
  durationMs: z.number(),
});

export const UIElementSchema = z.object({
  elementId: z.string(),
  evidenceRef: z.string(), // e.g., img:screen_main.png#el_01
  kind: z.enum([
    "input",
    "textarea",
    "dropdown",
    "toggle",
    "checkbox",
    "radio",
    "button_primary",
    "button_secondary",
    "button_destructive",
    "tab",
    "modal",
    "table",
    "date_picker",
    "file_upload",
    "badge",
    "alert",
    "link",
    "heading",
    "other",
  ]),
  label: z.string(),
  placeholderOrValue: z.string().optional(),
  required: z.boolean().optional(),
  state: z.string().optional(),
  notes: z.string().optional(),
});

export const ValidatedImageSchema = z.object({
  filename: z.string(),
  absolutePath: z.string(),
  extension: z.string(),
  detectedFormat: z.string(),
  width: z.number().nullable(),
  height: z.number().nullable(),
  aspectRatio: z.number().nullable(),
  sizeBytes: z.number(),
  sha256: z.string(),
  status: z.enum(["VALID", "WARNING", "INVALID"]),
  referencedInSpec: z.boolean(),
  visionInspected: z.boolean(),
  screenTitle: z.string().optional(),
  screenSummary: z.string().optional(),
  uiElements: z.array(UIElementSchema),
  issues: z.array(FileIssueSchema),
});

export const Stage3ResultSchema = z.object({
  stage: z.literal("stage3_image_validation"),
  status: z.enum(["PASS", "PASS_WITH_WARNINGS", "BLOCKED"]),
  imagesDir: z.string(),
  images: z.array(ValidatedImageSchema),
  missingReferencedImages: z.array(z.string()),
  duplicateHashes: z.array(
    z.object({
      sha256: z.string(),
      filenames: z.array(z.string()),
    }),
  ),
  summary: z.object({
    totalImages: z.number(),
    validImages: z.number(),
    warningImages: z.number(),
    invalidImages: z.number(),
    visionInspectedImages: z.number(),
    totalUiElements: z.number(),
  }),
  durationMs: z.number(),
});

export type FileIssue = z.infer<typeof FileIssueSchema>;
export type ValidatedFile = z.infer<typeof ValidatedFileSchema>;
export type Stage2Result = z.infer<typeof Stage2ResultSchema>;
export type UIElement = z.infer<typeof UIElementSchema>;
export type ValidatedImage = z.infer<typeof ValidatedImageSchema>;
export type Stage3Result = z.infer<typeof Stage3ResultSchema>;
