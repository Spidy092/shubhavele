# Offline direct and Studio counts · REQ-065 / REQ-117

This is a local acceptance rehearsal, not an analytics integration. No browser, Worker, database, beacon, SDK, real user data or billing account participates. Do not send production records to it. Both requirements and AT-G19/G20 remain open. Its input vocabulary is **proposed for fictional QA only**, not the approved telemetry schema, consent model, retention policy, launch target or definition of conversion.

## Execute

```sh
node scripts/qa/funnel-report.mjs --synthetic < tests/fixtures/operations/funnel.json
node --test tests/funnel-report.test.mjs
```

The CLI reads a bounded JSON document on stdin only with the explicit flag. Without the flag it does not read stdin. There is no background registration or data export. It returns aggregate counts to stdout only on success. Unknown fields or events, unexpected audience, invalid handles, overlapping declarations and contradictory facts reject the entire batch without echoing input. The 512 KiB input and record limits bound the offline rehearsal, not business quotas. Reports are per supplied batch, not durable or cumulative.

## What a count means

- Every fixture declares its direct or Studio origin and one or more locally assigned numeric handles for **one** account, invitation, approval cycle, order, site, upload, search or dispute. A handle has exactly one meaning inside the single fixture. Aliases describe an explicitly known transfer or interaction with the same unit; they are not actor IDs. Do not derive sharing, permission, or real tenant mappings from this.
- Each unit contributes at most one count for each discrete fact code. Two retries of one failed payment count as **one order with a checkout failure**, not two failed attempts. A later successful confirmation counts separately in the successful column. Two genuinely distinct orders count separately. Review/rework counts are per declared approval cycle, not per click or staff member.
- A fact carries only the unit handle, a positive local revision and an enumerated code. Duplicate deliveries of a revision are harmless; a conflicting replay fails closed. No names, monetary amounts, emails, private links, project titles, timestamps, face vectors or image data appear in the report.
- `published` is distinct from `currently_live`: a failed republish does not withdraw a previous publication. A later expiry or successful republication supersedes earlier state even when the fixture delivers facts out of order. This is a report about the fixture; it is never authority to publish, authenticate, grant access or charge.
- The example contains a direct and a Studio order, a Studio approval loop, redelivery after a handle change, out-of-order expiry and a failed republish. Expected: direct confirmed=1 and currently live=1; Studio confirmed=1, previously published=1 and currently live=0.

## What remains

No production collection, persistence, legal/consent decision, notification, actor linkage, timing/percentiles, volume metrics, actual conversion rate or dashboard. D09/D10 and the approved collection boundaries, durable authority for identities, operation-level receipts, denominators, retention, access policy and independent end-to-end verification are separate dependencies. The direct/Studio split does not imply permissions. Deployment, provider tests, physical devices and other product checks are not passed by this report. Rollback is removal of the local script, fictional fixture, tests and Phase 8 runner entry; no migration or live state exists.
