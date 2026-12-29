# Team TEST checkout package · not deployed

Controller requested actual Shubhavele product team-only TEST after public Pages 1df94c42. Public product stays publicly viewable; ordinary/public checkout stays disabled. Merged #556 team pilot, SW capability and capture-only contracts reused. This is packaging only: no actual Cloudflare infrastructure, Access application, host, role, roster, secret, provider request or deploy was performed.

## Default deny
`entry.mjs` requires explicit controller-approved runtime flag, staging, private reviewed `TEAM_TEST_AUTHORITY_JSON` (exact origin/namespace/issuer/audience/merchant/fixture offer/individual roster) and actual matching Access JWT plus independently verified isolated app session/subject in the existing pilot. The authority manifest is separate from payment inputs and stored only as a runtime secret; never commit or print roster/credential values. The exact deployment naming pattern is a proposed safe constraint, not an allocated hostname: `https://team-test-<approved-slug>.shubhavele.life`. Reject apex, current public route, workers.dev/preview routes and another namespace. Controller must verify actual DNS/Worker ownership and approved exact host first. No identity or host is inferred from env flags or a browser request.

The executable entry uses the existing guarded app/provider transport and adds a narrow explicit native fetch boundary: TEST key prefix, same configured merchant label, exact server-controlled synthetic integer INR quote, exact official Razorpay API host/operations/authorization, redirect error, no arbitrary headers or URL. Only both existing identity checks and exact order/revision-bound flow can invoke it. Verified team capture produces paid test evidence only, no hosting entitlement/job or guest link. No scheduler/webhook/publication mutation. Default config has no route, no preview/workers.dev, no secrets, no resource bindings and off flags.

## Stage 1 — build/dry-run ONLY now
Use clean reviewed current source at the exact approved commit in a separate checkout, pinned package lock and reviewed installed dependencies. Same **production** Studio source and build target, not a replacement demo:
```sh
SHUBHAVELE_PAGES_SITE_TARGET=apex-primary ASTRO_TELEMETRY_DISABLED=1 npm run build
node deploy/team-test-checkout/prepare-assets.mjs --expected-head "$(git rev-parse HEAD)"
node --test tests/team-test-pilot-package.test.mjs
node --test tests/team-test-checkout.workerd.test.mjs
WRANGLER_SEND_METRICS=false ./node_modules/.bin/wrangler deploy --dry-run \
  --config deploy/team-test-checkout/wrangler.example.jsonc --outdir /tmp/shubhavele-team-test-bundle
```
Use private isolated fresh output paths. The package script copies reviewed `app/index.html` and its exact Studio JS/CSS, checkout module and supported public asset subtrees to `.team-test-dist`; validates exact copied JS bytes against source, excludes unrelated HTML/research/admin/guest, hidden files, symlinks, map/audio files; records sorted SHA-256 and byte-length manifest outside serving directory. No product bytes modified. Current production Studio has the explicit team-test feature, and prelogin/public capability stays off. Inspect manifest and ensure actual required UI files load during native/hosted postflight. No reuse of stale or existing output. The sample deploy config always runs Worker first for all asset requests, disabled workers.dev and preview URLs and no routes. Dry-run only: never run sample actual deployment.

## Stage 2 — controller-only infrastructure gate, NOT authorized to execute here
1. Confirm dedicated available host, owner-approved exact team roster/Access issuer/audience, Access application policy with no bypass/service-token/custom public alias, fresh independently provisioned verified app accounts and approved isolated auth provider. Zero Trust configuration is not assumed. Confirm exact test merchant and new TEST key pair in private secret store; no live key or real product charge. Confirm this is a synthetic offer, not actual ₹1999/12-calendar-month policy.
2. Verify Worker/D1/R2 inventory, names and resource IDs distinct from existing public and local practice data. Use one new namespace and these exact proposed names after approved slug selection. The following commands are a plan only, not run; use the locked Wrangler after authorization, controller verified account and exact isolated names:
```sh
# SLUG is separately approved, NOT a placeholder to execute blindly.
WORKER="shubhavele-team-test-${SLUG}"
./node_modules/.bin/wrangler d1 create "${WORKER}-db"
./node_modules/.bin/wrangler r2 bucket create "${WORKER}-drafts"
./node_modules/.bin/wrangler r2 bucket create "${WORKER}-publication-hold"
./node_modules/.bin/wrangler r2 bucket create "${WORKER}-assets"
```
Record exact returned D1 ID, verify empty isolated DB and separate private R2 buckets (no r2.dev/public custom domain). Never bind production names. Controller supplies private metadata JSON (not secrets) with exact fields `slug,origin,databaseId,databaseName,buckets:{drafts,publicationHold,assets}`; names must match dedicated pattern. Render **inactive** config only, into private external directory with mode0600:
```sh
node deploy/team-test-checkout/render-inactive-config.mjs PRIVATE_RESOURCE_JSON PRIVATE_INACTIVE_CONFIG_JSONC
WRANGLER_SEND_METRICS=false ./node_modules/.bin/wrangler deploy --dry-run --config PRIVATE_INACTIVE_CONFIG_JSONC --outdir /tmp/shubhavele-team-test-inactive
```
Renderer cannot activate or create routes, preview URLs, schedules or provider secrets. Explicitly review absolute entry/static paths, D1/R2 binding names and exact resource IDs. The approved private inactive config remains off even if accidentally deployed, but no deployment should be made before controller approval.

3. Verify restore strategy for new resources and apply current ordinary migration chain only on exact verified isolated D1 binding. Review optional Razorpay TEST schema (separate file). Use the following after controller approval, verified resource/account, schema backup/empty baseline and dry-run; never substitute a production identifier:
```sh
./node_modules/.bin/wrangler d1 migrations list TEAM_TEST_DB --remote --config PRIVATE_INACTIVE_CONFIG_JSONC
./node_modules/.bin/wrangler d1 migrations apply TEAM_TEST_DB --remote --config PRIVATE_INACTIVE_CONFIG_JSONC
./node_modules/.bin/wrangler d1 execute TEAM_TEST_DB --remote --file workers/application/optional-migrations/razorpay-test/0001.sql --config PRIVATE_INACTIVE_CONFIG_JSONC
```
Review the optional migration's atomic execution/trigger compatibility with exact D1 tooling first; inspect schema, constraints and empty data. If CLI cannot faithfully apply its statement boundaries, stop and use reviewed migration procedure. No changes to production migration chain. No automatic signup/verification email or broad app account setup: independently approved team accounts must be provisioned in this isolated auth DB and verified through the existing app login; exact Access subject + immutable app subject + verified email must match roster. No session copying from actual public customer database.

4. Only after explicit activation approval: controller creates distinct exact Access policy, verifies authenticated route enforcement, sets approved private authority manifest and TEST merchant/auth secrets with secure secret-store/interactive input, never as file/CLI arguments. Names: `TEAM_TEST_AUTHORITY_JSON`, `TEAM_TEST_AUTH_SECRET`, `RAZORPAY_TEST_KEY_ID`, `RAZORPAY_TEST_KEY_SECRET`; the separately approved existing sign-in mechanism may require `TEAM_TEST_AUTH_EMAIL_OUTBOX_KEY`, `TEAM_TEST_RESEND_API_KEY`, `TEAM_TEST_AUTH_FROM`. Existing factory checks exact host/roster/merchant/offer; secure runtime config must match `APP_ORIGIN`, `TEAM_TEST_NAMESPACE`, `RAZORPAY_TEST_MERCHANT_REF`, `PAYMENT_PRICE_PAISA`, `TEST_HOSTING_OFFER`, `RAZORPAY_TEST_OFFER_KEY`. Keep live keys absent; no public/customer price mapping. Configure only exact dedicated host via one reviewed custom domain, no wildcard, never apex/www, no workers.dev/preview URLs, run_worker_first true. Actual flags `TEAM_TEST_PILOT_APPROVED=true` and `RAZORPAY_TEST_ENABLED=true` are a separate owner/controller action after all gates; do not modify sample/rendered inactive config automatically. Dry-run exact private reviewed activation config and peer-review before any real deploy command. Record previous target settings and approved deployment version; then only controller deploys exact dedicated Worker with explicit approved private config. Public Pages deployment untouched.

## Stage 3 — postflight and rollback
Anonymous/unlisted/wrong Access issuer/aud/subject/email, signed app mismatch, alternate host, workers.dev/preview, static/API and private data must be denied or ordinary checkout disabled; actual team signed app reaches same Studio and synthetic quote. Verify real Test Mode merchant and exact fixture order; use synthetic Test instruments only, no actual funds. Cancellation, failure, replay, bad signature or unconfirmed provider observation do not grant. Independent captured TEST proof records paid test evidence, no entitlement/publication job/live/guest/share/QR; repeat prevents new payment for the paid test invitation. Existing public app/customer checkout stays off and ordinary public page bytes unchanged. Record exact redacted receipts, no secrets or real customer info.

Any unexpected public access, wrong binding, provider mode, charge, UI or auth: immediately disable isolated approval/provider flags, remove exact dedicated route/disable Worker and revoke Test secret if needed; restore verified prior isolated version or default-deny package, confirm external denial and unchanged public Pages. Preserve isolated test evidence for review, no deletion or migration without approved rollback. No broad DNS/access changes. Controller verifies exact inactive postflight and records source/build/deployment receipts. Actual hosted run is not part of this package.

Primary references: [Cloudflare Worker-first static assets](https://developers.cloudflare.com/workers/static-assets/routing/worker-script/), [Worker previews](https://developers.cloudflare.com/workers/previews/), [Wrangler deploy dry run](https://developers.cloudflare.com/workers/wrangler/commands/workers/), [D1 commands](https://developers.cloudflare.com/workers/wrangler/commands/d1/), [Access JWT verification](https://developers.cloudflare.com/cloudflare-one/access-controls/applications/http-apps/authorization-cookie/validating-json/), [Razorpay Standard Checkout](https://razorpay.com/docs/payments/payment-gateway/web-integration/standard/integration-steps/).

## Current verification claim
Package tests cover default-deny executable entry, authentic fictional Access static gate, exact provider boundary, inactive config and copied source bytes. Independent current native and build/dry-run evidence required. Earlier #556 and SW receipts are separate. No actual resource IDs, merchant credentials, provider request, Access setup, real charge or deployment from this lane.
