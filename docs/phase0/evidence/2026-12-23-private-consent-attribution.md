# Private measurement UI rehearsal (not released)

Source: `Spidy092/shubhavele` review revision `1dfa2a9e08ec861f98e722a04803e04bc60b7a0e`. Changes apply to the real Astro catalogue and customer editor entrypoints only. This is an isolated, opt-in study, not a hosted analytics service or a compliance certification.

## What a customer can control

- No measurement until opt-in. Accept, reject or manage the two purposes separately. A saved rejection is respected. The settings link allows a new choice at any time. Withdrawal clears that purpose’s in-memory data, including on other open same-origin tabs receiving a storage change.
- The only new storage entry is a versioned two-boolean preference, without a visitor ID. No optional cookies, tags, network transport, event export, fingerprint, DOM replay or analytics library. Storage failure turns optional measurement off in that tab; if a browser blocks the withdrawal write, other tabs cannot be promised an update. Retry or clear site data.
- Analytics: counts only named, trusted catalogue and customer-editor actions in this tab’s memory. An action is a request, not a successful preview, save or payment. Nothing is correlated across pages or customers. No capture of typed text, names, selected files, media, free-form DOM/URLs or customer identifiers. Protected links do not opt in just because their URL begins with a public path.
- Marketing attribution: on the allowlisted catalogue landing only and only with this consent, classify allowlisted source/medium/campaign into constants. Instagram/Facebook/Google are recognizable channels; unknown/missing/referrer suppression cannot establish a channel. Unlisted campaigns never retain their string. CPC/PPC describe a billing model, not proof of a search placement. Only a synthetic campaign is named; no real campaign identifier is configured.
- Owner/guest delivery, proof, shared preview, Studio/admin, password resets and payment returns are excluded from measurement. On the local customer editor: counts are tab-local; attribution is never collected. No browser event can certify a purchase.
- No tag runs, even after consent. A real rollout needs an approved notice/version, retention and revocation rules, protected-surface verification, and trustworthy server confirmation for paid orders. This does **not** connect to the separate intake service or the existing offline funnel reporter. Raw landing URLs can necessarily reach the host in navigation requests; this feature does not redact hosting logs or set site-wide referrer policy. Do not claim closed-loop advertising attribution from this test.

## Reproduce

With the repository’s normal development dependencies installed:
1. Ordinary `npm run build`: no consent component or loader is referenced by the two entrypoints.
2. `SHUBHAVELE_LOCAL_CONSENT_STUDY=1 npm run build`: includes the component on the two entrypoints. Runtime additionally requires a loopback hostname. Do not deploy this study.
3. `node --test tests/local-consent.test.mjs`.
4. With Playwright Chromium installed, `node --test tests/local-consent.browser.mjs`; optionally set `PLAYWRIGHT_CHROMIUM_EXECUTABLE` to an existing Chromium binary. The browser harness starts an ephemeral loopback server using the built HTML, stubs the disabled auth-capabilities response and prevents external requests.

Executed: isolated source closure with both real Astro routes, design catalogue data, logic and fonts (not the full deployment tree). Both build modes succeeded (2 pages apiece); default build contained no bootstrap reference. Four unit cases plus one integrated Chromium case passed, zero failed/skipped. Compared anonymous, analytics-only, marketing-only, both, rejection, reload and other-tab revocation; checked 320/360/390/768/1440px, native editor section-add, protected paths, denied storage and zero optional network/cookies. One engine, simulated account/auth capability and no real contact, provider, ad account or conversion. No claim about other browsers/hosts or formal acceptance.

## References (checked 2026-12-23)

- [Google consent mode: basic vs advanced](https://developers.google.com/tag-platform/security/concepts/consent-mode). Basic mode withholds Google tags until consent; advanced mode can send cookieless pings. The local study sends neither. Its Analytics/Marketing controls are not configured as Google consent signals.
- [Google Analytics: URL builders and campaign parameters](https://support.google.com/analytics/answer/10917952?hl=en). Source, medium and campaign are separate input concepts. The local classifier is deliberately more restrictive, does not preserve raw parameter values and is not a Google attribution model.
