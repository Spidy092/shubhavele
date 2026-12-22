# AT-A06 · Native owner section copy, hide, deletion and undo

**Original revision:** [`7ea0f261f2e83e3475043fae3aeea00e9ad6a5a3`](https://github.com/Spidy092/shubhavele/commit/7ea0f261f2e83e3475043fae3aeea00e9ad6a5a3).
**Observed before a product fix:** **Failed** for the ordinary Add section pointer path below. The separate local journey, with Enter used on the focused Add button, **completed all literal AT-A06 behavior**. The assertions after that input did not attempt another pointer Add. No formal requirement or release acceptance is inferred. No remediated build was retested in this evidence.

## Expected and tested setup

[AT-A06](../registers/scenarios.csv) requires a supported section to be added, duplicated, independently edited, deleted and recovered: distinct IDs and values, same-draft media sharing, different behavior for hiding and deletion, and recovery of the intended section without reverting an unrelated edit. [REQ-017](../tickets/REQ-017.md), [REQ-018](../tickets/REQ-018.md) and [REQ-015](../tickets/REQ-015.md) supply additional context. This check is limited to one customer-owned Naadu draft and one supported photo gallery.

- Independent QA, 22 December 2026 around 23:52 IST. Real compiled catalogue and customer editor; Chromium 141.0.7390.0 at **390×844 CSS pixels**, with reduced motion and a desktop mouse and keyboard. This was neither a physical device nor touch-browser evidence.
- One fictional owner signed up in the browser, received a captured local Better Auth verification, edited Naadu and claimed it. Native Workerd/Miniflare 5.20261210.0 used disposable D1/R2 with the four pinned migrations; Node 24.24.0. A generated 1×1 PNG was the only media. Local upload limits were explicitly copied from the existing [native media fixture](../../../tests/owner-media-replacement.workerd.test.mjs), not taken as release policy. No Studio service, actual mail, outbound request, shared preview grant, order, checkout, payment or public publication was used.
- Compared all **499** relevant Git inputs against the pin: complete `src/` and `public/`, app Worker/shared renderer/migrations, configuration, package lock, and the [catalogue browser harness](../../../tests/catalogue-owner-browser.test.mjs). Astro built **42 routes**. Actual served Studio script and CSS blobs were `9584a192e0f30798af2c2697a1dfabd33f17b9ca` and `d07285d0847ace30119d782dbc56cdb7e3cd8a05`.

## Reproducible pointer failure

1. Add a text section. Select **Photo gallery** as the next section type, focus the previous section's text box again, and wait for that draft to be saved.
2. Without leaving the text box first, move directly to the **Add section** button and click its center. The instrumented test used a 150 ms mouse down-to-up delay. Two earlier uninstrumented Add attempts also did not submit.
3. Cursor position was unchanged, but focus moved from the text box to the button; the earlier section's 26.47px save label hid. The button moved upward **32.06 CSS px** without document scrolling. Its pointer release—and therefore its click—landed on the surrounding section, not the button. The chosen gallery type stayed selected and no second row was added. This held in both instrumented runs.

| Event | Target | Pointer y | Add button top–bottom | Scroll y |
| --- | --- | ---: | ---: | ---: |
| Pointer down | Add section button | 820.46 | 798.47–842.47 | 3014 |
| Pointer up | Surrounding SECTION | 820.46 | 766.41–810.41 | 3014 |
| Click | Surrounding SECTION | 820.00 | 766.41–810.41 | 3014 |

There was no form submit or page exception. **Enter on the already-focused Add button submitted once.** A successful keyboard Add is not evidence the pointer path works. The natural follow-up is to prevent the focus-driven shift without removing contextual feedback or reducing hit area, then rerun the same before/down/up interaction and other focus/preview cases.

## Native completion after keyboard continuation

- At D1 versions 2–12, eleven acknowledgements matched the exact API draft and native persisted JSON. A new gallery and its two neighboring text sections received stable IDs. The duplicate started hidden with a new ID and a separate editable title, text and photo caption; the original values did not change. Both copies used the same exact private PNG URL and bytes. There was **one upload and one media row** through recovery.
- Showing both displayed separate captions. Hiding the copy kept its data, ID and order after reload and omitted its output. The delete confirmation explained the difference. Confirming deletion removed the copy from the persisted draft and the private preview while leaving its original and the original photo intact. This actual Naadu private renderer has no section-navigation controls; no missing control or published-navigation coverage is inferred.
- The other text section was edited and saved at version 11 **after** deletion was acknowledged. Same-tab **Undo section deletion** restored the exact prior copy, photo reference, visibility and original position at version 12, focused the restored title, and did not overwrite that newer note. Reload and the actual **Open private preview** button showed the restored order and values. Zero page errors or outbound requests in the scoped scenario.

```sh
TMPDIR="$PWD/../tmp" ./node_modules/.bin/astro build
TMPDIR="$PWD/../tmp" PLAYWRIGHT_CHROMIUM_EXECUTABLE=/path/to/installed/chromium \
  node --test --test-concurrency=1 --test-timeout=145000 \
  --test-name-pattern='AT-A06 native owner gallery' tests/at-a06-native-owner.probe.mjs
```

The build used the repository Astro binary. The second command ran the isolated copy of the committed harness with an opt-in scenario appended and the synthetic upload settings supplied; it is not a new default suite. It returned **1 case passed, 0 skipped** (29.07 s case, 32.55 s process), after the test explicitly observed the failed pointer step and continued with Enter. Two earlier attempts stopped at the unsent pointer click, and the first instrumented attempt later stopped at the fixture's upload policy guard (503) because the local limits had not yet been supplied; that setup stop is not a hosted upload failure. Final raw log SHA-256 is `6d4e630da9d6f868d46ae76ed6c55909d65e06e616b87386cdb1d95d8e2816c6`. The before-fix pointer result is intentionally not masked by the command's scoped pass count.
