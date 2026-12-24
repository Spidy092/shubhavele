# Native owner dashboard — authorized read-only operational overview

**Date:** 2026-12-25 IST · **Scope:** UX-01 quality improvement to the existing native `dashboard.read` summary. Source-only, not a new grant, production rollout or requirement acceptance.

## Verified before / after

The original actual authorized dashboard used a single plain definition list of eight totals followed by inline links; it also displayed the operator email. Independent review refined three labels to match precisely what the unchanged SQL counts: **Application accounts** (all user rows including owner), **Saved invitations** (current saved rows, not lifetime creations), and **Publication jobs in retry** (retry-state rows only). The replacement is integrated into the successful native owner HTML route, not a stand-alone mock or a second route. The existing application and separate operator-service D1 databases, actual Better Auth password/TOTP proof, authorization/audit contract and summary query are unchanged. The legacy Access operator renderer is unchanged; JSON API values and keys are unchanged. The new HTML does not expose the operator identifier.

- **Hierarchy:** Invitation creation vs. unexpired live publication records first, followed by genuine account and delivery metrics, genuine enabled tool routes and an explicit data coverage boundary.
- **Truthfulness:** No trend, revenue, uptime, count of pending customers or studio usage is invented. Private media is the application database's recorded bytes, not full account storage. A real zero is shown as zero; an unavailable/invalid count is labelled unavailable, not zero; summary read failure uses the existing 503 entry and retry route. Links do not grant individually scoped permissions.
- **Access:** All data requires fresh password+TOTP owner assurance, the exact existing dashboard grant and durable operator audit. Refresh again checks scope and proof; no broad access to pricing, support, templates or other resources is implied. Owner setup, password/Google configuration, permissions, deployment, pricing, payment and customer/Studio data are not modified.

## Design sources

Reviewed 2026-12-25 IST: [Carbon dashboard guidance](https://v10.carbondesignsystem.com/data-visualization/dashboards/) for prioritized measures and visual hierarchy; [Carbon empty states](https://www.carbondesignsystem.com/building-blocks/core/patterns/empty-states?trk=article-ssr-frontend-pulse_little-text-block) for distinguishing no records from unavailable information; [USWDS data visualizations](https://designsystem.digital.gov/components/data-visualizations/) for semantic accessible alternatives; [WCAG Reflow](https://www.w3.org/WAI/WCAG22/Understanding/reflow.html) and [WCAG target size (enhanced)](https://www.w3.org/WAI/WCAG21/Understanding/target-size.html) for 320 CSS px reflow and meaningful targets. The existing Shubhavele entry / UX-01 brand palette and local approved brand asset remain consistent; no imported competitor UI, libraries or scripts.

## Execution evidence

Native test fixture: actual disposable app + operator service D1, complete current app migrations, real credential hashing and native Better Auth TOTP enrollment/challenge, no network/provider accounts, synthetic records only. The current main fixture matches 51 untouched runtime source blobs. The two dashboard source changes and new test are the intended patch.

- Existing native TOTP/authentication/authorization suite: 7/7.
- Existing legacy private Access/permission/audit suite: 6/6.
- New actual integrated summary test: 1/1, including exact eight-key API result, persisted synthetic database counts, denied guest/nonowner/password-only/disabled scope/revoked scope, authorized tools off empty state, no actor/private contents, HEAD, required cache/CSP protections, unavailable/zero states, server read error 503 recovery.
- Chromium 158.0.8127.0: 320/360/390/768/1440 CSS widths, exact UI data, no horizontal scroll, keyboard skip, action target at least 44 CSS px, simulated CSS 200% zoom at 768, no external navigation or requests. axe-core 4.14.1: five WCAG 2 and 2.1 A/AA scans, zero reported violations (not complete accessibility certification).

Synthetic captures: [320px](native-admin-dashboard-ux/dashboard-320.webp), [390px](native-admin-dashboard-ux/dashboard-390.webp), [1440px](native-admin-dashboard-ux/dashboard-1440.webp). Screens show synthetic counts only, no real users, identifiers, credentials, customer data or provider information.

```sh
SHUBHAVELE_TEST_CHROMIUM=/path/to/chromium \
SHUBHAVELE_HISTORY_AXE=/path/to/axe.min.js \
SHUBHAVELE_ADMIN_DASHBOARD_SCREENSHOTS=/tmp/native-admin-dashboard \
node --test tests/native-admin-dashboard.integration.test.mjs
node --test tests/operator-native-totp.workerd.test.mjs tests/super-admin.workerd.test.mjs
```

Independent review and CI remain to be completed. No live enrollment, scope or deployment was performed.
