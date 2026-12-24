# Studio journey evidence

These results use synthetic local fixtures only. No hosted TEST run or physical hardware acceptance for any row. A browser pass describes the named steps, with synthetic identity and purchase fixtures wherever needed. It does not establish production readiness.

| # | Journey | Evidence and boundary |
|---|---|---|
| 1 | Apply and withdraw | Operations browser exercised response loss after submission, readback, withdrawal, decline and resubmission. |
| 2 | Operator review | Operations browser approved against a seeded verified purchase. Real payment reconciliation remains external. |
| 3 | Activate and sign in | Wrong account and expired link denied. Replacement opened in the same tab, existing verified session activated and reached Desk. Real identity provider login still open. |
| 4 | Staff | Operations browser accepted and removed a project invitation. Team membership changes exercised through the operator roster, including a separate staff revocation while paused. |
| 5 | Client and project | Operations browser created the client and linked project before assignment. |
| 6 | Calendar | Operations browser showed a conflicting crew booking, saved an alternate slot and recovered creation and a reschedule after lost replies. Skipped and repeated wall times were denied, and an overnight transition recorded four elapsed hours. |
| 7 | Cancellation | Operations browser recovered a dropped cancellation response and displayed revision 3 with its recorded reason. |
| 8 | Upload | Review browser created a gallery and uploaded two distinct synthetic proofs with identical filenames. |
| 9 | Selection | Review browser exercised family suggestions, separate couple selection, finalization and a losing approver session. |
| 10 | Album handoff | Review browser exported JSON and CSV, escaped a formula-like filename, rejected the wrong original and accepted the matching bytes. |
| 11 | Design | Review browser placed approved images and froze a proof. Offline worktable exercised drag and two spreads. Chromium also verified rotation, zoom, undo, restore and low-resolution warnings. |
| 12 | Corrections | Separate offline browser returned changes and approval. Restart, stale revision, failed import and replay covered. In a separate local Workerd journey the signed-in client requested a repeated spread. The owner duplicated it and shared a new PDF. Old access and wrong digest were denied. |
| 13 | Delivery | Browser produced PDF and HTML files and retained identical approved PDF bytes after restart. Client approval enabled explicit owner delivery. Client downloaded the revised bytes and lost access after revocation. Hosted delivery remains open. |
| 14 | Suspension | Operations browser suspended during a client save and restored workspace access with individually revoked staff still denied. |
| 15 | Unauthorized | Missing session denied. Private review pass denied after revocation. |
| 16 | Two Studios | Operations browser used two Studio owner sessions with identically named clients. Foreign read, wrong parent, cross-owner rename and stale edit failed. Original project remained intact. |
| 17 | Offline capture | Local synthetic process recovery including five restarts. An offline Chromium harness reopened the paired SQLite intake after 512 bytes and verified one matching copy, intact original and denied access after revocation. A separate two-camera and two-event test recovered a lost acknowledgement without delaying the other event. No physical camera or remote sink acceptance. |
| 18 | Manual QR | Guest browser decoded rendered QR pixels with jsQR, verified the link and requested photos. Owner released each proof separately and paged 13 proofs while switching between two guest requests. A second account could not read it. Returning guest downloaded only the enabled proof. No hardware scan. |
| 19 | Withdrawal | Guest browser tested suppression, withdrawal, repeated request, closure, expiry and pause/resume. Previously saved copies cannot be recalled. |
| 20 | Handover | Isolated Chromium sessions exercised withdrawal, rejection and acceptance against the local policy. Previous account and old permission version lost access. Shared transaction and hosted browser flow remain open. |

## Reproduction

Use Node 24 with root dependencies and the isolated service lock installed. From studio-source run the following with a local Chromium executable.

~~~sh
PLAYWRIGHT_CHROMIUM_EXECUTABLE=/usr/bin/chromium node --test --test-concurrency=1 service/tests/operations.browser.cjs service/tests/guest.browser.cjs
CHROME_BINARY=/usr/bin/chromium node review/worker-browser.cjs
CHROMIUM=/usr/bin/chromium node --test gallery/scale.browser.cjs
CHROMIUM=/usr/bin/chromium node --test qa/private-operations.browser.cjs
~~~

The width assertions check horizontal overflow at 320, 360, 390, 768, 1024 and 1440 CSS pixels on the populated calendar, private Desk, submitted review, Album editor, event management and guest proof panels. These are layout checks on specific states. Other steps execute at their fixture viewports. No claim of full keyboard, assistive technology, device or translation acceptance.

## Gallery scale

Single local run with generated metadata and tiny thumbnails. Times rounded to milliseconds. Recovery succeeded for all sizes. This test exercises the paginated gallery. Real photo import remains capped at 2,500.

| Rows | Images rendered | Mount | Filter | Pick | Scroll | Restore | Heap bytes |
|---:|---:|---:|---:|---:|---:|---:|---:|
| 100 | 20 | 418 | 111 | 93 | 26 | 49 | 2976345 |
| 1,000 | 24 | 36 | 37 | 39 | 29 | 50 | 4020457 |
| 5,000 | 24 | 42 | 71 | 31 | 33 | 54 | 3903091 |
| 10,000 | 24 | 30 | 36 | 72 | 20 | 47 | 6118775 |
