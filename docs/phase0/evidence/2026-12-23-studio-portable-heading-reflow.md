# Local Studio Album · Keep long headings readable in the static proof

**Scope:** DEV-14's static-fallback clause only. Existing offline album proof files contain no hosted role, revocation or print-lab authority.

On [383fbd2](https://github.com/Spidy092/shubhavele/commit/383fbd2b6ed411e1144a3efa4b46b40444978be4), portable HTML module blob `a87b262715d27b1b6d079bee2fd8e095d6c2a13a`, the existing static-fallback browser fixture with permitted 100-character unbroken titles reproduced a 1,934px document in a 320px viewport. The album heading's intrinsic content extended to 1,919px in a 290px box, and the second spread caption to 1,040px in a 258px box.

The portable file now wraps its album and spread headings without clipping or changing text. Its images, stored proof metadata, HTML review script and answer format are unchanged. This is responsive CSS in newly downloaded local files; it does not rewrite files already downloaded.

```sh
CHROMIUM=/path/to/chromium node --test --test-concurrency=1 \
  studio-source/album/portable-static.browser.cjs \
  studio-source/album/worktable-journey.browser.cjs \
  studio-source/album/worktable-project-boundary.browser.cjs
```

The extended existing 320px fixture checks that the full titles and photos fit with JavaScript switched off and online requests blocked; the static version has no unusable review controls. The same file with local script enabled still fits and downloads the correct revision's approval/change response. Tests use synthetic data in native Chromium. No physical device, printer, hosted role, expiry/revocation, or data-retention acceptance is claimed.
