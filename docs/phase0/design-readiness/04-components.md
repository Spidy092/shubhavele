# Product component catalogue

Implementation contracts for review, not claims of an installed component library. Reuse existing markup and behavior first. Search [Customer](../../../src/pages/app/index.astro), [Studio](../../../studio-source/service/desk.mjs) and [Admin](../../../workers/application/admin-dashboard.mjs). Keep access decisions on the server. UI hiding alone never authorizes an operation.

| Pattern | Reference screens | Contract and failure test |
| --- | --- | --- |
| Role shell and sidebar | CU-13 ST-02 SA-02 | Identify tenant and active view. Clear cached lists and selections on switch. Collapse to a labelled menu with focus return. |
| Button and link | CU-14 ST-13 SA-16 | Use links for navigation and buttons for changes. Label affected object. Retrying cannot duplicate writes. |
| Field and validation summary | CU-09 ST-09 SA-01 | Visible label, format hint, associated error and summary link. Preserve safe input, clear secrets. |
| Select and scoped search | CU-01 ST-03 SA-04 | Native select first. Keyboard selection, cancel, no results and disambiguation without leaking inaccessible records. |
| Date and time | CU-18 ST-06 | Manual entry alternative, explicit zone and ambiguity handling. Recheck conflicts on save. |
| Data table | CU-28 ST-03 SA-15 | Caption, sortable headings, filter reset, paged totals and selected scope. Preserve cursor on back. Wrap cells before local scrolling. |
| Dialog and destructive action | CU-20 ST-26 SA-21 | Describe consequence and affected tenant. Safe cancel, Escape, focus return and revalidation before commit. |
| Toast and inline status | CU-21 ST-15 SA-13 | Announce success once, retain actionable errors inline. Never hide recovery in a timed toast. |
| Skeleton and empty panel | CU-13 ST-07 SA-02 | Reserve space, announce busy, terminate in data, retry or a real empty state. Distinguish restricted counts. |
| Upload queue | CU-19 ST-15 ST-22 | Per-file progress, failed reason, resume, retry and deduplication. Do not show queued bytes as delivered. |
| Proof and revision | CU-31 ST-13 ST-19 SA-12 | Show frozen version, approver, correction request and history. Reject stale approval. |
| Entitlement and usage | CU-25 ST-28 SA-10 | Display units, term, usage and remaining quota. Unknown values stay unknown. Never charge on toggle. |
| Support timeline | CU-42 ST-29 SA-13 | Show assignee, requester-visible updates and resolution. Prohibit private note disclosure. |
| Job monitor | ST-22 SA-20 SA-22 | Display heartbeat, last success, failed operation, scope and retry outcome. No arbitrary replay. |
| Navigation progress | CU-45 ST-21 | Use recoverable steps and optional skip. Restore last safe step after login without copying secrets. |
| Status badge | ST-07 SA-06 | Text plus icon for pending, rejected and approved. Do not rely on color. |

For every changed component capture normal, focused, disabled, long translation, narrow and failure variants where applicable. Compare Playwright screenshots on a pinned engine, OS, fonts and fixtures. Investigate differences before refreshing snapshots. Require independent visual review.
