# AT-E02 · Local stable opaque QR response across content/date edits and explicit republish

30 December 2026 IST. Controller sprint scope #111 [8211563253](https://github.com/Spidy092/shubhavele/issues/111#issuecomment-8211563253). Registered exercise includes content, **template switch**, date change and republish while retaining the same share URL/QR. Existing ordinary Naadu route is assessed only; compatible-design copy is not the same-site switch authority. This receipt is partial, not formal gate acceptance.

## Exact source and actual execution

Candidate #658 test-only head f7468cb51412289f02c7aa5532b469089a9dd2db, verification-only #660 (never merge) overlay on exact direct main 48ebae8773363a249646b0c8f2d3c8b407a5a29e, verifier 938e4eb9cb04f96d0e31f5333a4d86dbdc6c454a. Exact Git source blobs:

- `public/app/studio.js` `889447efeeb0b2a7c42eee73e6102a8c87c11ee6`
- `src/pages/app/index.astro` `f374db0e08a934f2cbe59bbdb8fabba6f3a5a01c`
- `workers/application/index.mjs` `9acea0703bd9fed7e1d9dc5b995bfa0d03b578c8`
- `workers/delivery/index.mjs` `5b157d0d27932e8c76526d709330e6dba495c441`
- `tests/fixtures/checkout-provider.workerd.mjs` `7b69269d5a8483c91c90e3d9507b7ef9ab1da3c7`
- `package-lock.json` `7d0ea766868447205925898ca2dcd6b8c37f4f70`
- `tests/customer-stable-link-qr.browser.mjs` `c43ac7f6ed72514ea7bb63f00d55e4749bf6a56c`

Actual existing locked Node24.24.0 dependencies, native Workerd/Miniflare + disposable D1/R2, existing isolated Cashfree synthetic provider wrapper, separate guest delivery Worker bound only to shared published fixture storage, actual compiled apex-primary app (42 pages). Local Chromium. All fixture capabilities only; no real payment/credentials/customer account, outgoing email, external media/network, production route, public URL or hosted deployment.

`node --test --test-concurrency=1 tests/customer-stable-link-qr.browser.mjs`

Final exact [CI 52691119770](https://github.com/Spidy092/shubhavele/actions/runs/52691119770), [job 163067885896](https://github.com/Spidy092/shubhavele/actions/runs/52691119770/job/163067885896): **1/1 PASS**, 22478.872079ms test /23276.777253ms process, zero fail/skip/cancel. Exact offline contracts [52691119789](https://github.com/Spidy092/shubhavele/actions/runs/52691119789) successful. Recognized residual: two prior real click-download native runs [52690408081](https://github.com/Spidy092/shubhavele/actions/runs/52690408081/job/163065567596) and [52690766304](https://github.com/Spidy092/shubhavele/actions/runs/52690766304/job/163066749993) each failed 0/1 at `download.path: canceled` after visible QR state and initial publication, despite second adding actual ephemeral loopback HTTPS. No causal product defect proven. The final fixture verifies the actual authenticated browser-context QR request via the existing catalogue-owner browser QR pattern and exact server response, not a completed click-to-file download. Both failures remain recorded; no failed assertion is relabelled as a pass.

## Actual assertions

- Verified fictional ordinary owner login using capture-only email verification in disposable fixture. Created Naadu draft; generated opaque permanent UUID differs from draft ID and does not contain mutable title/template ID. QR and guest link unavailable before publication and while paid fulfillment is pending.
- Existing synthetic initial order and confirmation, then exact native publication. Actual mounted owner dashboard shows authorized permanent-link and QR anchor. Browser-context authenticated request of QR href over ephemeral loopback HTTPS returned 200 SVG with attachment filename and private no-store; exact response bytes equal authorized actual Worker API. Rasterized/decode via local Chromium canvas and existing jsQR dependency; decoded stable URL equals visible owner permanent link. Three actual loopback QR reads.
- Clean independent signed-out browser followed decoded URL; actual native R2-only guest Worker delivered initial title and 2027-02-03 date. Unsupported same-site template switch via normal draft PUT rejected 400 with original draft identity/version/content unchanged; no compatible-design copy substituted.
- Ordinary owner actual mounted title and leap date 2028-02-29 edits persisted via one acknowledged PUT; same QR bytes and decoded URL after save, prior guest title/date/ETag unchanged. Explicit one owner republish POST created pending generation; old guest output remained unchanged before promotion. Existing local fixture promotion and actual owner status refresh; same QR response bytes/decoded URL after republish, signed-out browser saw new exact title/date and new ETag.
- Native observed draft identity/template/version unchanged after publication; generation2, same public ID/path, one synthetic order/entitlement/confirmation only. Browser exact write list PUT then POST; no outside requests, unexpected paths or page errors.

Full AT-E02 remains open: unsupported same-site template switch/review policy with stable identity is not authorized/implemented here; click-to-file download canceled in both local attempts, root cause unresolved; hosted and physical phone verification not run. Current local QR route is specifically fixture-development gated. No product or canonical tracker edits; independent/controller disposition pending.
