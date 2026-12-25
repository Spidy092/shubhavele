# D05 / REQ-057 · source-only reminder intent planning

25 December 2026 UTC · Dot lane A · base `b98f55c901ab30599a2a3f4b06324dca464b2d53`. [Coordination ledger #111](https://github.com/Spidy092/shubhavele/issues/111). Scoped reservation only; no shared router, deployment configuration, existing migration, product UI, register or other agent's branch changed.

## Owner scope and reproduced gap

[D05](../owner-2026-12-25.md#d05) approves configurable hosting duration, renewal reminders and a 15-day grace period. [REQ-057](../tickets/REQ-057.md) requires correct purchased term, distinct Studio workspace lapse and attributable renewal. The customer journey checkpoint explicitly asks for isolated reminder scheduling and duplicate suppression with external sends disabled. Schedule, channel, grace access policy, original purchaser mapping and retention are not resolved merely by this approval.

The existing pure `planHostingReminders` respects caller-provided offset configuration and sent keys, but duplicate configured offsets within a single tick emitted the identical key twice; confirmed at exact base with `[1,1]` one day before expiry. The original three controlled-clock tests passed; there was no durable reminder-intent store or connection to verified publication/order records. Delivery currently enforces its own expiry and must not be assumed to support the pure helper's grace-state guest-access flag.

## Narrow implementation

- Preserve existing helper signatures and behavior for valid inputs; deduplicate within a tick without modifying caller history and reject computed timestamps outside safe integer UTC milliseconds.
- Optional `hosting-reminders` migration in its own directory adds a read-only current-term view and a unique durable queue by invitation, order, expiry and notice kind. It requires the observed live row to match the exact completed job and retained revision, no newer publication job, existing paid entitlement, a captured amount/currency matching the order, purchased offer/duration and original order revision from the same site. Future or invalid source clock records are not eligible.
- Queue planning is an explicit per-site internal operation; default disabled does not touch DB. Validated offset array and separately explicit grace-notice kinds are supplied by a future authorized integration. No guessed schedule or recipient. One atomic insert-select rechecks owner, site, publication generation, purchase and expiry; concurrent ticks and repeated calls cannot duplicate a key.
- Same-term content republication does not duplicate the queue. Newly observed renewal expiry creates a new term key. Current reads exclude withdrawn, stale, unobserved, changed-owner, mismatched purchase, elapsed or currently unconfigured notice kinds. A pending newer job holds old notice eligibility until authoritative observation.
- No email addresses, event content, payment-provider calls, billing, recipient resolution, route, cron, send or "delivered" status. Existing history remains private; expiry is not deletion. Current owner snapshot is not original payer proof: the base payment order schema does not pin purchaser identity. A future send consumer must independently establish immutable payer/recipient authority, current custody/access and consent (including round-trip transfer history), authoritative host state, approved reminder schedule/channel and retention, delivery idempotency and uncertainty recovery. The source-only queue is not sufficient for that send path. No automatic transfer or requeue of an earlier owner's same-term intent.

## Exact developer verification (local source mirror and native D1)

Authenticated GitHub connector supplied the source files and exact base native application migrations 0001–0006. Full Git CLI clone was blocked because no authenticated CLI session was available. Local isolated source mirror installed repository-pinned Node v24.24.0, Miniflare 5.20261210.0 and esbuild 0.28.2; no provider credentials or customer data. Exact final command:

```sh
node --test tests/hosting-lifecycle.test.mjs tests/hosting-reminders.workerd.test.mjs
```

**6 passed, 0 failed, 0 skipped** (10.25s total; native test 8.84s). Native Workerd/D1 disposable fixture tests disabled-before-schema, absent schedule, unapproved boundary notices, unknown/unpaid/uncaptured/mismatched capture/no-term/cross-site purchase revision, concurrent and repeated ticks, two-site isolation, policy changes, same-term republication, renewed expiry, owner transfer, forced write race between SELECT and INSERT, exact grace endpoints, pending withdrawal and observed tombstone. Fixture rejects all outbound fetches. No real account, provider, payment, deployment, actual user-facing route, migration on hosted data or formal acceptance. The native test worker is a fixture entry point, not a new public product route.

Full repository `npm ci`, `bash scripts/ph0/run.sh`, `npm run check`, `npm run build`, customer/browser suites and independent review were not run in the incomplete local mirror. On fresh complete checkout rerun the focused command and applicable full checks against exact integrated SHA; verify scope/custody and configure a separately reviewed scheduler/recipient seam before use. This slice does not complete REQ-057, guest grace rendering, paid renewal/provider acceptance, Studio continuity, or UX-01.

Rollback: omit optional source/module entirely; no baseline migration changed. If an eventual approved local integration has created queue rows, disable the caller before rollback and preserve valid history under separately approved retention. No production schema application authorized.
