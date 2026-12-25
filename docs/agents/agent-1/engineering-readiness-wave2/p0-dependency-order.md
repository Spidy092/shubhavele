# P0 execution order

**Check [the updated dispatch review](dispatch-review.csv) first.** It supersedes the original availability counts below. Coordinate REQ-036 and REQ-060 with the assigned reviewers, DEV-07 with pricing, and keep LIVE-01 synthetic.

Use [the queue](actionable-engineering-queue.csv) sorted by Sequence. Filter Priority to P0 for the 108-item critical scope. Each predecessor appears earlier, including when filtering to P0. Level is one plus the deepest predecessor level. At each step the queue chooses an eligible P0 first and then the original register order. Parallel local fixtures can start before an upstream integration passes. Every recorded predecessor still needs evidence before its dependent flow can be accepted.

## Dispatch first

Only three requirements have no recorded predecessors. REQ-025 is adjacent to #23 and Agent 2's identity integration. Have the integration owner supply a verified fictional user without Studio rights. REQ-001 belongs beside SYS-B and the public navigation work. Request a published catalogue fixture with one empty filter result. REQ-004 requires SYS-F's version contract. Consume its reviewed output without creating another capability inventory.

| Parallel assignment | Local starting point | Handoff before integration |
|---|---|---|
| Customer platform · REQ-061 | Exercise #113 with a synthetic support case, same-key replay and a conflicting payload. | Require REQ-026 actor scope. Hand off the immutable receipt and denied audit write to REQ-113. |
| Studio access · REQ-094 then REQ-127 | Define separate designer, reviewer and finance fixtures. Deny private charges to designers. | Align with REQ-026 and D16-A. Demonstrate one verified purchase and one team-issued activation without granting real access. |
| Media · REQ-036 then REQ-037 and REQ-038 | Replay removal of assignment before attachment. Project derivative progress and verify alternate text on fictional media. | Consume authorized ownership and REQ-035 byte validation from the responsible team. Never modify SYS-B's router. |
| Recovery · REQ-064 and DEV-29 | Extend #112 with isolated synthetic entitlement and deletion evidence. Compare denial parity after recovery. | Obtain version, capture and promotion fixtures from REQ-005, 044 and 053. Leave SW-L recovery implementation untouched. |
| Hosting · REQ-057 | Simulate renewal after a pending reminder and verify stale intent suppression. No dispatch. | Require REQ-047, 053 and 105. Preserve sold term and separate 15-day grace from deletion. |

These assignments can begin without owner action, live credentials, new domains or provider spending. Sequence describes integration order. Check [issue #111](https://github.com/Spidy092/shubhavele/issues/111) before claiming a write surface. Source anchors are inspection and coordination points, never permission to change another team's files.

## Queue views

Each ID has one primary queue. The P0 and testing views cut across these queues. Filter the two test columns for the complete 171 positive and negative pairs. Local candidates below exclude both coordination and guardrail-only rows.

| Queue | All | P0 | Local candidates in sequence |
|---|---:|---:|---|
| Invitation lifecycle | 39 | 31 | REQ-038, REQ-003, REQ-010, REQ-039, REQ-083, REQ-084 |
| Commerce | 14 | 13 | REQ-104, REQ-042, REQ-043, REQ-045, REQ-046, REQ-047, REQ-105, REQ-106, DEV-06 |
| Publication and delivery | 13 | 12 | REQ-085, REQ-057 |
| Super Admin | 8 | 6 | REQ-061, REQ-127, REQ-060, REQ-113, REQ-065, REQ-117, DEV-07 |
| Infrastructure and operational readiness | 26 | 3 | REQ-037, REQ-058, REQ-064, LIVE-01, DEV-25, LIVE-02, LIVE-03, LIVE-06, DEV-16, LIVE-05, DEV-20, LIVE-11, DEV-22, DEV-29 |
| Testing and acceptance | 9 | 4 | REQ-024, LIVE-13, DEV-26 |
| Customer application | 20 | 17 | REQ-036, REQ-068 |
| Studio application | 28 | 22 | REQ-094, REQ-093, REQ-095, REQ-103, REQ-109, REQ-121, REQ-112, REQ-110, REQ-101, REQ-114, REQ-119, DEV-12 |
| Future or conditional | 14 | 0 |  |

## P0 predecessor levels

| Level | IDs in recommended order within level |
|---:|---|
| 1 | REQ-025, REQ-001, REQ-004 |
| 2 | REQ-091, REQ-005, REQ-007, REQ-024 |
| 3 | REQ-026, REQ-003, REQ-006, REQ-008, REQ-010, REQ-012, REQ-019, REQ-033 |
| 4 | REQ-035, REQ-061, REQ-092, REQ-094, REQ-034, REQ-009, REQ-016, REQ-060 |
| 5 | REQ-036, REQ-127, REQ-037, REQ-011, REQ-020, REQ-039, REQ-107, REQ-104 |
| 6 | REQ-059, REQ-038, REQ-014, REQ-066, REQ-023, REQ-027, REQ-040 |
| 7 | REQ-013, REQ-022, REQ-015, REQ-017, REQ-086, REQ-028, REQ-049, REQ-002, REQ-041, REQ-112, REQ-062, REQ-063 |
| 8 | REQ-116, REQ-029, REQ-031, REQ-021, REQ-032, REQ-050, REQ-051, REQ-042, REQ-089 |
| 9 | REQ-030, REQ-068, REQ-018, REQ-083, REQ-085, REQ-097, REQ-043 |
| 10 | REQ-093, REQ-044 |
| 11 | REQ-078, REQ-095, REQ-103, REQ-109, REQ-121, REQ-098, REQ-099, REQ-045, REQ-046, REQ-047, REQ-105 |
| 12 | REQ-096, REQ-110, REQ-100, REQ-048, REQ-052, REQ-106, REQ-120 |
| 13 | REQ-113, REQ-115, REQ-111, REQ-101, REQ-102 |
| 14 | REQ-053 |
| 15 | REQ-054, REQ-055, REQ-056, REQ-057, REQ-087, REQ-090, REQ-064, REQ-065 |
| 16 | REQ-084, REQ-088, REQ-114, REQ-058, REQ-117 |
| 17 | REQ-108 |
| 18 | REQ-119, REQ-118 |

For a blocked predecessor, use its interface fixture to test the downstream success and denial cases. Record the missing upstream evidence separately. Never substitute fixture success for runtime authority, formal acceptance, device qualification or a completed provider transaction.
