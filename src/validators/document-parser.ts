import fs from "node:fs";
import path from "node:path";
import mammoth from "mammoth";
import ExcelJS from "exceljs";
import YAML from "yaml";

export interface DocumentExtraction {
  text: string;
  warnings: string[];
}

export async function extractDocumentText(filePath: string, ext: string): Promise<DocumentExtraction> {
  const lowerExt = ext.toLowerCase();
  const warnings: string[] = [];

  switch (lowerExt) {
    case ".md":
    case ".txt":
    case ".csv": {
      const text = fs.readFileSync(filePath, "utf-8");
      return { text, warnings };
    }

    case ".json": {
      const raw = fs.readFileSync(filePath, "utf-8");
      const parsed = JSON.parse(raw);
      return { text: JSON.stringify(parsed, null, 2), warnings };
    }

    case ".yaml":
    case ".yml": {
      const raw = fs.readFileSync(filePath, "utf-8");
      const parsed = YAML.parse(raw);
      return { text: YAML.stringify(parsed), warnings };
    }

    case ".docx": {
      const result = await mammoth.extractRawText({ path: filePath });
      if (result.messages.length > 0) {
        warnings.push(...result.messages.map((m) => `DOCX warning: ${m.message}`));
      }
      return { text: result.value.trim(), warnings };
    }

    case ".pdf": {
      const dataBuffer = fs.readFileSync(filePath);
      // Avoid pdf-parse v1 index.js debug self-test by importing lib/pdf-parse.js directly
      const pdfMod = await import("pdf-parse/lib/pdf-parse.js" as string).catch(
        () => import("pdf-parse"),
      );
      const pdfParse = (pdfMod.default ?? pdfMod) as (
        buf: Buffer,
      ) => Promise<{ text: string; numpages: number }>;
      const parsed = await pdfParse(dataBuffer);
      const cleaned = (parsed.text ?? "").trim();
      if (cleaned.length === 0) {
        warnings.push(
          "PDF contains 0 extractable text characters (likely a scanned image PDF). Export pages as PNGs into inputs/images/ for Stage 3 visual analysis.",
        );
      }
      return { text: cleaned, warnings };
    }

    case ".xlsx": {
      const workbook = new ExcelJS.Workbook();
      await workbook.xlsx.readFile(filePath);
      const lines: string[] = [];
      workbook.eachSheet((sheet) => {
        lines.push(`### Sheet: ${sheet.name}`);
        sheet.eachRow((row) => {
          const vals = row.values;
          if (Array.isArray(vals)) {
            const cells = vals.slice(1).map((v) => {
              if (v === null || v === undefined) return "";
              if (typeof v === "object" && "text" in v) return String((v as { text: unknown }).text);
              if (typeof v === "object" && "result" in v) return String((v as { result: unknown }).result);
              return String(v);
            });
            if (cells.some((c) => c.trim().length > 0)) {
              lines.push(cells.join(" | "));
            }
          }
        });
      });
      return { text: lines.join("\n"), warnings };
    }

    default:
      throw new Error(`Unsupported document extension "${lowerExt}" for ${path.basename(filePath)}`);
  }
}

export function chunkText(
  filename: string,
  text: string,
  maxChunkChars: number,
): Array<{ chunkId: string; filename: string; index: number; content: string }> {
  const trimmed = text.trim();
  if (!trimmed) return [];

  const paragraphs = trimmed.split(/\n{2,}/);
  const chunks: Array<{ chunkId: string; filename: string; index: number; content: string }> = [];
  let buffer = "";
  let idx = 1;

  const flush = () => {
    if (buffer.trim().length > 0) {
      chunks.push({
        chunkId: `${filename}#chunk_${String(idx).padStart(2, "0")}`,
        filename,
        index: idx,
        content: buffer.trim(),
      });
      idx++;
      buffer = "";
    }
  };

  for (const para of paragraphs) {
    if (para.length > maxChunkChars) {
      flush();
      for (let offset = 0; offset < para.length; offset += maxChunkChars) {
        chunks.push({
          chunkId: `${filename}#chunk_${String(idx).padStart(2, "0")}`,
          filename,
          index: idx,
          content: para.slice(offset, offset + maxChunkChars).trim(),
        });
        idx++;
      }
      continue;
    }

    if ((buffer + "\n\n" + para).length > maxChunkChars) {
      flush();
    }
    buffer = buffer ? `${buffer}\n\n${para}` : para;
  }
  flush();

  return chunks;
}
