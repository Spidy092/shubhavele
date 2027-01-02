# D03 current Studio locale review packet — 2 January 2027

**Review-only evidence. PENDING fluent review for Kannada (kn) and Hindi (hi). No runtime or publication change.**

## Scope and source anchors

Owner decision D03 in `docs/phase0/owner-2026-12-25.md` (blob `33c708061cc040c8a2762e04e585370bcaf7d4a7`) requires launch in English, Kannada and Hindi, configurable additional languages, fluent review, script rendering and host approval of event copy. `AGENTS.md` requires fluent speakers and the host to approve customer-facing language and ritual copy. This packet is only ordinary existing Studio application chrome and feedback; it does not include host, client, legal, commercial, religious or invitation content.

Source snapshot: main `62c689acbbef853437358f2f5d855614ed2c15bf`.

| Current source file | Exact blob |
| --- | --- |
| `studio-source/service/desk.mjs` | `d7628ac713b56cf2f0935054e3a1ddac0260c83a` |
| `studio-source/service/event-owner-page.mjs` | `487969ceaea4673900b94cd6c36bb456d2213d89` |
| `workers/shared/application-message-inventory.mjs` | `ae04f2edd6eb1be3da814659cd42cbb6b927fa8a` |
| `workers/shared/locales.mjs` | `8987493579f1f58ec66c57485f5c7d1443f5aba2` |
| `workers/shared/application-localization.mjs` | `0ed22af2f78bd72cab3bea4f520816fdb9f4f3a6` |
| `src/lib/application-localization.mjs` | `6d598c0c10376f04f1074505f5277bf753532cd1` |

PR #835 (merged `d8b430a80d39a104365391b33527190eab108197`) added the unmounted application localization foundation, not a complete translated app. The existing English-only application inventory contains 50 keys: 32 Customer, 15 Studio and 3 account email fragments. Of the 15 Studio anchors, 14 current English strings match the source verbatim; one historical inventory entry has drifted. The account email fragments and all Customer keys are excluded from this proposed translation pack.

## Current Studio EN source / proposed KN-HI review rows

Every KN/HI cell below is a **machine-assisted draft, PENDING** native fluent review. These 30 proposed entries do not exist in the active registry, are not approved, and must not be mounted or offered as available languages. Source line numbers correspond to the exact snapshot above, not a statement of current deployment.

| Existing key | Current English string | Current line(s) | Kannada draft (PENDING) | Hindi draft (PENDING) |
| --- | --- | --- | --- | --- |
| `studio.booking.search` | Search bookings | desk.mjs:806 | ಬುಕಿಂಗ್‌ಗಳನ್ನು ಹುಡುಕಿ | बुकिंग खोजें |
| `studio.booking.loading` | Loading bookings… | desk.mjs:1018 | ಬುಕಿಂಗ್‌ಗಳನ್ನು ಲೋಡ್ ಮಾಡಲಾಗುತ್ತಿದೆ… | बुकिंग लोड हो रही हैं… |
| `studio.booking.status` | Booking status | desk.mjs:805 | ಬುಕಿಂಗ್ ಸ್ಥಿತಿ | बुकिंग की स्थिति |
| `studio.proof.empty` | No proof photos yet. Import your first photos above. | desk.mjs:152 | ಇನ್ನೂ ಪರಿಶೀಲನಾ ಫೋಟೋಗಳಿಲ್ಲ. ಮೇಲಿನಿಂದ ನಿಮ್ಮ ಮೊದಲ ಫೋಟೋಗಳನ್ನು ಆಮದು ಮಾಡಿ. | अभी समीक्षा के लिए कोई फ़ोटो नहीं है। ऊपर से अपनी पहली फ़ोटो आयात करें। |
| `studio.proof.loading` | Loading proof… | desk.mjs:157 | ಪರಿಶೀಲನಾ ಪ್ರತಿಯನ್ನು ಲೋಡ್ ಮಾಡಲಾಗುತ್ತಿದೆ… | समीक्षा प्रति लोड हो रही है… |
| `studio.workspace.loading` | Loading selected studio… | desk.mjs:418 | ಆಯ್ಕೆ ಮಾಡಿದ ಸ್ಟುಡಿಯೋವನ್ನು ಲೋಡ್ ಮಾಡಲಾಗುತ್ತಿದೆ… | चुना हुआ स्टूडियो लोड हो रहा है… |
| `studio.event.new` | New event | event-owner-page.mjs:55 | ಹೊಸ ಕಾರ್ಯಕ್ರಮ | नया कार्यक्रम |
| `studio.event.manage` | Manage event | event-owner-page.mjs:200 | ಕಾರ್ಯಕ್ರಮ ನಿರ್ವಹಿಸಿ | कार्यक्रम प्रबंधित करें |
| `studio.event.all` | All events | event-owner-page.mjs:58, 270, 362 | ಎಲ್ಲಾ ಕಾರ್ಯಕ್ರಮಗಳು | सभी कार्यक्रम |
| `studio.event.refreshed` | Event records refreshed. | event-owner-page.mjs:229, 248, 455 | ಕಾರ್ಯಕ್ರಮದ ದಾಖಲೆಗಳನ್ನು ನವೀಕರಿಸಲಾಗಿದೆ. | कार्यक्रम के रिकॉर्ड ताज़ा किए गए हैं। |
| `studio.event.gallery_required` | Choose a gallery revision | event-owner-page.mjs:160 | ಗ್ಯಾಲರಿಯ ಆವೃತ್ತಿಯನ್ನು ಆಯ್ಕೆ ಮಾಡಿ | गैलरी का संशोधित संस्करण चुनें |
| `studio.event.list_invalid` | Event list could not be verified. | event-owner-page.mjs:217 | ಕಾರ್ಯಕ್ರಮಗಳ ಪಟ್ಟಿಯನ್ನು ಪರಿಶೀಲಿಸಲು ಸಾಧ್ಯವಾಗಲಿಲ್ಲ. | कार्यक्रमों की सूची की पुष्टि नहीं हो सकी। |
| `studio.event.access_expired` | Event access expired. Refresh to see the retained event record. | event-owner-page.mjs:251 | ಕಾರ್ಯಕ್ರಮಕ್ಕೆ ಪ್ರವೇಶದ ಅವಧಿ ಮುಗಿದಿದೆ. ಉಳಿಸಿಕೊಂಡಿರುವ ಕಾರ್ಯಕ್ರಮದ ದಾಖಲೆಯನ್ನು ನೋಡಲು ರಿಫ್ರೆಶ್ ಮಾಡಿ. | कार्यक्रम तक पहुँच की अवधि समाप्त हो गई है। रखे गए कार्यक्रम का रिकॉर्ड देखने के लिए रीफ़्रेश करें। |
| `studio.event.create_unconfirmed` | Could not confirm event creation. Refresh access and check existing events before retrying. | event-owner-page.mjs:439 | ಕಾರ್ಯಕ್ರಮ ರಚನೆಯಾಗಿರುವುದನ್ನು ಖಚಿತಪಡಿಸಲು ಸಾಧ್ಯವಾಗಲಿಲ್ಲ. ಮತ್ತೊಮ್ಮೆ ಪ್ರಯತ್ನಿಸುವ ಮೊದಲು ಪ್ರವೇಶವನ್ನು ರಿಫ್ರೆಶ್ ಮಾಡಿ ಮತ್ತು ಈಗಿರುವ ಕಾರ್ಯಕ್ರಮಗಳನ್ನು ಪರಿಶೀಲಿಸಿ. | कार्यक्रम बनाए जाने की पुष्टि नहीं हो सकी। फिर से प्रयास करने से पहले पहुँच रीफ़्रेश करें और मौजूदा कार्यक्रमों की जाँच करें। |
| `studio.event.create_readback` | Event created. Refresh access to read it back; do not create another event. | event-owner-page.mjs:437 | ಕಾರ್ಯಕ್ರಮವನ್ನು ರಚಿಸಲಾಗಿದೆ. ಅದನ್ನು ಮತ್ತೆ ಓದಲು ಪ್ರವೇಶವನ್ನು ರಿಫ್ರೆಶ್ ಮಾಡಿ; ಮತ್ತೊಂದು ಕಾರ್ಯಕ್ರಮವನ್ನು ರಚಿಸಬೇಡಿ. | कार्यक्रम बनाया गया है। उसका रिकॉर्ड फिर से देखने के लिए पहुँच रीफ़्रेश करें; दूसरा कार्यक्रम न बनाएँ। |

The historical `studio.event.create_unconfirmed` inventory text ends “before creating another link.” The actual current non-internal-event branch (event-owner-page.mjs:439) ends “before retrying.” The table proposes the current exact English string only; no inventory key or runtime copy is modified here. Do not combine it with the separate internal record-creation message on the same line.

## Existing registry drafts — separate from the 30 proposed entries

`workers/shared/locales.mjs` currently contains four baseline-approved English keys and the eight following existing draft values. These are transcribed verbatim from the pinned registry, **all `approved: false`**. No approval status changes are proposed.

| Existing registry key | English | Existing Kannada draft | Existing Hindi draft | KN/HI status |
| --- | --- | --- | --- | --- |
| `nav.skip` | Skip to main content | ಮುಖ್ಯ ವಿಷಯಕ್ಕೆ ತೆರಳಿ | मुख्य सामग्री पर जाएं | approved: false |
| `auth.sign_in` | Sign in | ಸೈನ್ ಇನ್ | साइन इन करें | approved: false |
| `invite.open` | Open invitation | ಆಮಂತ್ರಣ ತೆರೆಯಿರಿ | निमंत्रण खोलें | approved: false |
| `invite.event_details` | Event details | ಕಾರ್ಯಕ್ರಮದ ವಿವರಗಳು | कार्यक्रम का विवरण | approved: false |

These registry drafts are **not** the proposed Studio pack. The Customer app currently says “Skip to studio” (src/pages/app/index.astro:109, blob `6367bac101cf5fd4abfe631d19f8d84137540bdb`), not the generic registry skip text. The historical Customer inventory key `customer.draft.template` also no longer occurs verbatim: actual heading “Choose a design” at lines 326/330 and field label “Selected design” at line 336. SW owns resolution of those distinct contexts; do not replace the strings or edit Customer files in this review.

## Fluent reviewer handoff

Review actual English anchor meaning against both proposed translations. Proposed glossary points requiring special attention: “proof” means a review copy/photo, not an original or legal proof; “gallery revision” identifies a particular version, not a new upload; “retained record” does not imply unlimited or guaranteed storage; “refresh access” has its existing meaning and never implies bypass. Preserve the difference between confirmed creation and uncertain creation, including checking existing events before retrying and not creating another event after confirmed creation.

Record corrections and approvals separately per key and locale; a single overall assent is not sufficient to mark every translation approved. Any corrected English source or draft translation changes the revision and requires fresh review.

| Review item | Kannada (kn) | Hindi (hi) |
| --- | --- | --- |
| Fluent reviewer identity | PENDING — not assigned in this packet | PENDING — not assigned in this packet |
| Reviewed exact source snapshot / translation artifact version | PENDING | PENDING |
| Per-key decision and corrected text (15 entries) | PENDING | PENDING |
| Font / script, combining marks and Unicode, long labels at mobile/desktop, keyboard and fallback checks | PENDING | PENDING |
| Review result / date / exceptions | PENDING | PENDING |

Host-specific approval must be recorded for event/ritual copy independently of application chrome. This packet does not supply or approve any event/ritual copy, legal text, translations of client data or actual customer content. Do not fabricate reviewer identities, dates, language approval or script evidence.

## Outstanding engineering boundary

- Existing locale settings projection can read configured launch/additional tags; tags are not evidence of fluent translated content. Application foundations use device-only preference and English fallback for unapproved/missing keys. No authorized published locale group, mounted account preference, or full Customer/Studio locale consumer is evidenced here.
- Existing mounted Super Admin Customer-settings presentation and publication groups are planning, suggestions and registration draft; no locale review control or trusted locale publication is established. No new privilege, review UI, settings route or language selector is proposed.
- After fluent review, coordinate exact current source inventory and a versioned, authorized safe-value locale contract across SYS and SW before mounting approved strings only. Verify explicit fallback, script/font and accessible reading order, correct language metadata and actual catalogue/editor/guest/email parity. Any device versus account preference change requires an agreed exact contract; the old device-only fixture is not proof of account persistence.
- Keep existing English fallback for missing/unapproved text; additional language tags do not make unavailable translations available. Do not activate a provider, auto-translate private text, expose private operator settings, or bypass existing permissions or owner approval.
- REQ075 remains Partial / Acceptance open. No hosted, native joined app, full design parity, legal/host copy, translation approval or formal acceptance is inferred from this evidence-only packet.
