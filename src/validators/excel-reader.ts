import ExcelJS from "exceljs";
import { TestCase } from "../schemas/testcase.schema.js";

export const MANDATORY_EXCEL_HEADERS = [
  "Page",
  "Sub Page",
  "Scenario ID",
  "Scenario",
  "Sub Scenario ID",
  "Sub Scenario",
  "Case ID",
  "Case",
  "Sub Case",
  "Description",
  "Test Data",
  "Expected Result",
] as const;

export interface ExcelReadResult {
  sheetName: string;
  headers: string[];
  missingHeaders: string[];
  testCases: TestCase[];
  rawRowCount: number;
}

function cellToString(cell: ExcelJS.Cell): string {
  // Resolve merged cells back to their master cell value cleanly
  const effectiveCell = cell.isMerged && cell.master ? cell.master : cell;
  const val = effectiveCell.value;
  if (val === null || val === undefined) return "";
  if (typeof val === "string") return val.trim();
  if (typeof val === "number" || typeof val === "boolean") return String(val).trim();
  if (val instanceof Date) return val.toISOString();
  if (typeof val === "object") {
    if ("richText" in val && Array.isArray(val.richText)) {
      return val.richText.map((r) => r.text).join("").trim();
    }
    if ("text" in val) return String((val as { text: unknown }).text).trim();
    if ("result" in val) return String((val as { result: unknown }).result ?? "").trim();
  }
  return String(val).trim();
}

function normalizeHeader(h: string): string {
  return h.toLowerCase().replace(/[^a-z0-9]/g, "");
}

/**
 * Reads an existing .xlsx test case sheet, resolves vertically merged parent hierarchy cells
 * (Page, Sub Page, Scenario ID, Scenario, Sub Scenario ID, Sub Scenario), and maps each row
 * into our normalized TestCase[] format for Stage 6 verification.
 */
export async function readExistingTestCasesExcel(
  excelPath: string,
  preferredSheetName?: string,
): Promise<ExcelReadResult> {
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.readFile(excelPath);

  const sheet =
    (preferredSheetName ? workbook.getWorksheet(preferredSheetName) : undefined) ??
    workbook.getWorksheet("Test Cases") ??
    workbook.worksheets[0];

  if (!sheet) {
    throw new Error(`No worksheet found in Excel file: ${excelPath}`);
  }

  // Locate header row (first non-empty row, normally row 1)
  let headerRowIdx = 1;
  const headers: string[] = [];
  for (let r = 1; r <= Math.min(10, sheet.rowCount); r++) {
    const row = sheet.getRow(r);
    const vals: string[] = [];
    row.eachCell({ includeEmpty: true }, (cell, colNumber) => {
      vals[colNumber - 1] = cellToString(cell);
    });
    const nonEmpty = vals.filter(Boolean);
    if (nonEmpty.length >= 6) {
      headerRowIdx = r;
      vals.forEach((v, idx) => {
        headers[idx] = v ?? "";
      });
      break;
    }
  }

  const colMap = new Map<string, number>();
  headers.forEach((h, idx) => {
    if (h) colMap.set(normalizeHeader(h), idx + 1);
  });

  const missingHeaders: string[] = [];
  for (const required of MANDATORY_EXCEL_HEADERS) {
    if (!colMap.has(normalizeHeader(required))) {
      missingHeaders.push(required);
    }
  }

  const getCol = (row: ExcelJS.Row, header: string): string => {
    const colIdx = colMap.get(normalizeHeader(header));
    if (!colIdx) return "";
    return cellToString(row.getCell(colIdx));
  };

  // Track carry-forward values in case user left unmerged blank cells below hierarchy headers
  let lastPage = "";
  let lastSubPage = "";
  let lastScenarioId = "";
  let lastScenario = "";
  let lastSubScenarioId = "";
  let lastSubScenario = "";

  const testCases: TestCase[] = [];
  let rawRowCount = 0;

  for (let r = headerRowIdx + 1; r <= sheet.rowCount; r++) {
    const row = sheet.getRow(r);
    const caseId = getCol(row, "Case ID");
    const caseTitle = getCol(row, "Case");
    const description = getCol(row, "Description");
    const expectedResult = getCol(row, "Expected Result");

    // Skip fully blank rows
    if (!caseId && !caseTitle && !description && !expectedResult) {
      continue;
    }
    rawRowCount++;

    const page = getCol(row, "Page") || lastPage;
    const subPage = getCol(row, "Sub Page") || lastSubPage;
    const scenarioId = getCol(row, "Scenario ID") || lastScenarioId;
    const scenario = getCol(row, "Scenario") || lastScenario;
    const subScenarioId = getCol(row, "Sub Scenario ID") || lastSubScenarioId;
    const subScenario = getCol(row, "Sub Scenario") || lastSubScenario;

    if (page) lastPage = page;
    if (subPage) lastSubPage = subPage;
    if (scenarioId) lastScenarioId = scenarioId;
    if (scenario) lastScenario = scenario;
    if (subScenarioId) lastSubScenarioId = subScenarioId;
    if (subScenario) lastSubScenario = subScenario;

    testCases.push({
      page,
      subPage,
      scenarioId,
      scenario,
      subScenarioId,
      subScenario,
      caseId: caseId || `ROW_${r}`,
      caseTitle,
      subCase: getCol(row, "Sub Case"),
      description,
      testData: getCol(row, "Test Data"),
      expectedResult,
      sourceRefs: [],
      designTechnique: "UNKNOWN",
      coverageDimension: "UNKNOWN",
      passType: "existing",
    });
  }

  return {
    sheetName: sheet.name,
    headers: headers.filter(Boolean),
    missingHeaders,
    testCases,
    rawRowCount,
  };
}
