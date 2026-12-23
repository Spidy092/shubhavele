# AT-B02 · Two real owner sessions, conflict and manual recovery

**Pinned source:** [`da922a0f77961b1d468f60a122c8c3074313f2a0`](https://github.com/Spidy092/shubhavele/commit/da922a0f77961b1d468f60a122c8c3074313f2a0). **Scoped local result:** Conditional save and a manual two-tab recovery worked. A recovery affordance or saved-versus-unsaved comparison was not present at the conflict point. This is distinct from the command's passing assertions and does not record a formal acceptance outcome.

[AT-B02](../registers/scenarios.csv) calls for a conflict or safe merge after two authorized sessions edit the same section, no silent overwrite of unrelated newer edits, and the ability to recover or compare the losing version before continuing. [REQ-031](../tickets/REQ-031.md) has additional role, approval and upload-related obligations. Existing [exact-save native D1 evidence](2026-12-22-exact-draft-save-acknowledgement.md) checks the response for each committed write and exact stale conflict behavior; the [native media evidence](2026-12-22-owner-media-replacement.md) checks preservation of frozen shared media. Neither establishes the customer conflict UI below.

## Fixture and exact runtime

Independent QA finished on 23 December 2026 at 00:03 IST. Two separate Chromium 141.0.7390.0 browser contexts at 390×844 CSS pixels, reduced motion. An existing synthetic customer-browser fixture used normal Better Auth with local captured verification to create one fictional verified owner. The second browser signed into the same owner through the actual editor sign-in page; both verified identities matched and the real Better Auth session IDs were distinct. Both opened one owned Naadu draft, same exact two section IDs and initial revision. No identity, API or save responses were mocked. Native Workerd/Miniflare 5.20261210.0 used disposable D1/R2, four pinned migrations and Node 24.24.0.

The source tree at this pin independently matched all **499** relevant inputs and source blobs from the earlier complete local Astro 42-route build; identical built output was reused. Served HTML, CSS and JS were `ef2568f14750ed6ea930a7a9428182f7650d0c8c`, `d07285d0847ace30119d782dbc56cdb7e3cd8a05` and `2d0c53345c7cce25b92106421235ad05b56a3b03`. The [application browser harness](../../../tests/catalogue-owner-browser.test.mjs) stayed pinned; the opt-in case was appended temporarily in an isolated copy.

## Observations

| Step | Durable and visible result |
| --- | --- |
| Both editors loaded revision 2 | Same owner's same section and same separate unrelated note in the two independently signed-in editors. |
| First editor saved the contested section at v3 and unrelated text at v4 | Both latest changes acknowledged and matching native D1; the second editor still had v2 on screen. |
| Normal second-editor autosave attempted from v2 | Native Worker returned 409 with exactly acknowledged v4. No overwrite. Losing field remained intact in the stale tab. |
| Cancelled the explicit Replace dialog | No added write, no changed state, both v4 values still persisted. |
| Manually compared both open tabs, retained the losing field's exact text, used **Use saved version**, then reapplied only that field | The reload warned it discards unsaved values and made no write. The targeted ordinary save sent version 4 and produced v5; the unrelated newer value was unchanged. Reload and actual private owner preview showed both values. The test emulated manual text retention from the visible field; it did not check the operating-system clipboard. |
| Separate second-round controlled check from v5 vs v6 | The stale autosave again returned 409 without changes. After explicitly accepting **Replace the newer saved draft with the edits from this tab?**, the follow-up save made v7 and rewrote the unrelated field to the older text. This is explicit whole-draft replacement, not a silent overwrite or merge. |

**Measured UX gap:** after the first 409, focus stayed on the edited textarea. The row's visible non-interactive **Draft: Resolve conflict** status was at y651.58–678.05 CSS px. The actual recovery notice and controls occupied y−2,561.80 to −2,332.63 and were offscreen while scrollY was 3,269. Only after scrolling to the separate panel were the two choices visible. It displayed neither competing field values nor a dedicated comparison or copy-preserving action. The losing tab alone still exposes its own unsaved text in the ordinary editable field, so the operator can manually retain it before pressing Use saved version. The test retained that field in harness memory and reapplied it in the same tab; it did not verify system clipboard behavior. The separately open winning tab was used only to manually see the saved competing value before resolving. No extra tab is needed for the manual retain/reload/reapply path, but the losing tab itself offers no dedicated Copy action, saved-value display, comparison or saved losing version. Neither an automatic safe merge nor recovery of a discarded entire losing draft was shown.

A small next improvement would expose a usable conflict review control at the active section, show the current saved change alongside the losing value, or let the owner keep a private copy before taking destructive action. Preserve stale-write rejection and distinguish full replacement from targeted recovery.

```sh
TMPDIR="$PWD/../tmp" PLAYWRIGHT_CHROMIUM_EXECUTABLE=/path/to/installed/chromium \
  node --test --test-concurrency=1 --test-timeout=175000 \
  --test-name-pattern='AT-B02 native same-owner' tests/at-b02-native-conflict.probe.mjs
```

**1 local probe passed, 0 skipped** (28.38 s case, 31.13 s process). It asserted the safe/manual and explicitly destructive branches separately, not a first-party conflict-comparison experience. Opt-in probe Git blob `4fc6f0b3c9afa25019564c9f2a3548d65c7df674`; raw execution log SHA-256 `08b020ec1c591fa3d60c8c38771acec3fadf607a51d776c2efdfa09f14ddeda3`. Zero browser errors, outbound requests or payment orders. No real users, hosted testing, physical devices, shared preview issue, payment, publishing, delegated authorization, upload-in-flight or approval changes. No formal registers were edited by this evidence.
