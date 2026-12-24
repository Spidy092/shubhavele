# Case-scoped support history — native candidate

REQ-061 P0 Administration and DEV-07 proposed admin control; scoped partial implementation only. D09/D10/D13 remain open. This slice does not infer a customer, order, entitlement, project or Studio lookup from an opaque case target; it displays only already recorded workflow state changes of an explicitly assigned case using the existing case.read grant. No new permissions, migration, role, actual grant, case or data access, Cloudflare release, payment/refund, transfer, release or suspension.

## Authorization and audit design

- Actual protected routes: `/admin/support/history?case=<opaque-id>` and GET `/api/super-admin/support/cases/<opaque-id>/history`. Link from the already authorized case record only; no case enumeration, arbitrary target lookup, or personal listing.
- Same configured verified operator, fresh session-bound native TOTP receipt, exact case.read grant and current epoch, active factor, statement-clock expiry and nonrevoked grant. Existing case read/transition API remains unchanged. A transition-only grant cannot open case history. Strict origin and fetch-metadata policy rejects sibling/cross/missing/speculative navigation; GET only. No stored or guest/public route.
- The history read appends an immutable `case.read` audit event with reason `case_history_viewed` via the existing single D1 `INSERT ... SELECT ... RETURNING` gate. The JSON projection of the exact case's transition events is returned in that same statement. No second unchecked SELECT. Only revision, previous/result state, controlled reason, effective timestamp and observed state/time; no case target, authority or actor identifiers, free text, photos, evidence or private customer content. Maximum three recorded state transitions; corrupt/discontinuous ledger shape fails closed. Empty history is distinguished from unauthorized/unavailable.
- UI shows ordered timeline, exact revision, workflow reasons and UTC dates, explicit audit/read-only notice, no fake operation or grant, no destructive actions on timeline. Keyboard and narrow geometry tests added for 320/360/390/768/1440.
- Project UX-01 design baseline, existing workbench typography/color and spacing preserved; independent visual check still required.

## Current evidence (native candidate)

- Previous exact native support/workbench baseline 13/13 passed, including actual Chromium five-width existing pages.
- Workspace transport reconnect removed prior /tmp fixture/browser and cache. Reconstructed 38 exact repo source/migration paths; all 36 unchanged files hash-matched current source, only authoritative four candidate files changed. Pinned native dependencies Better Auth 1.7.30, jose 6.3.1, uqr 0.1.3, zod 4.6.7, miniflare 5.20261210.0, Playwright 1.65.1. Native candidate `node --test tests/native-support-case.workerd.test.mjs` executed 7/7 passed: empty and complete history, exact ordering/minimal projection, wrong case/visitor/transition-only denial, query/metadata/POST fences, expiry at statement execution, revoked grant/proof/session, immutable audit, audit-storage failure; existing race and workflow constraints retained.
- Expanded `tests/native-workbench.integration.test.mjs` executed 7/7 passed. Actual native Worker + Better Auth + D1 browser workflow: empty and recorded timeline at 320/360/390/768/1440, keyboard skip/focus, Refresh target ≥44px, no horizontal overflow or private identifiers, existing support/pricing/template controls, direct JSON boundaries and signout. Playwright-pinned browser CDN returned HTTP403 and installer was stopped. A separate locally installed, MIT-licensed npm `@sparticuz/chromium@158.0.1` (Chromium 158.0.8127.0) was used for offline synthetic browser tests only; no live-site access or bypass. Visual inspection of screenshots completed. Additional axe/Impeccable scanner not run for this slice; independent review remains required.
- Existing case-read/transition permissions, MFA, actor/scope/authority audit metadata inside D1 unchanged. Unapproved case source/target mapping, support policy and actual permission activation remain gated. Independently review before merging.

Reproduce native D1 suite with pinned project install:
```sh
node --test tests/native-support-case.workerd.test.mjs
SHUBHAVELE_TEST_CHROMIUM=/path/to/chromium SHUBHAVELE_NATIVE_WORKBENCH_SCREENSHOTS=/safe/synthetic/captures node --test tests/native-workbench.integration.test.mjs
```
Visual evidence: [320px empty](case-history-ux/empty-320.webp), [390px recorded](case-history-ux/recorded-390.webp), [1440px recorded](case-history-ux/recorded-1440.webp). Synthetic credentials/case references only. Do not mark REQ-061/DEV-07 accepted or claim live deployment based on this source.
