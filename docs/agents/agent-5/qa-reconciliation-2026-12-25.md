# D03 locale contract regression — 25 December 2026

## Scope and coordination

Candidate base: [main `b98f55c9`](https://github.com/Spidy092/shubhavele/tree/b98f55c901ab30599a2a3f4b06324dca464b2d53). The four existing code/test baseline blobs are unchanged from earlier verified source; no shared project status, registers, canonical QA documents, hosting reminder source/tests, production data, branches, PRs, provider settings, migrations or deployment altered.

[PR #110](https://github.com/Spidy092/shubhavele/pull/110) is canonical QA reconciliation in flight; the earlier 60-ID/eight-defect audit is [archival, not an alternative register](https://github.com/Spidy092/shubhavele/blob/52f39a68fa1ce080393bb4da77b34b5d51235517/docs/agents/agent-5/qa-reconciliation-2026-12-25.md).

[PR #116](https://github.com/Spidy092/shubhavele/pull/116) is the current independent D05 hosting-reminder work at `d55b01e04eafcd9b849e96695dd54ca92fc63b5f`. Its exact source contains unique-per-tick reminder idempotency handling without mutating caller history, and its test exercises repeated offsets `[7,7,1,1]`. Therefore the two previously proposed hosting paths were deliberately omitted from this candidate. The [previous D05 regression evidence](https://github.com/Spidy092/shubhavele/blob/0e45a0b80548a194761787915954ed7e2d648f14/docs/agents/agent-5/qa-reconciliation-2026-12-25.md) remains archived for the #116 owner; this is not a competing implementation, a review/approval of their PR, or a request to merge. No comment sent externally. Preserve their authoritative scheduling/channel, payer/custody and integration gates.

At preparation, all 11 open PRs (#116, #115, #114, #113, #112, #110, #109, #103, #90, #23, #21) and 12 active reconciliation/dot branches had no retained-path overlap. Fresh verification required before integration.

## Reproduced and corrected D03 behavior

Owner D03 requires English, Kannada and Hindi plus configurable additional languages ([owner supplement](../../phase0/owner-2026-12-25.md)). The prior locale registry treated `pt-BR` and `pt-br` as separate tags, and resolving a case variant incorrectly selected English. The settings adapter allowed both tags as distinct. Registry now matches and deduplicates case-insensitively while preserving first registered key/metadata and the core launch locales. Settings adapter denies case-variant duplicates before persistence, retaining existing configured-tag syntax and owner locks. Native D1 verifies duplicate update denial leaves revision history unchanged and a valid unique locale list persists.

Independent reviewer discovered `getMessage('auth.sign_in','fr')` returned approved English with `usedFallback:false`. [REQ-075](../../phase0/baseline/Backlog-v3.csv) explicitly requires fallback behavior and no silent unreviewed translation substitution. The scoped correction propagates locale-resolution fallback while retaining existing message/approval fallback, exact matching, English approval and missing-key behavior. Regression cases cover unsupported and absent requests, regional fallback, case-insensitive exact matches, fluent-copy approval gate and missing keys. No customer-facing copy or translation approval changed.

## Verified test evidence

Exact GitHub source/tests fetched to an isolated partial fixture. Node v24.24.0, pinned Miniflare 5.20261210.0, disposable native D1 and isolated writable `XDG_CONFIG_HOME`. All four final D03 code/test file hashes match the previously independently reviewed candidate. Earlier regressions reproduced on unmodified code; Agent 6 independently reviewed and retested the locale/hosting candidate and final fallback follow-up with no blocker. D05-only work is excluded here.

Final **D03-focused two-file suite: 6/6 passed** (0 skipped/failed, 8.734 seconds), including existing retention contract only as adjacent local evidence:

```sh
XDG_CONFIG_HOME="$PWD/.config" node --test tests/locales-and-retention.test.mjs tests/business-settings.workerd.test.mjs
```

This is not a full application build. Private Git transport lacks authenticated checkout here; complete lockfile build, Astro check, actual page/browser localization and fluent-speaker/host review remain unverified. No production activation, acceptance or status changes.

Before any further integration, check latest refs/open PRs and automatic preview rules; retain independent review of exact integrated code and canonical register ownership.
