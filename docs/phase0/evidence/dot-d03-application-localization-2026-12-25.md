# D03 application localization foundation — SYS-A, 25 December 2026

**Status: implemented and verified in isolated synthetic/native fixtures; actual application integration and language/design acceptance remain open.** This is supplementary engineering evidence, not a change to the acceptance, requirement, release or work registers.

## Baseline and ownership

GitHub main inspected at `fbad1ae8f9d39c810159d0aec9f75a4334860bf4`. The implementation uses exact D03 dependency #117 head `0381c8fe7ce1753a5ab9042cf2a9461627a906fa`; the four prior code/test files are materialized from that head in the fixture. Their main preimages/dependencies were checked unchanged from the original #117 base to inspected main. This work stacks on #117 while it is open; it does not duplicate or edit its branch. Coordination: issue #111, reservations comments 8060525841 and 8060701309. No shared entrypoint, auth, hosting, pricing, provider configuration, production or policy change.

D03 mandates English, Kannada and Hindi plus explicitly configured additional languages; REQ-075 requires reliable selection and honest fallback for missing/unreviewed copy; REQ-009 requires Unicode and canonical function date/time independent of display locale. Only existing reviewed registry resources may be displayed as translations. Existing four chrome messages do not constitute complete route coverage.

## Implemented contracts

- `workers/shared/application-localization.mjs`: project mandatory/additional language config from canonical settings or the existing settings result; malformed/missing/duplicate settings recover safely and explicitly to the mandatory list. Explicit choice is constrained to configured locales. A device-only versioned record stores only the locale; denied storage reports session-only behavior; removed choices fall back without silently rewriting preferences. No account-level policy is inferred.
- `workers/shared/application-message-inventory.mjs`: 50 exact English source entries, with line anchors verified against inspected main. Sources: customer dashboard Astro markup and public static script, Naadu editor script, Studio desk and event-owner scripts, existing auth email copy fragments. Inventory is coverage evidence and English fallback, not reviewed translations or new email behavior. Other surfaces remain to be inventoried by owners.
- `src/lib/application-localization.mjs`: browser session, native language select and explicit owned leaf bindings; per-element actual language/direction, dynamic status rebind, no replacement of inputs, editable content, complex nodes, user-entered names or global document language. No navigation, network request or inferred account preference. Caller owns state/route delivery.
- Fallback distinguishes missing resource, unreviewed existing resource and unknown key; unknown keys are not rendered as placeholder translation. Locale preferences and formatting are separate from machine values. Gregorian date-only and wall-clock formatting avoid timezone shifts; event instant formatting requires a canonical UTC instant and explicit named function timezone. Invalid dates/times fail closed.

## Tests and measured evidence

Isolated source fixture using exact dependency blobs, Node 24.24.0, Miniflare 5.20261210.0, and Chromium 158.0.8127.0. No production data, provider, accounts or external requests were used.

```
XDG_CONFIG_HOME="$PWD/.config" node --test tests/application-localization.test.mjs tests/locales-and-retention.test.mjs tests/business-settings.workerd.test.mjs
# final 12/12 pass, no skips/failures (11.309 s); prior dependency baseline 6/6
PLAYWRIGHT_CHROMIUM_EXECUTABLE=/tmp/chromium APP_LOCALIZATION_CAPTURE_DIR=/tmp/shubhavele-agent5-wave2-captures node --test tests/application-localization.browser.mjs
# final 2/2 pass, 14.705 s
```

The first browser attempt lacked a fixture-local Playwright dependency; supplying the pinned installed test dependency resolved that setup error, not an application change. New source/test files also passed Node syntax checks. Full project build is not claimed: shared integration is unavailable in this isolated fixture and previous full-check work reported an existing AccountEntry.astro TypeScript blocker.

Native tests cover real local settings read/update/projection, mandatory languages, malformed/duplicate settings, invalid choice, persistence/denial/removal, non-locale setting preservation, precise fallback/metadata, date/time validity. Browser tests use actual module code in a **synthetic** Customer → Studio journey on a local fixture: keyboard selection/focus, selected locale through reload/navigation, unchanged mixed-script name input and canonical function values, explicit English fallback language when selected Kannada/Hindi resources are unavailable, dynamic status rebinding, non-owned nodes unchanged, no horizontal overflow, minimum 44px select, unavailable storage memory-only then default on reload. All 320/360/390/768/1440px widths and 320px at 200% root text tested.

Browser CDP observed installed fallback fonts (not shipped/approved product fonts): mixed name Noto Sans Kannada 10 glyphs / Noto Sans 35 / Noto Sans Devanagari 8; Kannada date 5 Kannada + 9 Sans, instant 13 Kannada + 19 Sans; Hindi date 5 Devanagari + 8 Sans, instant 10 Devanagari + 17 Sans. No assertion of fluent proofreading, approved font licensing, or design acceptance.

Synthetic test captures:
- [customer-kn-1440.png](dot-d03-locale-captures-20261225/customer-kn-1440.png)
- [customer-kn-320.png](dot-d03-locale-captures-20261225/customer-kn-320.png)
- [customer-kn-360.png](dot-d03-locale-captures-20261225/customer-kn-360.png)
- [customer-kn-390.png](dot-d03-locale-captures-20261225/customer-kn-390.png)
- [customer-kn-768.png](dot-d03-locale-captures-20261225/customer-kn-768.png)
- [studio-hi-1440.png](dot-d03-locale-captures-20261225/studio-hi-1440.png)
- [studio-hi-320-text200.png](dot-d03-locale-captures-20261225/studio-hi-320-text200.png)
- [studio-hi-320.png](dot-d03-locale-captures-20261225/studio-hi-320.png)
- [studio-hi-360.png](dot-d03-locale-captures-20261225/studio-hi-360.png)
- [studio-hi-390.png](dot-d03-locale-captures-20261225/studio-hi-390.png)
- [studio-hi-768.png](dot-d03-locale-captures-20261225/studio-hi-768.png)

## Required actual route integration and acceptance gates

- Customer dashboard uses the existing static `/app/studio.js` entry (`src/pages/app/index.astro:26–28`), not an Astro-bundled import. Owner/controller must choose an existing supported delivery mechanism (bundled companion or verified static artifact) and bind only owned label/status leaves with stable keys.
- Naadu's Astro bundle can import the adapter. Save-Date's current self-contained CSP script needs owner-approved bundling; no dynamic script or CSP relaxation is implied.
- Studio event owner's classic `/desk/events/app.js` is emitted from `ownerClient.toString()` (`studio-source/service/event-owner-page.mjs:51,62–67`); Studio desk similarly serves a classic script (`desk.mjs:440`). Owners/controller must use an authorized existing delivery path, not assume public access to source modules.
- Existing settings read is operator-scoped. Ordinary Customer/Studio must not receive privileged settings records or call operator settings. Controller must provide a verified non-sensitive locale projection via an approved interface; until available, mandatory launch locale fallback is explicit.
- API handoff: project settings, initialize device session, mount native select + explicit leaf bindings, call refresh with new owned status bindings, format machine values without mutating them. Future keys from SYS-B saved-draft list/retry/version states, SYS-C Save-Date field validation/reopen states and SYS-E event revision/create/readback states were received as proposed source English only; they require exact merged anchors and resource review before adding inventory translations.
- Outstanding: actual built Customer/Studio route adoption, complete source-key inventory, reviewed/final Kannada/Hindi and configured additional resource packs, speech/fluent proofing, approved fonts and actual responsive route captures, integrated build/acceptance. No approval inferred. If integration is not authorized, removing these new unused modules/tests/evidence leaves entrypoints unchanged; prior #117 remains independent.

## Wave 5 current UI provenance refresh (25 December 2026)

Existing #135 branch follow-up only, reservation #111 8067455813. Original parent candidate `718e820c1242fc6f3568545d52444c26b6541b92`, exact current public source inventory baseline `10d50d593dd35134fd64229730fd9ce922141d88`. All 47 existing non-email UI English strings were checked against fetched current specified source files and their intended context: 31 same line, 16 shifted. No new copy or fluent approval, no route/renderer/account/provider/settings logic. Historical email template fragments retain original source and line (no new audit of those modules). Source refs on individual rows now explicitly distinguish current UI evidence from historical template fragments; no runtime consumer or translation behavior changed.

Shifted anchors (original → current):
- `customer.draft.create`: 209 → 210
- `customer.draft.template`: 208 → 209
- `customer.draft.title`: 252 → 253
- `customer.draft.message`: 254 → 255
- `customer.draft.date`: 256 → 257
- `customer.draft.time`: 256 → 257
- `customer.draft.venue`: 259 → 260
- `customer.draft.address`: 260 → 261
- `customer.draft.save`: 272 → 273
- `customer.draft.retry`: 222 → 223
- `customer.preview.open`: 110 → 111
- `customer.draft.discard`: 110 → 111
- `customer.save_date.retry_list`: 199 → 200
- `studio.booking.search`: 791 → 803
- `studio.booking.loading`: 927 → 996
- `studio.booking.status`: 790 → 802

Node24.24.0 exact pure source fixture: existing five tests plus new inventory provenance test (native settings suite excluded, owned separately), source-dependent modules materialized in memory with current shared locale registry (unchanged blob 8987493579f1f58ec66c57485f5c7d1443f5aba2). New-test baseline 5/6, causal missing row sourceRef; candidate 6/6, zero skips/failures. No new browser, protected/native operator, route mount, deployment, actual app preference or translation approval claim. The prior native settings results are historical, not reasserted on current main; J owns the existing 18→21 settings test reconciliation. The 34 guestbook draft resource keys (#184) remain distinct, locale-only independent fallback reviewed separately without importing them or approving translations. Current app integration remains a separate approved non-sensitive locale projection and explicit owned leaf binding via existing delivery mechanism. Test records the immutable source revision rather than failing future unrelated line movements.
