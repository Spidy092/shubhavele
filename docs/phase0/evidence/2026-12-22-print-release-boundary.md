# Phase 5 · Existing proof dimensions and release decisions

Evidence inspected: review commit `632b6bb3a3b9e12c5186a48ddbcbb06262d78c79`; nine rows due for Phase 5 acceptance in [work.csv](../registers/work.csv), all marked Acceptance open. [DEV-11](../tickets/DEV-11.md), [DEV-13](../tickets/DEV-13.md), [DEV-14](../tickets/DEV-14.md), and [REQ-077](../tickets/REQ-077.md) go beyond the local browser proof: they require approval of the exact release, protected delivery/revocation where applicable, eligible assets and print checks. JPG/PNG/PDF availability does not close any of those release gates.

## Observed viewing proofs

- The local Album currently exports each spread onto A4 landscape. Square, Portrait and Landscape configure the **book artwork proportions**, not the proof paper. This distinction is intentional; no repeatable sizing defect was found.
- Nine real exports from a local Chromium fixture: three book proportions × 320/768/1440 CSS px. All PDFs parsed as **841.89 × 595.28 pt** (297.00009 × 210.00157 mm), with a 1684 × 1191 page raster (roughly 144 effective pixels/in when placed across the A4 page). For each proportion the three viewport outputs were byte-identical. PyMuPDF and pdfinfo were used to inspect the downloaded files. Synthetic photos only; requests were restricted to loopback and no browser errors occurred.
- Local Stationery proofs are separate 5 × 7 in RGB viewing documents; the latest files explicitly identify themselves as draft proofs. Their available JPG and PNG card fronts do not change ownership, print approval, or delivery rights. Neither output is a certified lab master or evidence of scaling, ink, trim or binding on a physical print.

## Decisions needed before an approved release

| Decision | Resolve and record before implementation/acceptance |
|---|---|
| **D13 · Authority and changes** | Who can nominate the designated project approver; who may review versus approve the exact album/stationery revision; which changes require new approval; who can withdraw or replace a release. Approval of Gallery photo picks is not approval of an album/card layout. |
| **D10 · Access, assets and retention** | Verify the source/variant and permission to use each image, font and design; name who may view, download or print each asset and for how long; decide export, revocation and deletion handling. An offline file already received cannot be recalled. Preserve separately the private verified originals and their review-sized copies. |
| **D18 · Printer profile and evidence** | Choose the intended lab/product and its required trim units and sizes, cover/spine/gutter geometry, bleed and safe margins, effective raster resolution, permitted colour/ICC and font requirements, accepted output formats, and any QR quiet zone/readability test. Approve a physical sample for each intended output path before calling it print-ready. Do not replace the current A4 preview with assumed printer sizes. |
| **D04/D09 · Paid production responsibility** | If print/stationery is sold rather than offered as a proof, approve the exact offer and price; assign who handles lab submission, revisions, failed delivery, reprints and support. REQ-077's separate rotating/expiring Studio photo QR needs the approved access boundary independent of any invitation QR. |

With those decisions, test a single authorised revision and named printer profile end to end first: source bytes and rights → approval for the exact export digest → scoped delivery → retained physical proof and independently checked dimensions. Preserve the current local viewing flow until that evidence exists. No release approval, production change, lab call, or rerun of the Phase 8 suite was made here.
