# AT-D02 · Joined local two-owner browser, private preview and independent public delivery boundaries

30 December 2026 IST. Exact #111 reservation [8213172210](https://github.com/Spidy092/shubhavele/issues/111#issuecomment-8213172210). Registered exercise: request different sites through provider/preview URLs and hosts, reuse caches, switch signed-in users on one device; prevent cross-site private/public leakage and omit editing tokens, order details/internal annotations from public snapshots. This adds missing joined current local browser scenario; does not establish hosted DNS/CDN or full formal gate.

## Exact current verification

#728 test-only13156661a4bd02f2a6d0ab36b11cb894a5ef5355, #729 NEVER MERGE exact verifier59383f31563287fbfbe596b6595390ca1489c852 on direct main84a425fccea7d4e0fe9603c79fdc6bb30353f2b9. Exact source/test pins:
- `tests/customer-two-owner-cache-boundaries.browser.mjs` `40b3466ef8b8fc07875add3bbf4debc6934b8d4f`
- `public/app/studio.js` `003f84882766033437b08cc8882ab4f44b4e4adf`
- `src/pages/app/index.astro` `5100c4b94f002e346d30b82ac8b622d342a31861`
- `src/studio/guest-naadu.js` `4dd860340787a041a4af4952bca49f8f5df752f7`
- `workers/application/index.mjs` `2c5fdce55007af57c2c5980e4c650118e2c5824f`
- `workers/application/auth.mjs` `f67b22e64775b347aa7fc4fb5554cc4b5be92787`
- `workers/application/auth-email.mjs` `df4de7f70c917d0cad62e784fb7d85d6542762ad`
- `workers/application/publication.mjs` `d5a71598e5d62f7ac5daf9c42bdd53e5f52f0a00`
- `workers/application/pinned-revision.mjs` `934f1ebe5f4d8dff795d891957549b039f9199cb`
- `workers/shared/invitations.mjs` `11b39107850e47b1b76f49031991f0575ecd19ce`
- `workers/delivery/index.mjs` `5b157d0d27932e8c76526d709330e6dba495c441`
- `tests/fixtures/checkout-provider.workerd.mjs` `7b69269d5a8483c91c90e3d9507b7ef9ab1da3c7`
- `package-lock.json` `7d0ea766868447205925898ca2dcd6b8c37f4f70`

Actual locked Node24.24.0, current native Workerd/Miniflare, disposable D1/R2 with native Better Auth and capture-only fictional email verification, existing isolated synthetic provider, actual separate delivery Worker only published R2, compiled apex-primary42 pages. Real ephemeral local TLS server (provider loopback IP, separate localhost alias fixture only) and real same Chromium profile. No Playwright request routing that would disable cache; separate deny-only local proxy refuses all external connection requests, eight attempted requests denied (no forwarding); no native external egress. No real customer, account, provider, media, production host, payment, DNS or release.

`node --test --test-concurrency=1 tests/customer-two-owner-cache-boundaries.browser.mjs`

Exact [CI52700790357/job163099426873](https://github.com/Spidy092/shubhavele/actions/runs/52700790357/job/163099426873): **1/1 PASS** (6117.542211ms case /6844.108665ms process), zero fail.

## Actual joined assertions

- Two genuinely separately verified fictional ordinary accounts and invitations, each actual synthetic initial order and independent native R2 guest promotion. Per-site visible title/text and distinct hidden annotation, later private draft title saved independently without changing published revision. Actual public HTML exact site-specific publishable fields; absent other site's title/welcome, both hidden annotations/later private drafts, exact fixture internal invitation/user IDs, emails, order IDs, synthetic payment session values and native session-token values. No private preview/API path or script. No real credential content logged.
- Same real Chromium context/profile: actual ordinary UI account A sign-in, own saved-draft list only, own private preview HTTP200/private no-store, distinct other private/hidden text absent. Actual provider A/B/A guest navigations/reload render only correct public site and never show later private title. Different provider paths and ETags. Explicit conditional reuse of A's tag on B returns200 exact B body + B tag, matching A tag returns304 with empty body; public Cache-Control no-cache/must-revalidate. Automatic browser conditional revalidation was **not observed** in this self-signed local TLS run; repeated real browser navigation and explicit conditional requests verified, do not claim automatic browser-cache reuse or CDN.
- Separate real localhost alias test host serves only same actual independent guest path fixture; no app/preview routing on alias. Actual browser context has native Secure HttpOnly cookie at configured loopback provider; alias cookie list empty and actual alias guest requests carry no cookie, both site guest paths correct. This local alias is not a mapped tenant hostname or approved production routing.
- Same actual browser profile normal Sign out A, actual Sign in B, B saved-draft list only; B own private preview no-store and A prior preview navigation now HTTP404/no-store with no private A content, including explicit prior public ETag conditional request. B can still read both public A/B guest snapshots independently. Exact native guest HTML unchanged for both, two synthetic orders/entitlements only, zero page errors.

## Reused independently verified mapped-host and prior scoped evidence

Actual #542 joined local mapped-host test (final corrected #549 [CI52515877571](https://github.com/Spidy092/shubhavele/actions/runs/52515877571) terminal success; no repeat) verified separate synthetic mapped host content/GET/HEAD and wrong-host/foreign mapping denial, no DB in guest, immutable revisions and terminal projection. All eight directly relevant current test, ledger, reservation, materializer, guest-reader, invitation schema, alias SQL and lock blobs byte-identical to #549. This remains separate local synthetic host authority fixture, not mounted ordinary route or live DNS/CDN. #627 cold independent guest visual, #658 stable opaque URL/QR, #665 private media metadata denial and #686 preview inventory fail-closed evidence remain separate; no duplicate tests claimed.

## Residual

No actual hosted provider or custom-domain DNS/CNAME/Worker route/CDN cache key configured/verified in this test; actual dynamic host mapping remains rehearsal-only and separate. Native browser automatic conditional revalidation false in this local TLS scenario; no physical device or browser back-forward cache ownership claim. Stored public output contains only expected fields on tested direct Naadu renderer. Broader hosted/tenant-domain/customer privacy/cache conditions and formal AT-D02 remain open; no new source, policy or authority changes.
