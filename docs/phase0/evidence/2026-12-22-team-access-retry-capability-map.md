# Operator capabilities and Team Desk access retry

Pinned [review `426b4e6`](https://github.com/Spidy092/shubhavele/commit/426b4e6abdb5f2fa3ed4ccd4bcc14e2742172582).
These are repository and local-fixture findings, not hosted operations or a change to the [work register](../registers/work.csv).

| Capability | Agreed boundary and observed state |
|---|---|
| Studio purchase fulfilment ([REQ-127](../tickets/REQ-127.md), D16-A) | **Partial, local verification.** Current [Studio Worker](../../../studio-source/service/worker.mjs) resolves the verified session and active fulfilment operator, checks the separate verified purchase, and provides pending setup, activation status, issue/explicit replacement, and team membership add/revoke. The [owner screen](../../../studio-source/service/owner-activation.mjs) supports the approved single-use 24-hour link. That expiry does not expire an activated account. This is not a platform MFA or cross-tenant support permission. |
| Global template admin ([REQ-060](../tickets/REQ-060.md)) | **Pending.** Current renderer pins, catalogue and separate Studio fulfilment do not provide a platform-authorized template validation/release/retirement console. D09/D10 and REQ-004/005/006 still apply; approved older paid editions remain pinned. |
| Case-scoped support ([REQ-061](../tickets/REQ-061.md)) | **Pending.** Owner retry and Studio activation do not let support impersonate customers, seize a project or read photos, charge, refund or change live content. D09/D10/D13 must approve named role, MFA, per-case scope, data and audit boundaries. |
| Support routing ([REQ-113](../tickets/REQ-113.md)) | **Pending.** Creative, hosting, billing and privacy responsibilities still require explicit assignment and scoped support. Do not infer these from a purchase reference, public URL or Photo Studio team role. |
| Platform dashboard ([DEV-07](../tickets/DEV-07.md)) | **Partial only for the separate Studio fulfilment precedent.** Case/support authority, platform template release and changes to business policy are not unlocked by Team Desk access. Nothing here changes purchased terms. |

## Local regression: access lost during a team action

The exact pinned Team Desk received a real local 403 after the synthetic
operator assignment was withdrawn between Prepare and Issue. The team form
was hidden, the retry button was also hidden, and old purchase context stayed
in the hidden form. The existing access check can now be reached by keyboard
without reloading: on 401/403 the page blanks prior details and activation
context, moves focus to **Retry access**, and requires fresh authorization.
That button only checks the session; it never prepares, issues or replaces
a link. Explicit 409 and uncertain-write recovery retain their existing paths.

```sh
CHROME_BINARY=/path/to/installed/chromium node --test studio-source/service/tests/team-access-retry.browser.cjs
```

The synthetic native Workerd/D1 and 320px Chromium test covers the ordinary
403 and restored authorized session, a signed-out 401 followed by a denied
read-only retry, no replacement or generation change,
no link in the browser, cleared form/context and zero external requests.
No real sign-in/MFA, purchase, email, policy, permission, route,
deployment or field acceptance is implied.
