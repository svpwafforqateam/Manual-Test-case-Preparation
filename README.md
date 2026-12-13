# QA Test Case Generation & Verification/Validation Workspace

A production-ready **Dual-Mode 7-Stage Pipeline** built with **Node.js, TypeScript, LangGraph.js, Zod, ExcelJS, and Sharp** that enforces every rule in [Test case Prompt Template_v2.md](Test%20case%20Prompt%20Template_v2.md).

## 7-Stage Architecture

1. **Stage 1 — Input Spec Validation**: Parses `spec.yaml` / `.json` / `.md`, validates schema, blocks unfilled placeholders & broken file/image references, extracts exact spec constraints, and optionally runs an AI ambiguity review.
2. **Stage 2 — Input File Validation**: Validates supporting docs (`.md`, `.txt`, `.docx`, `.pdf`, `.json`, `.yaml`, `.csv`, `.xlsx`) via magic bytes, size limits, corruption checks, SHA-256 duplicate detection, and normalized text chunking.
3. **Stage 3 — Input Image Validation**: Verifies UI screenshots (`.png`, `.jpg`, `.jpeg`, `.webp`) via magic bytes + `sharp` decode, checks resolution/duplicates, and builds a grounded **UI Element Inventory** (`img:<file>#el_01`) to prevent UI hallucinations.
4. **Stage 4 — Multi-Stage Input Splitting**: Breaks inputs into atomic requirements (`REQ-001`...) and bounded `Scenario` work packages across 3 specialized generation passes (**Pass A** Functional/Techniques, **Pass B** Negative/Security/RBAC/Domain Dimensions, **Pass C** Grounded UI/UX Addons).
5. **Stage 5 — Multi-Stage Test Case Generation**: Executes each work package independently with strict Zod schemas, `sourceRefs` citations, per-slice checkpoints, and canonical `Page ➔ Sub Page ➔ Scenario ID ➔ Sub Scenario ID ➔ Case ID` ordering.
6. **Stage 6 — Dual-Layer Verification & Validation + Repair Loop**:
   - **Layer 6A (Deterministic — 12 Rules)**: Mandatory 12 fields, hierarchy integrity, banned generic `Case` labels (`Functional`/`UI`/`Positive`/`Negative`), lazy `Test Data` (`valid data`/`test user`/`N/A`), vague `Expected Result`, 100% Scenario & `REQ-*` traceability, exact spec values, near-duplicate detection, technique/dimension coverage, and grounded `img:*` validation.
   - **Layer 6B (Semantic & Anti-Hallucination Audit)**: Cross-checks claims against grounded specs/files/screenshots for hallucinations (`HAL-001`), logical inconsistencies (`LOG-001`), and subtle coverage gaps (`COV-001`).
   - **Targeted Auto-Repair Loop**: Routes only failing scenarios to a bounded repair node (`maxRepairAttempts = 2`) before re-validating.
7. **Stage 7 — Deliverables & Reports**:
   - **Styled Excel Workbook (`<feature>_TestCases.xlsx`)**: Strictly compliant with Template v2 — exact 12 columns, **vertical cell merging** across `Page`, `Sub Page`, `Scenario ID`, `Scenario`, `Sub Scenario ID`, and `Sub Scenario`, plus `Traceability Matrix` and `Validation Summary` sheets. (Zero Markdown test case tables!)
   - **Interactive HTML Dashboard (`validation-report.html`)**: Offline-ready visual QA scorecard, 7-stage timeline, 10-technique & 19-dimension coverage heatmaps, traceability table, and filterable defect/hallucination explorer.
   - **Audit Telemetry (`validation-report.json` & `audit-summary.md`)**.

---

## Quick Start

### 1. Seed the Sample Workspace
```bash
npm run init-example
```
This populates `inputs/` with a complete Feedback Settings spec, PRD, API contract, UI screenshot, and sample Excel file.

### 2. Validate an Already-Prepared Excel Workbook (Zero API Key Needed!)
```bash
npm run pipeline -- validate-existing \
  --excel inputs/existing-testcases/sample_feedback_cases.xlsx \
  --input inputs/spec.yaml \
  --output outputs
```
Add `--semantic-audit` (with an API key in `.env`) to also run Layer 6B hallucination & logic auditing.

### 3. Run Full 7-Stage Pipeline in Agent Mode (Zero API Key Needed!)
```bash
npm run pipeline -- run --input inputs/spec.yaml --output outputs --mode agent
```
See [AGENT_WORKFLOW.md](AGENT_WORKFLOW.md) for the step-by-step Antigravity Agent workflow.

### 4. Run Full 7-Stage Pipeline in Automated API Mode (Gemini / OpenAI / Claude)
1. Copy `.env.example` to `.env` and set `LLM_PROVIDER` (`gemini`, `openai`, or `anthropic`) plus your API key.
2. Run:
```bash
npm run pipeline -- run --input inputs/spec.yaml --output outputs --mode api
```

### Where Outputs Are Saved
All final deliverables are written directly to the top-level **`outputs/`** folder (or any custom folder passed via `-o / --output`):
- `outputs/<FeatureName>_TestCases.xlsx` — Latest styled 3-sheet Excel workbook
- `outputs/validation-report.html` — Latest interactive QA & coverage dashboard
- `outputs/validation-report.json` & `outputs/audit-summary.md` — Latest audit telemetry
- `outputs/history/<run-id>/` — Archived snapshots of every previous run (never overwritten)

### 5. Run Pre-Flight Single Stages (1–4)
```bash
npm run pipeline -- stage 1 --input inputs/spec.yaml
npm run pipeline -- stage 2 --input inputs/spec.yaml
npm run pipeline -- stage 3 --input inputs/spec.yaml
npm run pipeline -- stage 4 --input inputs/spec.yaml
```

### 6. Run Tests & Type Check
```bash
npm run typecheck
npm test
```
