# Public wedding mood preview consistency (25 Dec 2026)

Reservation: issue #111, comment 8071305107. Exact parent: `7fab850412e9ed37ebb9150f0a55715c1fa19ba0`. This is limited ordinary public homepage presentation, not a connected customer editor, template transfer, or a product release.

## Reproduced mismatch

The homepage claimed one couple's date and venue persisted across three palettes. Its selection handler changed the destination, copy and image but neither the visible couple nor the date/venue. The three independently fictional demo descriptors and their respective public routes instead have the following distinct tuple values:

| Design | Actual linked demo names | Actual date and venue | Baseline selected preview |
| --- | --- | --- | --- |
| Emerald Arch | Aarav Nair & Diya Shetty | Sat 13 Feb 2027 · The Palm Courtyard, Bengaluru | Matches |
| Mysuru Royal | Ira & Dhruv | Sun 21 Feb 2027 · Lalitha Mahal Palace, Mysuru | Incorrectly retained Emerald Arch tuple |
| Mallige Morning | Kavya & Rohan | Sun 7 Mar 2027 · Lalbagh Botanical Garden, Bengaluru | Incorrectly retained Emerald Arch tuple |

The fix derives each mood's preview names/date/venue from its catalogue entry at build time, with the existing Indian local date labels. Selection updates those fields together with the existing destination, art, descriptive copy, pressed state and live-region status; the copy labels the three separate fictional weddings and does not suggest transfer of edits. Existing art, links, alt text, Naadu CTA and #193 catalogue wording are unchanged.

## Verification and limits

- Same candidate test body executed in a connector-hosted isolated JavaScript harness using the exact fetched source and three public fictional JSON fixtures, replacing only file read/assert/test runner adapters. Baseline 0/3, candidate 3/3. Baseline switch's first failed assertion was the Emerald Arch couple incorrectly retained in Mysuru Royal.
- Independently cycled the actual extracted selection handler through Mysuru Royal, Mallige Morning, Emerald Arch using plain DOM-shaped objects and the source configuration. Exact names/date/venue match baseline 1/3 versus candidate 3/3. Source regression also checks links, art, alt text, pressed attributes, descriptions, CTA and status across all three selections.
- 29/29 invitation folders have both a demo descriptor and page component; both Save-the-Date list and dynamic page use the same seven-entry catalogue. This does not establish connected editing for all public designs.
- No Node process, Astro build, rendered candidate browser test, account, protected workflow, payment, actual sharing, live change, deployment or formal acceptance run. The committed Node test is available for the normal runner; the JS harness does not establish compiled markup/visual layout/animation behavior. No new staging or CI workflow.

Rollback is a normal revert of this isolated material; no storage or route changes.
