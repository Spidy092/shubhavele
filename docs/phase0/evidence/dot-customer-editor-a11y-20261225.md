# SYS-B Wave 3 · Customer primary-control focus indicator

25 December 2026 UTC · UX-01.C / REQ-062 / CU-13 (dashboard) and CU-17 (owner editor). Narrow source-level regression; not a browser, formal design, account, accessibility-certification or release acceptance claim.

## Scope and coordination

Controller #111 reservations [8062342304](https://github.com/Spidy092/shubhavele/issues/111#issuecomment-8062342304) and [8062380745](https://github.com/Spidy092/shubhavele/issues/111#issuecomment-8062380745). Exact parent #139 `10d950a155b3a916bf7aa9fd875281c47794cccd`; earlier #121 preserved. Open PR changed-path lists checked before this candidate (29 lists, no reserved path overlap). Do not merge independently of the reviewed parent chain. No JS, API, data, preview, commerce, auth, provider, permission or artwork changes.

Impeccable Operate: focus on the existing task and use the repository's approved paper/ink palette. UX-01.C requires visible, unobscured focus. The relevant source-only criterion is W3C [WCAG 2.2 non-text contrast](https://www.w3.org/WAI/WCAG22/Understanding/non-text-contrast.html), also referenced in the repository UX-01 spec dated 24 Dec. Use a 3:1 adjacent-color threshold for this focused check, not a universal conformance claim. Actual rendered focus and keyboard workflow remain required.

## Reproduction and correction

- Exact parent source `src/styles/base.css` blob `0228bc08dac816f411647b1baca6d06ed8de6bf1`: global focus-visible rule has 2px solid currentColor outline and 4px offset. Ink #4c1f2e.
- Exact `public/app/studio.css` blob `deb4651e1625dd5810a007adf7eb5b12e9e3e0ed`: primary controls keep pale text #fffaf3 even on focus, card backdrop is #fffaf3. The outline sits outside the button fill; surrounding-card pair is 1.00:1.
- Exact `src/pages/app/index.astro` blob `b53ff3d733f07fe224774ceaf6de31204961e0c6`: stylesheet entry and the existing Create a draft and Save changes primary controls are in studio cards.
- Set only `.studio-primary:focus-visible{outline-color:var(--ink)}`. Retain existing focus width, offset, button color, hover, geometry, disabled behavior and branding. Calculated ink-to-card contrast 13.11:1; source result only.

## Executed verification

Node 24.24.0, isolated disposable minimal tree of exact parent Astro/CSS blobs and the new test file:
```sh
node tests/dot-customer-editor-a11y.browser.mjs
```
- Baseline: exit 1, output "Source-traced primary keyboard-ring contrast: 1.00:1 (paper card)" and assertion Primary keyboard ring must contrast with its surrounding card, not its own button fill.
- Candidate: exit 0, output "Source-traced primary keyboard-ring contrast: 13.11:1 (paper card)" and explicit browser-not-requested message. The static test checks real source tokens, selector declarations, unchanged outline geometry and actual source entry markers.
- Independent peer SYS-D fetched all three exact parent blobs, separately checked specificity and WCAG sRGB math (13.1068:1), no conflicting outline declaration observed. GO on this static scope; browser/role/product acceptance unverified.
- Browser execution blocked: local chromium wrapper reports missing `/usr/lib/chromium/chromium`; coordinated standard Playwright installation returned HTTP 403. No retry or bypass. The optional regression uses real source-derived isolated markup/CSS only, fictional values, no API or external traffic; it is syntax-checked but **not executed**. On supported browser host, `CUSTOMER_EDITOR_BROWSER=1 node tests/dot-customer-editor-a11y.browser.mjs` exercises 320, 360, 390, 768, 1440px and 320 at 200% text. Do not count those widths as passed or attach captures that were not taken.
- Full repository build, actual browser navigation, AT and hosted release remain controller gates. Existing independent #139 runtime dashboard evidence is unchanged and does not establish the new focus indicator visually.

Rollback: revert the single CSS rule and its test/evidence from this candidate, not its parent dashboard work. Before integration, recheck active paths, approved integration order and actual full build. No production action.
