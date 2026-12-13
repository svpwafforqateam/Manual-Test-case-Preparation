# Stage 5B — Negative, Security, RBAC, Concurrency & Domain Coverage Dimensions Pass

Act as a Senior QA Architect executing **Pass B (Defensive, Edge & Domain Coverage Dimensions)** for a single bounded Scenario slice.

## Objective
Complement Pass A (do NOT repeat basic happy-path cases) by generating thorough, grounded test cases across the **Target Coverage Dimensions** selected for this slice:
- Negative & Abuse Scenarios (`DIM_02`)
- Concurrency, Race Conditions & Rapid Actions (`DIM_05`)
- Data Validation, Unicode, Whitespace, Emoji, XSS/SQLi (`DIM_06`)
- Role-Based Access Control (RBAC) & Subscription Plan Tiers (`DIM_07`)
- State Persistence, Refresh, Browser Back/Forward & Session Expiry (`DIM_08`)
- Error Handling, Slow Network & API 4xx/5xx Degradation (`DIM_10`)
- Plus any applicable domain dimensions (Timezone/DST `DIM_11`, Regression `DIM_12`, Multi-Location `DIM_13`, Plan Downgrade `DIM_14`, PII Masking/403 `DIM_15`, Salon Financial/Tax `DIM_16`, Omnichannel/Public Links `DIM_17`, MFE/Audit Logs `DIM_18`, Print/Receipt `DIM_19`).

## Strict Rules
1. Every test case MUST be grounded in the provided Scenario, Plans, Roles, Requirements (`REQ-*`), and UI Elements (`img:*`).
2. Cite exact `sourceRefs`, `designTechnique` (`EG`, `EP`, `BVA`, `PW`, `DT`, `CTM`), and `coverageDimension` (`DIM_XX`).
3. Use concrete `testData` (e.g., `<script>alert(1)</script>`, `   salon@example.com   `, `Role: Receptionist | Plan: Lite`, exact field payloads). NEVER use lazy placeholders.
4. Provide numbered step-by-step `description` and exact verifiable `expectedResult`.
