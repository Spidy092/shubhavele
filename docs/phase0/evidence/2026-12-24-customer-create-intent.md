# Ordinary customer invitation creation recovery and scoped list — source draft

Baseline normal app source `8b61473c9a27584d7161ae0345eb88a8094d48db`, rebased disjoint into exact printable merge `554846df30c9af6b1ed710aa521e422c0e6d1b3b`. No schema, Cloudflare deployment, real data, payment, external communications or production configuration changes.

## Actual issue originally reproduced

A disposable local native Better Auth/D1/R2 password account, ordinary /app/ (not a founder or preview tool), fulfilled the real normal invitation create POST 201, then lost the browser response. The page told the person to retry and still showed No invitations yet despite one actual draft. Pressing Create a draft again produced two distinct saved Untitled invitations. Catalogue HTTP 503 also silently said No designs available with no recovery. Ordinary create/edit/save/private preview/reopen, 320/360/390/768/1440 responsive empty/editor and empty dashboard Axe0 were observed.

## Candidate contract

- Dedicated same-origin POST `/api/invitations/create-intent` and catalogue capability `invitationCreateIntentVersion:1`. The historical POST and unscoped legacy list DTO remain unchanged. An older Worker has no route and cannot fall back to the old create mutation. Only explicit new intent generates a new draft.
- Strict UUIDv4 client intent, exact owner mismatch fence, separate SHA-256 owner-bound namespace (no migration). Native authenticated session ID and verified account checked in the atomic INSERT and scoped readback; `ON CONFLICT(id) DO NOTHING` and exact existing owner/template only. Replays do not rewrite saved edits, and an ambiguous write cannot be replaced by a guessed last list item. No synthetic imported Naadu draft.
- Tab-scoped opaque sessionStorage intent is persisted before send; failure to persist means no mutation. Same intent survives reload, lost response, list failure and reauthentication of the same account. A different account receives no previous pending UI; selection cannot silently change while pending. Catalogue, scoped list and uncertain receipt show separate truthful retry actions.
- Optional GET `/api/invitations` context header must match the authenticated owner; only that context mode returns an owner receipt. Legacy unscoped response remains exact. New UI never renders a missing/mismatched scoped receipt. Focus/visibility/bfcache and uncertain creation trigger fresh account check: previous private workspace masked until verification, same-owner editor preserved, different owner clears old view. Late old list responses are ignored.
- Shared index change is disjoint from separately merged printable dispatch; source-only, no live activation. No changes to shared app Astro file, guest-naadu, printable/Save-the-Date renderer, payment, hosting or Admin route.

## Exact revised local verification

Candidate functional source `8b48a80cb475c32d6b6ee5d4ca5aa9ca1585e9a3`; exact local and GitHub blob SHA: Worker `92e964f0913c08d1b83c23c618f867df9e4c3da0`, dashboard script `ffe30df688e9a9c5bd03312eb07a01e77c6cd193`, native regression `04ea9b471ef5e24cc7d26264464921d407359e35`. After the earlier environment reset, 132 selected actual main files were recovered from exact `554846df` and Git blob-checked; pinned dependencies and local Chromium restored. Reduced static actual /app/ and MFA source build completed. No production traffic or external auth/provider access.

- Native revised test: **3/3 PASS, 43.84 seconds**. Better Auth password and captured verification, actual workerd/D1/R2; concurrent retry produces one row; distinct deliberate intent creates another; edited draft survives replay; malformed/expired/revoked/session-race cases; real lost 201 and keyboard recovery; catalogue 503 and list outage honestly labeled; missing old list context rejected; 320/360/390/768/1440 no horizontal overflow and scoped Axe zero; A→B→A pending isolation. A genuine A get-session response is held while B signs in; fresh latest focus proves B, late A cannot unmask or replace B. Synchronous persisted pagehide mask, fresh pageshow verification, held old A invitation list after B switch and no stale display are tested. Scope verification renewals use generation epochs and ignore earlier receipts.
- Separate exact **old main Worker** `554846df`: **1/1 PASS, 10.22 seconds** using the same test setup and a disposable synthetic user. Catalogue capability absent; dedicated POST route returns 404; native D1 invitation row count unchanged. The revised browser additionally tests absent catalogue capability and 404 route without calling the legacy mutation. Do not fall back to a legacy create on ambiguous transport.
- Existing exact adjacent native/browser suites on the revised Worker and dashboard: normal owner deep-link reopen **1/1**, hidden duplicate publish (v1/v4) **2/2**, normal Save-the-Date owner release gate/API/account route **3/3** (21 original pinned asset bytes restored); native MFA browser **four groups PASS**, including five widths, ordinary customer sign-in, fixed admin continuation and local stub Google/reset. Printable **2/2 PASS, 57.25 seconds** (exact main Astro config restored and correct STUDIO_CHROMIUM_PATH set after fixture-only failures)..
- The immediately prior unpushed source was tested before the execution reset; the exact revised results above are independent reruns, not carryover claims.

Reproduce the primary revised fixture with the normal static app built and local browser (no live credentials):
```sh
npm run build
PLAYWRIGHT_CHROMIUM_EXECUTABLE=/path/to/chromium CUSTOMER_CAPTURE_DIR=/tmp/customer-intent-evidence node --test --test-concurrency=1 tests/customer-create-intent.workerd.test.mjs
```

Actual native Chromium synthetic captures, not mockups:

- [Lost 201 recovery, 390px](customer-create-intent-captures/lost-create-recovery-390.png)
- [Catalogue retry, 390px](customer-create-intent-captures/catalogue-error-390.png)
- [Offline account scope masked, 390px](customer-create-intent-captures/scope-offline-masked-390.png)
- [Actual saved editor, 320px](customer-create-intent-captures/editor-320.png)
- [Actual saved editor, 1440px](customer-create-intent-captures/editor-1440.png)

Source draft; no live deployment, public invitation publication, user actual payment/credentials, or user acceptance claimed. Independent exact source review and CI required before merge.
