# Desk proof: honor source orientation without transferring the original

**Scope:** the existing Photo Studio Desk and private couple proof flow, on
review `e8165977b73de7feb27259e1e20666112d85ea8a`. This is a local acceptance
extension for the media privacy and rendition components of
[REQ-036](../tickets/REQ-036.md) and [REQ-038](../tickets/REQ-038.md), not a
device transfer, immutable originals service or general rendition pipeline.

The existing browser test now creates a disposable 1,280 × 768 JPEG with four
colored blocks, EXIF orientation 6 and a fictional EXIF description. It selects
the completed file explicitly in the existing owner Desk, using the same
private proof storage and couple authorization path. The review proof is a
720 × 1,200 PNG after the existing 1,200-pixel resize cap. Quadrant sampling
checks that the rendered contents rotate clockwise, not just the dimensions.
The submitted proofs contain no fixture EXIF description or original JPEG,
and the stored derivative has only the expected PNG image-data chunks.

The pre-existing interrupted-proof/reimport assertions are now exercised with
that oriented source: an unavailable proof is not silently considered ready;
after restoring the exact disposable derivative, reselecting the same original
does not replace the proof or add a duplicate. The approved file-list export
still identifies the original's exact SHA-256; the local JPEG bytes, including
its original metadata, are unchanged. That hash is not an authorization to
retrieve any cloud original.

```sh
CHROME_BINARY=/tmp/chromium node studio-source/service/tests/staff-browser.cjs
```

Uses local Chromium (320/393 owner and 390 recipient widths), native local
Workerd/D1/R2 fixtures and no outbound requests from the exercised Desk flow.
EXIF was generated, not taken from a real camera. No provider, other browser
engine, physical device, biometric model, HEIC/RAW support, or production
compatibility/sign-off was tested. No runtime or role change.
