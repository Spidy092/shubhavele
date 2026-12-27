# Wave 3 account boundaries | 25 December 2026

For Main Controller, SYS-B and ch-sw-dot J/K. No release or policy change. Reference issue [#111](https://github.com/Spidy092/shubhavele/issues/111). Started at e6499df6f62ae5c09dd732fcaac64ed6b7645a5d. Refreshed main after #176 and #177 to fce16766601d9a1fd781a1945da85f953811ef12. Tests-only source da45630543a47476ea40cf2e6d88fd3cd2183ec5. All identities, storage, provider replies and authenticator material were disposable. No real Google callback, hosted sign-in, grant, entitlement or acceptance claim.

## Policy and review disposition

- D08 requires provider qualification. D12, D16, REQ-025/026/091 separate direct registration from workspace permissions. D16-A and REQ-127 require a verified purchase and team-issued one-use 24-hour activation link. Reissue invalidates the prior link. Activated accounts do not expire with the link.
- [December 23 dependencies](../../../phase0/evidence/2026-12-23-pending-feature-dependencies.md) describe Google-first intent. [The policy draft](../../../phase0/policies/google-first-owner-review.md) expressly withholds approval. #23 describes owner-only testing. Neither the December 25 record nor the decision log expands the audience. The #104 capability observation proves no callback. Keep A3-DEF-022 open.
- #141 e62ff81ad3f2c203e93a3b5eaf9f51422b388134 is a separate security candidate. Applied the four changed auth and test files to each main baseline and verified the resulting files match #141 exactly. No provider values changed. Review consequences for existing Google-only customers and confirm their mailbox recovery path before any rollout. Keep the proposed pilot inactive without explicit valid configuration. Main still advertises Google with keys alone. This test PR does not change that.
- Recommend retiring #23 d08ceaf362a9d5cc478cc5ab4ecb77287a980516 only after accepting #141. The replacement preserves native assurance and adds independent logout coverage. Do not import historical status edits.
- Recommend closing #90 8ef54b30bf5f5dbedf51d252770b990e6eb72c11 as superseded by #140, merged at 2fe6dbf544503689a2e601fa23a17e2eb8dbc3c3. AccountEntry.astro explicitly passes undefined brandUrl. The protected build keeps the #83 artifact safeguards. No duplicate fix.
- Recommend closing #21 8af0534aa0c67908b0d0aa7b5c4bf4ce1de4eff1 as superseded by 143dc0155d51103ddef8369839f3e27948954afa. The generator and tests are byte-identical. Preserve newer evaluation exclusions and approval instructions. Never apply the historical manifest.

## Local behavior matrix

| Journey | Observed boundary |
|---|---|
| Signup and verification | Password sign-in denied until verified. A malformed link and a correctly signed expired fixture redirect to same-origin help. No session from the expired link. A fresh outbox record permits verification of the original identity. |
| Login and recovery | Secure host-only HttpOnly cookie. Rotated credentials, interrupted reset, consumed token, expired reset and mailbox recovery tested. New coverage checks three sessions, isolated expiry, reset invalidation, one user and the same invitation owner in D1. This asserts ownership continuity, not a visual dashboard recovery. |
| Switching and revocation | An actual second account cannot read the first account's private drafts. A held printable capability for A cannot reveal private content after B takes over. Logout invalidates that session. Separate owner password session survives logout from Google in #141. |
| Google | Main accepts credentials as configuration. Candidate requires approved apex production, pilot flag, exact subject and lowercase email. Unlinked signup, other user, changed subject/claims, revoked linking session, concurrent different subjects and removed or unverified owner are denied or limited to one subject. No stored provider tokens or inherited admin proof. Local signed fixture only. |
| Studio | Actual local activation, expired/revoked links and membership withdrawal leave personal invitations intact. Verify project/operation scope separately. K owns provisioning and assignment. |
| Super Admin | Application dispatch reaches auth, pricing and admin handlers. In native mode the dashboard requires fresh session-bound TOTP assurance and OPERATOR_ACCESS authorization for dashboard.read. The native dashboard is read-only. Pricing uses separate pricing.read/edit checks. Operator enrollment, negative states, challenge epochs, deactivation and stale proof denial tested. No implication of hosted settings or Studio management authority. |
| Printable | Ordinary builds omit private entry/art. Explicit owner link requires verified account, pinned bounded capability and fresh recheck. Tested capability outage/retry, switching, denial after revocation, failed writes past expiry, editor restore and no public checkout/export. D18/REQ-077 rights and release gates remain. |

## Integration contracts

SYS-B should keep the existing guest-workspace sessionState and accountId projection and guest-session notification. Clear stale private UI immediately on identity uncertainty, discard previous requests after account changes and revalidate server-side. A capability flag alone cannot grant access. The customer regression at tests/application.test.mjs:253 omits invitationCreateIntentVersion. The current /api/templates response includes version 1 and public/app/studio.js consumes it. Update the exact expected keys and assert version 1, retaining the sensitive-field exclusion. No dashboard or shared test edit here.

J should reconcile tests/business-settings.workerd.test.mjs:91 against the existing three additional Studio trial settings for seat, project and photo limits. It expects 18 rows and gets 21. Assert the exact keys and disabled/unset semantics. Do not derive a trial grant from login, dashboard.read or pricing access. Independent pricing read-only/denial and trial-key tests passed. Other settings assertions after the stale length check remain unverified. K should preserve separate team activation and current membership checks.

## Test evidence and limitations

Node 24.24.0, locked dependencies and Chromium. Separate main and #141 worktrees passed Phase 0, build and Astro check on both baselines. Each main customer run passed 113/114 and each candidate passed 120/121. The only failure was the shared catalogue contract above. The additional settings/pricing suite passed 9/10 on both initial worktrees. All four independent printable suites passed 14/14 plus 2/2 in an isolated main normal-entry repeat. No recurrence of the older short-lease failures. Retained the merged 45-second restore lease and 20-second write setup. No timeout, grant or denial relaxation.

Initial main admin and account suite passed 9/9. Initial candidate passed 8/9 with an enrollment 401, then passed the isolated retry. Both passed native boundary tests 9/9 on e6499df. After refreshing main, the pricing enrollment test also got 401 on main (8/9), while candidate passed 9/9. Both failures used immediately previous OTP steps. Timing is a plausible cause, not proven. The shared fixture now uses a current code and waits for a distinct real clock step before login. It neither retries verification nor changes verifier tolerance. Entry and dashboard accessibility exercised 320, 360, 390, 768 and 1440 widths. MFA presentation used fictional replies. Native verification used Better Auth and disposable D1.

An exploratory run mistakenly paired the pilot tests with main's missing pilot module. Correctly paired pilot and lifecycle coverage passed 15/15. Two early browser checks before built assets were ready failed on the logo and app URL. A concurrent rebuild also invalidated a logo check. Stable-build login and admin reruns passed. The revised four-file auth and MFA suite on refreshed main with #141 passed 24/24. Keep test and build output isolated.

Final tests-only branch at da45630 passed Phase 0, build, Astro check (zero errors or warnings) and the stable four-file lifecycle and MFA suite 17/17. The broader customer suite passed 114/115 with the same catalogue mismatch. No skipped cases in these test counts.

## Reproduction

Run the following from a clean checkout with the pinned dependencies, Node runtime and local Chromium. Set PLAYWRIGHT_CHROMIUM_EXECUTABLE to the installed browser. Review the two external test failures above before declaring a complete pass.

```sh
export STUDIO_CHROMIUM_PATH="$PLAYWRIGHT_CHROMIUM_EXECUTABLE"
export SHUBHAVELE_TEST_CHROMIUM="$PLAYWRIGHT_CHROMIUM_EXECUTABLE"
export SHV_ADMIN_ENTRY_AXE="$PWD/node_modules/axe-core/axe.min.js"
export SHUBHAVELE_HISTORY_AXE="$SHV_ADMIN_ENTRY_AXE"
bash scripts/ph0/run.sh
npm run build
npm run check
npm run test:customer
node --test tests/auth-workerd.integration.mjs tests/admin-entry.browser.test.mjs tests/operator-native-totp.workerd.test.mjs tests/operator-pricing-native-auth.workerd.test.mjs
node --test tests/studio-auth-boundary.workerd.test.mjs tests/super-admin.workerd.test.mjs tests/native-admin-dashboard.integration.test.mjs tests/owner-account-switch.workerd.test.mjs
node --test tests/customer-auth-entry.browser.mjs
node tests/operator-mfa.browser.mjs
node --test --test-concurrency=1 tests/printable*workerd.test.mjs
node --test tests/printable-normal-entry.workerd.test.mjs
node --test tests/operator-pricing-read-scope.workerd.test.mjs tests/business-settings.workerd.test.mjs tests/dev08-trial-settings-keys.test.mjs
```

Request independent authentication review of session invalidation and Google audience, a separate visual and rights review of printable access, and owner-supervised live testing only after authorization. Reverting this branch affects tests and evidence only.
