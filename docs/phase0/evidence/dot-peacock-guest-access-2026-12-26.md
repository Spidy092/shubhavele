# Peacock Hall 3D public guest access — 26 December 2026

Reservation issue #111 comment 8073613356. Exact parent `7fab850412e9ed37ebb9150f0a55715c1fa19ba0`. Four reserved leaf/test/evidence paths; 53 open PR filename sets checked without overlap.

## Before and after

- The existing card stage advertised a keyboard button before script initialization, although the Enter/Space handler and spin action depend on JavaScript. The existing reduced-motion spin handler returns without movement, but the key handler still cancels the key. Base drag-only touch styling also applies without script or permitted motion.
- The only direct details link was inside the initial cover which is hidden on no-JS and retired after opening. The existing native date reveal and actual details heading are intact, but there was no direct in-page hero shortcut once the cover was gone.
- Default artwork now has no interactive semantics. Only after the existing card input listeners are attached, and normal motion is allowed, the stage receives its existing role/name/tabindex and a card-ready marker. The media-query change listener removes/reapplies those attributes; the Enter/Space handler does not cancel keys when reduced, unready or missing its spin action. Drag-only touch/user-select/cursor styling is restricted to ready state, with normal touch scroll explicitly restored in reduced motion.
- One native in-page link targets the existing focusable details heading; it stays hidden while the original cover is present (including its fade-out after the body lock is removed). The original cover link, date/venue reveal, all artwork/content and existing interactions outside this narrow input/access scope are unchanged.

## Verification and limits

The exact committed test body was executed in a connector-hosted V8 harness using exact fetched source and plain DOM-shaped objects, substituting only the Node read/assert/test adapters. Baseline 0/4 (static interactive marker, missing sync, key canceled despite unready, missing native details link); candidate 4/4:
1. Default static artwork has no dead keyboard button or drag-only touch style; ready and reduced CSS rules verified; existing date reveal/art preserved.
2. Actual extracted activation function sets/removes/restores semantics on normal → reduced → normal, disables if spin action absent, and is wired after actual card listeners.
3. Actual extracted key handler avoids cancellation without readiness, in reduced mode or with missing spin action; normal-ready Enter/Space trigger the existing action, other keys not intercepted.
4. Native shortcut targets the existing heading, original cover skip remains, cover-hidden and body-lock visibility guard covers its closing transition.

No full Node run, Astro build, actual rendered browser/keyboard/physical touch or accessibility certification was run by this agent. CSS and HTML source assertions do not establish actual browser focus behavior. No new runner, shared client, real link action, publication, deployment or protected operation. Normal CI and independent peer review pending.

## Follow-up: turned-card scroll origin (same #227)

Additional exact reservation #111 comment 8073683596, old PR head `7749ccd4a1c76000d5c93de5d1d1ffcedd291f7e`. The separate browser owner observed the existing hosted public desktop page at 1348 × 926: the turned card's scrollport measured 214px high with scrollHeight 403px; at scrollTop 0 leading event information appeared about 160px above the reachable origin despite working inner keyboard scrolling. This is old hosted behavior, not a candidate rendered result.

The existing `.ph-scene-back` absolute flex-column scroll container used unsafe center alignment. Replace that declaration only with `justify-content: flex-start; justify-content: safe center;`: start alignment fallback and safe centering on supporting browsers only when content fits, rather than unreachable negative start-side overflow. Preserve the existing dimensions, spacing, artwork and scroll container. Existing #227 card semantics and native link unchanged. No shared client or other leaf.

Focused source contract plus the previous four exact tests in the connector-hosted V8 adapters: old #227 4/5 (new alignment assertion fails), candidate 5/5. This verifies the source rule, not layout or measured scrollTop on the new revision. Exact peer review and normal CI still required; post-integration rendered card verification remains open.
