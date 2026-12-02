# Naadu motion-fix round — independent verification notes

Verifier's own measurements (built page served from `dist/` on 127.0.0.1:4323).
Scripts: `verify.mjs`, `verify2.mjs`, `verify3.mjs`; raw JSON: `results.json`, `results2.json`.
Screenshots taken by the verifier: `petals-a.png`, `petals-b.png`.

## Commands

- `npm run check`: **0 errors, 0 warnings, 57 hints** — PASS (matches claim).
- `npm run build`: **16 pages** — PASS (matches claim).
- Full `npx playwright test`, run 1: **72 passed, 1 failed, 10 skipped** (7.4 min).
  Failed: `tests/per-template-layouts.spec.ts:303` —
  "naadu bell cord animates pull before revealing the wedding date banner",
  failing at line 317 `await expect(cord).toHaveAttribute('aria-expanded', 'false')`:
  the locator resolved 13× to `aria-expanded="true"` / text "Hide the date"
  (the 580 ms pull had already completed before the assertion first evaluated).
  No assertion was weakened or skipped.
- Full `npx playwright test`, run 2 (same tree, no changes): **73 passed, 10 skipped, 0 failed**.
  So the bell-cord failure is an intermittent, load-dependent flake in the test's
  assertion window, not a feature failure — but run 1 means the claimed
  "73 passed, 0 failed" does NOT reproduce reliably. The suite is flaky, not green.
- `tests/per-template-layouts.spec.ts` alone: **22 passed**. Bell-cord test alone: **passed**.
- `git status` / `git diff --stat`: only `naadu.astro`, `naadu.css`,
  `tests/per-template-layouts.spec.ts`, `docs/PROJECT-STATUS.md` modified,
  plus untracked `design/review/naadu-motion/` (12 PNGs). No other template touched.
- Fictional content: built HTML has **zero** occurrences of Rahul / Gayathri /
  Thrissur / Varma; Anand Menon ×6, Divya Pillai ×6, #AnandWedsDivya ×2,
  21 / 22 / 23 January 2027 all present — PASS.

## Impeccable

- Source detect on `naadu.astro` + `naadu.css`: **2 findings, both pre-existing**
  (`border-accent-on-rounded`, `.na-board` borders, HEAD lines 498–499; not in the diff).
- Built-HTML detect on `dist/invitations/naadu/index.html`: 19 anti-patterns + 4 advisory.
  All attributable to pre-existing/shared code or detector cross-contamination:
  6× kicker-above-heading (all kickers exist in HEAD, 0 added in diff);
  italic-serif-display / 2× tight-leading / 5× wide-tracking (hero h1 rule
  byte-identical HEAD vs now); 2× nested-cards figcaption (`.na-signboard` /
  `.na-bus-board` rules both exist in HEAD; diff only adds the visibility gating);
  cream-palette (shared `src/styles/base.css` `--paper #fcf6ec`, untouched);
  marquee `ea-ticker-track` + dark-glow `#f08c1e` (0 occurrences in any naadu file;
  `#f08c1e` exists only in emerald-arch files — not naadu findings).
  Advisory low-contrast 4.4:1 (`#b34d0a`) also pre-existing (HEAD css line 11).
  **Zero new Impeccable findings from this round.**

## Per-gap verdicts (all PASS on behaviour)

1. **Scroll scenes — PASS.** Instant scroll, 1280×800. `--na-cp`/`transform` at top vs
   centred: hero cp −0.05→, scale 0.997/translateY +1.2px; street scale 0.91/translateX
   18px → scale 1.02/translateX 0.01px (cp −1.0→−0.0005); board 0.93/+16px → 0.99994/−0.01px;
   event card 0.94/(14,10)px → ~1.0/~0px; countdown 0.94/+14px → 0.99998/−0.004px;
   chai → scale 1.0; closing → scale 1.02. All seven transform with scroll.
   (First attempt with smooth `scrollIntoView` + 200 ms waits left far-down sections
   unmoved — a measurement artifact, resolved with instant scrolling.)
2. **Bus drive-in — PASS.** At top: `--na-bus-scale` 0.44, `--na-bus-y` −36px,
   `na-bus-arrived` false, board `visibility:hidden`, opacity ~0.05–0.08.
   Bus centred: scale 1.0000, y 0px, arrived true, board opacity 0.993–0.997, text
   "WEDDING SPECIAL 23 JAN 2027". No-JS: board visible with the date.
3. **Moving train — PASS.** 4 trains, `na-train-cross` running, durations
   11 / 13.5 / 12.5 / 14.5 s; bounding-box x deltas over 2 s: +132, +107.5, +116.2, +100.2 px.
4. **Falling petals — PASS.** Viewport pixel diff over 2 s above the families board:
   **3.72%** after a 2.5 s settle (builder claimed 4.09% — same ballpark; my first
   25.85% reading was inflated by unsettled reveal transitions). Clearly > 2%.
5. **Swipe carousel — PASS.** 320 px: initial 2/3, centre slide 194 px wide vs 165/167 px
   sides. CDP touch swipe left: `scrollLeft` traced the finger 192→384, settled 3/3,
   active slide 2. Prev button → 1/3 (centre re-enlarged 194 px); ArrowRight → 2/3;
   ArrowLeft → 1/3. Lightbox from carousel: caption "The bus stand, monsoon evening",
   2/3 → Next button 3/3 "The paddy bund, our evening walk" → ArrowLeft 2/3 → Close hides.
   (My first swipe attempt showed no change — the swipe coordinates were measured while
   the page was still smooth-scrolling; resolved with instant scroll + settle.)
6. **Bell-cord pull — PASS (behaviour).** Mouse and keyboard, dense sampling:
   t+100/300/500 ms: `aria-expanded` false, banner hidden, `na-cord-pulling` true,
   bell rotating ±18° (translateY +2–4 px), cord height 52→78.9 px mid-pull
   (verify3: 52→84.7 px, bell top +24 px, scrollY constant 4254).
   t+700 ms: expanded true, label "Hide the date", banner visible, pulling false.
   Toggle-off works. The full-suite failure of this test is the racy assertion
   window (see Commands), not the feature.
7. **Chai sip — PASS.** Level 3→2→1→0→3 refill; liquid `translateY` 0→40→76→112 px;
   liquid-top offset 330.4→344→361.5→379.5 px (monotonic drop; 150 ms samples catch
   the transition mid-flight); `na-sipping` class present after each sip; status texts
   match ("hot, sweet…", "cardamom…", "last drop", "fresh, steaming glass").
8. **Ticket punch — PASS.** Before: hole/stub hidden, audio paused, music FAB hidden.
   t+200/500/900 ms: `na-punching` true, hole + stub visible, stub rotating away
   (350 ms: rotate ~21°, translate +29/+13 px, opacity 0.63; 750 ms: rotate ~35°,
   translate +51/+45 px, opacity 0.02), hole scale 1.12→0.87, label now
   "View event details", audio playing (currentTime 0.13→0.43→0.83 s).
   Settled 1500 ms: punching false, hole/stub hidden, audio still playing (1.44 s).
   Music FAB pause → paused, time frozen 1.48 s, `aria-pressed` false;
   resume → playing, 1.78 s, pressed true.

## Extras

- Reduced motion: all headings visible, bus scale 1 / arrived / board opacity 1,
  scratch canvas `done`, train animation `none`, 56/56 `.na-rv` have `.in`,
  viewport pixel diff 0% over 2 s — PASS. (The `#na-bus-banner` stays hidden until
  pulled by design — it is the tap target; the bus board date is visible.)
- No-JS: couple heading, "Saturday, 23 January 2027", schedule, directions link,
  bus board + banner with the date, scratch-under visible, canvas hidden, all 4 event
  cards, BEFORE YOU COME board, hashtag, all 3 carousel slides visible — PASS.
  (The ticket button exists in DOM with a `hidden` attribute; 0 accessible buttons,
  as the builder's test asserts.)
- Horizontal overflow: **0 px** at 320 / 360 / 390 / 768 / 1440, at top and while
  scrolling the full page — PASS.
- Console/page errors during all verifier checks: **zero**.
- Builder screenshots in `design/review/naadu-motion/`: all 12 exist, valid PNGs at
  the expected dimensions. Viewed 4: `naadu-bus-arrived-1440.png` (shows the bus
  section scrolled past with the date banner already revealed — weak framing for a
  "bus-arrived" shot, the bus/board itself is cut off at the top edge; the live
  measurements above prove the board), `naadu-chai-1440.png` (glass + steam +
  "hot, sweet" status — matches), `naadu-punching-390.png` (ticket with hole +
  "23 JAN" stub tearing away — matches), `naadu-carousel-320.png` (centre polaroid
  enlarged, 2/3 — matches).

## Bottom line

All 8 motion gaps PASS on measured behaviour; check/build pass; scope and fictional
content are clean; zero console errors; zero new Impeccable findings. The one
blemish is suite stability: the full Playwright suite failed once out of two runs
on the bell-cord test's racy assertion (line 317), then passed 73/0 on re-run.
The round's behaviour is done; the test needs a less racy assertion window
(e.g. assert `aria-expanded` false immediately, without a preceding slow
`toHaveClass` poll that can eat the 580 ms window under parallel load) before the
suite can be called reliably green.
