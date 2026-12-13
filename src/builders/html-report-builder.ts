import fs from "node:fs";
import path from "node:path";
import { CoverageDimensionConfig, DesignTechniqueConfig } from "../config/config-loader.js";
import { Stage1Result } from "../schemas/spec.schema.js";
import { Stage2Result, Stage3Result } from "../schemas/assets.schema.js";
import { Stage4Result } from "../schemas/plan.schema.js";
import { Stage5Result } from "../schemas/testcase.schema.js";
import { Stage6Result } from "../schemas/validation.schema.js";

export interface HtmlReportOptions {
  outputPath: string;
  runId: string;
  mode: string;
  excelFilename: string;
  stage1: Stage1Result;
  stage2: Stage2Result;
  stage3: Stage3Result;
  stage4: Stage4Result;
  stage5: Stage5Result;
  stage6: Stage6Result;
  techniques: DesignTechniqueConfig[];
  dimensions: CoverageDimensionConfig[];
}

function esc(str: string): string {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function statusBadgeClass(status: string): string {
  if (status === "PASS" || status === "VALID" || status === "COVERED") return "badge-pass";
  if (status === "PASS_WITH_WARNINGS" || status === "WARNING" || status === "PARTIAL") return "badge-warn";
  return "badge-fail";
}

export function buildHtmlValidationReport(options: HtmlReportOptions): void {
  const {
    outputPath,
    runId,
    mode,
    excelFilename,
    stage1,
    stage2,
    stage3,
    stage4,
    stage5,
    stage6,
    techniques,
    dimensions,
  } = options;

  const featureName = stage1.parsedSpec?.featureName ?? "Unknown Feature";
  const pagePath = `${stage1.parsedSpec?.page ?? "-"} ➔ ${stage1.parsedSpec?.subPage ?? "-"}`;

  const stagesTimeline = [
    {
      num: 1,
      name: "Input Spec Validation",
      status: stage1.status,
      ms: stage1.durationMs,
      detail: `${stage1.summary.scenarioCount} scenarios, ${stage1.extractedConstraints.length} exact constraints, ${stage1.summary.errorCount} errors`,
    },
    {
      num: 2,
      name: "Input File Validation",
      status: stage2.status,
      ms: stage2.durationMs,
      detail: `${stage2.summary.totalFiles} files (${stage2.summary.validFiles} valid, ${stage2.summary.totalChunks} chunks)`,
    },
    {
      num: 3,
      name: "Image & UI Inventory",
      status: stage3.status,
      ms: stage3.durationMs,
      detail: `${stage3.summary.totalImages} images (${stage3.summary.totalUiElements} grounded UI elements)`,
    },
    {
      num: 4,
      name: "Multi-Stage Input Splitting",
      status: stage4.status,
      ms: stage4.durationMs,
      detail: `${stage4.summary.totalWorkPackages} slices, ${stage4.summary.totalRequirements} atomic REQ-* items`,
    },
    {
      num: 5,
      name: "Multi-Stage Generation",
      status: stage5.status,
      ms: stage5.durationMs,
      detail: `${stage5.testCases.length} test cases (${stage5.slicesCompleted}/${stage5.slicesTotal} slices)`,
    },
    {
      num: 6,
      name: "Verification & Validation",
      status: stage6.status,
      ms: stage6.durationMs,
      detail: `Score ${stage6.scores.qualityScore}/100 | ${stage6.counts.errorCount} errors, ${stage6.counts.warningCount} warnings`,
    },
    {
      num: 7,
      name: "Excel & Report Delivery",
      status: "PASS",
      ms: 0,
      detail: `Compiled ${excelFilename} (3 worksheets, merged hierarchy)`,
    },
  ];

  const techRows = techniques
    .map((t) => {
      const applicable = stage4.applicableTechniques.includes(t.code);
      const count = stage6.techniqueCounts[t.code] ?? 0;
      const cls = !applicable ? "pill-muted" : count > 0 ? "badge-pass" : "badge-warn";
      const label = !applicable ? "N/A" : count > 0 ? `${count} cases` : "0 cases";
      return `<tr>
        <td><code>${esc(t.code)}</code></td>
        <td><strong>${esc(t.name)}</strong><div class="sub">${esc(t.description)}</div></td>
        <td><span class="badge ${cls}">${label}</span></td>
      </tr>`;
    })
    .join("\n");

  const dimRows = dimensions
    .map((d) => {
      const applicable = stage4.applicableDimensions.includes(d.id);
      const count = stage6.dimensionCounts[d.id] ?? 0;
      const cls = !applicable ? "pill-muted" : count > 0 ? "badge-pass" : "badge-warn";
      const label = !applicable ? "Not Triggered" : count > 0 ? `${count} cases` : "0 cases";
      return `<tr>
        <td><code>${esc(d.id)}</code></td>
        <td><strong>${esc(d.name)}</strong><div class="sub">${esc(d.description)}</div></td>
        <td><span class="badge ${cls}">${label}</span></td>
      </tr>`;
    })
    .join("\n");

  const scenarioRows = stage6.scenarioCoverage
    .map(
      (s) => `<tr>
      <td><code>${esc(s.scenarioId)}</code></td>
      <td><strong>${esc(s.title)}</strong></td>
      <td>${s.subScenarioCount}</td>
      <td><strong>${s.caseCount}</strong></td>
      <td>${s.coveredRequirementIds.length} / ${s.coveredRequirementIds.length + s.uncoveredRequirementIds.length}</td>
      <td>${s.techniquesCovered.map((x) => `<code>${esc(x)}</code>`).join(" ") || "—"}</td>
      <td><span class="badge ${statusBadgeClass(s.status)}">${esc(s.status)}</span></td>
    </tr>`,
    )
    .join("\n");

  const traceRows = stage6.requirementTraceability
    .map(
      (r) => `<tr data-trace-status="${esc(r.status)}">
      <td><code>${esc(r.reqId)}</code></td>
      <td><code>${esc(r.scenarioId)}</code></td>
      <td>${esc(r.text)}</td>
      <td>${r.coveringCaseIds.map((c) => `<code>${esc(c)}</code>`).join(" ") || '<span class="text-danger">NONE</span>'}</td>
      <td><span class="badge ${statusBadgeClass(r.status)}">${esc(r.status)}</span></td>
    </tr>`,
    )
    .join("\n");

  const assetFileRows =
    stage2.files.length === 0
      ? `<tr><td colspan="5" class="muted">No supporting files in inputs/files/</td></tr>`
      : stage2.files
          .map(
            (f) => `<tr>
          <td><strong>${esc(f.filename)}</strong></td>
          <td><code>${esc(f.detectedMime)}</code></td>
          <td>${(f.sizeBytes / 1024).toFixed(1)} KB</td>
          <td>${f.chunks.length} chunks (${f.extractedChars.toLocaleString()} chars)</td>
          <td><span class="badge ${statusBadgeClass(f.status)}">${esc(f.status)}</span></td>
        </tr>`,
          )
          .join("\n");

  const assetImgRows =
    stage3.images.length === 0
      ? `<tr><td colspan="5" class="muted">No UI screenshots in inputs/images/</td></tr>`
      : stage3.images
          .map(
            (img) => `<tr>
          <td><strong>${esc(img.filename)}</strong>${img.screenTitle ? `<div class="sub">${esc(img.screenTitle)}</div>` : ""}</td>
          <td>${img.width && img.height ? `${img.width} × ${img.height}px` : "—"}</td>
          <td>${img.uiElements.length} elements</td>
          <td>${img.uiElements.slice(0, 5).map((e) => `<code>${esc(e.label)}</code>`).join(" ") || "—"}</td>
          <td><span class="badge ${statusBadgeClass(img.status)}">${esc(img.status)}</span></td>
        </tr>`,
          )
          .join("\n");

  const defectRows =
    stage6.defects.length === 0
      ? `<tr><td colspan="6" class="empty-ok">✅ Zero validation defects detected across deterministic and semantic verification gates.</td></tr>`
      : stage6.defects
          .map(
            (d) => `<tr class="defect-row" data-sev="${esc(d.severity)}" data-layer="${esc(d.layer)}" data-search="${esc(`${d.defectId} ${d.ruleId} ${d.scenarioId ?? ""} ${d.caseId ?? ""} ${d.message} ${d.remediation}`.toLowerCase())}">
          <td><code>${esc(d.defectId)}</code></td>
          <td><code>${esc(d.ruleId)}</code><div class="sub">${esc(d.layer)} · ${esc(d.category)}</div></td>
          <td><span class="badge ${d.severity === "ERROR" ? "badge-fail" : d.severity === "WARNING" ? "badge-warn" : "pill-info"}">${esc(d.severity)}</span></td>
          <td>${esc([d.scenarioId, d.caseId].filter(Boolean).join(" / ") || "Global")}</td>
          <td>${esc(d.message)}${d.evidence ? `<div class="evidence">${esc(d.evidence)}</div>` : ""}</td>
          <td>${esc(d.remediation)}</td>
        </tr>`,
          )
          .join("\n");

  const html = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0" />
<title>QA Verification & Coverage Report — ${esc(featureName)}</title>
<style>
  :root {
    --bg: #f8fafc;
    --surface: #ffffff;
    --border: #e2e8f0;
    --ink: #0f172a;
    --muted: #64748b;
    --navy: #1e3a5f;
    --pass-bg: #dcfce7; --pass-ink: #166534;
    --warn-bg: #fef3c7; --warn-ink: #92400e;
    --fail-bg: #fee2e2; --fail-ink: #991b1b;
    --info-bg: #e0f2fe; --info-ink: #075985;
  }
  * { box-sizing: border-box; }
  body {
    margin: 0; padding: 28px;
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Inter, sans-serif;
    background: var(--bg); color: var(--ink); line-height: 1.5;
  }
  .container { max-width: 1360px; margin: 0 auto; }
  .header {
    background: var(--navy); color: #fff; padding: 24px 28px; border-radius: 12px;
    display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 16px;
  }
  .header h1 { margin: 0 0 6px; font-size: 22px; }
  .header-meta { font-size: 13px; color: #cbd5e1; display: flex; flex-wrap: wrap; gap: 16px; }
  .gate-pill {
    padding: 8px 18px; border-radius: 999px; font-weight: 700; font-size: 14px; letter-spacing: 0.4px;
  }
  .kpi-grid {
    display: grid; grid-template-columns: repeat(auto-fit, minmax(195px, 1fr));
    gap: 16px; margin: 20px 0 24px;
  }
  .kpi {
    background: var(--surface); border: 1px solid var(--border); border-radius: 10px; padding: 18px;
  }
  .kpi-label { font-size: 12px; text-transform: uppercase; letter-spacing: 0.5px; color: var(--muted); }
  .kpi-val { font-size: 28px; font-weight: 700; margin: 6px 0 4px; }
  .kpi-sub { font-size: 12px; color: var(--muted); }
  .card {
    background: var(--surface); border: 1px solid var(--border); border-radius: 10px;
    padding: 20px 22px; margin-bottom: 20px;
  }
  .card h2 { margin: 0 0 14px; font-size: 17px; color: var(--navy); display: flex; align-items: center; justify-content: space-between; gap: 12px; }
  .timeline {
    display: grid; grid-template-columns: repeat(auto-fit, minmax(170px, 1fr)); gap: 12px;
  }
  .stage-box {
    border: 1px solid var(--border); border-radius: 8px; padding: 12px; background: #fbfdff;
  }
  .stage-top { display: flex; justify-content: space-between; align-items: center; margin-bottom: 6px; }
  .stage-num { font-size: 11px; font-weight: 700; color: var(--muted); text-transform: uppercase; }
  .stage-name { font-weight: 600; font-size: 13px; margin-bottom: 4px; }
  .stage-detail { font-size: 12px; color: var(--muted); }
  table { width: 100%; border-collapse: collapse; font-size: 13px; }
  th, td { text-align: left; padding: 10px 12px; border-bottom: 1px solid var(--border); vertical-align: top; }
  th { background: #f1f5f9; font-weight: 600; color: #334155; font-size: 12px; text-transform: uppercase; letter-spacing: 0.3px; }
  code {
    background: #f1f5f9; padding: 2px 6px; border-radius: 4px;
    font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 12px;
  }
  .sub { font-size: 12px; color: var(--muted); margin-top: 2px; }
  .evidence { font-size: 12px; color: #475569; background: #f8fafc; border-left: 3px solid #cbd5e1; padding: 4px 8px; margin-top: 6px; }
  .badge {
    display: inline-block; padding: 3px 9px; border-radius: 999px; font-size: 11px; font-weight: 700; white-space: nowrap;
  }
  .badge-pass { background: var(--pass-bg); color: var(--pass-ink); }
  .badge-warn { background: var(--warn-bg); color: var(--warn-ink); }
  .badge-fail { background: var(--fail-bg); color: var(--fail-ink); }
  .pill-info { background: var(--info-bg); color: var(--info-ink); }
  .pill-muted { background: #f1f5f9; color: #64748b; }
  .two-col { display: grid; grid-template-columns: 1fr 1fr; gap: 20px; }
  @media (max-width: 960px) { .two-col { grid-template-columns: 1fr; } }
  .filters { display: flex; flex-wrap: wrap; gap: 8px; margin-bottom: 14px; align-items: center; }
  .filters input {
    padding: 7px 12px; border: 1px solid #cbd5e1; border-radius: 6px; font-size: 13px; min-width: 240px;
  }
  .filter-btn {
    padding: 6px 12px; border: 1px solid #cbd5e1; border-radius: 6px; background: #fff;
    cursor: pointer; font-size: 12px; font-weight: 600; color: #334155;
  }
  .filter-btn.active { background: var(--navy); color: #fff; border-color: var(--navy); }
  .empty-ok { text-align: center; padding: 24px; color: var(--pass-ink); font-weight: 600; }
  .text-danger { color: var(--fail-ink); font-weight: 700; }
  .muted { color: var(--muted); text-align: center; }
  .footer { text-align: center; font-size: 12px; color: var(--muted); margin-top: 24px; }
</style>
</head>
<body>
<div class="container">
  <div class="header">
    <div>
      <h1>QA Test Case Verification & Coverage Report</h1>
      <div class="header-meta">
        <span><strong>Feature:</strong> ${esc(featureName)}</span>
        <span><strong>Hierarchy:</strong> ${esc(pagePath)}</span>
        <span><strong>Run ID:</strong> ${esc(runId)}</span>
        <span><strong>Mode:</strong> ${esc(mode)}</span>
        <span><strong>Excel Deliverable:</strong> ${esc(excelFilename)}</span>
      </div>
    </div>
    <div class="gate-pill ${statusBadgeClass(stage6.status)}">GATE: ${esc(stage6.status)}</div>
  </div>

  <div class="kpi-grid">
    <div class="kpi">
      <div class="kpi-label">Quality Score</div>
      <div class="kpi-val">${stage6.scores.qualityScore}<span style="font-size:15px;color:#64748b">/100</span></div>
      <div class="kpi-sub">Repair loops run: ${stage6.repairAttempt}</div>
    </div>
    <div class="kpi">
      <div class="kpi-label">Scenario Coverage</div>
      <div class="kpi-val">${stage6.scores.scenarioCoveragePct}%</div>
      <div class="kpi-sub">${stage6.scenarioCoverage.filter((s) => s.caseCount > 0).length} / ${stage6.scenarioCoverage.length} scenarios covered</div>
    </div>
    <div class="kpi">
      <div class="kpi-label">Requirement Traceability</div>
      <div class="kpi-val">${stage6.scores.requirementCoveragePct}%</div>
      <div class="kpi-sub">${stage6.requirementTraceability.filter((r) => r.status === "COVERED").length} / ${stage6.requirementTraceability.length} REQ-* covered</div>
    </div>
    <div class="kpi">
      <div class="kpi-label">Total Test Cases</div>
      <div class="kpi-val">${stage6.counts.totalTestCases}</div>
      <div class="kpi-sub">12-column merged Excel ready</div>
    </div>
    <div class="kpi">
      <div class="kpi-label">Hallucination Risks</div>
      <div class="kpi-val" style="color:${stage6.scores.hallucinationRiskCount > 0 ? "#991b1b" : "#166534"}">${stage6.scores.hallucinationRiskCount}</div>
      <div class="kpi-sub">Semantic audit: ${stage6.semanticAuditPerformed ? "Active" : "Deterministic only"}</div>
    </div>
    <div class="kpi">
      <div class="kpi-label">Validation Defects</div>
      <div class="kpi-val">${stage6.counts.errorCount}E / ${stage6.counts.warningCount}W</div>
      <div class="kpi-sub">Duplicates flagged: ${stage6.scores.duplicateCount}</div>
    </div>
  </div>

  <div class="card">
    <h2>7-Stage Pipeline Execution Timeline</h2>
    <div class="timeline">
      ${stagesTimeline
        .map(
          (st) => `<div class="stage-box">
        <div class="stage-top">
          <span class="stage-num">Stage ${st.num}</span>
          <span class="badge ${statusBadgeClass(st.status)}">${esc(st.status)}</span>
        </div>
        <div class="stage-name">${esc(st.name)}</div>
        <div class="stage-detail">${esc(st.detail)}</div>
      </div>`,
        )
        .join("\n")}
    </div>
  </div>

  <div class="card">
    <h2>Defect & Hallucination Explorer</h2>
    <div class="filters">
      <input id="defectSearch" type="text" placeholder="Search defects, Rule ID, Case ID, Scenario..." />
      <button class="filter-btn active" data-sev="ALL">All (${stage6.defects.length})</button>
      <button class="filter-btn" data-sev="ERROR">Errors (${stage6.counts.errorCount})</button>
      <button class="filter-btn" data-sev="WARNING">Warnings (${stage6.counts.warningCount})</button>
      <button class="filter-btn" data-sev="INFO">Info (${stage6.counts.infoCount})</button>
    </div>
    <table>
      <thead>
        <tr>
          <th style="width:105px">Defect ID</th>
          <th style="width:155px">Rule / Layer</th>
          <th style="width:95px">Severity</th>
          <th style="width:150px">Scenario / Case</th>
          <th>Message & Evidence</th>
          <th style="width:280px">Remediation</th>
        </tr>
      </thead>
      <tbody id="defectTableBody">${defectRows}</tbody>
    </table>
  </div>

  <div class="card">
    <h2>Scenario Coverage Breakdown</h2>
    <table>
      <thead>
        <tr>
          <th>Scenario ID</th>
          <th>Scenario Title</th>
          <th>Sub-Scenarios</th>
          <th>Cases</th>
          <th>Reqs Covered</th>
          <th>Techniques</th>
          <th>Status</th>
        </tr>
      </thead>
      <tbody>${scenarioRows}</tbody>
    </table>
  </div>

  <div class="two-col">
    <div class="card">
      <h2>Design Techniques Matrix (10 Formal Techniques)</h2>
      <table>
        <thead><tr><th>Code</th><th>Technique</th><th>Coverage</th></tr></thead>
        <tbody>${techRows}</tbody>
      </table>
    </div>
    <div class="card">
      <h2>Coverage Dimensions Matrix (19 Template v2 Dimensions)</h2>
      <table>
        <thead><tr><th>ID</th><th>Dimension</th><th>Coverage</th></tr></thead>
        <tbody>${dimRows}</tbody>
      </table>
    </div>
  </div>

  <div class="card">
    <h2>Atomic Requirement Traceability Matrix</h2>
    <table>
      <thead>
        <tr>
          <th style="width:110px">Req ID</th>
          <th style="width:110px">Scenario</th>
          <th>Requirement / Rule</th>
          <th style="width:240px">Covering Case IDs</th>
          <th style="width:105px">Status</th>
        </tr>
      </thead>
      <tbody>${traceRows}</tbody>
    </table>
  </div>

  <div class="two-col">
    <div class="card">
      <h2>Stage 2 — Validated Input Files</h2>
      <table>
        <thead><tr><th>File</th><th>MIME</th><th>Size</th><th>Extracted</th><th>Status</th></tr></thead>
        <tbody>${assetFileRows}</tbody>
      </table>
    </div>
    <div class="card">
      <h2>Stage 3 — Grounded UI Screenshots</h2>
      <table>
        <thead><tr><th>Image</th><th>Resolution</th><th>Inventory</th><th>Sample Controls</th><th>Status</th></tr></thead>
        <tbody>${assetImgRows}</tbody>
      </table>
    </div>
  </div>

  <div class="footer">
    Generated by QA Test Case Verification &amp; Validation Pipeline (Template v2 Compliant) · Test Cases delivered exclusively in styled Excel (<code>${esc(excelFilename)}</code>).
  </div>
</div>
<script>
  (function() {
    let activeSev = "ALL";
    const searchInput = document.getElementById("defectSearch");
    const buttons = document.querySelectorAll(".filter-btn");
    const rows = document.querySelectorAll(".defect-row");

    function applyFilters() {
      const q = (searchInput.value || "").trim().toLowerCase();
      rows.forEach((row) => {
        const sev = row.getAttribute("data-sev");
        const text = row.getAttribute("data-search") || "";
        const sevOk = activeSev === "ALL" || sev === activeSev;
        const qOk = !q || text.includes(q);
        row.style.display = sevOk && qOk ? "" : "none";
      });
    }

    buttons.forEach((btn) => {
      btn.addEventListener("click", () => {
        buttons.forEach((b) => b.classList.remove("active"));
        btn.classList.add("active");
        activeSev = btn.getAttribute("data-sev") || "ALL";
        applyFilters();
      });
    });
    if (searchInput) searchInput.addEventListener("input", applyFilters);
  })();
</script>
</body>
</html>`;

  fs.mkdirSync(path.dirname(outputPath), { recursive: true });
  fs.writeFileSync(outputPath, html, "utf-8");
}
