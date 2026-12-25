# Customer screen inventory

Scope at [17f8cf63](https://github.com/Spidy092/shubhavele/tree/17f8cf6317f12eefb94ec6e6d641e47dcf99833c). A row is a task, route family or state, not necessarily a separate URL. Anchors identify DOM IDs within the shared application. Conditional or hidden controls do not establish activation. Targets identify a review obligation, not a missing feature claim. CU-45 to CU-47 extend existing journeys with requested improvements. Their links are related requirements only. See [template variants](09-templates.md) and [all roles](03-screens.csv).

Inspect [page source](../../../src/pages/app/index.astro), [client behavior](../../../public/app/studio.js), [commerce](../../../public/app/commerce.js), [Save the Date](../evidence/2026-12-24-save-date-normal-app-integration.md) and [printable](../evidence/2026-12-24-printable-normal-account-integration.md). Names and permissions use synthetic fixtures. This inventory excludes internal pilots, API endpoints and individual repeated data records.

| ID | Task | Locator | Evidence class | Acceptance exercise |
| --- | --- | --- | --- | --- |
| CU-01 | Catalogue and occasion filters | / | Route family | Choose a supported occasion. Clear filters after no results. |
| CU-02 | Invitation demo | /invitations/[id]/ | Route family | Distinguish sample details from editable content. Verify fallback and calendar links. |
| CU-03 | Save the Date collection | /save-the-date/ | Route family | Select a scene without implying purchase. |
| CU-04 | Save the Date demo | /save-the-date/[id]/ | Route family | Skip motion and preserve readable details. |
| CU-05 | Temporary invitation | /app/ #guest-workspace | Source anchor | Make local storage explicit. Discard only after confirmation. |
| CU-06 | Guest section editor | /app/ #guest-sections | Source anchor | Reorder with buttons, duplicate hidden and undo deletion. |
| CU-07 | Local photographs | /app/ #guest-local-photos | Source anchor | Reject invalid images and preserve valid selections without uploading on preview. |
| CU-08 | Anonymous preview | /app/ #guest-preview | Source anchor | Return to edits without changing the published revision. |
| CU-09 | Register and sign in | /app/ #auth-form | Source anchor | Check provider availability and return to the correct personal workspace. |
| CU-10 | Verification and recovery | /app/ #auth-result | Source anchor | Handle expired links and retries without disclosing other accounts. |
| CU-11 | Claim local draft | /app/ #guest-claim | Source anchor | Retry a lost acknowledgement without duplicate projects or identity crossover. |
| CU-12 | Account and password | /app/ #account | Source anchor | Change password and verify logout and protected back navigation. |
| CU-13 | Invitation dashboard | /app/ #invite-list | Source anchor | Resume the right draft and distinguish an empty account from a failed load. |
| CU-14 | Create invitation | /app/ #create-invite | Source anchor | Start one pinned project despite repeated submits. |
| CU-15 | Save the Date drafts | /app/ #save-date-account | Source anchor | Check private save, reopen and preview under the same owner. |
| CU-16 | Printable workspace | /app/ #printable-account-entry | Source anchor | Check output rights, paper dimensions, clipping and preview isolation. |
| CU-17 | Owner editor | /app/ #draft-form | Source anchor | Validate localized names, dates, map and supported visual choices before save. |
| CU-18 | Event schedule | /app/ #owner-ceremony-panel | Source anchor | Reorder ceremonies and preserve timezone and TBA meaning. |
| CU-19 | Cover media | /app/ #cover-file | Source anchor | Retry a rejected upload without losing the last valid cover. |
| CU-20 | Sections | /app/ #section-list | Source anchor | Duplicate custom sections and galleries hidden with independent IDs. |
| CU-21 | Save failure | /app/ #draft-save-failure | Source anchor | Reconnect and retry without erasing unsaved input. |
| CU-22 | Concurrent edits | /app/ #conflict | Source anchor | Compare revisions, keep selected text and avoid silent overwrites. |
| CU-23 | Private preview | /app/ #private-preview | Source anchor | Compare narrow and wide render without exposing draft media. |
| CU-24 | Shared preview | /app/ #share-preview | Source anchor | Three one-hour immutable snapshots. Deny fourth concurrent link and test expiry. |
| CU-25 | Hosting and quote | /app/ #hosting-choice | Source anchor | Show payer, full term and grace. Block checkout for missing prices. |
| CU-26 | Payment status | /app/ #payment-status | Source anchor | Resolve pending state before allowing retry. Never grant from a browser redirect. |
| CU-27 | Payment return | /app/ #returned-payment-recovery | Source anchor | Recover from stale return without extra charges or publication. |
| CU-28 | Orders | /app/ #order-history | Source anchor | Page through own records only. Show uncertain receipts honestly. |
| CU-29 | Subscription | /app/ #subscription-status | Source anchor | Show validity, renewal reminders and 15-day grace separately. |
| CU-30 | Publish and republish | /app/ #publish | Source anchor | Check exact approval and entitlement before atomic stable-link publication. |
| CU-31 | Correction review | /app/ #publication-correction | Source anchor | Compare purchased and saved versions and reject stale approval. |
| CU-32 | Public invitation | /i/{slug} | Route family | Test canonical link, restricted access, stale assets and withdrawal. |
| CU-33 | Preview recipient | /preview/ | Route family | Test expiration and revocation independently from published access. |
| CU-34 | Account unavailable | /app/ #locked-live-entry | Source anchor | Explain unavailable account services and preserve temporary work. |
| CU-35 | Template switch and history | No route asserted | Target / verify integration | Show unsupported content before changing templates. Restore privately. |
| CU-36 | Custom domain settings | No route asserted | Target / verify integration | Verify premium entitlement, DNS ownership, TLS, detach and stable fallback. |
| CU-37 | Collaborators | No route asserted | Target / verify integration | Revoke one member without affecting other authorized editors. |
| CU-38 | RSVP settings and response | No route asserted | Target / verify integration | Default off. Check household caps and deadline under concurrent submissions. |
| CU-39 | Guest directory and messages | No route asserted | Target / verify integration | Validate import, scoped export, opt-out and duplicate sends. |
| CU-40 | Wishes and moderation | No route asserted | Target / verify integration | Keep pending entries private. Exercise deletion and abuse handling. |
| CU-41 | Site analytics | No route asserted | Target / verify integration | Separate visits from attendance and respect opt-out. |
| CU-42 | Custom build and support | No route asserted | Target / verify integration | Track case, assignee, next action and resolution without granting staff blanket access. |
| CU-43 | Planning and attendance | No route asserted | Target / verify integration | Keep optional planning separate from paid admission and hosting. |
| CU-44 | Assisted writing | No route asserted | Target / verify integration | Require explicit review before replacing copy. No external processing inferred. |
| CU-45 | Welcome, guided creation and progress | No route asserted | Target / verify integration | Offer skip, resume and a useful first action without forced registration. |
| CU-46 | Template favorites | No route asserted | Target / verify integration | Save and remove a favorite privately. Keep browsing functional when signed out. |
| CU-47 | Active sessions and help | No route asserted | Target / verify integration | Review device sessions and revoke another session without showing tokens. |

