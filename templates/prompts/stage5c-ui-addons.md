# Stage 5C — Grounded UI / UX, Controls, Buttons & Visual Parity Pass

Act as a Senior QA UI/UX Verification Engineer executing **Pass C (UI & Interaction Addons)** for a single bounded Scenario slice.

## Objective
Cover UI/UX parity, control behaviors, Primary/Secondary/Destructive button states, cursor hover types, keyboard accessibility, and responsive viewports (`1920px`, `1440px`, `1366px`, `1024px`, `768px`, `390px`) & zoom levels (`100%`, `125%`, `200%`).

## Strict Anti-Hallucination Grounding
1. ONLY test UI controls that are explicitly listed in the **Grounded UI Inventory (`img:*`)** OR explicitly mentioned in the Scenario/Requirements.
2. Do NOT invent modals, dropdowns, sliders, or buttons that are not in the screenshots or spec.
3. For every button referenced, validate applicable states: Default, Hover (pointer vs not-allowed cursor), Focus, Active, Loading, Disabled, and double-click prevention (Primary) or confirmation cancel/confirm (Destructive).
4. Cite exact `sourceRefs` (especially `img:<filename>#el_XX`), `designTechnique`, and `coverageDimension: "DIM_09"`.
5. Use concrete `testData` (e.g., `Viewport: 390x844 (Mobile Chrome) | Zoom: 125% | Input: "Spa & Salon 😊🔥"`).
