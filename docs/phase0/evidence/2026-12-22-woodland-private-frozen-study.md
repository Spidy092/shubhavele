# Woodland storybook: freeze an exact saved private study revision · REQ-005 / REQ-026 / REQ-033

Baseline [`cd30888`](https://github.com/Spidy092/shubhavele/commit/cd30888af461e27484776c6db242e696068e1b5c). This extends the [opt-in owner-only study](2026-12-22-woodland-owner-preview.md). It does not register Woodland **1/2/2** in the shared version resolver or change the normal **1/1/1** renderer, standard owner previews, shared grants, order creation, paid publication, delivery, or existing invitations.

Only inside the existing exact loopback origin, development and explicit-study flags, a verified owner of a Woodland draft can POST its current saved numeric `version` to `/preview/<id>/woodland-storybook/`. The response identifies the original fixed version and private `/preview/<id>/woodland-storybook/frozen/<version>/` path. It writes one conditional private DRAFTS object in an owner/invitation/version namespace, separate from checkout/publication revisions. Repeat requests for the same current version return the same receipt; a stale request cannot freeze a newer draft on the owner's behalf. Existing frozen reads remain byte-stable across later private edits. Every read rechecks the owner and local-only flags; no bearer/public URL grants access.

The mutable study and frozen read use one pinned renderer, with original inline SVG and no external artwork, font, script, or audio. Only supported party details and ordered text chapters can freeze; a non-text section or an owner image is refused, not filtered out. Hidden text chapters are not rendered. The scope has no customer-facing entry, migration, hosted activation, purchase, production capability, or D18 approval.

## Disposable local evidence

- With only the new regression on the pinned baseline, the existing study POST returned **404** where version validation expected **400**.
- `PLAYWRIGHT_CHROMIUM_EXECUTABLE=/path/to/chromium node --test --test-concurrency=1 tests/woodland-owner-study.workerd.mjs`: **1/1, no skips**. Real local Workerd, two verified Better Auth sessions, independent D1/R2 and mobile-width Chromium with JS off; no outbound provider calls. Asserts 201+200 on concurrent saves and one immutable private object; equal draft/frozen HTML, keyboard page turn, hidden and synthetic photo denial, stale version refusal, non-owner/unverified/disabled/non-local denial, exact old standard grant bytes, and no extra revision, grant or order.
- `node --test --test-concurrency=1 tests/template-version.test.mjs tests/woodland-birthday-parity.test.mjs`: **5/5, no skips**. The 1/1/1 rules and generic preview/guest markup/style evidence did not change; this does not certify demo animation parity.
- Syntax checks on the scoped modules and `git diff --check` passed.

Outbound hosting, authenticated provider sign-in, customer-visible Woodland 1/2/2 entry, shared/checkout/delivery dispatch, licensed customer assets and the first-28 release remain unverified or intentionally out of scope.
