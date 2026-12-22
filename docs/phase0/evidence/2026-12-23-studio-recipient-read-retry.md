# Local Studio · Reopen an interrupted private proof read

**Scope:** A degraded-mode client recovery prerequisite for DEV-29 and REQ-118. Not a formal or hosted pass for AT-G04, AT-G05, AT-G17 or AT-G20.

On [6c3f6fb](https://github.com/Spidy092/shubhavele/commit/6c3f6fb82a47693fbe3dd33a00ae1c0daf3938df), recipient blob `435b367f40f2db959244a2da9017517ee65ba18c`, a legitimate issued private proof link encountering a temporary HTTP 503 discarded the visible review and showed a blank pass-entry form. The original fragment was correctly removed from the address bar, but the reviewer had no way to use the currently held pass without reopening the original message.

For temporary review metadata-read failures (5xx or transport failure), the app fails closed and exposes one explicit **Retry private review** action. It reuses only the pass already held in the current page's memory and repeats only the metadata GET. The Worker checks that pass again. There is no new token persistence, fragment exposure, automatic replay, grant, cached proof, or change to selection/approval rules. A definitive denial clears the held pass and does not present Retry. Repeated temporary failures focus the retry button; successful recovery returns keyboard focus to the selection tally.

## Rehearsal

```sh
CHROME_BINARY=/path/to/chromium node studio-source/service/tests/staff-browser.cjs
node --test studio-source/service/tests/private-review.test.mjs
git diff --check
```

The real local purchased Studio and recipient workflow uses disposable Workerd/D1/R2, synthetic identity fixtures and a synthetic photo. The browser injects a 503 and then a transport failure only on the recipient metadata GET. Keyboard retry reads the exact proof after recovery; no proof controls, stored pass, URL fragment or recipient writes appeared during the failed reads. Normal selection, approval and exact approved receipt still work after recovery. After real Desk revocation, an initial temporary failure followed by a manual retry remains denied and shows no proof or approval control.

This does not verify real hosted outage handling, field devices, invitation-template version pinning, vendor delivery, archival/retention, or designated approval and handover. The formal Phase 8 pilot and D10/D13/D23 decisions remain open.
