# Main Controller report • Agent 1 • 25 December 2026

**Decision requested** — Review the proposed corrections without closing acceptance. Prioritize the identity and publication boundaries in [the P0 queue](priority-engineering-queue.md). All findings refer to origin/main `b98f55c901ab30599a2a3f4b06324dca464b2d53`, checked by GitHub Git refs and fetched into a fresh isolated worktree on `agent1/requirements-reconciliation-20261225`. Original checkout clean at startup. No application, register or Agent 3 evidence edits.

## Recorded observations

- Exact ID join across Backlog-v3, tickets and work.csv gives 171, with 153 Partial and 18 Pending. All 171 have open acceptance. Execution still has 8 Passed and 121 Not run across 129 scenarios. Local reruns do not change this ledger.
- [55 blocked](blocked-55.csv) and [60 awaiting review](review-60.csv) are disjoint. The latter are exactly the former owner waits at the first parent of #98 (4ac1905). Zero current owner waits. [Dependency map](dependency-map.md) lists each remaining ID in the 23 in progress, 20 ready, 11 awaiting integration and 2 explicitly deferred. The 107 design review units, 37 designs and earlier 3/94/74 audit do not change this denominator.
- Each row preserves the exact baseline requirement, ticket acceptance text, direct predecessors, evidence pointer, applicable decisions and current state. Resolve tickets under docs/phase0/tickets/ID.md. PR context identifies related work, including adjacent controls. Source paths are relative to the audited commit. A missing direct import alone cannot rule out indirect wiring. Related tests establish only the named local behavior. Historical branch references and old receipts are leads, never proof at this SHA.

## Recommendations for 115 rows

| Primary disposition | Blocked | Review | Total |
|---|---:|---:|---:|
| Integration required | 20 | 35 | 55 |
| Testing required | 22 | 2 | 24 |
| Implementation incomplete | 2 | 12 | 14 |
| External dependency | 9 | 0 | 9 |
| Specific unresolved decision | 2 | 8 | 10 |
| Ready for engineering | 0 | 2 | 2 |
| Explicitly deferred | 0 | 1 | 1 |
| Existing implementation verified across the whole ticket | 0 | 0 | 0 |
| Production authorization as sole remaining gate | 0 | 0 | 0 |

**44 blocker descriptions remain material and 11 are partly superseded.** All 55 retain work. The 11 comprise REQ-025, 041–043, 051, 091, 118 and DEV-27 for old infrastructure assumptions, REQ-063 for delegated D23 measurements, REQ-085 for #47 and LIVE-03 for the private original sink. Follow AGENT-HANDOFF.md and #104 for local-first verification with no new staging or TEST domains. Preserve historical locks. A physical client test, isolated restore or separately authorized Cashfree sandbox is still distinct from creating an environment. No current provider or production state inferred.

[Controller proposals](proposed-register-corrections.csv) separate the recommended engineering disposition from register vocabulary. Consider Pending → Partial for REQ-069, REQ-070, REQ-071, REQ-072, REQ-085, REQ-105, REQ-124 only. That would give 160 Partial and 11 Pending if adopted, with acceptance unchanged. #47 covers controlled delivery, #99 adds RSVP export, optional D1 handlers cover household functions, site continuity survives a simulated membership lapse and #101 provides branding primitives. None proves the whole user journey. REQ-126 belongs later under D11.

The ten narrower choices concern REQ-041 payer terms and taxes, 048 refund/dispute authority and site effect, 073 managed channel and opt-out, 074 concierge offer, 076 submission moderation, 079 tracking permission, 080 ticket seller and refund rules, 081 target planning segment, 082 AI data permission and 123 credit model. Do not reopen D06 or D07. Nine primary external dependencies are DEV-06, DEV-16, DEV-17, DEV-24, LIVE-02, LIVE-08, LIVE-09, REQ-042, REQ-043. Other integration rows still carry secondary policy, hardware or service gates.

## GitHub reconciliation

Checked [open pulls](https://github.com/Spidy092/shubhavele/pulls?q=is%3Apr+is%3Aopen), recent closed records, changed files and main history on 25 December 2026. Six open at startup, nine at 07:29 UTC. #111 is a coordination issue. None of the following candidate changes is counted as merged.

- #114 · 197ac50eaf · Private proof reservation cleanup
- #113 · 1eabe77c0d · Support replay and atomic audit
- #112 · 7259fa63ae · Offline restore isolation
- #110 · 042a1060d1 · Agent 3 QA reconciliation only
- #109 · 429fba7510 · Corrective candidate overlaps #103, compare both before integration
- #103 · bbdd0d1e95 · Domain resolver, erasure and overage candidate
- #90 · 8ef54b30bf · Printable entry targets another review branch
- #23 · d08ceaf362 · Owner sign-in protection
- #21 · 8af0534aa0 · Founder configuration only

| Verified merge | Main commit | Local evidence and limit |
|---|---|---|
| #95 | 81f7b69 | Settings ledger and hosting clock tests. Final prices and reminder dispatch remain open. |
| #97 | 48ab759 | Locale registry and retention controls. No evidence of complete translations or live deletion. |
| #99 | 3e3cec0 | Domain ledger and RSVP export UI. No TLS provisioning or default route proof. |
| #101 | 6782428 | D1 support, approval, branding and trial boundaries. Retest pending replay changes. |
| #89 | ba249de | Directory keeps the authorized context in a synthetic Studio fixture. |
| #82 | 168b464 | Creation intent, recovery and account isolation passed after build. |
| #47 | b98f55c | Native password and scoped revocation passed through optional delivery. |

## Local verification

- `bash scripts/ph0/run.sh` passed structural checks, 12 Python and 119 Node tests. `npm run build` produced 43 pages. Used existing locked dependencies and system Chromium.
- Extended capture, processing, recovery, Studio, publication and template suite passed 278/279. tests/customer-template-parity-inventory.test.mjs:20 failed. Comparing all layout blobs separately identified src/templates/mysuru-royal/Invitation.astro and src/templates/naadu/Invitation.astro versus docs/phase0/evidence/customer-template-parity-29.json. Review deltas before refreshing evidence.
- Decision, restore and boundary group passed 47/50 before the build. Two missing /app/ failures cleared when tests/customer-create-intent.workerd.test.mjs passed 3/3 after build. The remaining ceremony-lifecycle-proof offline file navigation was blocked by Chromium policy. Four other lifecycle tests passed. Do not count the rerun twice.
- Additional Studio, pricing, analytics, private printable, claim, navigation, domain and allowance checks passed 55/55 after selecting installed Chromium with the suite-specific environment variables. Initial missing browser failures were environmental.
- `npm run check` failed with one TS2345 at src/printable/normal/AccountEntry.astro:21, missing brandUrl. Playwright branding, catalogue recovery and no-RSVP passed 33/34. tests/branding.spec.ts:26 reads a null mobile navigation box where src/styles/home.css uses display contents. Review child geometry instead. No full cross-browser, physical camera, paid, external messaging, real biometric or hosted acceptance run.
- All CSVs parsed with unique IDs and widths. Audit groups match register membership, proposal IDs equal their union and the complementary 56 complete the baseline. The final commit is obtainable with `git log -1 --format=%H -- docs/agents/agent-1/reconciliation-20261225`.

### Reproduction from an installed checkout

Run the build before browser groups. Commands are independent. The browser policy and inventory failures above remain relevant.

```bash
npm run build
bash scripts/ph0/run.sh
PLAYWRIGHT_CHROMIUM_EXECUTABLE=/usr/bin/chromium node --test --test-concurrency=2 studio-source/{capture,processing,recovery}/tests/*.test.mjs studio-source/service/tests/{directory.scope.browser.cjs,{brand-library,client-correction,commercial-review,custody-preflight,project-notices}.test.mjs} tests/{private-template-migration,retired-template-availability,formal-invitation-block,owner-renditions.local,customer-template-parity-inventory,hosting-alias-ledger,project-support-routing,template-version,preview-last-credit.workerd,preview-sibling-revocation.workerd,site-continuity.workerd,native-template-review.workerd,native-support-case.workerd,at-b04-publication-snapshot-promotion.workerd,at-b06-direct-publication-fence.workerd,at-c03-payment-delivery-publication-replay.workerd}.test.mjs
PLAYWRIGHT_CHROMIUM_EXECUTABLE=/usr/bin/chromium node --test --test-concurrency=2 tests/{business-settings.workerd,hosting-lifecycle,locales-and-retention,custom-domains.workerd,rsvp-export-and-ui.workerd,owner-decisions-batch4.workerd,customer-create-intent.workerd,private-invitation-access.workerd,customer-rsvp.workerd,approval-boundaries.workerd,ceremony-lifecycle-proof,owner-account-switch.workerd}.test.mjs scripts/ph0/restore-*.test.mjs
STUDIO_CHROMIUM_PATH=/usr/bin/chromium SHUBHAVELE_TEST_CHROMIUM=/usr/bin/chromium PLAYWRIGHT_CHROMIUM_EXECUTABLE=/usr/bin/chromium node --test --test-concurrency=2 tests/{local-claim,domain-claim-preflight,navigation-release-lifecycle.workerd,printable-private.workerd,native-analytics.integration,operator-pricing-ui}.test.mjs studio-source/service/tests/private-review.test.mjs tests/studio-allowance-preflight.test.mjs
npm run check
PLAYWRIGHT_CHROMIUM_EXECUTABLE=/usr/bin/chromium npm test -- tests/branding.spec.ts tests/catalogue-empty-recovery.spec.ts tests/no-rsvp.spec.ts
```
