# Root-primary locked Worker cutover — 23 December 2026

Owner selected https://shubhavele.life as the permanent customer/Google OAuth origin. The Cloudflare Pages main artifact is still the previous approved deployment at the time of this receipt; static canonical/CTA changes require the subsequent reviewed Pages release.

## Control-plane evidence

- Account/zone matched the existing Shubhavele resources. Root, live and www Pages domains were active with SSL. No DNS, domain registration, paid service, WAF, pilot or unrelated Worker changes.
- Read-only remote D1 preflight: users=0, invitations=0, payment_orders=0, sessions=0, preview_grants=0, 4 migration rows (0001_auth.sql, 0002_invitations.sql, 0003_payments.sql, 0004_publication.sql). Zero rows written; no migration reapplied.
- Application previous 0ef7b49a-1461-4e26-b8b7-d0e3dd24b92f; deployed c75cc121-8a78-4d2f-a656-228b34c77cff. APP_ENV=production; APP_ORIGIN=https://shubhavele.life; APP_PRIMARY_HOST_TARGET=apex-primary; AUTH_PRODUCTION_APPROVED=false. No provider credentials, auth approval or cron activated in this deployment.
- Delivery previous e95cb847-dad6-4682-8292-6b49c7cdbf33; deployed 5362f099-45dd-4162-b125-cd3e30f6c30a. Both root and live HTTPS /i/* target the same existing PUBLISHED_HTML binding.
- Dashboard zone route table showed all nine routes after reassignment: six application wildcards (root/live /api/*, /preview/*, /share-preview/*), two delivery routes (root/live /i/*), and the exact legacy root /api/auth/capabilities now assigned to shubhavele-live-application rather than shubhavele-test-application. No other resource changed.
- Temporary scoped CLI OAuth logged out after deployment. No credential contents recorded.

## Independent evidence

Root-primary frozen source tested locally with 113/113 customer checks, 9/9 three-orientation browser checks, 2/2 native compiled Worker bundle tests, legal build 1/1, release renderer 8/8 and typed v2 check 487 files, zero errors and warnings. Previous initial Chromium crash retested successfully. Exact provider route inventory verified, but public HTTP journey and real Google sign-in remain unverified; previous cloud public smoke was blocked by edge access controls. No bypass attempted.

OAuth callback is https://shubhavele.life/api/auth/callback/google. Only owner enters Google client ID and client secret on the Worker. Google basic identity scopes do not enforce owner-only testing via the Google Testing audience alone. Do not enable AUTH_PRODUCTION_APPROVED until owner-only gate (if pilot), root legal approval and actual sign-in readiness are proved. Real payments, biometrics, optional ad tracking remain disabled.

Rollback: restore previous application version and live-only application routes, reassign legacy exact root capability to its previous test application; restore prior Pages artifact if needed. Preserve both guest delivery aliases and current D1/R2 data; no destructive database operations.
