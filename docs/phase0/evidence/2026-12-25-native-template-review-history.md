# Native template-review history — source-only evidence (2026-12-25 IST)

**Scope:** REQ-060 / DEV-07 (proposed), with existing `template.read` only. D09/D10 and catalogue release approval remain unresolved. This is not a real publication, retirement, permission, production activation, or new requirement acceptance.

## Contract

- The assigned candidate's history returns only workflow revision, previous/next review state, reason and UTC timestamp, with a bounded ordered projection, under the same D1 statement that verifies the fresh native owner session/proof/security epoch and exact candidate read scope and appends the immutable `review_history_viewed` audit event.
- Unknown, unassigned, or unauthorized candidates, transition-only permissions, revoked/expired authentication and failed audit statements do not return history. Strict Fetch Metadata is required for GET. No query filtering or state mutation is added to the history API.
- The native workbench opens the history from a single authorized candidate, shows a truthful empty state or chronological workflow steps, and explicitly distinguishes requesting release/retirement from performing it. There is no actor, compiled manifest, evidence-artifact identifier, customer data or catalogue enumeration in the history.
- Existing support-case timeline uses its own unchanged scope, labels and semantics. No added schema, flag, privilege, real customer action, payment or live deployment.

## Executed local evidence

| Verification | Actual result |
| --- | --- |
| Original native template regression baseline | 5/5 |
| Updated native Better Auth / Worker / D1 template regression | 6/6 |
| Full combined native workbench browser regression | 7/7 (129.8s) |
| Browser responsive history views | 320, 360, 390, 768, 1440 CSS px: empty and request-recorded |
| axe-core 4.14.1 WCAG 2/2.1 A/AA automated scans | 8 executed: zero reported violations; not a complete accessibility audit |
| Existing pinned paid v1 invitation | Byte-identical before/after workflow requests |

Native tests verify strict proof/session freshness at SQL execution, exact read vs transition scope, same-statement audit, wrong candidate, minimal projection, empty and release/retirement workflow chronology, failed audit, and no Studio binding consulted. Browser tests exercise actual native workbench, keyboard navigation, empty/recorded histories, restricted metadata, missing/duplicate query and forbidden method cases, existing support/pricing/template workflows. Chromium 158.0.8127.0 and synthetic native D1 data only. No physical or hosted acceptance claimed.

Supplemental support history PR #84 accessibility evidence: separate full 7/7 native workbench browser rerun, four axe scans (empty 320/1440, recorded 390/1440) zero reported WCAG2/2.1 A/AA violations, before combining template history.

Replay:
```sh
node --test tests/native-template-review.workerd.test.mjs
# Set the executable and axe-core script paths to locally installed versions.
SHUBHAVELE_TEST_CHROMIUM=/path/to/chromium SHUBHAVELE_HISTORY_AXE=/path/to/axe.min.js \
SHUBHAVELE_NATIVE_WORKBENCH_SCREENSHOTS=/tmp/native-workbench-captures \
node --test tests/native-workbench.integration.test.mjs
```

Synthetic browser captures: [Empty 320px](template-history-ux/empty-320.webp), [Release request history 390px](template-history-ux/release-requested-390.webp), [Release request history 1440px](template-history-ux/release-requested-1440.webp). No production grants, source/actor or customer IDs, credentials or deployment metadata are pictured. Independent review and CI remain required before merge.
