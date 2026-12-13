import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { loadPipelineConfig } from "../src/config/config-loader.js";
import { runStage1SpecValidation } from "../src/stages/stage1-spec-validator.js";
import { runStage2FileValidation } from "../src/stages/stage2-file-validator.js";
import { runStage3ImageValidation } from "../src/stages/stage3-image-validator.js";

const EXAMPLE_ROOT = path.resolve("examples/feedback-settings");
const CONFIG = loadPipelineConfig();

describe("Stage 2 & Stage 3 — File & Image Validation", () => {
  it("validates and chunks real example files & real PNG screenshot cleanly", async () => {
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

    expect(s2.status).toBe("PASS");
    expect(s2.summary.totalFiles).toBe(2);
    expect(s2.summary.validFiles).toBe(2);
    expect(s2.summary.totalChunks).toBeGreaterThanOrEqual(2);

    const s3 = await runStage3ImageValidation({
      imagesDir: path.join(EXAMPLE_ROOT, "images"),
      spec: s1.parsedSpec,
      config: CONFIG,
    });

    expect(s3.status).toBe("PASS");
    expect(s3.summary.totalImages).toBe(1);
    expect(s3.images[0].width).toBe(1280);
    expect(s3.images[0].height).toBe(760);
    expect(s3.images[0].detectedFormat).toBe("png");
  });

  it("blocks 0-byte files, spoofed PDF magic bytes, and corrupt images; warns on low-res & duplicates", async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "qa-assets-"));
    const filesDir = path.join(tmpDir, "files");
    const imagesDir = path.join(tmpDir, "images");
    fs.mkdirSync(filesDir);
    fs.mkdirSync(imagesDir);

    // 0-byte text file + spoofed .pdf file containing plain text
    fs.writeFileSync(path.join(filesDir, "empty.txt"), "");
    fs.writeFileSync(path.join(filesDir, "fake.pdf"), "NOT A REAL PDF FILE");

    // Corrupt image + low-res valid PNG + duplicate PNG
    fs.writeFileSync(path.join(imagesDir, "corrupt.png"), Buffer.from("not png bytes"));
    const tinyPng = await sharp({
      create: { width: 100, height: 100, channels: 3, background: { r: 200, g: 200, b: 200 } },
    })
      .png()
      .toBuffer();
    fs.writeFileSync(path.join(imagesDir, "tiny_a.png"), tinyPng);
    fs.writeFileSync(path.join(imagesDir, "tiny_b.png"), tinyPng);

    const s2 = await runStage2FileValidation({ filesDir, spec: null, config: CONFIG });
    expect(s2.status).toBe("BLOCKED");
    expect(s2.summary.invalidFiles).toBe(2);
    expect(s2.files.find((f) => f.filename === "empty.txt")?.issues.some((i) => i.code === "FILE-EMPTY")).toBe(true);
    expect(s2.files.find((f) => f.filename === "fake.pdf")?.issues.some((i) => i.code === "FILE-MAGIC-MISMATCH")).toBe(true);

    const s3 = await runStage3ImageValidation({ imagesDir, spec: null, config: CONFIG });
    expect(s3.status).toBe("BLOCKED");
    expect(s3.summary.invalidImages).toBe(1);
    expect(s3.duplicateHashes.length).toBe(1);
    expect(s3.images.find((i) => i.filename === "tiny_a.png")?.issues.some((x) => x.code === "IMG-LOW-RES")).toBe(true);

    fs.rmSync(tmpDir, { recursive: true, force: true });
  });
});
