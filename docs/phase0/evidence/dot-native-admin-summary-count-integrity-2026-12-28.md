# SA19 · native Admin existing aggregate count integrity — 28 Dec 2026

Controller exact scope #111 8147370464, base `45c2c98b69cefeb1c7d9f5f2f234011da114f6f7`. Existing `workers/application/admin.mjs` preimage `4fb00305f5293978fe156fd9218a0ddcbfb631bf`, native dashboard consumer `becb294663de8269c9f2c7b5fdf0d27b85ccd3df`, adjacent native dashboard integration test `b72a38272c1f97224b4431b26650f3e6c362623b`. 91 open PR filename lists complete, no overlaps. Exactly one existing helper and two new tests/evidence paths. Owner requested truthful ordinary Admin integration; actual analytics.read/consent/retention, guest/RSVP/visit/marketing/provider data and activation remain held. No real account or data, new metric, grant, route, provider, collection, deployment or read-scope expansion.

Existing dashboard.read summary SQL produces eight authorized operational counts. Existing producer returned Number(v ?? 0) from Object.entries(row || {}), so a fictional malformed D1 response with verifiedCustomers:null became 0, invitations:'7' became 7, fractional/negative/unsafe values remained present, and unexpected keys passed through. Existing actual native dashboard already marks null/malformed/missing metric unavailable, but the producer discarded this distinction. Missing rows also produced an incomplete empty object rather than explicit unavailable counts. This is an observed source-level malformed-driver-response defect, not a claim of a currently corrupt production SQL record.

Change only readSummary return projection. Fixed allowlist of eight existing count names, own data value and nonnegative safe integer required; strict zero remains true zero. Missing/null/inherited/accessor/string/boolean/fractional/negative/nonfinite/unsafe values become null (unavailable), no unexpected keys or accessor evaluation. Existing valid aggregate SQL, bound clock, authorization, route, dashboard HTML renderer and all other paths unchanged. No new analytics or actual guest data source.

## Exact local execution

```sh
node --test tests/native-admin-summary-count-integrity.test.mjs
```

Author actual Node24.24.0 native SQLite plus exact source-derived readSummary function and actual unchanged renderer. Read-only environment: supplied exact admin source, dashboard module (data URL import relocation only) and migration strings to exact test via node --input-type=module --eval. No test assertion adapted. All six application migration inputs verified from same base: 0001_auth66e890ff, 0002_invitations81d07e1f, 0003_paymentsfa122d71, 0004_publication235d6edc, 0005_hosting80af4d63, 0006_commerce1f4575f2. SQL executes against disposable SQLite; no authorized live route is mounted and no real identity is used.
- Baseline 1 PASS / 2 FAIL, exit1, 89.725591ms: exact malformed count/unknown property mismatch and missing row {} mismatch; actual valid SQL control pass. Renderer assertions in failed tests after producer assertion not reached.
- Candidate **3/3 PASS**, exit0, 204.468341ms, no fail/skip/cancel. Exact null/unknown/inherited/accessor vs observed zero producer output and actual renderer labels, valid native SQLite empty all-zero and populated eight metrics (same known adjacent fixture values), query-only populated snapshot unchanged and no fixture identities in actual markup.
- Source and test stdin syntax checks pass.

Independent exact source review and existing authorized native dashboard fixture pass remain separate. Suggested adjacent check `SHUBHAVELE_TEST_CHROMIUM=<existing local Chromium> node --test --test-concurrency=1 tests/native-admin-dashboard.integration.test.mjs` in disposable environment (no screenshot output or external provider); author native Workerd/browser not run. No formal analytics, provider, real auth, privacy, power or hosted acceptance. No deployment.
