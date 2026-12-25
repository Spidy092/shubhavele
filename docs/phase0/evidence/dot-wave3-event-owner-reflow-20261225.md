# SYS-E wave 3 · Event owner source accessibility regression

25 December 2026 · UX-01.A/E/G/H, ST-21/ST-34 applicability (not release acceptance).
Reservation: issue #111 comment 8062347718. Base **#136 exact 184016135091e052df9c9e6f1eccb974d2ef25c6**, stacked on #124; latest checked main 80eb1b7a116bb6a3dd2552401226844d3734bc31. Both bases' shared desk source is identical blob ab0b4dc0bdd039d4e12e46d7bdd9a4493439c321. Current exact source is the existing serialized normal/evaluation event desk; no runtime, route, permission, capture, guest, payment, approval or delivery changes. This is a separate two-path test/evidence addition, with 29 open PR changed-file lists checked and zero reserved-path overlap at publication.

## Executed
Node 24.24.0: exact source bytes from GitHub (event SHA256 11671de1fa776dc3359684015da1ca945e85bb81fe0e02a35675f4e9f3a6b13c; desk SHA256 148b3e10b6d0785ed2f17dd36abd8faabd09f7d1d21432a8fd8341660d3705da), both serialized response modes and actual shared CSS. Execute `node --test studio-source/service/tests/event-owner-reflow.browser.mjs` for source checks. 4/4 passed, zero skipped. Initial parser omitted comment stripping and failed two token lookups; corrected test-only parsing, all four then passed. The new file is named for the reserved reflow audit but currently only asserts source. No browser assertions are counted.

- Both modes retain skip/main landmarks and linked gallery/window labels, explicit live/error/validation associations.
- Declared contrast ratios (computed from source values, not browser computed style): muted text on white 6.39; open badge 8.55; expired 6.48; closed/pending 5.51; metric label 5.58; warning 9.37; error 7.73. Tested normal text floor 4.5:1.
- Input boundary on white 3.70; close boundary 4.24; inherited focus token on white 4.08 and base #f7f7f0 3.79. Tested meaningful indicator floor 3:1 for the stated pairs, not all states or surrounding surfaces.
- Declared 44px minimum action height, wrapping, narrow one-column layout and reduced-motion rules preserved. These are source declarations, not a measured screen or layout result.

Independent lane B reviewed the explicit source selector/palette pairs and static semantic/reduced motion scope; no browser claim, confirmed focus must be evaluated against the surrounding surface. Scoped source review only; exact candidate reviewer execution still pending.

## Held
Planned 320/360/390/768/1440 and 200% text Chromium render, computed style/cascade, actual focus and keyboard, screenshot and Impeccable rendered review remain **NOT RUN**. Playwright first failed EROFS on disposable temporary directory; authorized disposable run then failed because installed /usr/bin/chromium wrapper points to missing /usr/lib/chromium/chromium; its browser cache is empty. No alternate browser found. Other lane's installation CDN returned 403, so no repeated fetch. No screenshot or visual approval claimed. Actual full repository build and optional Studio event owner acceptance still controller dependencies. Source checks identify no defect for these specific pairs; do not modify shared source without reproduced evidence and fresh reservation. Rollback removes only these two new files; no existing candidate or runtime change.
