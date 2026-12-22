# Photographer acceptance, not customer-invitation QA

These are observable acceptance criteria, not a claim of completion. Use generated pictures and invented client data. Run in a clean Chromium profile on loopback. Record checks as they pass; mark failures and outstanding cases. Never inject application data or mock storage. Autonomous browser selectors may use semantic controls or IDs obtained from rendered DOM.

1. At phone width, create a wedding project. Import synthetic PNGs in two different ceremonies, with identical filenames but different pixel bytes. Ensure collections remain identifiable.
2. In the local family role suggest one file the couple will reject. In the local couple role choose a different file and two proofs sharing a filename. Approve. Export exact-file CSV; compare IDs/fingerprints/ceremonies to the generated originals, not just the number of rows. Reload; ensure suggestions, final choices and immutable handoff survive.
3. Start a second wedding. It must not contain the first wedding's photos, picks, approvals, card or album edits. Return, and use only approved files in an album, independently change two spreads, export, and verify actual file geometry/content where supported. Local role preview is not remote authentication.
4. Create one personalized static card and an animated invitation; download and inspect the artifacts, names, venue, date and appropriate output format, instead of counting download clicks.
5. Test keyboard controls and at least 320/390px mobile, a desktop viewport, no horizontal scrolling, no unexpected external requests or uncaught application errors. Record whether tests used a physical device (headless Chromium is not a physical phone).
6. Production enrolment, tenant auth, live R2, remote proof links, payment, WhatsApp, lab printing and physical-device checks require distinct evidence. Local tests never count as live deployment sign-off.
