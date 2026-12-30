# Public Customer catalogue module failure recovery — 30 Dec 2026

Requirement scope REQ-001, REQ-003 and public catalogue accessibility behavior; formal acceptance unchanged. Owner Customer journey and 48-hour directive; #111 reservation 8210714212. Exact base 5e56a434bc3fcfa7a98811463f729e87db243758. 134/134 open PR filenames checked; historical #232 homepage embed and #624 verification-only fixture, no competing source hunk. Copy and design unchanged.

## Actual native baseline
#624 verification-only head b250400330bd36ba65424d3d295f980c7b4c869b, [run 52684138796](https://github.com/Spidy092/shubhavele/actions/runs/52684138796), job 163045099482. Source/locked browser/build and all normal controls passed. Actual compiled homepage SHA-256 c5c368e7e1f7f975d07d1c31df3dc6553777034733988845cafd22630f18f26a, single actual reveal/filter module SHA-256 1709f7138288bb97d1310b64385b71a83df0645cec9e0b073c4e62f3a5a1adda.
- 320px native default32: 29/29 visible control, 0/29 on single missing module.
- 390px native default32: 29/29 visible control, 0/29 on single missing module.
- 1280px default16: 29/29 visible control, 0/29 on single missing module.
In all six cases expected catalogue names and links were present. Fault cases each blocked exactly one module; all article opacity zero. No unexpected routes, external requests, mutations, or page errors. This is genuine isolated browser causality, not a claim that the current public website is experiencing an outage. #624 intentionally remains never-merge baseline. Offline contracts 52684138638 passed.

## Minimal source correction
Remove early inline html.js marker from homepage (blob dd75fdb31c5f720316777d20b2f392d865b5c305); apply same marker at final statement of existing initHomeSections after existing scroll, tilt, reveal, FAQ and motion listener initialization (blob 3327ecf5302c5a1b619bc07b0546d41400335306). Existing CSS, catalogue and template assets, URLs, filter handlers, native FAQ and fallback/reduced-motion observers unchanged. Two independent source peers GO with native verification required; possible healthy slow-load static-to-enhanced transition is bounded, not a claim of identical animation onset.

## Candidate native verification
New ordinary fixture retains the original six-case oracle; includes healthy category filtering/reset, keyboard FAQ opening/closing under control and missing module, delayed module with pre/post existing focus, missing observer and reduced motion variants. Exact CI-only current build required; candidate native status pending. No product feature activation, live data, actual deployment, or formal acceptance. Verification-only workflow should never merge.
