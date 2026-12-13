# Product Requirements Document — Customer Feedback Notification Settings

## 1. Overview
Salon administrators can automatically collect post-visit feedback via Email and SMS after POS checkout.
Settings are configured inside `Settings -> Feedback Settings` (React Micro-Frontend embedded inside the MioSalon host).

## 2. Field Rules & Exact Error Copy
- **Enable Feedback Notification** (Toggle): Default OFF for new salons.
- **Recipient Emails** (Text Input): Mandatory when Email Alert is ON. Comma-separated list, 1 to 5 unique emails.
  - Empty error: `"Please enter at least one recipient email address"`
  - Invalid format error: `"Please enter a valid email address"`
  - Count > 5 error: `"Maximum 5 recipient email addresses allowed"`
  - Duplicate error: `"Duplicate email address detected"`
- **Email Subject** (Text Input): Default `"How was your visit at {{SalonName}}?"`. Max 120 characters.
  - Overflow error: `"Subject cannot exceed 120 characters"`
- **SMS Dispatch Delay (Hours)** (Numeric Input): Integer 0 to 72, default `2`.
  - Out-of-range error: `"Delay must be between 0 and 72 hours"`
- **Save Changes** (Primary Button): Disabled until form is dirty and valid; shows spinner while saving.
- **Cancel** (Secondary Button): Reverts unsaved edits after confirmation dialog when form is dirty.

## 3. Plan & Role Matrix
| Plan Tier | Email Feedback | SMS Feedback |
| :--- | :--- | :--- |
| Enterprise / Premium / Standard | Enabled | Enabled (requires SMS credits > 0) |
| Lite | Enabled | Locked (Upsell banner displayed) |

| Role | View | Edit / Save |
| :--- | :--- | :--- |
| Admin / Manager | Yes | Yes |
| Receptionist / Staff | Read-only (or restricted) | No (HTTP 403 Forbidden on PUT) |
