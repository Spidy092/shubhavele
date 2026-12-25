# Bengaluru in Bloom and Thiruvathira temporary public sample cards

## Scope and dependency

- Parent pilot #219: `402f9194a75b53149b24f432ce91862d34b0060b` (branch `ch-sys-dot/public-invitation-sample-preview-20261225`), based on `7fab850412e9ed37ebb9150f0a55715c1fa19ba0`.
- Coordination: issue #111 comment 8073016111. Intentional child of the Panna pilot, not an independent main candidate. Fifty open PR filename lists checked without overlap on these four incremental paths at reservation verification.
- Only one import and one component render per template. Both leaves exactly match the parent bytes after removing those additions. Parent shared component, helper, CSS, Panna, tests and evidence remain unchanged.

## Exact sample values

| Design | Public demo | Existing name | Canonical ceremony in India | Venue |
| --- | --- | --- | --- | --- |
| Bengaluru in Bloom | [Public demo](https://shubhavele.life/invitations/bengaluru-in-bloom/) | Ira & Karthik | 2027-02-21 09:15 | The Copper Fern, Bengaluru |
| Thiruvathira | [Public demo](https://shubhavele.life/invitations/thiruvathira/) | Vivek Chandran & Anjali Kurup | 2027-01-17 10:30 | The Kasavu Courtyard, Thrissur |

Bloom passes the resolved `ceremony.startsAt` and `ceremony.venue`, not an arbitrary programme date or city. Its existing parse contract derives the title and canonical ceremony from `partners` and `ceremonyId`. The render sits after the original finale and before the optional photo dialog. Thiruvathira uses existing title/date and venue (with existing city fallback), with the render after its original wishes and before the footer.

The parent component explicitly limits edits to its temporary sample card. There are no new generic ancestor editor markers, per-leaf scripts, styles, routes, persistence, publication or original invitation mutations. Original decorative split names, dates, venues, programmes, art, calendar/direction/demo links, wishes and opening behavior are untouched.

## Verification

Actual local Node source and pure helper assertions, passing pinned sources and the exact parent helper through standard input (read-only filesystem). The committed test reads repository files and imports the same helper normally.

- Parent: 3/5 passed, 2 expected failures for absent leaf component import/render.
- Candidate: 5/5 passed, including canonical default validation via the exact unchanged parent helper.
- The two leaf insertions and both original files' byte-for-byte restoration were checked separately.

No actual browser, new hosted/test-copy, native full build, mobile, no-script or assistive-technology validation was performed. No user information, server save, share, payment, publication, live changes, deployment, or formal acceptance. Independent peer and CI review remain required.
