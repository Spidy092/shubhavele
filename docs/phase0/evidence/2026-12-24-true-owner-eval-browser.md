# Actual native owner Studio evaluation browser smoke

Source pin `7342bbfd2fb65f0acc0f478eadd7c07ad3f5af9c`: corrected Studio UI and owner-only review marker and evaluation quota present. Runtime Git-blob verification matched 53 present relevant Studio/album/auth/schema files to source; one copied combined-test harness remained older and was not imported by this browser test. Separate corrected PR38 native harness was independently hash-matched and 18/18 passed.

This smoke creates **disposable synthetic** native Workerd identity and Studio Workers, application auth D1, separate paid and evaluation D1/R2 bindings, and actual album asset Worker using bundled repository album editor. No mocked identity DTO or trial response, no real credential, paid row, customer data or external recipient. A real Better Auth password sign-in creates secure session cookie and normal Studio verifies that live fixture session through the real identity service binding. Dedicated optional trial grant: exactly one owner, 7 days, 1 GB, 100 proof-photo rows, real shared quota, no purchase. Uses actual normal routes, not fictional Founder QA.

Executed:
- RED before the coordinated marker fixes: normal real evaluation GUI created client/project/gallery and 3 proofs, but review script omitted cookie; actual eval token review fell through to paid DB and returned expired/closed.
- GREEN after exact UI `9d3b82b95ed92b91b09b16dfff434526f6743da1` and server `bb4b59759859c266e07f726a4f26b5beba0ffc75`: GUI creates fresh client, project, gallery, imports three synthetic PNG originals, verifies exact 3/100 count and 1GB cap from actual D1, verifies paid DB untouched. Opens marked owner-only private review, selects and approves one exact synthetic photo, opens actual bundled album editor from real project/gallery, matches approved original SHA, arranges filled frames on two spreads, freezes exact proof and downloads a local PDF with expected header. No hosted album offer issued. Revokes trial and dashboard denies workspace. Fixture passed 1/1; separate corrected native marker tests 18/18. CI on exact review fixes passed.
- Browser widths 320, 360, 390, 768, 1440; capture includes empty workspace, gallery, private review approval, populated album editor and local frozen proof. No external request/page error. Visually inspected 390px captures: legible normal workspace and private proof with existing album layout controls; some long identifiers/dropdown labels and mobile page depth still deserve UX improvement. Local offline review/export is not verified client identity or hosted client delivery. Test uses synthetic one-photo repeat across layouts, not representative professional design/print lab verification.

Run from repo root with installed native dependencies:

```sh
STUDIO_CHROMIUM_PATH=/path/to/chromium STUDIO_CAPTURE_DIR=/tmp/studio-eval-captures node --test tests/studio-owner-evaluation-real.browser.mjs
```

The env vars are optional if Playwright-managed Chromium available; no screenshot capture unless requested. No paid services, production D1, Cloudflare deployment, real owner sign-in, camera, Cashfree or biometric processing changed or accepted. This adds durable executable evidence only, not acceptance closure. Actual hosted owner credential/test and real private resource IDs/route config remain separate.
