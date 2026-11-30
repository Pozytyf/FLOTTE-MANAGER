# Security Summary

A full security review of the VTC Manager frontend and Supabase Edge Functions identified six remediated vulnerabilities across redirect handling, file uploads, dynamic style generation, email/SMS messaging headers, webhook verification, and admin user pagination, alongside verified safeguards for CSV export formula neutralization and server-side mileage ingestion.

| Area | Finding | Impact | Status & Safeguard |
| :--- | :--- | :--- | :--- |
| Payment Checkout (`supabase/functions/cinetpay-checkout/index.ts`, `src/lib/security.ts`) | Unvalidated `returnUrl` forwarded to CinetPay checkout | Open redirect / phishing after payment completion | **Resolved** — Enforced HTTPS (or loopback HTTP for localhost), blocked embedded credentials (`user:pass@`), and restricted destinations to `APP_URL`, `ALLOWED_ORIGINS`, request origin, or approved hosting suffixes via `isAllowedReturnUrl` / `isSafeReturnUrl`. |
| Payment Webhook (`supabase/functions/cinetpay-webhook/index.ts`) | Unauthenticated payment status notifications | Risk of forged payment confirmations | **Verified / Hardened** — Restricted notification processing to `POST` with strict `transactionId` validation (`^VTC\d+$`), and verified payment status and paid amount server-to-server against `api-checkout.cinetpay.com/v2/payment/check` before activating subscriptions. |
| File Uploads (`src/lib/uploadSecurity.ts`, `src/pages/Settings.tsx`, `src/pages/Documents.tsx`) | Client uploads relied on raw filename extensions and accepted SVG/arbitrary MIME types | Stored XSS via uploaded SVG/HTML files or mismatched extensions | **Resolved** — Implemented `validateAvatarUpload` (PNG, JPG, GIF, WebP; max 2 MB) and `validateDocumentUpload` (PDF, PNG, JPG, GIF, WebP; max 10 MB), explicitly rejected `image/svg+xml`/`.svg`/`.html`, restricted `<input accept>`, and derived storage extensions strictly from validated MIME types. |
| Chart CSS Generation (`src/components/ui/chart.tsx`) | Unsanitized chart IDs, keys, and color strings interpolated into `<style>` | CSS injection / style breakout via crafted chart config values | **Resolved** — Added `sanitizeCssIdentifier`, `isSafeCssColor`, and `buildSafeChartCss` to strip non-identifier characters, block `;{}<>\`, `url(...)`, and `expression(...)`, and allow only safe color syntax (`#hex`, `rgb/hsl`, `var(--...)`, named colors). |
| Notification Delivery (`supabase/functions/send-notifications/index.ts`, `src/pages/Settings.tsx`) | Raw user-supplied email headers, unvalidated recipients, and unvalidated WhatsApp numbers | MIME header injection (`\r\nBcc:`) and malformed outbound messages | **Resolved** — Applied `sanitizeHeader` / `sanitizeMimeHeaderValue` to strip CR/LF/NUL/control bytes, RFC-2047 encoded non-ASCII headers, enforced strict email (`isValidEmailAddress`) and E.164 (`isValidE164Phone`) checks server-side and in Settings, and enforced timing-safe secret comparison (`safeEqual`) for internal notification triggers. |
| Demo Account Lookup (`supabase/functions/demo-login/index.ts`) | Single-page `listUsers()` lookup without admin role safeguard | Missed existing demo account beyond page 1 or privilege drift | **Resolved** — Added paginated user enumeration (`page` 1..20, `perPage: 1000`) and explicit deletion of any `admin` role on the shared demo user before signing in. |
| CSV Exports (`src/lib/csv.ts`) | Spreadsheet formula evaluation when exporting notes/descriptions | Formula execution in Excel / LibreOffice / Google Sheets | **Verified Safeguard** — Confirmed `neutralizeCsvFormula` prefixes any text cell beginning (even after whitespace/control characters) with `=`, `+`, `-`, `@`, `\t`, or `\r` with a single quote (`'`), while keeping finite numeric amounts unprefixed. |
| GPS Mileage Ingestion (`supabase/functions/teltonika-ingest/index.ts`) | Telemetry mileage manipulation from untrusted sources | Odometer tampering or unauthorized device ingestion | **Verified Safeguard** — Confirmed Teltonika FMB150 adapters authenticate using a shared secret verified via constant-time comparison and submit normalized JSON points to server-side `import_vehicle_gps_history` calculations. |

## PoC Verification

All security controls are covered by automated regression tests in `src/lib/security.test.ts` and ran against the live codebase using Vitest:

1. **Open Redirect Prevention (`isSafeReturnUrl` & `cinetpay-checkout`)**
   - **Payload**: `https://evil.example/phish`, `https://vtcmanager.lovable.app.evil.example/`, `javascript:alert(1)`, `https://attacker@vtcmanager.lovable.app/settings`, `http://vtcmanager.lovable.app/settings`
   - **Pre-fix**: Any syntactically valid URL passed in `returnUrl` was forwarded directly to CinetPay.
   - **Post-fix**: All five attack payloads return `false` (HTTP 400 `"URL de retour non autorisée"` on the Edge Function), while legitimate app origins (`https://vtcmanager.lovable.app/settings?paid=1`, `http://localhost:3000/settings`) return `true`.

2. **Unsafe SVG / Polyglot Upload Prevention (`validateAvatarUpload`, `validateDocumentUpload`)**
   - **Payload**: `{ name: "avatar.svg", type: "image/svg+xml", size: 1024 }`, `{ name: "payload.html", type: "", size: 512 }`, `{ name: "doc.svg", type: "image/svg+xml", size: 2048 }`, and `{ name: "photo.weird.PNG", type: "image/png", size: 10240 }`
   - **Pre-fix**: Extension was split directly from `file.name`, allowing `.svg`/`.html` uploads.
   - **Post-fix**: SVG and HTML payloads return `{ ok: false, reason: "invalid_type" }`; the valid PNG upload ignores the crafted filename suffix and returns canonical `{ ok: true, ext: "png" }`.

3. **CSS Injection Neutralization (`buildSafeChartCss`)**
   - **Payload**: Chart ID `'evil"] {} body { background: url(https://evil.example) } [data-chart="x'` and color `"red; } body { background: url(https://evil.example); } /*"`
   - **Pre-fix**: Strings were interpolated unescaped into a `<style>` element.
   - **Post-fix**: Malicious rules and `url(...)` directives are stripped completely; only valid series such as `--color-safeSeries: hsl(var(--accent));` are emitted.

4. **MIME Header Injection & Recipient Validation (`isValidEmailAddress`, `sanitizeMimeHeaderValue`, `isValidE164Phone`)**
   - **Payload**: `"driver@example.com\r\nBcc: attacker@evil.example"`, `"VTC\r\nBcc: evil@example.com"`, `"+2250700000\r\nX-Injected: 1"`, `"0700000000"`
   - **Pre-fix**: Control characters could inject additional SMTP headers or invalid numbers were accepted.
   - **Post-fix**: CR/LF recipients fail validation (`false`), header values collapse CR/LF sequences (`"VTC Bcc: evil@example.com"`), and non-E.164 WhatsApp numbers are rejected.

5. **CSV Formula Injection Neutralization (`toCsv`)**
   - **Payload**: `[["=CMD|' /C calc'!A0", "+1+1", "-2+3", "@SUM(A1:A2)", "Normal text"]]`
   - **Result**: Produces `"'=CMD|' /C calc'!A0","'+1+1","'-2+3","'@SUM(A1:A2)","Normal text"`, preventing spreadsheet formula execution while preserving plain text.

### Automated Verification Output

Executed `npx vitest run`:
- `Test Files  8 passed (8)`
- `Tests  26 passed (26)`
  - `src/lib/security.test.ts` (5/5 passed)
  - `src/lib/i18n.test.ts` (1/1 passed — French/English dictionary key parity verified)
  - `src/lib/alerts.test.ts` (3/3 passed)
  - `src/lib/exportUtils.test.ts` (2/2 passed)
  - `src/lib/dashboardWidgets.test.ts` (3/3 passed)
  - `src/lib/inspections.test.ts` (2/2 passed)
  - `src/lib/gps.test.ts` (5/5 passed)
  - `supabase/functions/_shared/teltonika.test.ts` (5/5 passed)
