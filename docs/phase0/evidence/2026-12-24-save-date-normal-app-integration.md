# Normal app integration: seven original Save-the-Date private drafts (2026-12-24 UTC)

**Source only, no actual Cloudflare activation.** Builds on the merged original seven source scenes and exact corrected private lifecycle PR63. The root owner directed normal `/app/` customer account integration rather than handing over a test/QA page. This branch adds a genuine guardable app workspace, normal authentication continuation, verified account card list/reopen and exact private preview route. No production variables, domain/routing, live schema, public catalogue, shared recipient links, purchase, entitlement, Cashfree, pricing, storage plan or guest publishing changed. Actual owner evaluation must be independently authorized and verified before enabling the new routes.

## Integration and provenance

- Starting scoped current main `1388791fc37ce9b24d42e05c75fae2c6b0bf8aee`: actual application index preimage `5cdadfa1f59b03cf919ed4ccb4d0c3cf4f8d8079`, normal app Astro source `785f3444ef594fec926373f1832961d6d4d91eba`, existing app JS `b420b9978c02e4ca46fc481cd535f87922351968` unchanged. Current auth preimages retained. Existing V1/V4 invitation registry, source renderer, revision snapshots, payment, publication, operator MFA, Studio and Google auth handlers unchanged.
- Actual `workers/application/index.mjs` dispatches the existing exclusive `/api/save-date/` / `/preview/save-date/` handler after existing primary-host guard and normal auth route. Outside these namespaced routes, the adapter returns null. Default-off route returns private 404; no new public guest route.
- Normal customer dashboard `src/pages/app/index.astro` uses current Shubhavele theme, actual compact two-column original retained artwork tiles, verified account saved card names and version list. Independent `src/studio/save-date-entry.mjs` listens to existing normal `guest-session` event + focus/visibility/pageshow; checks native capability with exact pins and matching owner before showing, checks again before displaying awaited saved rows; account switch/missing capability clears private UI. Existing normal invitation app JS untouched. No dummy QA/owner dashboard.
- Editor uses named return `/app/?saveDate=<one-of-seven-ids>`. Only these exact fixed ID values are allowed and only when no conflicting invitation, payment, reset, Studio/Admin or other entry state is supplied. A tab-local 30-minute continuation marker permits return even when the existing auth callback drops the query. No arbitrary external URL or credential in storage, no change to Google/password endpoints or callback rules; actual Google provider callback is not tested. A verified matching account/capability is required before navigation. Standard sign-in can happen before account claim; local-only anonymous preview/recovery remains supported in local development; canonical owner-evaluation deployment would be verified-account only until launch/privacy/rights approval.
- Direct saved card link `/api/save-date/editor/<template>/?draft=<owned-uuid>` opens the specific validated owner draft. Existing unclaimed tab drafts are retained, no silent overwrite; another account's draft not returned. Exact private freeze and old bytes unchanged; previous independent Kannada visual/fit, no-JS, failure and account interruption fixes remain.
- Explicit default-off production owner evaluation gate `SAVE_DATE_PRIVATE_RELEASE` at canonical `https://shubhavele.life` with existing apex primary-host and AUTH_PRODUCTION_APPROVED flag, exact existing schema/template/renderer/source SHA pin, nonempty known template allowlist, verified single owner subject ID, independently approved reference, start/end timestamps. Wrong/missing/expired manifest, staging, wrong host, unsupported template or different account is denied. No owner ID or authorization reference fabricated; no public mode in this implementation. Existing `SAVE_DATE_PRIVATE_DRAFTS=true` only under explicit loopback development for native tests.
- Native D1 statement-time fence checks exact Better Auth session subject, verified account, native session expiry (ISO TEXT or trusted integer), and evaluation expiry. Every owned query, claim, CAS update and frozen revision insert uses the fence, plus recheck before returning asset bytes. Authentication revocation after validation but before write cannot mutate. The previous optional draft/revision schema is unchanged; asset pack is exact content-addressed retained seven illustrations and original fonts (PR63 manifest). Verified owner-only private route uses no public/share or payment authorization.
- Canonical production-shaped mode was tested only in synthetic Workerd with local real verified sessions; fixture translates test-only loopback request Origin to canonical Origin inside the isolated test wrapper because Miniflare rejects a remote Origin header before Worker dispatch. Application handler retains strict same-origin denial for mutations and cross-site requests.

## Actual executed evidence

Using existing installed dependencies and exact source artwork pack:
```
# Build real normal app with repo Astro configuration; exact source fixture built two app routes.
npm run build
SAVE_DATE_SOURCE_DIST=/path/to/exact-pr51-source-dist \
SAVE_DATE_CAPTURE_DIR=/tmp/save-date-normal-captures \
PLAYWRIGHT_CHROMIUM_EXECUTABLE=/path/to/chromium \
node --test tests/save-date-account-integration.workerd.test.mjs
SAVE_DATE_SOURCE_DIST=/path/to/exact-pr51-source-dist \
PLAYWRIGHT_CHROMIUM_EXECUTABLE=/path/to/chromium \
node --test tests/save-date-private-lifecycle.workerd.test.mjs
PLAYWRIGHT_CHROMIUM_EXECUTABLE=/path/to/chromium node --test \
tests/customer-invitations.test.mjs tests/navigation-renderer-v4.test.mjs \
tests/navigation-renderer-v4.browser.mjs tests/hidden-duplicates-publish.browser.mjs \
tests/navigation-release-lifecycle.workerd.test.mjs
```

- Normal integration **3/3 passed (17.93s)**, zero skipped/failures: actual normal shipped account page and real Better Auth email verification/password sign-in form, native cookie flow on local HTTP server, recognized Save Date return even when callback-like URL drops query, local anonymous draft preserved across sign-in, private claim, freeze, normal dashboard actual saved card list and reopen with cleared sessionStorage and exact draft link, original guest reveal/keyboard, same-origin only, real sign-out and different verified account isolation; no horizontal overflow across 320/360/390/768/1440 and scoped axe zero. No external requests, real payment or real identity. Default-off, manifest version/owner/template/expiry validation, absent/expired session denial, revoked session before native claim/update/freeze statement (no write), prior frozen bytes unchanged after edit, stale update conflict and old invitation V1 creation unchanged executed.
- Previous seven private lifecycle **2/2 passed (37.51s)**, zero skips/failures. Previous native fixture's expected sign-in URI deliberately updated to named fixed continuation, all other tested behavior preserved: lost claim, account recovery/cache masking, short/long Kannada separation, all original editor/frozen guest pages, no-JS and reduced-motion.
- Existing independent V1/V4/hidden section navigation regression **16/16 passed (15.14s)**. All 29 legacy renderer outputs byte-identical, frozen version selection and visible/hidden section behavior preserved. No paid publication or customer charges executed.
- Scoped actual Astro build of normal app/operator pages succeeded (2 pages) and strict `astro check --minimumSeverity error` result 7 files, 0 errors. Full repository deploy and actual device/cloud/Google/payment acceptance remain open.
- [Actual normal account entry screenshot (390px)](save-date-normal-app-review/account-390.webp) and [actual private frozen guest screenshot (390px)](save-date-normal-app-review/guest-390.webp), fictional content. Original seven design artwork remains unchanged, no speculative images.

## Required release integration after independent review

1. Owner and rights manifest approval for exact seven allowed IDs, sourceRef, operator-approved bounded evaluation window and exact real verified account ID. Do not guess the owner ID or create synthetic owner dues.
2. Apply prior optional `save-date-private/0001_save_date_private.sql` after auth schema to authorized verified environment; provision exact pinned R2 art/font digest pack using existing authoritative source artifact. Validate pack read and restore before activation; never copy arbitrary public path into a frozen revision. No changes here to actual D1/R2/config.
3. Enable explicit approved canonical owner-evaluation manifest only after root authorization; verify actual normal app/password/Google link behavior, owner alone sees cards, signed-out/other account denied; disable gate on expiry and retain existing paid invitations and original root routes.
4. Full customer launch remains separate: real owner decisions for shared preview/recipient quota, public product rights and manifest, payment/Cashfree entitlement, hosting/publication and renewals, account erasure/retention, actual guest availability. Owner evaluation deliberately private; source does not authorize charge or public access.

No existing requirement count is marked complete simply from this source commit.


## Independent integration review follow-up

The reviewer identified three client authority/recovery issues despite the server gate already failing closed. This still-unreleased candidate corrects them: revalidate the fixed continuation marker expiry at the exact navigation moment; require complete exact current capability pins, known template allowlist, art digests and private-only modes/flags before rendering editor account content, including when the same account loses the selected scope; check the same full fresh dashboard capability after awaited draft reads and clear/reload the design list if scope changes, rather than leave stale private links. No new business authority or live gate.

Actual normal application browser regressions exercised:
- a real existing account editor with selected Rose Post scope narrowed to another approved template while active; prior account names, preview and list concealed, same-account reapproval recovers the saved card without deleting it;
- a practical dashboard scope change between first capability and actual saved-list read: only the fresh allowed First Flame tile appears, no prior Rose Post or private names;
- a fixed continuation valid when the app initializes but expiring while actual capability response is held: no redirect, marker cleared, normal dashboard remains. This is a synthetic browser-clock test of expiry, not an external credential or route.
Final author normal integration rerun **3/3 passed, 0 skips, 13.72s**, with all previous real password/session/owner/old route tests retained. Independent retest of corrected revision required. No changes to existing original app auth or invitation behavior.

Final prior private lifecycle regression after these same corrections: **2/2 passed, 0 skips, 43.07s** (all seven original editor/guest pages, prior account outage and switch recovery, Kannada layout, frozen revision and no-JS retained).
