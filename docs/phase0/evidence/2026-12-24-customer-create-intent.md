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

## Verification status

Before an execution environment reset erased temporary files, the isolated earlier version passed actual native old Worker boundary (404/no write), three actual native tests including concurrent replay/session-revocation fence, lost native 201 recovery, old capability/route 404, A→B→A and held A-list→fresh B, and five-width/Axe checks. Those results are historical observations, NOT accepted as verification of the reconstructed final source bytes.

The final source/test in this draft was reconstructed on the exact merged printable base from the recorded source changes, statically parsed and Git-hash-pinned. Native rerun and independent exact combined customer/printable/STD/Admin regression are required before marking GO. No deploy or user acceptance claimed.

```sh
npm run build
PLAYWRIGHT_CHROMIUM_EXECUTABLE=/path/to/chromium CUSTOMER_CAPTURE_DIR=/tmp/customer-intent-evidence node --test --test-concurrency=1 tests/customer-create-intent.workerd.test.mjs
```
