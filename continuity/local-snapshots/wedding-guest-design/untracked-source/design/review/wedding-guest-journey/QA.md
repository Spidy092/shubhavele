# Wedding guest journey verification

Verified 2026-12-01 on the local demo server and the existing public InstaBox URL. The independent visual review checked the scratch card, portrait, RSVP and share image at mobile width. After review, the programme received date headings so guests can tell which day an event falls on before opening it. The portrait was also checked at 320px, 360px, 768px and 1440px.

- [Scratch reveal](scratch-reveal-390.jpg), [family note](family-note-390.jpg), [programme](programme-390.jpg), and [RSVP](rsvp-390.jpg).
- A browser submitted a fictional acceptance, rendered the Three.js petals, and then updated its own reply to decline. The database held one row for the local verification response. The public endpoint rejected a cross-origin request and does not expose stored responses.
- Static calendar output preserves each event's time. All eight Open Graph images returned successfully from the live release. The cards were verified over HTTP rather than inside the WhatsApp application.
- [Open Graph format](https://ogp.me/), verified 2026-12-01.
