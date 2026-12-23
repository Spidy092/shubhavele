# Locked final-host Workers: deployment receipt and rollback boundary

Recorded 23 December 2026. This is an infrastructure deployment, **not** a sign-in, payment or customer-launch sign-off. Do not infer public endpoint health from provider deployment receipts.

## What changed

The deployment coordinator confirmed the final hostname `live.shubhavele.life` was already attached to the existing Pages project (Active/TLS), and used two new, separately named Workers. Pages continues to own the hostname and all non-matched paths. No apex, pilot or wildcard routes are part of this change.

| Worker | Exact HTTPS routes on the final hostname | Version, Cloudflare control plane | Bindings |
|---|---|---|---|
| `shubhavele-live-application` | `/api/*`, `/preview/*`, `/share-preview/*` | `0ef7b49a-1461-4e26-b8b7-d0e3dd24b92f`, 100% | New live-app D1; dedicated private draft, publication and asset R2 buckets |
| `shubhavele-live-delivery` | `/i/*` | `e95cb847-dad6-4682-8292-6b49c7cdbf33`, 100% | Only the publication R2 bucket |

No Worker Custom Domain, catch-all, workers.dev preview, cron or public R2 bucket. Password and Google authentication are deliberately off. No merchant credentials, checkout, real biometric processing or real customer test.

**Database before backend.** Coordinator applied four reviewed application migrations in order to the fresh D1 database `shubhavele-live-app`, before exposing the new application Worker. Readback: 16 tables, 15 indexes, SQLite quick check OK, no foreign-key violations, and zero users, invitations or orders. These are point-in-time readback counts, not a promise of ongoing emptiness.

| Migration | SHA-256 checked in release preparation |
|---|---|
| `0001_auth.sql` | `b69a7c33ee9887330fd5752b1ebf75fdb2a492b991a4d33bbb39246b6d0ddb57` |
| `0002_invitations.sql` | `ccb50813ebcbcccb4a9a115df61d9160256fd846b0b553156b7fff70ececc213` |
| `0003_payments.sql` | `7678964f28fab804b094206acb993dae5cb5b90c9e4a4b8e7b911667014e6d70` |
| `0004_publication.sql` | `b6310d6598637f16d0b5ddbdf7db7a03a6f4475cfb9e9e189b489f69f9df7530` |

## Which revision and what was tested

- Official repository pin `f43b97903cf37ab4488df681142237ce1c81eac7`. PR #5 next advanced to `24de00928771847bd5504454bfbbd4354998f178`; its 45 changed paths did not change the Worker entrypoints, transitive Worker source, migration files, JS manifest or package lock.
- Actual Node 24, locked Wrangler 4.173.1 bundles, not synthetic substitutes. App entry `workers/application/index.mjs`: SHA-256 `dc8484f3a01a2cf56404d589b7860fbf847ce8ff33fd1fcf8e2eaa226aa7d5f6` (1,986.32 KiB, 377.71 KiB gzip). Delivery `workers/delivery/index.mjs`: `47ef558fbc2f18396453a925cb4f51fac341fd60e6ba9f2d99b2d3449b0dd60c` (3.08 KiB, 1.30 KiB gzip). These are pre-upload dry-run bundle digests; the separate version UUIDs above are provider confirmation, not a downloaded-artifact byte comparison.
- Local Workerd smoke against those actual bundles and production-disabled settings: four migrations on disposable D1; auth capabilities JSON had Google and password off; template endpoint returned 29 entries with checkout/payment-status/shared-preview features off; signed-out invitations returned 401; a nonexistent guest invitation returned 404 with no-store; external requests: zero. This is not end-to-end Google, production sign-in, payment, hosted invitations, or public routing proof. 29 registry entries do **not** mean 29 fully editable templates.
- The coordinator’s public shell request received **Cloudflare error 1010**. That edge refusal is neither Worker health evidence nor evidence the application failed. Do not retry with a disguised client, weaken protection or change firewall rules. A normal authorized browser check must separately confirm final-host HTML versus JSON, content types, signed-out behavior, guest 404 and Pages fallback, then record timestamp and response classifications. Do not sign in, publish or charge to run these read-only checks. No access token is stored in this receipt; the temporary scoped login was closed.

## Rollback if required (not performed)

1. Record current versions, **individual** route ownership, protected origin and latest D1 bookmark/backup status. Stop if the namespace or owner differs from this receipt. Do not assume a usable backup or previous stable version exists. Keep secrets out of incident notes.
2. These are the initial Worker deployments. If no previously accepted version exists, rollback to an imagined older version is not possible. For a first-release route problem, the authorized operator can detach **only** the affected exact routes after an impact review: Pages will handle those paths again and may serve catalogue HTML, not functioning APIs. Treat that as a backend outage, not restored functionality. Prefer a tested fail-closed maintenance response if customers are using the host. Do not remove the Pages custom domain or other hosts.
3. For later releases with a verified known-good version and compatible bindings, the operator can restore that exact Worker version, separately per Worker; verify the resulting 100% version and smoke the affected routes. Worker version rollback **does not restore D1/R2 or a Pages deployment**. Keep previously accepted binding resources and migration compatibility through rollback.
4. Keep D1 and all three buckets intact. Do not delete databases, reverse SQL, restore over records or roll back an invitation version as a substitute for code rollback. Data recovery requires a separate incident decision, recovery point, impact assessment, explicit authorization and restore verification. No D1 Time Travel restore or R2 restore was tested here.
5. The static Pages release is independent. Do not tag today's apex-targeted artifact as final-host eligible: require the integrated final-origin selector, final-host robots/sitemap/canonicals plus consent/privacy guards, independent review, and a normal-browser check after release. Do not change or roll back other properties.

Official references checked 2026-12-23: [Workers routes](https://developers.cloudflare.com/workers/configuration/routing/routes/), [Workers rollback limits](https://developers.cloudflare.com/workers/versions-and-deployments/rollbacks/), [D1 Time Travel](https://developers.cloudflare.com/d1/reference/time-travel/), [Cloudflare 1010](https://developers.cloudflare.com/support/troubleshooting/http-status-codes/cloudflare-1xxx-errors/error-1010/).
