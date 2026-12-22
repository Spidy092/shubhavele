# Platform support case desk: non-shipping UX fixture

Checked [review `cfce6e0`](https://github.com/Spidy092/shubhavele/commit/cfce6e09831c4fbe3a2f76d0fedaf1932069e81c).
[REQ-061](../tickets/REQ-061.md) (case-scoped support),
[REQ-113](../tickets/REQ-113.md) (support routing) and
[REQ-060](../tickets/REQ-060.md) (global template administration) remain
Pending. [DEV-07](../tickets/DEV-07.md) remains Partial because existing
Photo Studio purchase provisioning is not platform administration.
[REQ-026](../tickets/REQ-026.md), [REQ-094](../tickets/REQ-094.md) and
[REQ-127](../tickets/REQ-127.md) document separate access controls; this
does not promote any ticket or [AT-G16](../registers/scenarios.csv).

The [UX](../08-experience.md) calls for operator case search and the
[security rules](../12-security.md) require MFA, case scope and audit.
The isolated Playwright fixture exercises only the proposed read-only
presentation, with no application route, network, authentication, database,
actual user or access grant. It reads an exact synthetic reference, not a
name or public URL. The four displayed fields are reference, category,
status and last update. Categories, states and example references are fixture
vocabulary, not policy or a new durable contract.

No case status is displayed until the injected, already-authorized fixture
source returns the redacted summary; an unavailable, unknown or denied
case produces the same operator-facing message. Unknown fields and raw
source errors are not rendered. New selections and context changes clear
displayed data and ask the prior read to stop; a late reply cannot repopulate
the old view even after switching back. No business-state writes, logs,
actions, private media, identities, financial values or credentials.

```sh
CHROME_BINARY=/path/to/installed/chromium node --test tests/operator-case-desk.browser.cjs
```

Synthetic keyboard, state, isolation and layout checks at 320, 360, 390,
768 and 1440px. The fixture requires confirmation of named operator
identities, trusted platform MFA, explicit case/tenant grants and revocation,
field/read-audit retention policy and support purpose (D09/D10/D13) before
any real read or runtime route. Production authorization, tenant queries,
audit storage, provider behavior and a full app build are not verified here.
