# Wave 3 · Controller decision sheet

Open [the searchable dashboard](dashboard.html) locally after checkout. It contains every row and works offline. Expand rows for full text. The CSVs are also readable on GitHub.

**Proposed controller update** — Adopt the corrected product scopes after review. Move REQ-081 to explicit deferral, keep REQ-080 optional with financial activation locked, and review DEV-09 for integrated testing. Leave acceptance untouched. Resolve the two reproducible test failures before treating the combined tree as green. No production access or activation was attempted.

## Snapshot and interpretation

Verified main `fce16766601d9a1fd781a1945da85f953811ef12` on 25 December 2026. This includes #176 and #177 after the controller baseline. [Wave 2 #125](https://github.com/Spidy092/shubhavele/pull/125) remained open at `7a330065f37eef00279374ec12d8a00c45a3dda0`. Its queue used fbad1ae and its dispatch supplement used 80eb1b7. The original files and dependency history are unchanged. The [merge index](integration.json) maps all 35 first-parent merges since fbad1ae to exact changed files, commits and relevant requirements. A mapped merge can be test-only, documentary or adjacent. No full implementation claim follows.

- [Requirement proposals](requirement-proposals.csv) preserve 55 blocked, 60 awaiting review, 11 awaiting integration, 23 in progress, 20 ready and 2 explicitly deferred. All 171 remain acceptance open, 153 locally partial and 18 pending. The source and implementation columns preserve the previous observation. Read them with the merged delta and current gap. Carry-forward rows have no new end-to-end verification. Named owners are routing recommendations subject to issue reservations.
- Recommended next steps group into 53 awaiting integration, 37 in progress, 21 partial with gates retained, 20 ready for local work, 14 testing, 12 external or policy gates, 12 offline only and 2 deferred. The two recommended deferrals are 081 and 126. The two recorded deferrals are 122 and 125. D15 supports portfolio integration for 122, while 125 storefront checkout remains undecided. No automatic register import.
- [Owner proposals](decision-proposals.csv) retain dated issue records, original comment text and URLs alongside proposed interpretations. These are recorder accounts of owner instructions, not independent legal or commercial receipts. Existing D01–D23 and D16-A continue except where a narrower later instruction applies. D18 covers recreated project artwork by owner assertion. Agent 3 retains the 37 approval records. Separate tracks, likeness, third-party rights, fluent review and host approvals remain individual gates.
- [Second Dot review](https://github.com/Spidy092/shubhavele/issues/111#issuecomment-8064157465) matches the same 60 IDs. Preserve 30 integration, 14 in progress, two offline-ready and REQ-126 deferred in substance. Of 13 then blocked, retain DEV-28, LIVE-01, LIVE-07 and LIVE-12 as qualification or policy gates. Move 073, 074, 076, 079, 080, 082, 123 and 124 to scoped offline work and defer 081. The [correction for 080](https://github.com/Spidy092/shubhavele/issues/111#issuecomment-8064462715) supersedes the immediately preceding exclusion. Keep optional admission distinct from free RSVP and hosting. The owner settled moderation for 076. Refund authority and paid-site consequences for 048 still need specific terms.
- Keep real biometrics off. No automatic reminders, live collection, ad tracking, external AI calls, paid trials, automatic overage, financial transactions or new domain provisioning. Explicit consent, service retention, denial after revocation, backup deletion and current authority checks precede activation. D23 measurement does not approve an SLA.

## Controller sequence

The 108 P0s have three dependency roots, 025 personal identity, 001 catalogue and 004 manifests. See the dashboard for one longest chain by dependency count. Parallel fixture work is possible without accepting upstream requirements. Sort by sequence before integrating. Every recommendation preserves the original predecessor edges.

1. **First Dot, 11 registered integration items** — G owns 092. #165 is a non-granting local association, requiring verified existing-customer consent at the actual application boundary. H owns DEV-09. #115/#138/#162 and #173 → #175 → #177 together support the gated booking journey. Preserve staff limits, external references and fresh approval after loss of membership. No general project grant follows. K owns 127, 093 and 109. Require 094 role separation and current authorization for queued jobs and exports. K's [local recovery update](https://github.com/Spidy092/shubhavele/issues/111#issuecomment-8065812305) is reported evidence only.
2. **First Dot continued** — J owns DEV-08 and DEV-25. Preserve #159's three configurable keys, #160/#172's engineering-only projection and #164/#174's estimated days. Bind verified usage and team approval separately. I owns 103 and 112. #176 is presentation only. Exact-revision approval must cover logo changes. L owns 108 and 119 plus [the active support reservation](https://github.com/Spidy092/shubhavele/issues/111#issuecomment-8065513406). #163 is a runbook and #150 a local receipt. Do not assign 061 to a second implementer. Preserve paid hosting through lapse and require reviewed, auditable transfer.
3. **Second Dot and Customer** — Keep #121 → #139 → #147 and #123 → #134 in parent order. #139 and #147 were held in the SYS handoff. Reconcile shared application dispatch with L before integrating. Review #119 and #132 separately. Retarget #135 from merged #117 without losing #159. Use the existing #122/#133 inventories. Do not duplicate the capability crosswalk. #152 and #171 address public surfaces only.
4. **Studio and Super Admin** — Preserve #120 → #131 → #143 and #124 → #136 → siblings #146/#153. Keep #158 held. Check authority and exact revision after #177. Resolve pricing and settings independently of entitlement writes. Primary 2 owns #141 versus #23 and printable follow-up after #140. Do not reapply #90 by number alone. Primary 3 retains #109 versus #103, RSVP, privacy and QA. Keep branded Studio dashboard and invitation domains distinct from D06 customer domains.
5. **Controller only** — [Candidate snapshot](candidate-chains.csv) records 33 open PRs before submission. Same-path flags are coordination warnings, not merge-conflict predictions. A clean diff does not establish runtime compatibility. Recheck exact heads, reservations, feature flags and integration tests before each serial decision. Respect L’s [stale form reservation](https://github.com/Spidy092/shubhavele/issues/111#issuecomment-8065856964) and K’s evidence-only #178. No PR was merged or retargeted here.

## Scenario execution

[Ordered tests](scenario-order.csv) join scenario and execution rows by ID, including 65 AT and 64 LP exercises. Keep 8 recorded local passes and 121 Not run. Eight exact registered results are historical build receipts, not current full passes. Of the unrun rows, 79 have related partial evidence, 18 only analogues and 24 no mapped exercise in the reviewed evidence. “Missing” describes evidence coverage, not a missing register ID. Direct historical fixture subsets come from the 22 December commit audit. Historical component tests are leads, not fresh test results. Agent 3's scenario audit supplies required modes. A gate-level mapping does not prove every linked ticket.

Run rows in ascending order within each stage. For each, provision the prerequisite, perform the complete exercise and compare every expected outcome. On a mismatch, preserve the failed build and stop the dependent flow. Record exact SHA, fictional fixture, actor and denial control, device/browser, observed result, sanitized artifact and independent reviewer before proposing a result. Rehearse stages 1–6 locally. Hold physical LP runs and conditional provider steps until their prerequisites are met. Keep D21 synthetic. A production observation must be separately authorized and dated.

1. Identity, tenant denial and roles.
2. Versioned editing, drafts, revocation and preview.
3. Studio proof and designated review.
4. Simulated checkout, replay and entitlement.
5. Authorized publication, continuity and recovery.
6. Accessible devices, scripts, motion and performance.
7. LP intake through event closure, with physical and privacy gates.
8. Conditional domains, storefront and commerce with explicit authorization.

AT-A01 keeps the legacy disabled baseline alongside separate D07 opt-in tests. AT-B06 remains Not run despite the native direct-owner fence. Rollback and suspension were not covered. AT-G18 cannot be promoted from a static branding fixture.

## Verification receipt

Temporary source archives, locked dependencies, Node 24 and system Chromium. No provider operations. Counts below describe separate runs and should not be summed as unique scenarios.

| Tree | Check | Observed |
|---|---|---|
| e6499df | Phase 0, default Astro build and type check | 12 Python and 119 Node passed, 43 pages built, 0 type errors |
| e6499df | Changed Node tests and Studio browser CJS plus three named AT suites | 130 passed, 2 failed, 0 skipped. Settings count and printable export connection reset |
| e6499df | Playwright branding and public showcase | 23 passed |
| fce1676 | Phase 0, default build and type check | 12 Python and 119 Node passed, 43 pages built, 784 files checked, 0 errors, 0 warnings, 163 hints |
| fce1676 | Printable normal entry isolated retry | 2 passed. Earlier connection reset not explained |
| fce1676 | Trial keys and business settings | 3 passed, 1 failed. tests/business-settings.workerd.test.mjs line 91 expects 18, actual 21. Verify all three new null trial keys and remaining ledger assertions before updating expectations |
| fce1676 | Booking manager office and finished branding | 7 passed, 1 failed. Office passed. Branding's six pure tests passed, static Read summary focus, outline and minimum geometry assertion failed again in isolation. Failing subcondition not isolated |

[Failure handoff](https://github.com/Spidy092/shubhavele/issues/111#issuecomment-8065821853). No full cross-browser, hosted, commercial, hardware or production validation. Default build is not an apex release receipt. Preserve the difference between these builds and the older #111 Actions reports.

Reproduction from installed checkouts, running each check separately. Use e6499df for the changed-file and Playwright groups. Use fce1676 for the final three Node commands.

```bash
export PLAYWRIGHT_CHROMIUM_EXECUTABLE=/usr/bin/chromium STUDIO_CHROMIUM_PATH=/usr/bin/chromium SHUBHAVELE_TEST_CHROMIUM=/usr/bin/chromium
bash scripts/ph0/run.sh
npm run build
npm run check
git diff --name-only fbad1ae e6499df | grep -E '(test.mjs|browser.cjs)$' > /tmp/wave3-list
node --test --test-concurrency=2 $(cat /tmp/wave3-list) tests/at-*.test.mjs
npm test -- tests/branding.spec.ts tests/public-showcase-motion.spec.ts
node --test tests/printable-normal-entry.workerd.test.mjs
node --test tests/{business-settings.workerd,dev08-trial-settings-keys}.test.mjs
node --test tests/finished-invitation-brand-presentation.test.mjs studio-source/service/tests/booking-manager-office.browser.cjs
```
