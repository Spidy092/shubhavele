# Team Desk: when activation was recorded but the reply was lost

[REQ-127](../tickets/REQ-127.md) / D16-A, pinned
[review `5b0483d`](https://github.com/Spidy092/shubhavele/commit/5b0483d8420a38e18fbf00692483231e9c9a5016).
This extends the existing 320px local Team Desk access exercise, not the
Worker, role rules or activation policy.

One deliberate synthetic **Issue** passes through the real local Worker
and returns 201 upstream; the test browser loses that response. The
fixture discards the response without inspecting the raw link. Native D1
still has generation 1 and exactly one issuance receipt. The team page
does not show a link or automatically retry. After the operator explicitly
prepares the same purchase again, it reports that a link was issued but
does not retrieve it. Replacement remains disabled until explicit
acknowledgement. Clicking once records generation 2 and one additional
issue receipt. The studio owner is not granted membership by either step;
a previously separate activation action is still required.

```sh
CHROME_BINARY=/path/to/installed/chromium node --test studio-source/service/tests/team-access-retry.browser.cjs
```

The test uses existing synthetic identity and purchase bindings and
disposable Workerd/D1, with no external requests, real credentials,
notifications, new privileges or production activity. It is not evidence
of a real connected studio, auth/MFA acceptance, link delivery or a
platform support/admin console.
