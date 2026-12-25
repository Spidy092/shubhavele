# Dot wave 2 G · D17 shared-preview authority and connected local lifecycle

25 December 2026 UTC · [Coordination #111](https://github.com/Spidy092/shubhavele/issues/111) · exact main baseline `fbad1ae8f9d39c810159d0aec9f75a4334860bf4`. This is an **unmounted adapter + explicit local integration evidence**, not a change to the controlling router. Main Controller keeps `workers/application/index.mjs`, shared grants, settings, auth and release. No overwrite of SYS-B / #121, prior wave A hosting, J trials or global registers.

## Scope and observed gap

[D17 owner decision](../owner-2026-12-25.md#d17): keep three shared previews per customer separate from configured Studio seats; one-hour immutable snapshots. [DEV-02](../tickets/DEV-02.md) requires repeat-key, final-slot race, expiry/revoke, frozen media and cross-project allowance; [REQ-023](../tickets/REQ-023.md) requires private drafts and exact revocable scope. [REQ-036](../tickets/REQ-036.md) asset ownership and D10/D13 privacy/custody are adjacent. Agent 1's `agent1/requirements-reconciliation-20261225` audit lists independent seat changes and retained links after withdrawal as remaining integration/testing work. Existing `tests/preview-last-credit.workerd.test.mjs` and `tests/preview-sibling-revocation.workerd.test.mjs` establish narrower sequential/last-slot behavior; their original paths are untouched.

Current entry checks grant expiry, revocation and recipient identity before the awaited R2 HTML, media GET or HEAD; it does not repeat the check after storage returns. In exact-main native synthetic red tests, pausing the actual storage read after it acquired the object while a real revoke or controlled timestamp change occurred resulted in 200 despite expecting 404. Current owner changed through a disposable D1 fixture during a held read likewise returned 200. No real customer, provider or live privacy incident is asserted.

## Adapter and exact integration proposal

New `workers/application/shared-preview-read.mjs` is read-only and returns a private material outcome to an existing authenticated caller: missing, temporarily unavailable, or ready HTML/media. It joins current invitation owner, exact grant revision in the same invitation, and exact visible asset record; uses existing normalized visibility and verified-recipient policy; rejects noncanonical private object keys and mismatching media byte-size/SHA metadata. It fetches only the existing private R2 object, discards denied streams and refreshes the authenticated identity and exact D1 scope after storage stalls, including expiration at the exact millisecond. A newer draft never substitutes for the frozen record; no issuance, slot, pricing, clock-policy, retention, consent, seat or grant defaults change.

**Controller-owned integration only (not committed here):** in the exact current `workers/application/index.mjs`, add this import after the existing `media.mjs` import:

```js
import { readSharedPreviewMaterial } from './shared-preview-read.mjs';
```

In the already authenticated `if(g&&read)` branch, keep the existing signed-out generic/asset denial logic. Replace only the old `const grant=await stmt(...)` through `return html(prepared.body,request);` block with:

```js
  const material=await readSharedPreviewMaterial(env,request,{grantId:g[1],assetId:g[2]??null,identity,refreshIdentity:()=>resolveIdentity(request,env)});
  if(material.state==='missing')return missing();
  if(material.state==='unavailable')return asJSON({error:'preview_temporarily_unavailable'},503);
  if(material.kind==='media')return new Response(material.body,{headers:{...headers,'Content-Type':material.mime,'Content-Length':String(material.bytes),'Content-Disposition':'inline','Accept-Ranges':'none'}});
  return html(material.body,request);
```

Do not touch the owner direct `readMedia`, customer create, shared issuance/revoke, outer route/host/auth, or any other branch. The existing UI/UX anchors CU-23/CU-24/CU-33 and UX-01.D/F need actual mounted-source/browser retest after control integration. No separate route or grant authority is exposed by this adapter. The test includes an explicit esbuild-only fixture overlay matching exactly this old block/import; if these exact proposed lines are later present, it uses the real entry unchanged. It refuses other hunk mismatches rather than silently rewriting. Default local green result is explicitly the disposable proposed integration, **not** proof that main has adopted the patch. Unwired opt-in `SHUBHAVELE_WAVE2_PREVIEW_UNWIRED=1` uses real entry unchanged and is expected to fail until corrected.

## Connected synthetic execution and exact-source receipts

Real application entry source, Better Auth with captured verification mail, disposable native D1/R2, fictional users and PNGs, outbound egress denied. Tested 49 exact baseline source/migration/dependency files against their GitHub blob SHAs, no mismatch. Native fixture uses Node v24.24.0 with exact derived root-lock dependency closure (55 installed package version/resolved/integrity paths match root lock blob `7d0ea766868447205925898ca2dcd6b8c37f4f70`; Kysely 0.29.9). Whole repository source and full lock install/build were not run. First developer iteration used pinned top-level packages but resolved Kysely 0.29.10, then was rerun with exact pinned closure; only final pinned evidence applies.

- Baseline red: separate temporary fixture with real original app, no overlay. The three causal subtests return statuses 200/200 (revoked HTML/media GET), 200/200 (expired HTML/media HEAD), 200 (changed owner) where expecting 404. Test parent consequently fails (0 passed, 4 failed including parent, 0 skipped; 47.15s on pinned closure).
- Final main overlay green: **5/5 passed** native tests (79.58s main fixture; 0 failures/skips) (parent scenario plus four separate races). Eligibility: signed-out/unverified/wrong-account and policy-off denial; two different compatible designs; two simultaneous duplicate-key preparations exactly one durable receipt and slot; conflicting key/recipient reuse denied; two cross-design last-slot contenders exactly one wins; three account slots, fourth denied even after expiry/revoke/trial. Frozen HTML/media and exact key replay after edit, missing-object 503 and exact synthetic restore with no extra credit, no cross-site revision/HTML/media-key alias, no mismatched media metadata or hidden/replaced asset disclosure, generic signed-out sign-in without private content, private no-store/conditional full 200 rather than 304 or Range. Races: revoke HTML+image GET, exact cutoff HTML+image HEAD, recipient session removed, current invitation owner changed. Sibling unaffected while valid.
- Trial distinction: native optional D19 trial ledger refuses disabled/unverified/missing explicit limits and approval remains non-production; varied fictional Studio seat checks leave the original three preview rows unchanged and fourth share denied. No actual Studio admission API, paid checkout provider or seat allocation is asserted. Payment, entitlement and publication job tables remain empty.
- Combined disposable fixture (no repository index edit): exact SYS-B #121 head `4263c80a1c5ee9169a09aecb22337ef40ab329aa` index blob `d8b99ce5611f3f0303eca43a9ef69726f3f1b6f8`; exact J trial candidate `917a5f19c652da80ace8340d33b3e6779688927c` trial blob `fded20a213c19eaf2334b9751282a2aa06f3c881`. Verified both source blobs and exact preview hunk identical to baseline; used separate temporary integration-entry and trial-file copies, then same exact G overlay/test only. **5/5 passed** native tests (61.81s combined fixture; 0 failures/skips; combined runner total 160.85s under concurrent load). This is not whole #121/J suite or acceptance.
- Candidate module blob `b23af6da2293eaac81fc699497a28b2ac400977e`, connected test blob `8daacdade531b734f3a0935a2f815821b332a25e`; independent review of exact head pending.

Run on a fresh complete authorized checkout:

```sh
node --test tests/preview-inflight-revocation.workerd.test.mjs
# Only before wiring, deliberate red against original behavior:
SHUBHAVELE_WAVE2_PREVIEW_UNWIRED=1 node --test tests/preview-inflight-revocation.workerd.test.mjs
# After controller integration, run adjacent existing tests and full check/build:
node --test tests/preview-last-credit.workerd.test.mjs tests/preview-sibling-revocation.workerd.test.mjs
```

## Limitations / rollback

The final DB/session recheck prevents material after the tested awaited storage race; it is not a distributed transaction and cannot recall bytes after a response has already begun. Present owner equality is not an immutable custody epoch; rapid round-trip transfer history and retained consent remain separate authoritative integrations. Canonical object keys and size/SHA metadata are the existing storage contract, not proof against arbitrary R2 payload tampering with forged matching metadata. HTML grant schema does not pin content digest. No new retention/reclamation or data deletion is authorized. Actual hosted bindings, production identity, user data, browser UX/AT, physical devices, paid renewal or activation, whole-application full build and 171-ticket acceptance are not established.

Rollback is omission of the unmounted helper/proposal; if separately integrated by controller, revert only the exact read hunk without touching credits, stored grants, snapshots, revocation or other teams' work. No production deploy, provider, purchase, migration, external messages or spend performed.
