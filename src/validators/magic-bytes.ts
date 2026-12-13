import crypto from "node:crypto";
import fs from "node:fs";
import sharp from "sharp";

export interface MagicCheckResult {
  detectedMime: string;
  detectedFormat: string;
  matchesExtension: boolean;
  isBinaryCorrupt: boolean;
  reason?: string;
}

export interface ImageInspectionResult {
  detectedFormat: string;
  width: number | null;
  height: number | null;
  aspectRatio: number | null;
  isValid: boolean;
  error?: string;
}

export function computeSha256(filePath: string): string {
  const hash = crypto.createHash("sha256");
  hash.update(fs.readFileSync(filePath));
  return hash.digest("hex");
}

function hasZipSignature(buf: Buffer): boolean {
  return buf.length >= 4 && buf[0] === 0x50 && buf[1] === 0x4b && (buf[2] === 0x03 || buf[2] === 0x05 || buf[2] === 0x07);
}

function hasPdfSignature(buf: Buffer): boolean {
  return buf.length >= 5 && buf.subarray(0, 5).toString("ascii") === "%PDF-";
}

function hasPngSignature(buf: Buffer): boolean {
  const sig = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  return buf.length >= 8 && sig.every((b, idx) => buf[idx] === b);
}

function hasJpegSignature(buf: Buffer): boolean {
  return buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
}

function hasWebpSignature(buf: Buffer): boolean {
  return (
    buf.length >= 12 &&
    buf.subarray(0, 4).toString("ascii") === "RIFF" &&
    buf.subarray(8, 12).toString("ascii") === "WEBP"
  );
}

function looksLikeText(buf: Buffer): boolean {
  const sample = buf.subarray(0, Math.min(buf.length, 4096));
  let nullBytes = 0;
  for (let i = 0; i < sample.length; i++) {
    if (sample[i] === 0x00) nullBytes++;
  }
  return nullBytes === 0;
}

export function verifyFileMagicBytes(filePath: string, ext: string): MagicCheckResult {
  const lowerExt = ext.toLowerCase();
  const buf = fs.readFileSync(filePath);

  if (buf.length === 0) {
    return {
      detectedMime: "application/x-empty",
      detectedFormat: "empty",
      matchesExtension: false,
      isBinaryCorrupt: true,
      reason: "File is 0 bytes (empty).",
    };
  }

  if (lowerExt === ".pdf") {
    const ok = hasPdfSignature(buf);
    return {
      detectedMime: ok ? "application/pdf" : "application/octet-stream",
      detectedFormat: ok ? "pdf" : "unknown",
      matchesExtension: ok,
      isBinaryCorrupt: !ok,
      reason: ok ? undefined : "File extension is .pdf but header does not start with %PDF-.",
    };
  }

  if (lowerExt === ".docx" || lowerExt === ".xlsx") {
    const ok = hasZipSignature(buf);
    const mime =
      lowerExt === ".docx"
        ? "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
        : "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
    return {
      detectedMime: ok ? mime : "application/octet-stream",
      detectedFormat: ok ? lowerExt.slice(1) : "unknown",
      matchesExtension: ok,
      isBinaryCorrupt: !ok,
      reason: ok ? undefined : `File extension is ${lowerExt} but ZIP/OOXML magic bytes (PK) are missing.`,
    };
  }

  if ([".md", ".txt", ".json", ".yaml", ".yml", ".csv"].includes(lowerExt)) {
    const ok = looksLikeText(buf);
    const mimeMap: Record<string, string> = {
      ".md": "text/markdown",
      ".txt": "text/plain",
      ".json": "application/json",
      ".yaml": "application/yaml",
      ".yml": "application/yaml",
      ".csv": "text/csv",
    };
    return {
      detectedMime: ok ? mimeMap[lowerExt] : "application/octet-stream",
      detectedFormat: ok ? lowerExt.slice(1) : "binary",
      matchesExtension: ok,
      isBinaryCorrupt: !ok,
      reason: ok ? undefined : `File extension is ${lowerExt} but file contains binary/null bytes.`,
    };
  }

  return {
    detectedMime: "application/octet-stream",
    detectedFormat: "unsupported",
    matchesExtension: false,
    isBinaryCorrupt: false,
    reason: `Unsupported file extension "${lowerExt}".`,
  };
}

export async function inspectImageFile(filePath: string, ext: string): Promise<ImageInspectionResult> {
  const lowerExt = ext.toLowerCase();
  const buf = fs.readFileSync(filePath);

  if (buf.length === 0) {
    return {
      detectedFormat: "empty",
      width: null,
      height: null,
      aspectRatio: null,
      isValid: false,
      error: "Image file is 0 bytes.",
    };
  }

  let magicFormat = "unknown";
  if (hasPngSignature(buf)) magicFormat = "png";
  else if (hasJpegSignature(buf)) magicFormat = "jpeg";
  else if (hasWebpSignature(buf)) magicFormat = "webp";

  const expectedFormats: Record<string, string> = {
    ".png": "png",
    ".jpg": "jpeg",
    ".jpeg": "jpeg",
    ".webp": "webp",
  };

  if (magicFormat === "unknown") {
    return {
      detectedFormat: "unknown",
      width: null,
      height: null,
      aspectRatio: null,
      isValid: false,
      error: `File does not contain valid PNG/JPEG/WEBP magic bytes (extension: ${lowerExt}).`,
    };
  }

  try {
    const meta = await sharp(buf).metadata();
    // Force full decode verification by checking stats
    await sharp(buf).stats();
    const width = meta.width ?? null;
    const height = meta.height ?? null;
    const aspectRatio = width && height ? Number((width / height).toFixed(2)) : null;

    const extExpected = expectedFormats[lowerExt];
    const formatMismatch = extExpected && magicFormat !== extExpected;

    return {
      detectedFormat: meta.format ?? magicFormat,
      width,
      height,
      aspectRatio,
      isValid: Boolean(width && height),
      error: formatMismatch
        ? `Extension ${lowerExt} does not match actual image format "${magicFormat}".`
        : undefined,
    };
  } catch (err) {
    // Fallback for PNG IHDR if sharp decode failed on a corrupt file
    return {
      detectedFormat: magicFormat,
      width: null,
      height: null,
      aspectRatio: null,
      isValid: false,
      error: `Corrupt or unreadable image: ${err instanceof Error ? err.message : String(err)}`,
    };
  }
}
