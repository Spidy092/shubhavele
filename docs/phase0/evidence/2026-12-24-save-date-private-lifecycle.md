# Seven Save-the-Date drafts: private versioned product slice

Source-only implementation for the seven previously approved source designs (Rose Post, First Flame, Monsoon Plume, Blossom Passage, Wingbeat, Silver Tide, Golden Coordinates). Builds on exact PR51 source `649889157acaca3c871dce74c4b4525ba97fd2b0`. No public routes, production binding, main application router, shared preview grants, actual Cashfree checkout, payment entitlements, or published invitation changed. **This is not live acceptance or seven completed public products.**

## Real implementation

- Separate editor source for each existing design, actual original WebP scene and SVG opening, retained exact motion and fonts; keyboard skip, finite reveal, replay, reduced motion, long-name fit and full no-JS guest details.
- Before sign-in, explicit save of names/date/location to that tab's session storage only. Blank browser does not silently import or upload data; no-JS editing controls remain disabled and the form cannot leak data into a GET URL.
- Existing Better Auth verified session is authoritative after sign-in. Capability displays the actual signed-in email. Explicit account claim uses a tab-generated durable ID, expected account and server unique constraint. A lost response can recover the same claim without replacing existing edits or duplicating rows. A different account cannot resume the pending claim. On tab focus, account change clears the previous rendered account state. Account drafts list/reopen, CAS version edit and stale edit conflict documented in UI.
- D1 optional independent schema stores owner, exact template, schema/template/renderer pins and source identity. User input cannot select pins. Frozen private revisions written by guarded CAS from the exact owned draft; immutable HTML bytes and SHA-256 with exact asset manifest, no dynamic fall-forward. A later edited version creates new bytes; old confirmed version remains identical. Existing invitations, checkout and published link rows are untouched.
- Exact 21-asset pack (7 existing art files, 14 pinned existing font files) from PR51 static build. A versioned renderer references content digest; actual private asset reads verify both length and SHA-256. Missing or tampered assets fail closed. Guest HTML includes no account or email details; private asset access is restricted to the owner and assets named by that frozen revision. Original CSS and scene fragments generated from the exact built source rather than recreated; no new font/asset dependency, no downloaded external art or music. Existing repository artwork and font licensing/release review remains required. The CSS/asset pack is frozen for candidate v1, not regenerated in place if adopted.
- Source seam `handleSaveDatePrivate(request, env)` is intentionally **not called by the application index** and returns null outside exclusive `/api/save-date/` and `/preview/save-date/` namespaces. It additionally requires explicit local loopback development, verified auth and `SAVE_DATE_PRIVATE_DRAFTS=true`; staging/production cannot accidentally turn it on. No external seed process run.
- The renderer also has a separate pure publication-ready contract accepting a trusted content-addressed asset resolver. This prepares an exact pinned render, but does **not** grant publication or claim completed shared-preview/paid/public URL integration.

## Local executable evidence

```sh
# Use exact reviewed PR51 scoped Astro output or verified equivalent asset pack.
SAVE_DATE_SOURCE_DIST=/path/to/exact-reviewed-dist \
SAVE_DATE_CAPTURE_DIR=/tmp/save-date-captures \
PLAYWRIGHT_CHROMIUM_EXECUTABLE=/path/to/chromium \
node --test tests/save-date-private-lifecycle.workerd.test.mjs
```

Exact final author execution: **2/2 native Workerd/D1/R2 + actual Chromium tests, 0 skipped, 42.79s.** Verified current exact application Better Auth source preimages (auth f67b22e6, auth-email df4de7f7, auth-security 69d53691, operator-native-assurance 29778a89, auth migration 66e890ff). Synthetic users only; verification email link decrypted from local captured outbox, actual password verified/session issued, no external provider or messages.

Coverage:
- actual owner and different-owner identity, explicit wrong-account claim and cross-origin denial, disabled gate, sign-out invalidation, duplicate claim exact retry, simultaneous stale CAS with one winner, all seven exact frozen scenes, original art/hash, HTML escaping and malicious/unexpected pin input rejection, R2 tampering 503, frozen preview bytes unchanged after edits, stale version rejection and cross-account guest asset denial;
- browser tab save, page reload, actual authentication transition and real password session, claim commits before browser response deliberately lost, same account retry and one-row result, account reopen and update, frozen private preview and interactive original reveal, keyboard focus, original Kannada names and date, later edit does not change old link;
- actual 7 editor pages and 7 private guest pages checked at 320/360/390/768/1440, no horizontal overflow, reduced-motion still and gesture playback, scoped axe editor/main zero violations for each after actual ARIA grouping correction, no remote requests or script CSP errors;
- true JS-disabled Chromium: editor fields/submit disabled, private guest details and date visible, skip available, playback hidden.

Visual evidence: [actual mobile editor](./save-date-private-lifecycle/editor-390.webp) and [seven actual 390px private guest pages](./save-date-private-lifecycle/guest-contact-sheet.webp), fictional names in the fixture. Author reviewed original artwork, contrast and text wrapping. Independent product/security/creative review required.

## Integration gate and outstanding work

Run full repository build/version provenance and verify exact retained assets (manifest generated by `tools/freeze-save-date-v1.py`; no runtime asset fetching from demo paths). Independent review the versioned optional D1 schema and exact separate route integration, deploy under authorized release with approved rights and owner policies only. Build public catalogue/product linking and normal app sign-in return/navigation, approved multi-recipient expiring shared preview via existing global quota semantics (not this owner-only snapshot), payment/hosting/renewal and public delivery integration only when policies and Cashfree authorized. Data erasure and retention rules remain owner decisions; no claim of completed legal lifecycle. Actual deployment and mobile/production usability require independent acceptance. The eight new visual concepts are separate PR56 design review and never counted here as implemented products. Existing 171 requirement IDs and payment implementation are untouched.


## Independent-review correction (candidate v1 not yet released)

Independent visual review found actual Kannada descenders too close to the date and missing scoped inline personalization CSS in the generated frozen design. The generator now explicitly includes identical source inline CSS from all seven PR51 pages and requires the original art-small/art-compact fallbacks. Initial candidate was never wired or released. The proposed v1 renderer adds Kannada-safe line height and measured date separation; the art may use a smaller inscription or date-only fallback, while full guest names are always readable. Actual short / long Kannada names measured for every one of seven frozen guest pages at 320 and 390: visible artwork date is separated by at least 4px when name shown; full names and date separated by at least 8px; immutable details retained, no overflow. Both original art and exact gesture are preserved.

Account recovery corrected: anonymous tab draft is rendered immediately even if capability request fails and can still save locally; account-bound fields/previous preview links are masked while identity is unavailable or changes, with same-account ephemeral unsaved state restoration. Focus and visibility checks are queued during operations, and the same account is reverified after awaited reads and writes before painting private contents. On actual committed save followed by account switch, no original-account contents appear in the switched account; returning to original account recovers the confirmed saved version. Simulated browser persisted pagehide/pageshow masks cached content and rechecks before restoring, not a claim of all physical browser BFCache behavior. An actual capability outage, native real account switch during committed save, sign-in recovery and prior lost-response fixture passed. No new public routes, live auth, billing or real data.

[Actual short Kannada guest renders](./save-date-private-lifecycle/guest-contact-sheet.webp) and [long Kannada guest renders](./save-date-private-lifecycle/long-kannada-contact-sheet.webp) are exact final native browser screenshots, cropped/resized solely for the contact sheet. Independent verification of this correction is required.
