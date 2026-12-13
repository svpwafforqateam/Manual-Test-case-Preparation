# Antigravity / IDE Agent-Mode Operating Guide

Agent Mode lets you run the full **7-Stage Verification & Validation Pipeline** with **zero external LLM API keys** — combining 100% deterministic TypeScript validators, splitters, ExcelJS compilation, and HTML reporting with Antigravity's native multimodal vision and reasoning.

---

## Step-by-Step Workflow

### Step 1 — Prepare Your Inputs
Place your files inside `inputs/`:
- `inputs/spec.yaml` (copy from `templates/spec.template.yaml`)
- `inputs/files/` (PRDs, DOCX, PDF, API JSON/YAML, CSV, XLSX)
- `inputs/images/` (UI screenshots or Figma exports: PNG/JPG/WEBP)

### Step 2 — Run Deterministic Stages 1–4 & Export Agent Packets
```bash
npm run pipeline -- run --input inputs/spec.yaml --mode agent
```
This automatically:
1. Validates `inputs/spec.yaml` (Stage 1)
2. Validates & chunks all files in `inputs/files/` (Stage 2)
3. Validates all images in `inputs/images/` & writes vision prompt packets (`stage3_vision_*.md`) if not yet inspected (Stage 3)
4. Splits scenarios into bounded Pass A / B / C work packages & writes Stage 5 packets (`stage5_*.md`) into `runs/<run-id>/agent_packets/` (Stage 4–5)

### Step 3 — Complete Packets in Antigravity
Ask Antigravity:
> *"Inspect the screenshots and complete the agent packets in `runs/<run-id>/agent_packets/` following each packet's exact JSON output path and schema."*

- For each `stage3_vision_<imgName>.md`: inspect the screenshot image visually and write `stage3_vision_<imgName>.result.json`.
  - *(Optional)* Re-run `--run-id <run-id>` right after Stage 3 vision results so Stage 4 attaches the grounded `img:*` UI inventory into Stage 5 packets!
- For each `stage5_<sliceId>.md`: generate grounded test cases citing `REQ-*` and `img:*` IDs and write to `runs/<run-id>/05_generated_cases/<sliceId>.json`.

### Step 4 — Resume Pipeline to Run Stage 6 Validation & Stage 7 Excel/HTML Build
```bash
npm run pipeline -- run --input inputs/spec.yaml --mode agent --run-id <run-id>
```
The pipeline will:
- Ingest all completed JSON slices from `runs/<run-id>/05_generated_cases/`
- Canonicalize hierarchy order & assign sequential `TC_001..TC_NNN` IDs
- Execute all 12 deterministic Stage 6 verification rules (`VAL-001`..`VAL-012`)
- If any scenario fails the quality gate, automatically write targeted `stage6_repair_<sliceId>.md` packets so Antigravity can repair only failing scenarios
- Build the styled 12-column merged `.xlsx` workbook and interactive `validation-report.html` directly inside **`outputs/`** (with an archived copy in `outputs/history/<run-id>/`)!
