# Native Super Admin entry and security UX — 2026-12-24/25

Scope: UX-01 professional UI/UX requirement, native owner authentication/MFA and operator authorization (existing security paths; acceptance remains open until the integrated product and real owner session are verified). This is a bounded polish of the approved Shubhavele direction, not a new design, policy or grant.

## Why change

On the source baseline `83aef2843f600ca6766ec0d30ef7c14c45c01fba`, opening the browser document while signed out redirected into the ordinary invitation account; a signed-in owner without the required authenticator proof saw a generic restriction. An explicit JSON request correctly returned 401. This provided no explanatory entry or useful recovery path.

The actual `/admin/` and `/admin` native document now render a professional branded state-specific entry. The approved pearl/maroon/stage/amber design tokens, native brand symbol, deliberate typography, one primary next action, responsive layout, accessible focus and plainly separated security steps follow `DESIGN.md`, the project `shubhavele-design` skill and UX-01. The design is intentionally quiet for a security flow, not a decorative marketing animation. The security setup page uses the same visual rhythm, private one-time setup, error/retry and fixed return links. No setup secrets are included in the evidence.

References checked 2026-12-25:
- [Shopify: logging in with two-step authentication](https://help.shopify.com/en/manual/your-account/logging-in/secure-sign-in/two-step-login) — clear sequence of account and second factor.
- [Shopify: troubleshooting account login](https://help.shopify.com/en/manual/your-account/logging-in/troubleshooting-login) — meaningful recovery actions instead of a technical error.
- [GitHub: account recovery when 2FA credentials are lost](https://docs.github.com/en/authentication/securing-your-account-with-two-factor-authentication-2fa/recovering-your-account-if-you-lose-your-2fa-credentials) — recovery must not bypass a second factor. Shubhavele does not claim those providers' alternate recovery methods or send any OTP.
- [Project professional UI/UX requirement](../requirements/professional-ui-ux-v1.md).

## Actual behavior and boundary

| Native document state | HTTP | Action |
|---|---:|---|
| Signed out | 401 | Normal account sign-in, fixed `?entry=admin` |
| Account unverified | 401 | Verify via normal account |
| Other account | 403 | Generic restriction, ordinary account |
| Configured verified owner without live setup key | 403 | Secure setup information; key must be privately issued |
| Owner with live setup key | 403 | Existing private MFA setup page |
| Owner with unfinished enrollment | 403 | Confirm its TOTP in existing secure setup |
| Enrolled owner without fresh proof | 403 | Existing password + authenticator flow |
| Fresh owner proof, dashboard scope refused | 403 | Explicit separate tool permissions; no dashboard access |
| Inactive owner setup | 403 | Generic unavailable/return |
| Security service unavailable | 503 | Retry, fail closed |
| Exact live proof, correctly audited dashboard.read grant | unchanged | Existing dashboard |

The API and explicit JSON denial shape/status are unchanged. State-specific setup is obtained solely from the existing owner-only server capability service after verified immutable identity matching. A dashboard refusal is only described as a permission issue if a fresh receipt remains valid after the refusal. A valid grant, audit, session receipt, epoch and post-audit proof check remain mandatory. No new DB tables, grants, provider settings, key issuance, or authentication methods. No real enrollment or hosted deployment performed for this candidate. All fixed continuation URLs are internal allowlisted paths; duplicate or unexpected entry parameters do not authorize a redirect. Existing ordinary invitation, Studio and founder continuations retain their distinct behavior.

## Local evidence

- Real Better Auth password hashing/verification, disposable native D1 migrations, actual Worker route and Chromium. Signed-out and setup-required states at 320/360/390/768/1440; eight additional states at 390. Correct HTTP/cache/robots/CSP, no horizontal overflow, primary target ≥44px, no secret/subject disclosure, no cross-origin page calls, appropriate label/action. 18 renders; axe WCAG 2.0/2.1 A/AA checks produced zero violations. Native first-time setup, confirmation, password challenge and actual fresh TOTP verifier use synthetic credentials only.
- `tests/admin-entry.browser.test.mjs`: 1/1 suite passed, including native explicit-JSON/API denial, unverified/inactive/nonowner, query/HEAD/alias and fail-closed service outcomes. Baseline capture option recorded signed-out account redirect and generic owner 403 before edit. 
- `tests/operator-mfa.browser.mjs dist`: all 4 reported browser groups passed. Existing secret-clearing lifecycle, incorrect code/retry, password challenge, five-width locked states, ordinary customer account and newly asserted allowlisted password/Google/reset handling. Google HTTP request is intercepted with a fixture failure; it never calls Google or verifies a hosted callback. Two actual account/MFA Astro pages compiled in an isolated reduced fixture; full project CI still required.
- Existing native TOTP and legacy Super Admin 13/13 combined tests (including parent/subtests) passed; native workbench 7/7 passed on local installed Chromium. No regression grants created except disposable test fixtures.
- Visual inspection of the produced desktop and mobile entry and pre-secret setup page completed. Browser evidence uses generic fixture labels, no real owner identifiers. Standalone Impeccable scanner was not available in this environment; applied project design guidance and actual browser plus axe inspection instead.

Reproduce after installing the project's pinned dependencies and building the actual static pages: 
```sh
npm run build
PLAYWRIGHT_CHROMIUM_EXECUTABLE=/path/to/chromium node --test tests/admin-entry.browser.test.mjs
PLAYWRIGHT_CHROMIUM_EXECUTABLE=/path/to/chromium node tests/operator-mfa.browser.mjs dist
node --test tests/operator-native-totp.workerd.test.mjs tests/super-admin.workerd.test.mjs
SHUBHAVELE_TEST_CHROMIUM=/path/to/chromium node --test tests/native-workbench.integration.test.mjs
```
Optional `SHV_ADMIN_ENTRY_SCREEN_DIR` screenshots and `SHV_ADMIN_ENTRY_AXE` local axe-core script path. Native setup screenshots are only captured before secrets are entered. No live credentials, customer data, external provider or usage charges.

Visual evidence (source-only; not served by product):
- [Desktop signed-out](admin-entry-ux/entry-desktop.webp)
- [320px setup required](admin-entry-ux/setup-required-mobile.webp)
- [390px dashboard permission unavailable](admin-entry-ux/scope-required-mobile.webp)
- [390px private MFA setup before secret](admin-entry-ux/mfa-setup-mobile.webp)

Do not mark Super Admin acceptance complete. User enrollment, separately approved scope/grant, hosted release and owner browser acceptance are still separate. Do not publish or alter Google/password settings based on this UX change.
