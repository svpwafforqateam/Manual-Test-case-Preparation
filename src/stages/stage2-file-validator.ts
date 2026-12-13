import fs from "node:fs";
import path from "node:path";
import { PipelineConfig } from "../config/config-loader.js";
import { SpecInput } from "../schemas/spec.schema.js";
import { FileIssue, Stage2Result, ValidatedFile } from "../schemas/assets.schema.js";
import { computeSha256, verifyFileMagicBytes } from "../validators/magic-bytes.js";
import { chunkText, extractDocumentText } from "../validators/document-parser.js";

export interface Stage2Options {
  filesDir: string;
  spec: SpecInput | null;
  config: PipelineConfig;
}

export async function runStage2FileValidation(options: Stage2Options): Promise<Stage2Result> {
  const start = Date.now();
  const files: ValidatedFile[] = [];

  const referencedSet = new Set<string>();
  if (options.spec) {
    for (const f of options.spec.referenceFiles ?? []) referencedSet.add(f);
    for (const scn of options.spec.scenarios) {
      for (const f of scn.relatedFiles ?? []) referencedSet.add(f);
    }
  }

  const dirExists = fs.existsSync(options.filesDir);
  const diskFiles = dirExists
    ? fs
        .readdirSync(options.filesDir)
        .filter((name) => !name.startsWith(".") && fs.statSync(path.join(options.filesDir, name)).isFile())
        .sort()
    : [];

  const diskSet = new Set(diskFiles);
  const missingReferencedFiles = Array.from(referencedSet).filter((ref) => !diskSet.has(ref));

  const maxBytes = options.config.limits.maxFileSizeMb * 1024 * 1024;
  const hashMap = new Map<string, string[]>();

  for (const filename of diskFiles) {
    const absPath = path.join(options.filesDir, filename);
    const ext = path.extname(filename).toLowerCase();
    const stat = fs.statSync(absPath);
    const issues: FileIssue[] = [];
    const referencedInSpec = referencedSet.has(filename);

    const sha256 = computeSha256(absPath);
    hashMap.set(sha256, [...(hashMap.get(sha256) ?? []), filename]);

    if (!options.config.supportedFileExtensions.includes(ext)) {
      issues.push({
        severity: "ERROR",
        code: "FILE-UNSUPPORTED-EXT",
        message: `Extension "${ext}" is not in supported list (${options.config.supportedFileExtensions.join(", ")}).`,
      });
    }

    if (stat.size === 0) {
      issues.push({
        severity: "ERROR",
        code: "FILE-EMPTY",
        message: `File "${filename}" is 0 bytes.`,
      });
    } else if (stat.size > maxBytes) {
      issues.push({
        severity: "ERROR",
        code: "FILE-TOO-LARGE",
        message: `File "${filename}" is ${(stat.size / (1024 * 1024)).toFixed(2)} MB, exceeding max ${options.config.limits.maxFileSizeMb} MB.`,
      });
    }

    const magic = verifyFileMagicBytes(absPath, ext);
    if (magic.isBinaryCorrupt || !magic.matchesExtension) {
      issues.push({
        severity: "ERROR",
        code: "FILE-MAGIC-MISMATCH",
        message: magic.reason ?? `File "${filename}" failed magic-byte integrity validation.`,
      });
    }

    let extractedText = "";
    let chunks: ValidatedFile["chunks"] = [];

    const hasBlockingError = issues.some((i) => i.severity === "ERROR");
    if (!hasBlockingError) {
      try {
        const extracted = await extractDocumentText(absPath, ext);
        extractedText = extracted.text;
        for (const w of extracted.warnings) {
          issues.push({ severity: "WARNING", code: "FILE-PARSE-WARN", message: w });
        }
        if (extractedText.trim().length === 0) {
          issues.push({
            severity: "WARNING",
            code: "FILE-NO-TEXT",
            message: `No extractable text found in "${filename}".`,
          });
        } else {
          chunks = chunkText(filename, extractedText, options.config.limits.maxChunkChars);
        }
      } catch (err) {
        issues.push({
          severity: "ERROR",
          code: "FILE-PARSE-ERROR",
          message: `Failed to parse "${filename}": ${err instanceof Error ? err.message : String(err)}`,
        });
      }
    }

    if (!referencedInSpec) {
      issues.push({
        severity: "INFO",
        code: "FILE-UNREFERENCED",
        message: `File "${filename}" is present in inputs/files/ but not explicitly referenced in spec.yaml; it will be attached as global context.`,
      });
    }

    const fileStatus: ValidatedFile["status"] = issues.some((i) => i.severity === "ERROR")
      ? "INVALID"
      : issues.some((i) => i.severity === "WARNING")
        ? "WARNING"
        : "VALID";

    files.push({
      filename,
      absolutePath: absPath,
      extension: ext,
      detectedMime: magic.detectedMime,
      sizeBytes: stat.size,
      sha256,
      status: fileStatus,
      referencedInSpec,
      extractedText,
      extractedChars: extractedText.length,
      chunks,
      issues,
    });
  }

  const duplicateHashes = Array.from(hashMap.entries())
    .filter(([, names]) => names.length > 1)
    .map(([sha256, filenames]) => ({ sha256, filenames }));

  for (const dup of duplicateHashes) {
    for (const f of files.filter((x) => dup.filenames.includes(x.filename))) {
      f.issues.push({
        severity: "WARNING",
        code: "FILE-DUPLICATE",
        message: `Duplicate file content detected (identical SHA-256) with: ${dup.filenames.join(", ")}`,
      });
      if (f.status === "VALID") f.status = "WARNING";
    }
  }

  const validFiles = files.filter((f) => f.status === "VALID").length;
  const warningFiles = files.filter((f) => f.status === "WARNING").length;
  const invalidFiles = files.filter((f) => f.status === "INVALID").length;
  const totalChunks = files.reduce((acc, f) => acc + f.chunks.length, 0);

  const status: Stage2Result["status"] =
    invalidFiles > 0 || missingReferencedFiles.length > 0
      ? "BLOCKED"
      : warningFiles > 0
        ? "PASS_WITH_WARNINGS"
        : "PASS";

  return {
    stage: "stage2_file_validation",
    status,
    filesDir: options.filesDir,
    files,
    missingReferencedFiles,
    duplicateHashes,
    summary: {
      totalFiles: files.length,
      validFiles,
      warningFiles,
      invalidFiles,
      totalChunks,
    },
    durationMs: Date.now() - start,
  };
}
