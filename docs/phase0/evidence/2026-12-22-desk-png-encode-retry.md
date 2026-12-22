# Retry when the Desk cannot create a PNG preview

Scope: existing private Photo Studio Desk at [`20a64b5`](https://github.com/Spidy092/shubhavele/commit/20a64b545e07dd290de12222a965bab5cc8a4d42). The browser's [Canvas encoding method](https://html.spec.whatwg.org/multipage/canvas.html#dom-canvas-toblob) can complete without a blob. Desk previously told the operator to resize in that case even when the selected source was valid and small. It now keeps the selection and advises importing the same file again. A generated PNG above the existing 4 MiB limit still calls for a resized copy.

The test uses a tiny non-person PNG and gives the existing browser encoder one null callback. This models an output failure after the real browser decoded and drew the file; it does not claim to induce device memory exhaustion. With the pre-change Desk the test observed “Resize a copy before importing.” With the fix it verifies that no failed upload or gallery revision is written, the earlier exact proof remains available through its existing review pass, and an explicit retry of the untouched input creates one private proof. Both local originals remain byte-identical. No automatic retry, dependency, codec configuration, D1 migration, original hosting or permissions changed.

```sh
CHROME_BINARY=/path/to/installed/chromium node studio-source/service/tests/desk-png-encode.browser.cjs
```

This is a local browser preparation recovery result using generated content and disposable Workerd/D1/R2. It does not satisfy [REQ-037](../tickets/REQ-037.md)'s general asynchronous job or [DEV-28](../tickets/DEV-28.md)'s third-party equipment/processor qualification requirements. No new image library, service, model or data licence was exercised; hosted, hardware and physical browser acceptance remain unverified.
