# Ivory Editorial v1 — bounded sample personalisation

Private engineering review; source basis: GitHub review 2b0a15ae, 23 December 2026. The supplied local source was compared to these exact remote Git blobs:

- Invitation.astro: 8b68246a573940657a3c15e51928713ded089fd3
- styles.css: 808bf3a34d6e61c74c4266a5388af539ad9c38d3
- demo.json: 66b9084032125ffa0d242fa479ef441b81ed5b1e
- shared invocation client: 03989b05a6c8361b6dd2184a3e45f4c809e96eee
- shared details formatters: cec054956ae699e6af4132bbe18888ea28878bd5
- original Ivory Playwright spec: f46c98d4b17eaaed22f92a85f70f846a1bc08da2

[PRD v3](../baseline/PRD-v3.md) identifies Ivory among sample layouts missing even temporary editing. This slice provides working editing inside the existing actual Astro sample route, not a different mock-up. It is traceable to the REQ-004/007 editable per-template content gap and AT-A guest-side UX, not closure of those requirements. D18 release, licensing and published/editor parity remain open. No new assets, commercial offer, sharing or publishing capability were approved or enabled.

## Behavior and boundaries

- The distinct editor strip and native keyboard-accessible modal preserve the original magazine artwork, 5-second leaf opening, page-corner turn, scrolling edition index, ambient ink and marquee. The existing layout is the reference; no redesign or alternate asset.
- Fictional cover names, monograms and explicit date, time, venue and dress code for each of the original three ceremonies are editable; the Wedding entry controls cover date/venue/countdown. Independent ceremonies are not silently shifted or invented. This is not yet add/hide/reorder or an authenticated owner draft.
- Validation is atomic, whitespace-only input is rejected, date round-trip is checked, text is inserted as text nodes (not HTML). Invalid values do not alter the visible sample. The old shared countdown was closed over the fixed date, so Ivory's own clock now uses its local edition only; other templates' shared client untouched.
- The editor explicitly says to use fictional data; original illustrative story, family sign-off, and art remain examples. Personalised sample directions and share are disabled rather than leaking a typed venue or presenting the unchanged public sample URL as a customised invitation. Cancel/Escape discard unapplied changes. Restore restores the exact sample; reload erases changes. No draft, cookie, local/session/IndexedDB, query string, network API or tracking.
- JS-disabled users get the original readable sample and navigation, no inert editor button. Modal actions remain visible even when its sections scroll. Reduced-motion users see the original still path.

## Evidence

Run Astro build, typecheck, then `PLAYWRIGHT_CHROMIUM_EXECUTABLE=<approved executable> npx playwright test tests/ivory-editorial-personalization.spec.ts tests/ivory-editorial.spec.ts --workers=1`. The original spec's countdown selector points to the actual local countdown, while retaining all prior motion and composition assertions. Fixtures include long text at 320/360/390/768/1440, native keyboard open/close/focus recovery, independent leap-day ceremony dates in IST, atomic invalid input, escaped hostile text, disabled share/directions, no cross-origin requests or mutations/storage, scriptless navigation, and scoped axe audit. Review equal-width screenshots from original/candidate builds and the personalised view, rather than a detector score alone.

Remaining gates: real customer authentication/saving, service-backed canonical schema, authorised per-template asset/music rights and D18 manifest, optional section library, hosted draft/guest parity, physical device and independent non-Chromium testing. No deployment or launch claim.
