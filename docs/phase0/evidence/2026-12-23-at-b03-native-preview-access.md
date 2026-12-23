# AT-B03 · Native browser preview access, frozen revision, withdrawal and expiry

**Review pin:** [`426b4e6abdb5f2fa3ed4ccd4bcc14e2742172582`](https://github.com/Spidy092/shubhavele/commit/426b4e6abdb5f2fa3ed4ccd4bcc14e2742172582). **Independent recommendation:** **Passed locally for the verified-email preview mode exercised by this exact test.** This evidence does not update the execution register, approve a sharing policy, or imply hosted or requirement-level acceptance.

## Exact registered action and expected result

[AT-B03](../registers/scenarios.csv) action: “Open a draft/preview link as its owner, a permitted reviewer, an unauthorized viewer and after preview revocation/expiry.”

Expected: “Access follows its explicitly chosen mode; a private preview cannot become public through URL guessing, APIs, social metadata or cache reuse. Public demo previews use synthetic data, and search exclusion is not presented as authentication.”

The normal-use fixture checks every named actor and both withdrawal and expiry. An already-issued correct link did not confer access by itself; no guessed or unknown links were tried. Application access, metadata and normal cache-enabled Chromium navigation were observed locally, not third-party CDN, crawler, previously retained copy or browser-engine behavior. The prior [sibling revocation test](2026-12-22-shared-preview-sibling-revocation.md) checked the native API slices; this adds the normal browser issue and viewing journey and same-context sign-out/reopening. At the pinned execution register, this scenario was Not run; there were 3 locally Passed and 126 Not run outcomes.

## Fixture

Independent QA finished 23 December 2026 at 00:43 IST. Chromium 141.0.7390.0 at 390×844 CSS pixels with reduced motion; Node 24.24.0 and Miniflare 5.20261210.0. Actual compiled editor, native Workerd, four application migrations, disposable D1/R2, and real Better Auth sessions for one fictional owner, one named email-verified recipient, and a different legitimate verified but uninvited account. An independent signed-out browser context stayed anonymous. Signup and verification used an in-process captured-mail fixture, not an email provider. Test photos were generated 1×1 PNGs; no payment or public publish. Reviewer and anonymous Chromium contexts retained their normal browser cache settings.

All **499 relevant Git source/fixture inputs** exactly matched the pin. Reused the identical 42-route Astro build: served app HTML `3e74af76b779e299958d016b5601364aa5a9009e`, JS `765128ea1c34c30b670b5f710183e100f164c30e`, CSS `d07285d0847ace30119d782dbc56cdb7e3cd8a05`. The [catalogue browser harness](../../../tests/catalogue-owner-browser.test.mjs) was copied into a separate opt-in case. The already-existing verified-email test policy was used unchanged; nothing here settles [D17](../registers/decisions.csv).

## Observed journey

| Case | Exact local result |
| --- | --- |
| Owner creates frozen previews A and B normally in the editor | Two separate exact saved versions and two privately served PNGs; each grant's deadline is exactly 3,600,000 ms from issuance. A later third editor save is visible only in the current private owner preview and never appears in either grant. |
| Authorized owner and intended recipient open both links | 200, identical owner/reviewer bytes for each individually frozen version, private/no-store and noindex. The reviewer obtains the exact PNG referenced by each grant. |
| Different verified account and fresh signed-out visitor | The uninvited account holding the exact issued URL gets 404/no-store for shared HTML and linked image and for the owner's private HTML. The anonymous visitor gets 401/no-store for the owner private HTML/API, a generic sign-in document for the shared URL, and 404 for its image. The generic document contains no protected invitation text, media location or social metadata. Noindex is not the access gate. |
| Formerly authorized ordinary browser after sign-out | After the actual sign-out in the same Chromium context, both a reload of the recently viewed shared page and a fresh ordinary navigation show only that generic no-store sign-in document. Media returns 404. Signing in legitimately again restores just the same frozen preview. The public compiled demo is independently reachable with its bundled display sample and no protected fixture content. |
| Owner withdraws existing known grant A | The authenticated documented withdrawal API returns success. Reviewer and owner subsequently get 404/no-store for A; the reviewer's A image returns 404/no-store. B remains byte-identical and its native grant state is unchanged. |
| Exact expiry of B | With only the isolated app Worker clock advanced, existing recipient HTML and image remain authorized at T−1 ms. At T, the still-authenticated recipient gets 404/no-store for B HTML and image, and the owner gets 404 for the expired shared link. The anonymous prompt remains generic. Reading B's expiry does not change its D1 grant. The current private owner draft/preview remains exactly unchanged. |

**Separate customer UX defect, [REQ-023](../tickets/REQ-023.md) / [DEV-02](../tickets/DEV-02.md), not draft conflict:** Both active links in the owner **Shareable previews** list displayed **Open shareable preview**, **Copy link** and their expiry. There were zero visible per-grant withdrawal/revocation controls in that list. The owner could issue through the browser, but this case had to withdraw via the existing authenticated endpoint. A visible explicit action that identifies the one link being withdrawn would make that supported behavior usable without making any policy decision. Already-open copies, screenshots and third-party caches are not claimed to be retractable.

```sh
TMPDIR="$PWD/../tmp" PLAYWRIGHT_CHROMIUM_EXECUTABLE=/path/to/installed/chromium \
  node --test --test-concurrency=1 --test-timeout=180000 \
  --test-name-pattern='AT-B03 native normal owner' tests/at-b03-native-preview-privacy.probe.mjs
```

**Final: 1/1 passed, 0 skipped** (25.76 s case, 28.57 s process), zero browser errors and outbound requests. Prior full run using the normal warm reload also passed. The first attempt stopped before access checks because the probe compared a relative route to the app's actual absolute same-origin link; only the isolated selector was corrected. Exact final probe Git blob `0ed07b52595a93e894ab0017a68c55947601a238`; raw log SHA-256 `b6d099623bee340cfaf0067955d57954bf060195959ac03a22b3aa4c1aa7f577`.

No public customer release, cross-host CDN or social crawler, other engines/physical devices, general sharing-policy, delegated Studio access, active upload overlap, or all-template result. The test measured the actual one-hour grant contract in the isolated selected fixture, not a newly approved policy.
