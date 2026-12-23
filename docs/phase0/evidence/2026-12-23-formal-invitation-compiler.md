# REQ-116 • Formal invitation block, private compiler contract

**Baseline:** review `66690ebb050dd7a812a0b4b3dc53163c1a29e5c7`. This is a usable module for a proposed local edition, not a registered public renderer or an enabled customer feature.

**Intent.** PRD v3 §7.7 and D14 confirm both the formal invitation content block and a separate Studio Invitations area. They are not the same object. REQ-009 and current `normalizeInvitation` provide named, timezone-aware ceremonies on Naadu; this module deliberately refuses other designs rather than assuming equivalent function data. D03 language release approval remains open. It adds no preset wording, ritual names, translations, required photographs, role defaults or hosting rules.

**Authoring contract.** An independent `formal-invitation@1` binding names the project and an existing, explicitly identified text section in the exact draft. The slot's editable title and wording, enabled flag and position are authoritative, not copied to the binding. Enter optional names, honorifics and roles explicitly. Select canonical function IDs; do not enter duplicate dates, times, zone, venue or map data in the block. No private filenames, guest data, external HTML, payment details or photo-service state belong in a binding. Reuse of the same section ID in a different project is rejected. The 32-party and 32-function collection guards bound this compiler; they are not a pricing or entitlement decision.

```js
const binding = formalBlockBinding({
  kind: 'formal-invitation', version: 1,
  projectId: authorizedProject.id, sectionId: selectedTextSection.id,
  parties: hostEnteredParties, functionIds: selectedCanonicalIds,
});
const preview = await compileFormalBlock(authorizedProject, binding);
// Only when an authorized reviewer has actually confirmed those exact contents:
const reviewMarker = await formalReviewMarker(authorizedProject, binding);
const result = await compileFormalBlock(authorizedProject, binding, {
  mode: 'reviewed-proof', trustedReviewMarker: reviewMarker,
});
```

**Outcomes.** A render returns an escaped HTML fragment and its exact slot position. Hidden/unplaced slots return no HTML. A missing referenced function, visible function without title, or missing invitation wording yields a recoverable editing status with no stale facts. A hidden function is omitted from this block, not made inaccessible elsewhere. Comparing a trusted review marker detects changes in visible wording, parties or function facts; it does **not** authenticate a reviewer, establish an approval policy, sign an artifact, lock a whole-project revision, or authorize publishing. The caller must enforce those separately. The component emits no URLs and performs no storage, access, billing or hosting operations. It neither deletes nor changes the original project.

**Verified 2026-12-23.** Four Node tests and one no-JavaScript Chromium rendering test ran on synthetic data. They check minimal text-only output, two writing directions, rendering at 320/360/390/768/1440, exact canonical venue/date and a midnight-adjacent local time, proof invalidation on changes, hidden/non-selected functions omitted, host-defined roles and honorifics, section reorder/hide/restore, scope denial, unexpected input rejection and zero browser network requests. The browser check is for a rendered fragment, not the full invitation website, a physical phone, or a translated-language sign-off.

```sh
node --test tests/formal-invitation-block.test.mjs tests/formal-invitation-block.browser.mjs
git diff --check
```

**Research.** [W3C internationalization: structural markup and text direction](https://www.w3.org/International/questions/qa-html-dir) recommends automatic direction for runtime-provided text. The block uses `dir=auto` and inline bidirectional isolation for names and roles. [WHATWG: the time element](https://html.spec.whatwg.org/multipage/text-level-semantics.html#the-time-element) defines machine-readable dates and local date-times. Numeric date, wall time and the separately stored zone are displayed without inventing an offset or converting the event to the reader's timezone. Both checked 2026-12-23. No third-party code or dependencies added.

**Next integration.** Authenticated persistence for the private binding and trusted review receipt, actual owner/Studio picker and editor, comparison against retained design, frozen revision integration, guest rendering, paid/publication and field approval remain open. No current route imports the module, so no existing customer, public or paid output changes. Remove the module and its tests to roll back. REQ-116, REQ-019 and AT-G17/AT-G20 remain open.
