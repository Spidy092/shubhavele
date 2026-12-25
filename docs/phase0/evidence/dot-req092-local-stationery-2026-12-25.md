# REQ-092 · Actual local client/project/stationery relationship and hosted linkage gap

25 December 2026 UTC · exact main `eb31d6998eeb2652622494329ec813f5034c5e8b`. [REQ-092](../tickets/REQ-092.md) / D10, D12, D13; [coordination reservation](https://github.com/Spidy092/shubhavele/issues/111#issuecomment-8064218310). This is evidence-only, no new source, schema, policy or route. 40 current open PR changed-file lists checked without overlap.

## Actual local, ordinary browser journey

The existing local `studio-source/web/index.html` is the real browser-only worktable (not hosted Studio). A disposable 390px Chromium context served its unmodified sources at loopback. Created one fictional client with example.invalid email via ordinary Clients UI; created two projects selecting that exact existing client via the linked-client selector. First project seeds its own names/date/venue into invitation and Save the Date editions; saved separate notes. Second project seeds its own values, no inherited first-project note; saved an independent invitation. Switched project and edition; reloaded; exact saved values persisted in each. Existing footer states private browser preview, no client links or messages are sent. Read back local storage `clients`, `projects` and three distinct project-scoped stationery document keys. The test blocked outbound traffic and counted non-GET HTTP requests; neither occurred. No real contact, message, account, publication or purchase.

Observed receipt: `{"result":"PASS","clients":1,"linkedProjects":2,"localProjectEditions":3,"roundtrip":true,"outbound":0,"httpMutations":0}`.

Node 24.24.0 with existing locked Playwright/Chromium fixture; nine exact Git blobs verified:
- `studio-source/web/index.html` · `3ba0846215bb3c41a16813c6d7645aa8231de8fe`
- `studio-source/web/app.css` · `0bbd315aa43fafde081b6f116d484e5fabc1122c`
- `studio-source/web/app.js` · `55842162834f4ef37e0059d0401e7f27297f4532`
- `studio-source/web/store.js` · `04ca47b9aac286970aa775b7f65966d2f9a48c9c`
- `studio-source/gallery/gallery.css` · `36ada992af55e6dff73797f0603a84bbfe2cb311`
- `studio-source/invites/index.js` · `e3d3ad2b00d9f40796276a382392a8a249297ba0`
- `studio-source/invites/designs.js` · `51de41335c544d5ce0e8a9e71daa00265688bf41`
- `studio-source/invites/exports.js` · `ae70a7a5d7946ee584b8b0d225316a4c47822ba1`
- `studio-source/invites/invites.css` · `1a35191c0ddfb324f7b62ed957e21d446269c0ad`

Local source trace: Web worktable `draw()` selects the current project; `makeContext(project, announce)` provides project-specific prefix `p:<project.id>:` to existing local load/save. The stationery leaf uses `stationery-document-v1:<edition>` (invitation/date/card), independently seeded from the local project, no implicit hosted storage. The local proof is **not** a hosted invitation or a customer-site link, and no contact is a permission grant. Cross-studio same-name isolation and Live Photos authorized workspace are not established by this local browser test.

## Verified cross-service mount gap

- `studio-source/service/migrations/0001_photo_studio.sql` (`8b2f81ded38650248224e02b9accf7511ee123d8`): separate Studio pilot database. Existing `photo_clients(studio_id,id)` and `photo_projects(studio_id,client_id)` have exact tenant-local relationship; galleries reference projects, **no invitation ID/site association**.
- `workers/application/migrations/0002_invitations.sql` (`81d07e1f35445a273842526b84d902698741b221`): `invitations(id,owner_id,public_id,template_id,draft,…)` has no Studio/project/client relationship.
- `workers/application/optional-migrations/handover-approval/0001.sql` (`634e7c7ebdc3bd3a28fd29e616b5aebbfcffe340`): separate optional handover deliverable has explicit Studio/project/designated customer and version/digest, but no invitation FK or association. Do not repurpose designated customer into a site owner or access grant. SYS-E #136's event owner workspace remains project/gallery-based, not evidence of an existing invitation link.

## Controller dependency and testable handoff

The requested several existing customer sites linked to one Studio client requires a reviewed cross-service association/adapter contract, not a local header edit. Before implementation the Main Controller / current shared-entry owner and Agent3 must decide the approved relation lifecycle and verify exact Studio/project/client and existing invitation resource through their respective authoritative stores. The interface should identify the existing explicit association (opaque Studio/project and invitation record IDs) and expose only verified linked records according to already-approved authority; do not infer joins from a contact email/name, public invitation URL, homepage, local edition key, or handover actor. Several verified existing invitation IDs may belong to one client/project; independent projects and same-named clients in other studios must remain distinct. No implicit identity creation, permissions, owner change or outbound request. Creation/removal/custody/revocation and UI route ownership need explicit controller review before mounting, separate from this observed local behavior.

Proposed verification for the controller once approved association exists: two linked sites and one unrelated existing site; same-named records in another studio; exact current record round-trip and visible distinct project context; no auto-link after changing contact or name; no account/notification; grant, paid/hosting/publication/history unaffected. This is a requested interface/evidence dependency, not an implemented API, permission design or acceptance result. No shared source/permissions/production changes or new actual operation. Local evidence is sufficient for the bounded relationship demonstrated, not formal REQ-092 acceptance.