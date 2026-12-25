# Panna reusable temporary invitation-card preview pilot — 25 Dec 2026

Reservation issue #111 comment 8072894823. Exact parent `7fab850412e9ed37ebb9150f0a55715c1fa19ba0`. Six reserved paths only; all 46 current open PR filename sets checked without conflict. This is an ordinary public UI leaf, not a persistent customer invitation editor.

## Source inventory and scope

Six public designs had no invitation personalization control: Bengaluru in Bloom, Cinematic Night, Deepa Muhurtham, Kankotri, Panna and Thiruvathira. Panna pilot adds a sample-card component, not whole-page customization. The other five leaves are untouched pending independent component review and exact ownership. In particular Cinematic Night is currently reserved by #208. Four of those designs already invoke the shared public invitation helper on the ancestor root; distinct `data-pis-*` selectors avoid that helper's generic editor/guest/preview selectors and preserve existing invitation behavior.

The component uses the same three canonical public catalogue fields (title, date/time, venue). Panna defaults are Rudra Pratap Singh & Vaidehi Chauhan, 14 March 2027 at 19:00 IST, The Emerald Court, Panna. Bengaluru in Bloom's three canonical values are derived by the existing parser from the designated wedding ceremony, not the first event; the test reads that fixture and mirrors those three source mappings. Description is deliberately not assumed to be an editable invitation message.

Only the new independent preview card changes on valid submit. Strict India local date/time roundtrip rejects date rollover; required title, optional venue with the existing 160-character bounds, per-field messages and first-invalid focus. Preview date uses the existing public formatDate/formatTime helpers and a matching datetime attribute. Invalid submission preserves last valid card; reset restores original default values. Input text remains text. The section stays hidden until scoped listeners are attached; missing nodes fail closed. No persistence, URL mutation, network, link, actual share, calendar, account, storage, route or provider action. Panna original source is byte-identical after removing the single new component import and embed, including original artwork, music, programme, wishes, countdown and links. The new card visibly explains that those original invitation details/actions stay unchanged.

## Verification

The exact committed test body was executed on source in a connector-hosted V8 harness substituting only read/assert/test/import adapters; actual public date formatting bodies were extracted from pinned details.ts. Baseline 0/5 (new module, component and capability absent; not a claimed regression of a prior editor) → candidate 5/5:
1. Canonical metadata tuple for each of the six public descriptors, including Bengaluru parser's designated ceremony mapping; all seed valid fields.
2. IST boundary conversion, leap date, invalid dates and times, required/bounds checks and empty optional venue.
3. Actual scoped controller with DOM-shaped nodes: valid update, literal text, machine datetime, invalid no-mutation, correction, blank venue, reset.
4. Incomplete root remains hidden/unbound; repeated init does not attach duplicates.
5. Static pilot integration, honest copy, no generic marker collision, original action markers unchanged, keyboard/44px and responsive styling declarations.

No Node process, compiled Astro, candidate rendered browser, authenticated feature or formal acceptance was run by this agent. Source-level CSS rules do not establish actual layout, AT behavior or physical-device verification. Normal CI and independent reviewer pending; no separate runner/workflow, deployment, new site or live change. Rollback is ordinary revert of the isolated change.
