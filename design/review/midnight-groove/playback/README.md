# Midnight Groove · live opening, 20 December 2026

[Try the cover](http://localhost:4321/invitations/midnight-groove/) · [Phone recording](phone.mp4) · [Desktop recording](desktop.mp4) · [Event settings](../../../../docs/midnight-groove.md)

The owner reported that the opening was missing. On localhost the [earlier cover](../record-opening/cover-390.jpg) was still until a guest activated it. A viewport resize could end the spin immediately. The exact conditions on the owner's device are unknown.

The sleeve now tilts into place and the record peeks out automatically. A tap draws the disc out into a gold burst and lifts a printed invitation behind it. The ticket offers **Replay opening**. A resize updates the disc's destination while preserving elapsed time. The artist, running order, venue and closing firework move the first time they enter view. The cover stays closed through scrolling and swiping. Guests can open it or deliberately skip ahead.

The silent recordings show real-time playback on the local Astro route in Chrome. They start at the first visible frame, with the initial blank browser frames removed. The phone viewport is 390 × 844 and the desktop is 1280 × 800. The recordings include a tap or click followed by smooth scrolling. They describe browser behaviour on this machine only.

## Screenshots

| Viewport | Arrival | Cover | Spin | Ticket | Reduced motion | Finale |
| --- | --- | --- | --- | --- | --- | --- |
| 320 × 568 | [Sleeve](arrival-320.jpg) | [Cover](cover-320.jpg) | [Spin](spin-320.jpg) | [Ticket](opened-320.jpg) | [Optional play](optional-320.jpg) | |
| 360 × 780 | | [Cover](cover-360.jpg) | | [Ticket](opened-360.jpg) | | |
| 390 × 844 | [Sleeve](arrival-390.jpg) | [Cover](cover-390.jpg) | [Spin](spin-390.jpg) | [Ticket](opened-390.jpg) | [Optional play](optional-390.jpg) | [Star](finale-390.jpg) |
| 768 × 1024 | | [Cover](cover-768.jpg) | | [Ticket](opened-768.jpg) | | |
| 844 × 390 | | [Cover](cover-844.jpg) | | [Ticket](opened-844.jpg) | [Optional play](optional-844.jpg) | |
| 1440 × 900 | [Sleeve](arrival-1440.jpg) | [Cover](cover-1440.jpg) | [Spin](spin-1440.jpg) | [Ticket](opened-1440.jpg) | | [Star](finale-1440.jpg) |
| 1920 × 963 | | [Cover](cover-1920.jpg) | [Spin](spin-1920.jpg) | [Ticket](opened-1920.jpg) | | |

## Review

Independent review found the title, artwork, skip and replay controls readable, including at 320 px. The reviewer recommended checking taps during arrival. A live tap reproduced a jump in the sleeve, label and title. The opening now takes their current positions along with the disc. A repeat check at 320, 844 and 1440 px showed matching positions immediately before and after the tap. A regression test checks for a shift of less than one CSS pixel at 140 ms.

The landscape cover now keeps the sleeve inside the viewport during arrival. Programme text stays fully opaque as the lines draw. With reduced motion, the invitation opens immediately and offers **Play opening** for guests who want to see the spin. A deep link to the ticket offers replay too.

Impeccable ran with hooks disabled. The [source scan](scan-source.json) was clear. The [390 px cover](scan-cover-390.json), [1440 px cover](scan-cover-1440.json), [390 px ticket](scan-opened-390.json) and [1440 px ticket](scan-opened-1440.json) retain the original visual exceptions for the occasion line, printed type, year sticker, record lighting and portrait edge. The ticket partly obscures a decorative label. The full date remains visible on the ticket.

## Checks

The [focused Playwright suite](../../../../tests/midnight-groove.spec.ts) passed 67 checks across Chrome, Firefox and WebKit. The Chrome-specific touch injection passed in Chrome and was skipped in the other two engines. Tests covered motion on arrival, a tap during the first second, movement and burst opacity across a resize, replay, history, scrolling, keyboard access, reduced motion, script-free links and accessibility. The cover fit all seven screen sizes.

Type checking reported zero errors and warnings in 193 files. Astro built 42 pages. Scoped Oxlint reported no diagnostics in 11 files. The [earlier wider-suite findings](../compatibility.md) remain separate. The project is local. Physical WhatsApp webviews, final artwork and language approval and host sign-off remain open.
