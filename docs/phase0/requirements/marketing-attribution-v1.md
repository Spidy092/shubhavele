# Marketing attribution and cookie controls — added requirements, 23 December 2026

Owner explicitly requested tracking where potential customers arrive from (Instagram, Facebook, Google ads) and broad product interactions to improve UX/conversion. This is an additional approved functional *goal*, not approval for undisclosed collection, real provider egress, tracking of invitation guests, or a particular privacy policy. Preserve the original 171 IDs and 129 formal scenarios. The following 12 new IDs are additions and are not counted in the original denominator. Existing REQ-065/117/079 and D07/D10/D21 remain linked; the goal does not settle their unresolved authority, privacy or retention details.

## Scope and acceptance

| ID | Requirement | Acceptance / fail-closed boundary |
|---|---|---|
| MKT-01 | Necessary, analytics and marketing categories | Only necessary session/security/consent preference storage by default; reject optional, accept and manage have equally accessible actions. Analytics and marketing separate, explicit choice, no optional egress before consent. |
| MKT-02 | Consent lifecycle and cookie policy | Persist versioned choices, show settings again via footer, withdrawal stops optional collection and purges applicable local attribution, stale policy prompts again. Inventory actual cookies/purpose/provider/retention before live. |
| MKT-03 | Campaign attribution | Parse bounded approved campaign identifiers (UTM source/medium/campaign/content/term by allowlisted taxonomy). Distinguish Instagram/Facebook/Google, organic/referral/direct/unknown, and do not fabricate attribution. Record first and last eligible touch only according to reviewed policy; unknown/unconsented -> unattributed. |
| MKT-04 | Privacy-safe interaction analytics | Public catalogue and customer marketing/editor actions use explicit enumerable events such as template viewed, editor opened, preview started, save completed, signup completion, checkout started; no raw typed text, input values, full URLs/referrers, photos, guest names, tokens, session replay, heatmap screenshots or fingerprinting. |
| MKT-05 | Protected surface exclusion | Never run advertising/analytics collectors on published guest invitations, review/preview tokens or private Studio/proof/live-photo/AI/administration pages or on personal credentials. No leakage through URL or DOM metadata. |
| MKT-06 | Local first-party collector and consent fence | Verify event schema/purpose/consent generation/scope server-side; reject unknown fields and duplicate IDs, suppress withdrawn or stale queued work; only aggregate permitted events. No personal event content or real egress in local tests. |
| MKT-07 | Google Analytics 4 / Google Ads | Basic Consent Mode: no tags loaded or optional pings before permission. Set consent states for analytics_storage, ad_storage, ad_user_data and ad_personalization. Explicit allowlisted events only. Configure actual IDs only after approved policy and provider access; validate network/Tag Assistant. |
| MKT-08 | Meta Facebook / Instagram | Optional Pixel and/or Conversions API can use reviewed destination/property, same event name + ID for correctly paired browser/server events, avoid duplicate conversions, no sensitive information or raw guest/Studio data. No actual pixel, audience or external transmission until owner authorizes credentials, policy and tests. |
| MKT-09 | Verified conversion boundaries | Sign-up event only on actual successful server identity, purchase only upon independently verified captured order, publish separate. Reconcile duplicate payment callbacks and retries; never label button click or failed/pending order as paid. Cashfree remains deferred. |
| MKT-10 | Campaign report | Aggregate direct vs Studio customer acquisition separately; report source/medium/campaign, approved funnel steps, unknown/consent-denied proportion, conversion count and eligible denominators. Do not inflate using guest visits, repeated retries or cross-device guesses. Spend/ROAS only when actual account spend and currency are supplied/approved. |
| MKT-11 | Governance and minimization | Owner-approved legal notice, processors, event dictionary, environment-specific IDs, retention/deletion/withdrawal, access/redaction, cross-border and child-data handling. No session replay or ad targeting on private content. Enable only reviewed provider destinations/fields. |
| MKT-12 | Tests and rollout | Real local browser reject/accept/change/withdraw flow, opt-in timing, keyboard/phone and failure/offline, protected surfaces exclusion, unknown source, duplicated conversions, consent change during dispatch, secret absence. Independent verification before real vendor egress. Keep optional tracking off until actual approval. |

## Primary-source research (23 December 2026)

- [Google manual campaign tagging and traffic dimensions](https://support.google.com/analytics/answer/11242870): UTM/auto-tagging source, medium and campaign are distinct. Do not treat paid attribution as exact for every user.
- [Google Tag Platform consent setup](https://developers.google.com/tag-platform/security/guides/consent?consentmode=basic) and [overview](https://developers.google.com/tag-platform/security/concepts/consent-mode): choose basic mode for our default-off requirement; advanced mode may send cookieless pings. Persist and update purpose-specific user choices.
- [GA4 recommended events](https://support.google.com/analytics/answer/9267735) and [no PII](https://support.google.com/analytics/answer/6366371): use explicit sign_up, begin_checkout and purchase semantics where appropriate; strip personal identifiers from URLs/titles/parameters.
- [Meta Conversions API](https://developers.facebook.com/docs/marketing-api/conversions-api/) and [event parameters](https://developers.facebook.com/docs/marketing-api/conversions-api/parameters/v25.0): event/destination schema and provider data terms must be verified before use. Verify deduplication on the exact version and selected Pixel/CAPI configuration.
- [India DPDP Act](https://www.meity.gov.in/static/uploads/2024/02/Digital-Personal-Data-Protection-Act-2023.pdf) and [2025 Rules](https://www.meity.gov.in/static/uploads/2025/11/53450e6e5dc0bfa85ebd78686cadad39.pdf?v=20261026115834): clear notice, specific purpose, appropriate consent/withdrawal and applicable protections. Obtain India counsel review and check effective dates, other relevant jurisdictions and actual provider terms. This is product engineering guidance, not a legal-compliance attestation.

Frontend must follow repository DESIGN.md and the shubhavele-design skill. Prefer a quiet, accessible cookie preference surface; no coercive choices or overlay covering essential actions. No change to the original artwork or invitation flow.

## Work split and launch gate

- Client consent/preferences + taxonomy and allowlisted interaction UI.
- Scoped first-party event ledger and durable dedup/withdrawal.
- Provider mapping/outbox with test-only injected transport; no credentials/event data sent until merchant authorization.
- Independent QA and aggregate reporting using existing offline REQ-065/117 implementation where possible.

At the time of addition no live marketing analytics, canary or trackers are authorized to run. User will provide business facts/approved policies; actual campaign IDs, GA4 property, Ads conversion ID and Meta dataset/Pixel configuration are separate secret/configuration steps. Do not change the original tracker completion metrics to count these new IDs. Maintain implementation and test evidence separately until the owner confirms release.
