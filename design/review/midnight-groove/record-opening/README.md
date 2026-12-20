# Midnight Groove · revised opening

[Try the invitation](http://localhost:4321/invitations/midnight-groove/) · [Phone film](phone.mp4) · [Desktop film](desktop.mp4) · [Editing guide](../../../../docs/midnight-groove.md)

On 20 December 2026 the owner requested a stronger opening and an end to scrolling past the sleeve. The [previous phone](../renders/page-320.jpg) and [desktop views](../renders/page-1440.jpg) placed the entire invitation directly below the record. Wheel and touch movement could cancel the reveal.

## How the opening works

The closed cover occupies the viewport. Only the cover can grow and scroll internally if the text needs extra space. The paper, player and programme are outside the active layout until guests activate the record, **Open invitation** or **Skip to details**. The letter stays inert during motion. Once the invitation opens it scrolls normally. The upper and lower return links close it for replay.

The record catches the light and pulls free of the sleeve. Its printed label turns more quickly than the reflected light. A gold burst opens around the disc as it reaches the centre, then the same disc settles behind the invitation. The animation measures the rendered cover and landing positions. The printed title, year and occasion remain editable text.

The silent films sample the browser animation at 60 frames per second with short holds on the first and final frames. The motion itself lasts 1.75 seconds. Actual playback was tested separately. The films do not establish device frame rates.

| Viewport | Cover | Centre of spin | Letter |
| --- | --- | --- | --- |
| 320 × 568 | [Cover](cover-320.jpg) | [Spin](frame50-320.jpg) | [Letter](opened-320.jpg) |
| 360 × 780 | [Cover](cover-360.jpg) | [Spin](frame50-360.jpg) | [Letter](opened-360.jpg) |
| 390 × 844 | [Cover](cover-390.jpg) | [Spin](frame50-390.jpg) | [Letter](opened-390.jpg) |
| 768 × 1024 | [Cover](cover-768.jpg) | [Spin](frame50-768.jpg) | [Letter](opened-768.jpg) |
| 844 × 390 | [Cover](cover-844.jpg) | [Spin](frame50-844.jpg) | [Letter](opened-844.jpg) |
| 1440 × 900 | [Cover](cover-1440.jpg) | [Spin](frame50-1440.jpg) | [Letter](opened-1440.jpg) |
| 1920 × 963 | [Cover](cover-1920.jpg) | [Spin](frame50-1920.jpg) | [Letter](opened-1920.jpg) |

Inspect the full invitation at [320](page-320.jpg), [390](page-390.jpg) and [1440](page-1440.jpg). Compare the sleeve exit at [17%](frame17-1440.jpg) and [31%](frame31-1440.jpg) with the landing at [71%](frame71-1440.jpg), [85%](frame85-1440.jpg) and [96%](frame96-1440.jpg).

## Verification

The [focused suite](../../../../tests/midnight-groove.spec.ts) passed 58 checks across local Chrome, Firefox and WebKit. The two skips are for the Chrome-specific touch injection test on the other engines. A swipe on a 360 × 780 emulated phone left the cover in place and scrolled the opened invitation. The other cases cover wheel and keyboard input, focus, interrupted playback, replay, history, rotation, reduced motion, media, sharing, personalisation, native links without JavaScript and accessibility with the cover closed and the editor expanded. The fixture fit all seven viewports with no excess document or cover scroll height.

Type checking reported zero errors and warnings across 192 files. Astro built 42 pages. Scoped Oxlint reported no diagnostics across ten files. The [earlier project-wide comparison](../compatibility.md) remains separate. Physical WhatsApp webviews and final sign-off remain outstanding.

Independent review found the title clear and the landing consistent. At 768 px a flare crossed the skip text. The [corrected skip control](frame50-768.jpg) has an opaque ink background. Impeccable ran with hooks disabled. The [source scan](scan-source.json) was clear. Review the render findings for the [phone cover](scan-cover-390.json), [desktop cover](scan-cover-1440.json), [phone letter](scan-opened-390.json) and [desktop letter](scan-opened-1440.json). The ticket intentionally covers the lower portion of the decorative disc label. The date and year remain readable in the ticket itself. The typography, occasion line, paper, sticker, stage light, record grooves and video frame retain their [original visual rationale](../README.md).
