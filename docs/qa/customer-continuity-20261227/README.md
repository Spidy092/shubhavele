# Customer account and local draft handoff

Compared with #339 at 1a5f426daa942b175e92b5ffdbce5bb891d1708d. The images show local Chromium renders with fictional responses. Account images show the earlier page on the left. The save comparison shows the earlier version above the new version.

[Phone](account-390.webp) · [Desktop](account-1440.webp) · [Retry and success](save.webp)

| Task | Requirements | Change and acceptance boundary |
| --- | --- | --- |
| CU-11 | REQ-023, 025, 027, 029, 030, DEV-01 | A failed save retains the title and retries the same local ID. Success highlights the saved draft link. Server deduplication needs separate verification. |
| CU-12 | REQ-025, 026, 091, 115 | Account identity and close action stay together. Changing a password warns about other sessions. Close clears fields and returns focus. No real password changed. |
| CU-28 | REQ-045, 046, 047, 048, 106 | Pending orders used to claim a purchase. Price and payment state now appear separately from publication. Retry reloads the failed page. Only verified, enabled fixtures see test history. |
| CU-29 | REQ-041, 048, 057, 087 | Separate subscription term, recorded extension and invitation hosting. No renewal, receipt or entitlement inferred. |

## Reproduction

Run npm run check, npm run build and bash scripts/ph0/run.sh. Run Playwright against tests/customer-*.spec.ts. Set CUSTOMER_CAPTURE=after to capture account panels at 320, 360, 390, 768 and 1440 px and the phone save states in ../continuity. Use the same spec with CUSTOMER_CAPTURE=before on the parent for the five account captures and local save case only.

Account checks use reduced motion, keyboard activation, focus assertions and a 200% root text width check. The save comparison is at 390 px. A width assertion cannot establish complete accessibility. Independent review checked layout and server field names. Full repository CI, browser/device accessibility review and controller acceptance remain open. No change to payment, publication, authentication or local claim endpoints.
