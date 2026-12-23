# Price administration review UI (private)

This additive supplement follows the private price preflight. The HTML and script are under `tests/fixtures/price-admin`; they are not in any Astro pages, public assets, Worker entry, deployed service or real identity system.

The browser test uses a loopback-only HTTP bridge backed by the actual isolated price ledger. The UI has explicitly named fictional simulated roles; this is not an authentication mechanism. A blank new-price field accepts decimal INR typed by the operator and converts exactly to integer paise. The version history shows state/revision and exact active-to-draft comparison. It supports create, edit, separately authorized review, activation, retirement, and copying a retired version to a new draft for review. The old version is never silently reactivated. Errors force a current server-side read or clear the view if access is unavailable. Refresh is explicit. No amount is proposed to or charged to a customer.

Native test executed all five widths (320, 360, 390, 768, 1440): keyboard create, amount edit, unauthorized review/activation rejection, separate reviewer, current activation, retirement, historical-copy review and reactivation of a **new** version. No horizontal overflow, unauthorized interface loses values/controls, zero browser errors and external traffic. Actual fixture ledger is used; no browser storage of policy or user data. The production admin/SSO permission and pricing-to-checkout integration are still not configured.

Run:

```sh
node --test tests/price-admin-preflight.browser.mjs
```
