# AT-B02 · Independent retest of in-editor comparison and retained text

**Verified scope:** Local completion of the same-owner text conflict scenario at 320×800 and 390×844 CSS pixels on the exact two-file recovery overlay. The [original behavior and limitations](2026-12-23-at-b02-native-editor-conflict.md) remain recorded. This note does not itself assign a formal outcome, update a register, or establish hosted or release acceptance.

## Exact local source

Base [`f3ba6793a27c3438a027ad86f87961c53c6f2fd3`](https://github.com/Spidy092/shubhavele/commit/f3ba6793a27c3438a027ad86f87961c53c6f2fd3), **499 relevant Git preimage blobs** verified. Clean-applied overlay SHA-256 `453018c15a64c851a2a9b6c6924a5286149db7f9124d7c37cab33b9aa7dd2220` changed only `public/app/studio.js` to `765128ea1c34c30b670b5f710183e100f164c30e` and `src/pages/app/index.astro` to `6d85879d825ef2f5bd68b5527964c16f63c9e415`. All Worker, renderer, schema, CSS and existing fixture inputs stayed exact. Astro built **42 routes**. Served HTML `3e74af76b779e299958d016b5601364aa5a9009e`; CSS `d07285d0847ace30119d782dbc56cdb7e3cd8a05`; served JS exactly matched the changed source blob.

Tested 23 December 2026 at 00:23–00:24 IST with Chromium 141.0.7390.0, Node 24.24.0 and Miniflare 5.20261210.0. Two separate browser contexts opened two legitimate Better Auth sessions for one fictional verified owner through ordinary customer sign-in and local captured verification. Real disposable Workerd/D1 with the four application migrations and R2, full compiled customer app, reduced-motion browser contexts. One Naadu draft for the conflict, one separate legitimately created Classic Ivory draft for switch cleanup. No fake API responses, forged access or live data.

## Verified behavior on both widths

1. The two editors opened the same v2. The first saved the contested text and then another section's text at v3 and v4. The stale editor sent a normal version-2 autosave and got a native **409** carrying the exact v4 draft; neither saved field changed.
2. While the old top-of-form conflict panel was still out of view, **Review save conflict** appeared immediately below the focused edited textarea. The full 44px control fit without covering the field or causing horizontal page overflow. Tab moved to the cue; Enter put focus on the visible comparison heading.
3. The panel showed two exact differing text pairs by stable section identity: contested losing vs saved text, and the unrelated old vs newer text. The initial choice matched the focused field. Changing the choice reset the retain checkbox, and the panel explained that nothing is merged or saved automatically. The whole-draft replace warning explicitly said it replaces other changes; cancelling did not write.
4. Checking retain only for the contested text and accepting **Use saved version** showed the warning that only the selected text would be kept. The form reloaded exact v4, the retained panel was focused and contained exactly one read-only losing text field, and neither D1 nor the real private preview included that losing value. Manual reapplication **from the app's retained field** produced v5, preserving the unrelated newer section, and actual private preview showed both expected values.
5. Without reloading the tab, selecting the second owned draft cleared the panel, label, underlying textarea value and cue. Returning to the original did not resurrect the retained panel. The second draft remained byte-for-byte equivalent at the API record level; no save occurred on either switch. The second editor's whole write ledger was only `409(v2), 200(v4)`. Zero outbound requests, page errors or payment orders.

| Second editor | Cue x / y / width / height, CSS px | Focus / layout | One full case |
| --- | --- | --- | --- |
| 320×800 | 37.59 / 466.14 / 172.94 / 44.00 | Cue and focused heading visible; stacked comparison scrolls vertically | 18.62 s case, 20.10 s process |
| 390×844 | 37.59 / 500.44 / 172.94 / 44.00 | Cue and focused heading visible, no horizontal overflow | 26.07 s case, 27.70 s process |

```sh
TMPDIR="$PWD/../tmp" ./node_modules/.bin/astro build
for width in 320 390; do
  TMPDIR="$PWD/../tmp" AT_B02_WIDTH="$width" PLAYWRIGHT_CHROMIUM_EXECUTABLE=/path/to/installed/chromium \
    node --test --test-concurrency=1 --test-timeout=175000 \
    --test-name-pattern='AT-B02 independent exact overlay' tests/at-b02-recovery-independent.probe.mjs
done
```

**Final serial run 2/2, 0 skipped.** This opt-in exact probe appended an independent scenario to the pinned [catalogue browser harness](../../../tests/catalogue-owner-browser.test.mjs). Probe Git blob `9acf514a9dbe6260f719e61a2010ec19530027e6`. Native logs SHA-256 `c1e8f42edccb30ad52c4577e213d345d0f79e56a8c6eb162b6b6203b4958d4f5` (320) and `b4092c5fe77fd9edfa1d171930a11710a88cb4bda27a27fb8effee76dc6ba1f7` (390). An earlier 390 run passed; the first 320 attempt stopped *before the conflict interaction* when two separate observations straddled an authorized normal save (API v3, D1 v4). The final fixture waits for visible acknowledgement before comparing exact API and D1 state, with no overlay change or skipped product assertions.

This is selected matching **text**, not automatic merge, entire-draft history, photo or date conflict recovery, OS clipboard, sign-out or account switching, delegated Studio staff authorization, physical/touch devices, Firefox/WebKit, hosted testing, release, payment or publication. Replacing the entire draft was cancelled in this retest; older evidence separately exercised deliberate whole replacement.

Integrated as [review commit fd39a39](https://github.com/Spidy092/shubhavele/commit/fd39a39b6c5a3131f0bdbe88c2a6346594e2b860). Its two corrected app source blobs match the independent overlay retested here. This records the local scenario only; it does not approve a release or the other linked requirements.
