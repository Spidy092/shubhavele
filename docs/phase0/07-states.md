# 07 · Business transitions

Current flags, database checks and target acceptance must remain distinguishable. The table describes intended behavior. Every transition rechecks version, authority, scope and policy before performing a side effect.

| Resource | Forward path | Failure and recovery |
|---|---|---|
| Account | Visitor → local draft → verified owner → claimed project | Preserve draft on canceled login. Reject claim by a conflicting identity. |
| Studio | Requested → reviewed → invited → activated → suspended or closed | Verify purchase only for a qualifying offer. Expired, revoked and reused activations fail. Revoke active grants on staff departure. |
| Booking | Inquiry → held → confirmed → active → reconciled → delivered | Resolve overlapping assignments. Reschedule without changing function IDs. Cancel intake separately from purchased rights. |
| Draft | Clean → dirty → saving → acknowledged | Concurrent edit stays dirty. Resolve base revision conflict explicitly. Restoring creates a new revision. |
| Proof | Internal → submitted → approved or changes requested | Visible edits invalidate approval. Private notes do not alter the candidate. Reject stale approvals and retain decision history. |
| Invitation preview | Prepared → issued → expired or revoked | Issue once per account key. Snapshot and original expiry survive later editing. A failed preparation spends no slot. |
| Order | Quote → open → verification pending → paid or closed | Recover missing notification. Mismatches enter review. Failed or duplicate capture cannot create a second right. |
| Publication | Entitled → preflight → queued → promoted → withdrawn | Failed promotion preserves last valid object. Higher-generation tombstone defeats stale publish. Rollback is a fresh authorized publish. |
| Hosting | Unactivated → active → expired → retained or deleted | Start and grace are policy decisions. Renewal uses verified effects. No silent loss on studio suspension. |
| Intake | Expected → received → verified → processed → indexed if cleared | Record blocked, quarantined, rejected or unresolved separately. Never erase the source to repair a failed transfer. |
| Guest | QR → independent grant → optional permitted search → release check → view | No-match, refusal or outage provides private manual request. Recheck rights for each variant. |
| Withdrawal | Report → suppress → investigate → erase or approved restoration | Reject in-flight release and stale jobs. Verify every copy, retain minimal case evidence and apply suppression before backup restore. |
