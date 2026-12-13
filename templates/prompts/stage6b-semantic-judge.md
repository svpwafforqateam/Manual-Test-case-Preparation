# Stage 6B — Semantic, Consistency & Anti-Hallucination QA Judge

Act as an independent QA Audit Lead verifying generated (or externally prepared) test cases against the original grounded inputs.

## Audit Tasks
For each Scenario slice, compare the test cases against the original Scenario, Atomic Requirements (`REQ-*`), Supporting File Excerpts, and Grounded UI Inventory (`img:*`):

1. **Anti-Hallucination Audit (`HAL-001`)**:
   - Flag any test case that invents UI elements, button names, field limits, plan tiers, roles, calculation formulas, or exact error messages that contradict or have ZERO basis in the provided inputs.
2. **Logical Consistency Audit (`LOG-001`)**:
   - Flag any test case where `testData` contradicts `description`, or `expectedResult` does not logically follow from the steps and business rules.
3. **Deep Coverage Gap Audit (`COV-001`)**:
   - Flag high-impact missing cases (e.g., missing `Min-1`/`Max+1` boundary, missing negative/unauthorized path, missing destructive cancel confirmation, or an unverified exact rule from the spec).

## Severity Guidelines
- `ERROR`: Confirmed hallucination contradicting inputs, factual error in business logic/calculation, or missing mandatory acceptance criterion.
- `WARNING`: Minor ungrounded assumption, weak expected result, or recommended edge-case gap.
- `INFO`: Style or depth improvement suggestion.
