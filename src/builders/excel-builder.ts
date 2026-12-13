import ExcelJS from "exceljs";
import { PipelineConfig } from "../config/config-loader.js";
import { Stage1Result } from "../schemas/spec.schema.js";
import { Stage6Result } from "../schemas/validation.schema.js";
import { TestCase } from "../schemas/testcase.schema.js";

export interface ExcelBuildOptions {
  outputPath: string;
  runId: string;
  mode: string;
  stage1: Stage1Result;
  stage6: Stage6Result;
  testCases: TestCase[];
  config: PipelineConfig;
}

const THIN_BORDER = (argb: string): Partial<ExcelJS.Borders> => ({
  top: { style: "thin", color: { argb } },
  left: { style: "thin", color: { argb } },
  bottom: { style: "thin", color: { argb } },
  right: { style: "thin", color: { argb } },
});

function estimateRowHeight(tc: TestCase): number {
  const lineCount = (text: string, charsPerLine: number): number => {
    if (!text) return 1;
    return text
      .split("\n")
      .reduce((acc, line) => acc + Math.max(1, Math.ceil(line.length / charsPerLine)), 0);
  };

  const maxLines = Math.max(
    lineCount(tc.caseTitle, 32),
    lineCount(tc.subCase, 26),
    lineCount(tc.description, 48),
    lineCount(tc.testData, 34),
    lineCount(tc.expectedResult, 46),
  );
  return Math.max(24, Math.min(240, maxLines * 15 + 10));
}

function mergeContiguousColumn(
  sheet: ExcelJS.Worksheet,
  startDataRow: number,
  rows: TestCase[],
  colIndex: number,
  keyFn: (tc: TestCase) => string,
): void {
  if (rows.length <= 1) return;

  let blockStart = 0;
  for (let i = 1; i <= rows.length; i++) {
    const sameBlock = i < rows.length && keyFn(rows[i]) === keyFn(rows[blockStart]);
    if (!sameBlock) {
      const blockEnd = i - 1;
      if (blockEnd > blockStart) {
        const topRow = startDataRow + blockStart;
        const bottomRow = startDataRow + blockEnd;
        // Clear repeated values below top row before merging (strict zero repetition)
        for (let r = topRow + 1; r <= bottomRow; r++) {
          sheet.getRow(r).getCell(colIndex).value = null;
        }
        sheet.mergeCells(topRow, colIndex, bottomRow, colIndex);
      }
      blockStart = i;
    }
  }
}

export async function buildStyledExcelWorkbook(options: ExcelBuildOptions): Promise<void> {
  const { outputPath, runId, mode, stage1, stage6, testCases, config } = options;
  const workbook = new ExcelJS.Workbook();
  workbook.creator = "QA Test Case Pipeline (Template v2)";
  workbook.created = new Date();

  const border = THIN_BORDER(config.excel.borderColor);
  const headerFill: ExcelJS.Fill = {
    type: "pattern",
    pattern: "solid",
    fgColor: { argb: config.excel.headerColor },
  };
  const headerFont: Partial<ExcelJS.Font> = {
    name: "Calibri",
    size: 11,
    bold: true,
    color: { argb: config.excel.headerFontColor },
  };

  // ============================================================================
  // SHEET 1: Test Cases (Exact 12-column Template v2 layout + vertical merges)
  // ============================================================================
  const tcSheet = workbook.addWorksheet(config.excel.sheetNames.testCases, {
    views: [{ state: "frozen", ySplit: 1, showGridLines: true }],
  });

  tcSheet.columns = [
    { header: "Page", key: "page", width: 16 },
    { header: "Sub Page", key: "subPage", width: 20 },
    { header: "Scenario ID", key: "scenarioId", width: 14 },
    { header: "Scenario", key: "scenario", width: 28 },
    { header: "Sub Scenario ID", key: "subScenarioId", width: 16 },
    { header: "Sub Scenario", key: "subScenario", width: 26 },
    { header: "Case ID", key: "caseId", width: 13 },
    { header: "Case", key: "caseTitle", width: 36 },
    { header: "Sub Case", key: "subCase", width: 28 },
    { header: "Description", key: "description", width: 52 },
    { header: "Test Data", key: "testData", width: 38 },
    { header: "Expected Result", key: "expectedResult", width: 50 },
  ];

  // Style Header Row
  const headerRow = tcSheet.getRow(1);
  headerRow.height = 28;
  headerRow.eachCell((cell) => {
    cell.fill = headerFill;
    cell.font = headerFont;
    cell.alignment = { vertical: "middle", horizontal: "center", wrapText: true };
    cell.border = border;
  });

  // Track alternating subtle tint per Sub Scenario block
  let lastSubKey = "";
  let useTintB = false;

  const startDataRow = 2;
  testCases.forEach((tc, idx) => {
    const subKey = `${tc.page}||${tc.subPage}||${tc.scenarioId}||${tc.subScenarioId}`;
    if (subKey !== lastSubKey) {
      if (idx > 0) useTintB = !useTintB;
      lastSubKey = subKey;
    }

    const row = tcSheet.addRow({
      page: tc.page,
      subPage: tc.subPage,
      scenarioId: tc.scenarioId,
      scenario: tc.scenario,
      subScenarioId: tc.subScenarioId,
      subScenario: tc.subScenario,
      caseId: tc.caseId,
      caseTitle: tc.caseTitle,
      subCase: tc.subCase,
      description: tc.description,
      testData: tc.testData,
      expectedResult: tc.expectedResult,
    });

    row.height = estimateRowHeight(tc);

    const rowFill: ExcelJS.Fill = {
      type: "pattern",
      pattern: "solid",
      fgColor: { argb: useTintB ? config.excel.subScenarioTintB : config.excel.subScenarioTintA },
    };

    row.eachCell({ includeEmpty: true }, (cell, colNum) => {
      cell.border = border;
      cell.fill = rowFill;
      const isIdCol = colNum === 3 || colNum === 5 || colNum === 7;
      const isMergedHierarchyCol = colNum <= 6;
      cell.font = {
        name: "Calibri",
        size: 10,
        bold: colNum === 1 || colNum === 3 || colNum === 5 || colNum === 7,
        color: { argb: "FF111827" },
      };
      cell.alignment = {
        vertical: isMergedHierarchyCol ? "middle" : "top",
        horizontal: isIdCol ? "center" : "left",
        wrapText: true,
      };
    });
  });

  // Apply strict Template v2 vertical hierarchy cell merging (Columns 1..6)
  mergeContiguousColumn(tcSheet, startDataRow, testCases, 1, (t) => t.page);
  mergeContiguousColumn(tcSheet, startDataRow, testCases, 2, (t) => `${t.page}||${t.subPage}`);
  mergeContiguousColumn(
    tcSheet,
    startDataRow,
    testCases,
    3,
    (t) => `${t.page}||${t.subPage}||${t.scenarioId}`,
  );
  mergeContiguousColumn(
    tcSheet,
    startDataRow,
    testCases,
    4,
    (t) => `${t.page}||${t.subPage}||${t.scenarioId}`,
  );
  mergeContiguousColumn(
    tcSheet,
    startDataRow,
    testCases,
    5,
    (t) => `${t.page}||${t.subPage}||${t.scenarioId}||${t.subScenarioId}`,
  );
  mergeContiguousColumn(
    tcSheet,
    startDataRow,
    testCases,
    6,
    (t) => `${t.page}||${t.subPage}||${t.scenarioId}||${t.subScenarioId}`,
  );

  // ============================================================================
  // SHEET 2: Traceability Matrix
  // ============================================================================
  const traceSheet = workbook.addWorksheet(config.excel.sheetNames.traceability, {
    views: [{ state: "frozen", ySplit: 1, showGridLines: true }],
  });

  traceSheet.columns = [
    { header: "Requirement ID", key: "reqId", width: 16 },
    { header: "Scenario ID", key: "scenarioId", width: 15 },
    { header: "Source Ref", key: "sourceRef", width: 22 },
    { header: "Requirement / Business Rule", key: "text", width: 58 },
    { header: "Covering Case IDs", key: "coveringCaseIds", width: 34 },
    { header: "Status", key: "status", width: 14 },
  ];

  const tHead = traceSheet.getRow(1);
  tHead.height = 26;
  tHead.eachCell((cell) => {
    cell.fill = headerFill;
    cell.font = headerFont;
    cell.alignment = { vertical: "middle", horizontal: "center", wrapText: true };
    cell.border = border;
  });

  for (const item of stage6.requirementTraceability) {
    const r = traceSheet.addRow({
      reqId: item.reqId,
      scenarioId: item.scenarioId,
      sourceRef: item.sourceRef,
      text: item.text,
      coveringCaseIds: item.coveringCaseIds.join(", ") || "— NONE —",
      status: item.status,
    });
    r.height = Math.max(22, Math.ceil(item.text.length / 54) * 15 + 8);
    r.eachCell({ includeEmpty: true }, (cell, colNum) => {
      cell.border = border;
      cell.font = { name: "Calibri", size: 10, bold: colNum === 1 || colNum === 6 };
      cell.alignment = {
        vertical: "middle",
        horizontal: colNum === 1 || colNum === 2 || colNum === 6 ? "center" : "left",
        wrapText: true,
      };
      if (colNum === 6) {
        cell.fill = {
          type: "pattern",
          pattern: "solid",
          fgColor: { argb: item.status === "COVERED" ? "FFDCFCE7" : "FFFEE2E2" },
        };
        cell.font = {
          name: "Calibri",
          size: 10,
          bold: true,
          color: { argb: item.status === "COVERED" ? "FF166534" : "FF991B1B" },
        };
      }
    });
  }

  // ============================================================================
  // SHEET 3: Validation Summary & Defect Log
  // ============================================================================
  const sumSheet = workbook.addWorksheet(config.excel.sheetNames.validationSummary, {
    views: [{ showGridLines: true }],
  });

  sumSheet.columns = [
    { header: "Metric / Defect ID", key: "col1", width: 28 },
    { header: "Value / Rule ID", key: "col2", width: 18 },
    { header: "Severity", key: "col3", width: 14 },
    { header: "Scenario / Case", key: "col4", width: 22 },
    { header: "Details / Message", key: "col5", width: 56 },
    { header: "Remediation", key: "col6", width: 46 },
  ];

  const sHead = sumSheet.getRow(1);
  sHead.height = 26;
  sHead.eachCell((cell) => {
    cell.fill = headerFill;
    cell.font = headerFont;
    cell.alignment = { vertical: "middle", horizontal: "center", wrapText: true };
    cell.border = border;
  });

  const kpiRows: Array<[string, string | number]> = [
    ["Feature Name", stage1.parsedSpec?.featureName ?? "Unknown"],
    ["Module / Page", `${stage1.parsedSpec?.page ?? "-"} -> ${stage1.parsedSpec?.subPage ?? "-"}`],
    ["Run ID", runId],
    ["Execution Mode", mode],
    ["Quality Gate Status", stage6.status],
    ["Overall Quality Score", `${stage6.scores.qualityScore} / 100`],
    ["Scenario Coverage %", `${stage6.scores.scenarioCoveragePct}%`],
    ["Requirement Coverage %", `${stage6.scores.requirementCoveragePct}%`],
    ["Design Technique Coverage %", `${stage6.scores.techniqueCoveragePct}%`],
    ["Coverage Dimension Coverage %", `${stage6.scores.dimensionCoveragePct}%`],
    ["Total Test Cases", stage6.counts.totalTestCases],
    ["Blocking Errors", stage6.counts.errorCount],
    ["Warnings", stage6.counts.warningCount],
    ["Hallucination Risk Flags", stage6.scores.hallucinationRiskCount],
    ["Duplicate Pairs Detected", stage6.scores.duplicateCount],
    ["Repair Attempts Executed", stage6.repairAttempt],
  ];

  for (const [label, val] of kpiRows) {
    const r = sumSheet.addRow({ col1: label, col2: String(val), col3: "", col4: "", col5: "", col6: "" });
    r.height = 20;
    r.getCell(1).font = { name: "Calibri", size: 10, bold: true };
    r.getCell(2).font = { name: "Calibri", size: 10 };
    r.eachCell({ includeEmpty: true }, (c) => {
      c.border = border;
      c.alignment = { vertical: "middle", horizontal: "left", wrapText: true };
    });
  }

  sumSheet.addRow({});
  const defHeader = sumSheet.addRow({
    col1: "Defect ID",
    col2: "Rule ID",
    col3: "Severity",
    col4: "Scenario / Case",
    col5: "Defect Description",
    col6: "Recommended Remediation",
  });
  defHeader.height = 24;
  defHeader.eachCell((cell) => {
    cell.fill = headerFill;
    cell.font = headerFont;
    cell.alignment = { vertical: "middle", horizontal: "center" };
    cell.border = border;
  });

  if (stage6.defects.length === 0) {
    const okRow = sumSheet.addRow({
      col1: "—",
      col2: "ALL_PASS",
      col3: "PASS",
      col4: "All Scenarios",
      col5: "Zero validation defects detected across deterministic and semantic layers.",
      col6: "Ready for QA execution.",
    });
    okRow.eachCell((c) => {
      c.border = border;
      c.font = { name: "Calibri", size: 10, color: { argb: "FF166534" }, bold: true };
    });
  } else {
    for (const d of stage6.defects) {
      const r = sumSheet.addRow({
        col1: d.defectId,
        col2: `${d.ruleId} (${d.layer})`,
        col3: d.severity,
        col4: [d.scenarioId, d.caseId].filter(Boolean).join(" / ") || "Global",
        col5: d.message,
        col6: d.remediation,
      });
      r.height = Math.max(22, Math.ceil(Math.max(d.message.length, d.remediation.length) / 50) * 15 + 8);
      r.eachCell({ includeEmpty: true }, (cell, colNum) => {
        cell.border = border;
        cell.font = { name: "Calibri", size: 10, bold: colNum === 3 };
        cell.alignment = { vertical: "top", horizontal: colNum === 3 ? "center" : "left", wrapText: true };
        if (colNum === 3) {
          const fillMap: Record<string, string> = {
            ERROR: "FFFEE2E2",
            WARNING: "FFFEF3C7",
            INFO: "FFE0F2FE",
          };
          const fontMap: Record<string, string> = {
            ERROR: "FF991B1B",
            WARNING: "FF92400E",
            INFO: "FF075985",
          };
          cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: fillMap[d.severity] ?? "FFFFFFFF" } };
          cell.font = { name: "Calibri", size: 10, bold: true, color: { argb: fontMap[d.severity] ?? "FF111827" } };
        }
      });
    }
  }

  await workbook.xlsx.writeFile(outputPath);
}
