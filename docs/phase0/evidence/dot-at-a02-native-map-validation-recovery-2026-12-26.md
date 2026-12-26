# AT-A02 / REQ-034 / REQ-083 · native own-draft map validation and recovery

26 December 2026 IST. Current exact main `6f8d1b8eb08aaf8ad6eb28601f76804e07bfa9f0`; all 75 open PR path sets verified disjoint from the new test/evidence paths. Actual targeted local QA, no product edits. Existing [studio-map-link-validation.spec.ts](../../../tests/studio-map-link-validation.spec.ts) intercepts a synthetic DTO and [customer-invitations.test.mjs](../../../tests/customer-invitations.test.mjs) tests the normalizer directly. This distinct test exercises their ordinary existing actual verified-owner native UI→Worker→D1 boundary, not a new schema or authorization feature.

## Exact fixture and receipt

Reused the actual default-off one-route compiled Astro artifact and fresh current source closure from the separate A06 native test. 77 Worker/schema/source/lock/served editor script+CSS blobs checked exactly against current tree. Compiled app HTML `324bd2d1642a8e2a63742e5a89b81c020aab107b`, source original shell `7e7d197ffde4ac076c1d19c73e0d7646018167e7`, current served script `ffe30df688e9a9c5bd03312eb07a01e77c6cd193`, CSS `c5c0e193c7e3a3e6b7200ebe039d0e86c70ae7d5`, native index `556a48352e9e0b494a7cc62b75e544e9a91a8f5f`, updated imported dashboard `0b5dc56d2ef68a7f7ddeea6e51a43ba6295076d6`, lock `7d0ea766868447205925898ca2dcd6b8c37f4f70`. No full site build; earlier compiled unrelated support client bundle is not current and never operated. Existing six base migrations in native disposable D1/R2. Actual ordinary captured email verification and sign-in for one fictional owner, one own Classic Ivory text-only draft. No other account, foreign target, authorization/security probing, actual media, checkout, payment, provider, real data, external maps/navigation, publish, production or hosted service. Browser same-origin static and API read plus exact own draft PUT only; image/media and all external requests blocked. Native outbound denied and recorded.

Node24.24.0, Chromium158.0.8127.0, 320x844 CSS pixels, reduced motion. Syntax exit0; first actual invocation **1/1 PASS** 16.158s test /19.670s process, zero fail/cancel/skip. No causal source-fix claim.

```sh
LOCAL_CHROMIUM=/path/to/installed/chromium node --test --test-concurrency=1 tests/customer-native-draft-validation-recovery.browser.mjs
```

Exact test `359bb787fc96469115cd7258a924cec50558cefc`.

## Observed behavior

1. Seed valid fictional HTTPS map URL, venue and text section. Ordinary verified owner direct PUT with same revision and a non-HTTPS map literal returns actual HTTP400 `invalid_invitation_content`; same owner API and native D1 draft JSON and version unchanged.
2. In actual compiled editor enter same invalid non-HTTPS value. UI Not saved, map aria-invalid with referenced description explicitly requiring HTTPS without username/password. Edit unrelated venue, then click Save changes: focus returns to invalid map, Not saved, zero browser PUTs. Exact API and D1 still original confirmed state.
3. Repair using valid HTTPS `.invalid` literal (never navigated or fetched). Precisely one actual accepted browser PUT and UI Saved; native API/D1 version3 contains repaired URL and previously unsaved venue without changing the text section. Invalid marker/error clear; document does not horizontally overflow at 320 CSS pixels.
4. Empty optional map URL accepted via one actual additional browser PUT; exact version4 and text section and repaired venue retained. Reload confirms empty map and repaired venue; exact final native stored JSON and version unchanged. Two browser writes total, both200, zero page errors or native outbound, no nonlocal browser request allowed. Local static branding image request category explicitly allowed only as blocked, never fetched.
5. Raw diagnostic: `Native invalid own PUT=400/no change; invalid editor PUTs=0; two ACKs version 2→4; corrected HTTPS then optional removal and retained unrelated venue survive reload.`

This is a strictly scoped local native ordinary validation/repair delta. It does not prove every declared or unknown property, per-template versioned capability validation, other fields, media, actual link navigation, physical/assistive device acceptance, full AT-A02, AT-D03, hosted/release readiness or formal acceptance. SYS independent actual verification and controller decision remain required. No main/tracker/production changes.
