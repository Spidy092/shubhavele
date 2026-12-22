# Phase 5 review: durable album selection pin

Scope: DEV-12 and DEV-13, private internal service only, against review commit `b485e5b8a0562ce5670ec676279085a2673fbc90`. The verified-original descriptors and authorized album record must come from trusted server-side code, never browser JSON.

The dedicated Photo Studio database can now pin the approved gallery, exact revision, couple-final grant and a versioned digest covering ordered verified original asset/version IDs, hashes and frozen filenames. It does not store private source URLs or review photos. Concurrent writers cannot replace a pin; a replay of the same source is idempotent. An active membership and matching studio/project are rechecked during the write and read. A revoked reviewer cannot use a pin to gain file access; no HTTP route is added.

Apply `studio-source/service/review-schema/album-selection-pins.sql` **only to disposable test databases**, after private studio migrations 0001 and 0002. It is intentionally not an automatic migration. Adoption requires coordinated schema review; throw away the fixture to roll back the experiment.

Local verification, Node 24.24.0 and Miniflare 5.20261210.0:

- `node --test studio-source/service/tests/album*.test.mjs`: 11 passed, including six new SQLite tests; close/reopen, concurrent retries, competing revisions, membership change between read and write, scope and original/proof distinction.
- `node --test tests/studio-album-pin.workerd.test.mjs`: one passed. A synthetic local Worker saved, retried and read the pin on real Workerd's local D1 binding; revocation hid it, and the no-egress capture stayed empty.

No server catalogue of verified originals, hosted layout save/load, cross-device review, designated album approver, durable print order, or production delivery is established here. The separate corrections/handover policy (D13) and retention/rights policy (D10) remain open. No deploy, live Cloudflare resources, customer photos, print order, or paid integration was used. No app UI changed: a physical phone, full-site build, Playwright UI and print-lab acceptance were not run in this isolated slice.
