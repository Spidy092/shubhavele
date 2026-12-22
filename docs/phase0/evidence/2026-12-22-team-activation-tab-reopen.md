# Team Desk: close and reopen with an issued activation

[REQ-127](../tickets/REQ-127.md) / D16-A, pinned review
[`795e320`](https://github.com/Spidy092/shubhavele/commit/795e320610049ee56be01910ef11d1e306d1cece).
Builds on the [lost issue reply test](2026-12-22-team-lost-issue-reply.md).
Only the existing synthetic browser check is extended; no runtime, role,
route or activation policy changes.

Close the actual Team Desk tab while the fictional activation link is
visible. Keep the same browser context and open a new tab. It has no
copied details or link and sends no business mutation until explicitly
checking the same synthetic purchase. The existing idempotent Prepare
action shows issued status and the exact stored expiry, not the raw link.
The issuing generation, receipt history and expiry stay unchanged;
the measured window is exactly **86,400 seconds** and replacement
still requires acknowledgement.

A second closed-window case moves only the fixture's issued and expiry
timestamps backward while preserving the 24-hour duration. Fresh tab,
explicit status check: the page shows **expired**, no raw link and no
automatic renewal or replacement. Neither status check grants membership.
The test does not retain or print a raw token; it does not wait a real
24 hours or simulate owner consumption at the exact expiry instant.

```sh
CHROME_BINARY=/path/to/installed/chromium node --test studio-source/service/tests/team-access-retry.browser.cjs
```

This is 320px Chromium with native local Workerd and disposable D1,
a synthetic verified session adapter and no external traffic. It is not
real sign-in, hosted route, MFA, production email, purchase or platform
admin acceptance.
