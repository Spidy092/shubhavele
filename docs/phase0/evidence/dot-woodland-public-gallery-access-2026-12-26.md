# Woodland Birthday native gallery access · 26 December 2026

Parent `7fab850412e9ed37ebb9150f0a55715c1fa19ba0`; [#111 exact reservation 8073600739](https://github.com/Spidy092/shubhavele/issues/111#issuecomment-8073600739). Fifty-two open PR file lists checked during reservation and four newly opened PRs checked before branch creation (56 total), no overlap with the four paths.

## Existing source gap and correction

- The three gallery thumbnails were buttons whose enlargement depended on the leaf click listener, with "Tap any picture" visible even when script was absent. The existing role-based overlay had no native modal focus boundary. All three source artworks resolve from the pinned public fixture's existing `/art/*.webp` values.
- Gallery thumbnails now use the existing artwork as an ordinary native anchor, retaining the image, responsive srcset/sizes, alt, caption and exact existing layout/hover styles. This supports direct image browsing without script; no new art, provider, asset fetch or route was introduced. Visible guidance says open any picture.
- An explicitly closed native dialog replaces the custom role overlay. Only an ordinary, unmodified, unconsumed primary click with complete native dialog support is enhanced, and the link default is consumed only after `showModal()` succeeds and reports open. Missing or failing modal support leaves ordinary anchor navigation unchanged. Modified clicks and other native link affordances are not intercepted.
- The existing enlarged image and caption are presented as before, using the native modal focus boundary, Close control and empty-overlay click. Native Escape/cancel is not intercepted; the close event restores the opener. No document-level Escape listener or artificial focus trapping is added. CSS remains local to the gallery overlay, preserving visual treatment while explicitly hiding a closed dialog and allowing native viewport overflow.
- Reverting the three scoped Astro blocks and the one scoped overlay CSS rule (with closed selector) reconstructs the exact original source byte-for-byte. No shared helper, dates/venue, programme, unrelated copy, image/asset bytes, music, guest links, private data or live operation changed.

## Focused evidence

`tests/dot-woodland-public-gallery-access.test.mjs`: exact committed test bodies executed in a V8 JavaScript isolate with equivalent local read/assert/test adapters, using the actual pinned parent/candidate Astro and CSS and pinned ordinary public demo fixture. The bounded listener block was executed against DOM-shaped event nodes; no browser or artwork loading. Parent **0/6**, candidate **6/6**.

Covered source-native fallback, closed native dialog, accepted primary click, ignored modified/non-primary/prior-prevented click, unsupported/missing/throw/no-open modal failure, and Close/backdrop/simulated native cancel close-event focus restoration. Native browser focus containment, actual link navigation, narrow layout and assistive-technology behavior remain unverified. Native Node process/full build/CI also remain separately required. No live link click, deployment, new test copy, protected operations or formal acceptance.
