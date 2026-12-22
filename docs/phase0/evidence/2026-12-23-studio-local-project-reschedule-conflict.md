# Local Worktable · Reschedule without losing a newer project edit

**Scope:** Browser-local project dates and queue stages only. This is bounded evidence for DEV-09 and REQ-096, not an accepted booking, staffing, payment, cancellation or hosted-workspace flow.

On review commit [5b0483d](https://github.com/Spidy092/shubhavele/commit/5b0483d8420a38e18fbf00692483231e9c9a5016), a normal date change in an older Edit project tab silently restored the previous stage and venue after another tab had successfully changed them. Native Chromium reproduced the overwrite from Projects at 320px and Overview at 390px.

The form now reads the saved project when it opens and retains that exact baseline for Save. Updating still uses the existing per-project lock when available. If the saved record differs from what the operator opened, Save leaves it untouched and reports the conflict while leaving the typed inputs visible. The operator can copy the changes, cancel, reopen the current saved details and reapply the date. There is no automatic merge, additional role, storage field or schema. The ordered no-lock case compares before writing but does not prove atomic writes.

## Rehearsal

```sh
CHROMIUM=/path/to/chromium node --test --test-concurrency=1 \
  studio-source/web/project-reschedule-conflict.browser.cjs \
  studio-source/web/stale_project_edit.browser.cjs \
  studio-source/web/overview_project_removed.browser.cjs \
  studio-source/web/stale_client_link.browser.cjs
git diff --check
```

The focused test uses two tabs with a fictional linked client. It exercises normal date entry and a competing stage/venue save, proves that the denied write changes nothing in the persisted project, then reopens even from an older rendered page. Explicit reapplication changes only the date. The same linked contact and new stage/venue survive and the project appears in the correct stage filter. No external requests or uncaught page errors were observed in the passing fixture.

This does not test calendar availability, same-slot assignments, external booking references, infrastructure purchase, or audit details of cancellation. Hosted access and real projects are excluded. Roll back by reverting the two local Studio modules and the regression/evidence; no data conversion is needed.
