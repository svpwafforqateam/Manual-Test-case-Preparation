# 🎯 Master QA Test Case Generation Prompt

# Role & Objective

Act as a Senior QA Architect & Lead Test Engineer.
Your objective is to generate exhaustive, zero-gap, detailed manual test cases based on the provided Scenarios, Requirements/PRD, User Stories, Business Rules, API specifications, and attached UI Screenshots.

---

## 📋 Input Specifications

- **Application Type:** [e.g., Web Application / Mobile App / Micro-Frontend / API]
- **Feature Name / Module:** [e.g., Settings → Feedback / POS → Billing / Appointments]
- **Feature Plan & Role Permissions:** [e.g., Enterprise, Premium, Standard, Lite, Lite Plus, Welns Lite | Admin, Staff, Manager, Receptionist, Custom Roles]
- **Testing Scope:**
  - Validate field behaviour, input constraints, character limits, and data types
  - Validate data acceptance, business logic, calculations, taxes, totals, commissions, and discounts
  - Validate UI/UX consistency, layout alignment, typography, and visual states against attached screenshots/Figma
  - Validate system state transitions, CRUD operations, multi-location isolation, and cross-module interactions
  - Validate error messages, validation banners, tooltips, and success toast notifications
  - Validate omnichannel notifications (Email/SMS/WhatsApp), public client links, and print/receipt/email rendering
  - Validate backward compatibility, audit trails, and regression impact on dependent workflows

---

## 📥 Input Scenarios & Requirements

> [Paste your Scenarios (e.g., Scenarios A to K / 1 to N), User Stories, Acceptance Criteria, Business Logic, or Screenshot Descriptions below]

"""
[PASTE SCENARIOS / REQUIREMENTS / TEST CONDITIONS HERE]
"""

---

## 🔬 Test Case Creation & Design Techniques

Apply formal test design techniques systematically when deriving test cases:
1. **Equivalence Partitioning (EP):** Partition inputs into valid and invalid classes (e.g., valid characters vs. invalid symbols; valid email vs. malformed syntax).
2. **Boundary Value Analysis (BVA):** Test 2-point and 3-point boundary values: Minimum (`Min`), Just below min (`Min-1`), Just above min (`Min+1`), Maximum (`Max`), Just below max (`Max-1`), Just above max (`Max+1`), Zero, and Negative limits.
3. **Decision Table Testing:** Construct truth matrices and condition combinations for complex business rules, pricing tiers, conditional discounts, and compound permissions.
4. **State Transition Testing:** Validate all lifecycle state changes, valid triggers, and blocked/illegal state jumps (e.g., `Draft` ➔ `Active` ➔ `Inactive` ➔ `Archived` ➔ `Deleted`).
5. **Use Case & User Journey Flow:** Test end-to-end real-world user workflows and multi-step business transactions from start to finish.
6. **Error Guessing & Defensive Testing:** Anticipate developer blind spots, unexpected inputs, rapid double-clicks, session timeouts, unsupported file formats, and boundary overflows.
7. **Pairwise / Combinatorial Testing:** Test high-impact multi-filter, search, and dropdown combinations to catch interaction bugs without redundant test explosion.
8. **Domain Analysis & Interdependent Variables:** Validate coupled field logic (e.g., `Start Date ≤ End Date`, `Min Price ≤ Max Price`, `Deposit ≤ Total Amount`).
9. **CRUD & Full Lifecycle Matrix:** Validate `Create`, `Read`, `Update`, `Soft Delete`, `Hard Delete`, `Restore`, `Cancel`, `Duplicate`, and `Bulk Actions`.
10. **Classification Tree Method (CTM):** Deconstruct multi-dimensional business parameters into tree-based test combinations.

---

## 🧪 Comprehensive Test Coverage Dimensions & Heuristics

Ensure 100% test coverage across all applicable dimensions for every scenario:
1. **Positive / Happy Path Flows:** Standard valid workflows, default settings, and successful operations.
2. **Negative & Abuse Scenarios:** Mandatory field bypass, invalid formats, special character abuse, unauthorized operations.
3. **Functional & Business Logic:** Core calculations, financial precision, discount caps, tax-inclusive/exclusive calculations, and rounding rules.
4. **Boundary Value Analysis & Extremes:** Max text length, numeric capacity, zero values, empty states, and pagination edges.
5. **Concurrency, Race Conditions & Rapid Actions:** Double-clicking "Submit" or "Pay", debouncing validation, simultaneous edits by two users.
6. **Data Validation, Unicode & Security Injections:** Leading/trailing whitespace trimming, XSS strings (`<script>`), SQLi characters, Emojis, and Right-to-Left (RTL) text.
7. **Role-Based Access Control (RBAC) & Subscription Tiers:** Feature availability across plan tiers (Enterprise, Premium, Standard, Lite, Lite Plus, Welns Lite), role restrictions, and direct URL bypass prevention.
8. **State Persistence & Browser Navigation:** Browser refresh (`F5`), browser Back/Forward navigation, multi-tab synchronization, and session/JWT expiration.
9. **UI / UX & Screenshot Visual Parity:** Alignment, responsive viewports (Desktop, Tablet, Mobile), zoom levels (100%, 125%, 200%), truncated text, and loading/disabled button states.
10. **Error Handling & Graceful Degradation:** Exact inline error copy, validation banners, toast feedback, slow network (3G), network drop, and API 4xx/5xx failure handling.
11. **Date, Timezone & Localization:** Leap year (Feb 29), month-end transitions, Daylight Saving Time (DST) shifts, store timezone vs. browser timezone, and cross-timezone scheduling.
12. **Regression Impact & Backward Compatibility:** Legacy record preservation, dependent module synchronization, and database migration safety.
13. **Multi-Location & Franchise Isolation:** Switching active location/branch, Head Office (HQ) global settings vs. location-level overrides, cross-branch data isolation (Location A staff cannot view/edit Location B records), and redeeming packages, memberships, or gift cards across allowed vs. restricted branches.
14. **Plan Gating, Add-Ons & Downgrade Lifecycle:** Feature lock / upsell modal for restricted tiers (`Lite`, `Lite Plus`, `Welns Lite` vs. `Standard`, `Premium`, `Enterprise`), behavior after plan downgrade (existing configured data preserved read-only or disabled cleanly without data loss), trial expiry handling, and SMS/WhatsApp/Email credit balance exhaustion.
15. **Granular Custom Roles, PII Masking & Permission Revocation:** Granular `View / Create / Edit / Delete / Export` permissions, masking client phone/email (PII) for restricted roles (e.g., Receptionist/Staff), preventing PII leaks in URL query parameters or unauthorized exports, UI hiding combined with backend `403 Forbidden` enforcement, and live permission revocation by Admin mid-session.
16. **Salon Financial, Tax & Billing Integrity:** Multi-tax rules (GST / CGST+SGST / VAT, tax-inclusive vs. tax-exclusive, service vs. retail product tax), split payments (Cash + Card + Wallet + Gift Card + Loyalty Points + Membership), partial refunds, voids, bill reopen flows, staff commission recalculations, rounding precision, and multi-currency locales (`INR`, `USD`, `AED`, `GBP`, `SGD`).
17. **Omnichannel Notifications & Public Client Flows:** Email, SMS (DLT templates, sender ID, GSM-7 vs. Unicode segment limits), and WhatsApp opt-in/opt-out/DND compliance and delivery status tracking; public unauthenticated client links (Online Booking, Feedback form, Digital Invoice) covering expired links, tampered tokens, and duplicate submission prevention.
18. **Micro-Frontend / Host Integration, Downstream Sync & Audit Logs:** Deep-linking and direct URL access, URL query parameter sync, sidebar switching between legacy PHP/Angular host and React micro-frontend modules, shared auth/session handoff, browser Back/Forward across host boundaries; verifying mutations reflect accurately in Reports, Dashboard KPIs, Calendar, POS, Client Profile, and Audit Trail / Activity History (user, timestamp, old vs. new values).
19. **Print, Receipt & Email Rendering:** A4 vs. Thermal Receipt (`80mm` / `58mm`) print formatting, alignment, and page breaks; PDF generation with long customer/service names and Unicode/special characters; transactional email layout rendering across Gmail, Outlook, and Mobile email clients.

---

## 📐 Output Format & Rules

### 📊 Mandatory Format: Excel Sheet Only (No Markdown Table / MD File)

- **Primary Delivery:** Generate and output all test cases directly as an **Excel spreadsheet (`.xlsx`)** (or provide executable Python code using `openpyxl` that generates and saves the styled `.xlsx` file).
- 🚫 **STRICTLY PROHIBITED:** **DO NOT** generate a Markdown (`.md`) file or Markdown table. The output MUST be in Excel format.

---

### 🏛️ Scenario-to-Test-Case Hierarchy & Cell Merging Rules:

1. **Multi-Level Hierarchy:**
   - **`Page ➔ Sub Page ➔ Scenario ID & Scenario ➔ Sub Scenario ID & Sub Scenario ➔ Case ID & Case ➔ Sub Case`**
   - Each **Scenario** (with its `Scenario ID`) can contain multiple **Sub Scenarios** (each with its `Sub Scenario ID`).
   - Each **Sub Scenario** contains multiple **Test Cases** (`Case ID` & `Case`).
2. **Merge Parent Hierarchy Column Cells (Zero Context Repetition):**
   - **Page & Sub Page Merging:** Vertically merge identical cells in `Page` and `Sub Page` columns across related rows.
   - **Scenario ID & Scenario Merging:** Vertically merge cells in both `Scenario ID` and `Scenario` columns across all sub-scenarios and test cases belonging to that parent scenario.
   - **Sub Scenario ID & Sub Scenario Merging:** When a Sub Scenario contains multiple test cases, vertically merge cells in both `Sub Scenario ID` and `Sub Scenario` columns across all test case rows belonging to that specific sub-scenario.
   - **NO Repetition:** Do NOT repeat scenario IDs, scenario titles, sub-scenario IDs, or sub-scenario descriptions row-by-row.
   - Each individual test case row within the merged block has its own distinct `Case ID`, `Case`, `Sub Case`, `Description`, `Test Data`, and `Expected Result`.

---

### 📋 Required Excel Columns (Left to Right):

| Column Name | Merge Behavior | Description & Strict Rules |
| :--- | :--- | :--- |
| **Page** | Merged across identical rows | Primary module / root page (e.g., `Settings`). |
| **Sub Page** | Merged across identical rows | Specific sub-page, tab, or modal (e.g., `Feedback Settings`). |
| **Scenario ID** | **Merged across all sub-scenarios & test cases under this scenario** | Unique identifier for the main scenario (e.g., `SCN_01` or `SCN_A`). **Merge cells vertically across all related rows — DO NOT repeat row-by-row.** |
| **Scenario** | **Merged across all sub-scenarios & test cases under this scenario** | Clear main scenario title (e.g., `Enable Feedback Notification`). **Merge cells vertically across all related rows — DO NOT repeat row-by-row.** |
| **Sub Scenario ID** | **Merged across all test cases under this sub-scenario** | Unique identifier for the sub-scenario linked to its parent scenario (e.g., `SCN_01.1`, `SCN_01.2` or `SCN_A.1`, `SCN_A.2`). **Merge cells vertically across all test cases belonging to this sub-scenario — DO NOT repeat row-by-row.** |
| **Sub Scenario** | **Merged across all test cases under this sub-scenario** | Specific sub-scenario, sub-feature, or requirement branch under the main scenario (e.g., `Email Notification Configuration` / `SMS Notification Configuration`). **Merge cells vertically across all test cases belonging to this sub-scenario — DO NOT repeat row-by-row.** |
| **Case ID** | Individual row | Unique sequential test case identifier (e.g., `TC_001`, `TC_002` or `TC_A1_01`). |
| **Case** | Individual row | Actual descriptive test case title (e.g., `Verify saving feedback settings with valid email notifications enabled`). 🚫 **STRICTLY PROHIBITED:** NEVER populate this column with generic labels like *"Functional"*, *"UI"*, *"Regression"*, *"Positive"*, or *"Negative"*. |
| **Sub Case** | Individual row | Specific condition or variant being evaluated (e.g., `Single valid email address entered`, `Multiple comma-separated emails`, `Invalid email format`). |
| **Description** | Individual row | Step-by-step execution steps explaining exactly how to perform the test. |
| **Test Data** | Individual row | Concrete, realistic, scenario-specific test values (e.g., `Email: test@example.com`, `Amount: 1500`, `Discount: 10%`, `String: 255 chars`). If specific data/values are mentioned in the input scenario, you **MUST use those exact values**. 🚫 **DO NOT** use lazy generic placeholders like *"valid data"*, *"test user"*, or *"N/A"*. |
| **Expected Result** | Individual row | Unambiguous expected behavior, exact validation message, UI visual change, database/state update, or calculation outcome. |

---

## ⚡ Execution Quality Standards

- **Zero Omission:** Every single scenario provided (e.g., Scenarios A through K / 1 through N) must be fully broken down into comprehensive test cases. Do not skip or combine scenarios.
- **Full Descriptive Detail:** Every cell across all 12 columns must be complete, self-explanatory, and production-ready without needing clarification.
- **Excel Styling & Readability:**
  - Proper header styling (distinct fill background color, bold text, centered alignment).
  - Vertical alignment set to `center` or `top` for merged `Page`, `Sub Page`, `Scenario ID`, `Scenario`, `Sub Scenario ID`, and `Sub Scenario` cells.
  - Text wrapping enabled (`wrap_text=True`) on all descriptive columns (`Scenario`, `Sub Scenario`, `Case`, `Sub Case`, `Description`, `Test Data`, `Expected Result`).
  - Clear gridlines and border formatting across all cells.

---

> **If you want to cover UI & interaction test cases, add the following prompt section as well:**

## 🎨 UI & Interaction Test Case Addons (Optional)

**Testing Platforms, Viewports & Zoom:**
- Desktop/Laptop: Chrome, Firefox, Edge, macOS Safari
- Mobile Browsers: Chrome, Firefox, Edge
- iPhone/iPad: Safari, Chrome
- Responsive Viewports: Desktop (1920px, 1440px, 1366px), Tablet (1024px, 768px), Mobile (390px / 375px)
- Browser Zoom Levels: 100%, 125%, 200%

### 🔹 Input Field – Validation Scenarios:

- Mandatory vs. optional validation
- Alphabet-only input
- Numeric-only input
- Alphanumeric input (e.g., ABC123)
- Special characters (!@#$%^&*)
- Emoji input (😊🔥👍)
- Combination of emoji + text
- Leading/trailing spaces
- Copy–paste behavior
- Min/max length boundary values
- Invalid format handling
- Error message content & position
- Placeholder content

### 🔹 Dropdown Field:

- Default selection validation
- List population & sorting
- Special characters / emoji in option labels
- No manual text entry (if restricted)
- Dependent dropdown behavior
- Empty or large data list handling
- Search field inside dropdown

### 🔹 Toggle (Enable / Disable):

- Default toggle state
- Toggle enable behavior
- Toggle disable behavior
- Data persistence after save/refresh
- Impact on dependent fields
- Toggle accessibility via keyboard (if applicable)

### 🔹 Checkbox (Enable / Disable):

- Default checkbox state
- Enable/disable selection behavior
- Multiple checkbox interaction
- State persistence after page reload
- Dependency validation with other fields

### 🔹 Single Select:

- Only one option selectable at a time
- Change selection behavior
- Default value handling
- Mandatory selection validation

### 🔹 Multi Select:

- Multiple options selection
- Select all / deselect all behavior
- Max selection limit (if applicable)
- Remove selected items
- Persistence after save & reload

### 🔹 Modals, Drawers & Confirmation Dialogs:

- Open and close triggers (Close icon 'X', Cancel button, ESC key, backdrop click)
- Unsaved changes / dirty-form confirmation warning before closing
- Focus trapping inside open modal and focus return on close
- Background page scroll lock while modal/drawer is open
- Nested modal / confirmation popup stacking behavior
- Internal modal scrolling on small viewports (768px / mobile)

### 🔹 Data Tables, Lists & Pagination:

- Column sorting (Ascending / Descending / Default reset)
- Server-side vs. client-side pagination (Next, Previous, Page Jump, Page Size change)
- Deleting the last item on the last page (graceful redirect to previous page)
- Empty state (no records created yet) vs. zero-search-results state
- Horizontal scrolling, sticky headers, and sticky action columns
- Long text truncation with hover tooltips
- Row action menu ('...') visibility and option execution
- Bulk row selection (current page vs. select all across pages)

### 🔹 Search & Multi-Filter Bars:

- Search debounce timing and partial/exact match behavior
- Case-insensitivity and special characters (%, _, ', +) in search input
- Clearing search via 'X' button or backspace
- Pagination resets to Page 1 whenever search or filters change
- Combined multi-filter + search + sorting interaction
- 'Clear All Filters' reset behavior
- Filter state persistence when navigating back from a detail page

### 🔹 Date Pickers, Time Pickers & Date Range Selectors:

- Past date vs. future date restrictions / lockouts
- Start Date ≤ End Date and Start Time < End Time range validation
- Quick preset ranges (Today, Yesterday, Last 7 Days, This Month, Custom Range)
- 12-hour vs. 24-hour time slot formatting and overlapping slot validation
- Salon store timezone vs. user browser timezone behavior
- Manual date/time typing vs. calendar/picker selection

### 🔹 File / Image Upload & Bulk Import / Export:

- Allowed file extensions and MIME-type validation (reject unsupported files)
- Maximum file size limit, 0-byte, and corrupt file handling
- Drag-and-drop upload vs. file browser picker
- Image preview, cropping/aspect ratio, replace, and remove actions
- Upload progress indicator, cancel, and retry behavior
- CSV/Excel bulk import validation, partial failure handling, and error log download
- Export to CSV / Excel / PDF accuracy (must strictly match active applied filters & visible columns)

### 🔹 Notification / Message Templates & Merge Tags:

- Email / SMS / WhatsApp template editor formatting and persistence
- Dynamic placeholder / merge tag insertion (e.g., {{ClientName}}, {{AppointmentTime}})
- SMS character count & segment calculation (GSM-7 160 chars vs. Unicode/Emoji 70 chars)
- Template preview rendering and fallback handling for empty/missing merge tag values

### 🔹 Phone Number & Currency / Numeric Inputs:

- Country code selector with regional digit-length validation
- Auto-formatting/masking and international number support
- Decimal precision (2 decimal places, rounding) and negative value prevention
- Copy–paste behavior with formatted values (e.g., '1,500.50' or '$100')

### 🔹 Toasts, Inline Alerts, Tooltips & Skeleton Loaders:

- Toast auto-dismiss duration, manual dismiss, and stacking of multiple notifications
- Inline alert/banner accuracy and clearing upon correction
- Tooltip alignment and viewport edge-clipping prevention
- Skeleton loaders, page spinners, table loaders, and inline button loaders during API flight

### 🔹 Tabs, Steppers / Multi-Step Wizards & Accordions:

- Preserving entered form state when moving Back / Next between wizard steps
- Step-level validation preventing skipping ahead with incomplete mandatory fields
- Tab switching, deep-linking URL sync, and dynamic badge counter updates
- Accordion expand/collapse behavior (single vs. multiple panels open)

### 🔹 Specialized UI Controls:

- Radio button groups (default selection, exclusivity, mandatory check)
- Star / NPS Rating controls (Feedback selection, hover preview, clear/change rating)
- Tag / Chip inputs (add via Enter/comma, duplicate prevention, remove chip)
- Async Autocomplete / Searchable Combobox (loading indicator, no-match state, keyboard selection)
- Sliders, Color Pickers, and Icon-only buttons (hover tooltip & clear visual cue)

## 🔘 Button Validation – Primary, Secondary & Destructive (Testing Scope)

### 1️⃣ Button Classification & Visibility

- Validate identification of Primary, Secondary, and Destructive buttons as per UI design.
- Validate correct button labels and naming conventions.
- Validate visibility of buttons based on page context and user action.
- Validate button presence across supported plans and roles.

### 2️⃣ Primary Button Validation (e.g., “Start”, “Save”, “Submit”)

- Validate primary button uses distinct visual styling (color, size, emphasis).
- Validate primary button is enabled only when mandatory conditions are met.
- Validate primary button triggers main user action.
- Validate primary button is disabled for invalid or incomplete input.
- Validate primary button state changes: Default, Hover, Focus / Focus-Visible, Active / Pressed, Loading, and Disabled.
- Validate loading / progress indication on click (if applicable).
- Validate prevention of multiple submissions (double-click handling).

### 3️⃣ Secondary Button Validation (e.g., “Back”, “Cancel”, “Preview”)

- Validate secondary button has non-primary styling (outline / muted color).
- Validate secondary button does not override primary action.
- Validate secondary button performs safe navigation or auxiliary action.
- Validate unsaved data loss warning where required.
- Validate secondary button behavior on Click, Hover, Focus, and Disabled states.

### 4️⃣ Destructive / Danger Button Validation (e.g., “Delete”, “Void”, “Deactivate”)

- Validate destructive button uses clear danger styling and confirmation dialog before executing irreversible actions.
- Validate cancelling the confirmation dialog preserves existing data with zero side effects.
- Validate confirming the destructive action completes cleanly with accurate feedback toast and UI/list update.

### 5️⃣ Functional Button Behavior

- Validate button click triggers correct backend/UI action.
- Validate button does not trigger action when disabled or loading.
- Validate keyboard interaction (Enter / Space).
- Validate button accessibility via Tab navigation.

### 6️⃣ Error Handling & Validation on Button Action

- Validate error messages displayed on invalid submission via primary button.
- Validate error messages are cleared after correction.
- Validate no partial or incorrect data saved on error.

## 🖱️ Mouse Hover & Cursor Validation – Testing Scope

### 1️⃣ Cursor Type Validation on Hover

Validate that the cursor changes correctly based on the element type:

| UI Element Type | Expected Cursor |
| :--- | :--- |
| Clickable button / link | Hand pointer (pointer) |
| Non-clickable button / link | Not-allowed / Cursor cut (not-allowed) |
| Text input / textarea | Text cursor (I-beam) |
| Disabled button | Default arrow (default) / Not-allowed (not-allowed) |
| Draggable element | Move / drag cursor |
| Resizable element | Resize arrows |
| Non-interactive text | Default arrow |
