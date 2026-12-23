# 03 · Work that can start without new commercial decisions

The sequence below splits early enabling work from final product acceptance. It does not create extra parent requirements or change the dependency graph.

| Slice | Input and edit boundary | Exit evidence | Remaining condition |
|---|---|---|---|
| DEV-27a | Pinned Git tree, three-way branch inventory, isolated studio-source and separate migration rehearsal | Source hashes, branch log, application and studio tests | Apply on full checkout and verify owner restrictions. Parent depends on REQ-090 and REQ-127. |
| DEV-28a | Both lockfiles, provider candidates and design rights | Machine inventory and qualification protocol | Review exact bundled fonts, media, code, weights and dependencies before authorization. Parent depends on REQ-039. |
| DEV-29a | Scripts, synthetic databases, permissions and offline CI | Reproducible isolated checks | Full CI, hosted boundaries, quota drills and restoration depend on REQ-064 and REQ-065. |
| REQ-025a | Existing Better Auth and studio IDENTITY consumer. Start with an integration test fixture only. | User IDs match across scoped sessions. Missing, unverified, mismatched, revoked and expired identities fail. Direct registration cannot create membership. | No real social login, credential sharing or production routing. |
| REQ-091a | After identity tests, add workspace resolver in a dedicated service and test package | Personal and studio contexts use stable IDs. Switching clears stale client views. Unassigned users see no studio data. | Do not auto-link by email. |
| REQ-026a | After resolver, implement explicit action and resource checks | Two studios, cross-project denial, revoked access and repeat checks in background work | Coordinate shared policy changes with REQ-094. |

Parallel work initially consists of test fixtures, documentation checks and tool qualification in disjoint paths. Sequence changes touching the same binding. Use work.csv to identify eligible follow-on items. The contractual acceptance order has 171 distinct IDs. Phase 0 work begins now even though its three parent requirements close later.
