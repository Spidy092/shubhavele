# Private preflight for public policy pages

Google login is first; Cashfree merchant registration is deferred. This is an offline build dependency, not terms, legal advice, a hosted site, a provider approval or a launch. Baseline `66690ebb050dd7a812a0b4b3dc53163c1a29e5c7`. It does not replace the Astro homepage, add public routes or touch Google, Cashfree, DNS, Cloudflare, existing sign-in, customer data or prices.

## Handoff to the owner and integrator

1. Review the private legal draft separately. It is never read automatically. Copy **only approved public text** into a private working copy of [public-policy-fields.unset.json](public-policy-fields.unset.json); no code can determine whether a policy is legally sufficient. Do not commit private notes or receipt files. The supplied empty field template deliberately cannot render. Automated tests use fictional fixtures and are not business inputs.
2. Check locally: `node tools/rehearsal/public-policy-preflight.mjs check google /absolute/path/to/manifest.json`. It exits 2 with missing field names, or returns the candidate SHA-256 for review. No page is published or written. Local reconnaissance of the status only; do not infer live domain possession, reachability or supplier approval.
3. Obtain a trusted owner decision for that exact profile and digest. Record separately: `{"profile":"google","decision":"owner-approved","approvedOn":"YYYY-MM-DD","reference":"actual accountable approval reference","sha256":"the exact approved digest"}`. **Never create the decision on the owner's behalf.** A checksum detects changes; it is not a signature or a substitute for checking the approver and reference. Changing published text, effective date, absolute origin or commercial price invalidates the associated approval.
4. Render locally for delivery review: `node tools/rehearsal/public-policy-preflight.mjs render google /absolute/path/to/manifest.json /absolute/path/to/receipt.json`. This writes only into a new private temp directory and never into the app, `public`, `dist`, a staging site or a live site. An invalid receipt emits no pages. Use `cashfree` later, with its **separate** owner approval.
5. Only after separate authorization may the integrator place the fragment into the real homepage, integrate the approved static text with the existing site, confirm the exact live URLs while signed out, and configure a provider. Keep the established homepage and its designs, accessibility and links; the standalone HTML is for policy review, not a replacement landing page.

## Field contract

- Both profiles: schema 1, environment `production-candidate`, final HTTPS origin with no path/port (not a test hostname), consent privacy URL exactly `<origin>/privacy/`, display brand, actual operator, public support and grievance email, calendar effective date, actual app description, actual Google data use. Private concerns/other undeclared fields never print. Public privacy paragraphs describe collection, purposes, sharing, retention and deletion. Contact/grievance and effective-date requirements are Shubhavele release checks, not an assertion that Google mandates each field. Legal review, data inventory and a real operator's approval remain essential.
- Google bundle: homepage fragment with public description, data use and exact privacy link; privacy and contact pages. No prices, purchases, refunds or checkout claims. Does not enable login. Verify domain ownership, exact declared scopes and redirect/origin settings separately. Run brand verification as required; sensitive/restricted-scope review is a separate question.
- Cashfree add-on to the same site's base: actual offered service and purchased hosting term, INR price in **positive integer paise**, owner-approved terms, refunds and cancellations. Adds service/pricing, terms, and refund/cancellation pages. No default amounts or terms, no third-party SDK, account registration, payment or activation. Physical shipping obligations, tax, legal document contents and KYC cannot be derived from this tool. The simple price input covers only one approved offer; a multi-offer catalogue needs an extension.
- Owner-approved data is plain text; links are fixed and same-origin except the named support contacts. The private tool does not interpret input as HTML or execute it. No page links to a draft privacy policy. There is no implied hosting duration or prescribed refund entitlement. If a required fact or law is unresolved, keep it as null and do not render.

## Research checked 2026-12-23

- [Google: app homepage](https://support.google.com/cloud/answer/13807376?hl=en): real brand and functionality, clear reasons for Google data, accessible without login, own verified domain, privacy URL matching the consent screen. This tool can check rendered links and words; it cannot verify actual ownership, accurate disclosures or public availability.
- [Google: authentication policy compliance](https://developers.google.com/identity/verification/authentication-policy-compliance): verified domains and secure OAuth origins/redirects. Site content readiness is not verified OAuth configuration or brand approval.
- [Cashfree: Whitelist Your Website or App](https://www.cashfree.com/docs/payments/online/go-live/whitelist): requirements include contact, terms, refunds/cancellation, available services and INR prices, secure URLs and no sandbox/test host for the live request. No Cashfree whitelisting/registration is performed by this tool. Privacy is included as part of Shubhavele’s own Google-first base; it is not represented as a separate listed Cashfree whitelist bullet.

## Tests and rollback

```sh
node --test tests/public-policy-preflight.test.mjs
node --test tests/public-policy-preflight.browser.mjs
```

The browser test uses project Playwright (optionally `SHUBHAVELE_CHROMIUM_PATH`), routes every request to synthetic local pages and refuses all other requests. It verifies real links with JavaScript disabled at 320, 360, 390, 768, 1440 px, not a hosted URL or physical phone. The CLI tests check no output before approval, no fake fallback data, changed-content rejection, price separation, escaped text, and private-only files. Roll back by removing these isolated scripts and synthetic output. There is no remote state to migrate or undo.
