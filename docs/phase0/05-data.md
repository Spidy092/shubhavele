# 05 · Data ownership, schema and migration

Physical baseline is in [ER](contracts/ER.md), [columns](contracts/columns.csv) and [foreign keys](contracts/foreign-keys.csv). The two sets of DB bindings name different stores. The historical columns remain unchanged. The approved D16-A [owner activation columns](contracts/columns-owner-activation.csv) extend the review checkout only: Studio schema 0003 adds two tables to the previous 12. SQL constraints and triggers remain authoritative. The offline gate uses disposable SQLite to check both legacy membership preservation and the new 24-hour activation invariant. This is not a hosted rollout or a migration rehearsal on customer data. A SQLite not-null flag is the literal introspection value, not a statement about product optionality.

| Current authority | Proposed mapping | Invariant and rollback |
|---|---|---|
| Better Auth user.id and session.userId | Verified subject reference for studio member | Require matching IDs, verified email and future session expiry from trusted binding. A same-name or same-email customer is never an ownership match. Keep identity records in the application database. |
| invitations.owner_id and public_id | Add sidecar site custody with workspace, client, assigned publisher and policy generation | Preserve original public_id. Unmapped owner remains personal. No automatic conversion of drafts to studio clients. |
| revisions and media | Record stable source references, variant, digest, license, allowed use, object generation, suppression and retention | Freeze accepted assets without changing older approvals. Reject inconsistent source hashes. Keep private draft keys out of guest delivery. |
| preview_grants | New policy version and frozen limit fields on a replacement grant table | Existing CHECK constraints enforce three slots, three recipient entries and exactly one hour. Preserve original expiry, revocations, request keys and spent slots. Never reset counters on upgrade. |
| payment_orders, payment_captures, entitlements | Add purchaser context, immutable offer, service period, currency and original order identity | Current checks require sandbox and INR. Do not change old orders to live. Studio purchase evidence does not buy a site. |
| publication_jobs and publication_live | Extend generation checks to include approval, custody, license and privacy generation | A stale task cannot restore a hidden site. Reconcile R2 markers and tombstones after recovery. |
| photo_studios and memberships | Link approved verified subjects and narrower project grants | Current active membership is broader than the proposed permission matrix. Require operation-specific grants before public rollout. |
| photo_clients and photo_projects | Map stable project and function IDs to explicit booked services | Keep client record distinct from identity. Require matching workspace on both sides of every reference. |
| photo_gallery_revisions, review_grants, photo_couple_final and proofs | Attach immutable selections to the album candidate and explicit approval digest | Do not confuse staff approval with couple final or an invitation release. Revocation wins over cached access. |

## Target logical design for review

These are proposed contracts. Keep them outside runnable migrations until the listed decisions are resolved. All rows carry opaque IDs, UTC audit times, generation and workspace scope where applicable.

| Entity family | Minimum attributes and constraints |
|---|---|
| Workspace, membership, assignment | workspace kind, subject, role, project, permissions, validity, revoked time. Unique active resource/action grant. Enforce tenant and project in all reads and writes. |
| Activation, trial, allowance | digest, intended subject, scope, purchase reference if required, expiry, used time, plan version, units reserved and consumed. Single-use exchange with atomic increment. |
| Booking, function, event | client ID, local start and end, named timezone, date status, venue permission, assignment and cancellation reason. Explicit function ID survives rescheduling. |
| Design, proof, decision | template and schema versions, content digest, media and crop digest, logo, rights, metadata, visibility, approver, decision and base revision. Immutable decisions. |
| Gallery, album, card and export | selection manifest, spread or edition, asset references, output profile, verified hash, delivery rights and expiry. Explicit approval after visible change. |
| Plan, order, grant, renewal, refund | beneficiary, payee, amount in minor units, price/term snapshot, provider event ID, provider mode, activation and validity. Unique financial effect per provider mode and reference. |
| Device, source, intake, asset | device grant, function, capture ID if known, checksum, byte count, uploaded generation, reservation, state and verified key. No filename-only identity. |
| Job, lease, mutation and shard | event, asset revision, job type, model version, owner, lease deadline, generation, result reference and last error. Prevent second promotion under a stale lease. |
| Consent, permitted subject, session, release | event, purpose, policy revision, eligibility evidence, actor, grant scope, deadline, withdrawal, deny marker and erasure evidence. No raw vectors in operational tables. |
| Audit and outbox | opaque target, actor reference, reason, change generation, correlation ID, delivery attempts and effect key. No names, photos, link tokens or full payloads in logs. |

## Migration procedure

Expand new structures in an isolated database, snapshot both stores and manifests, build a deterministic source to target ID map, quarantine ambiguous matches and copy in resumable bounded batches. Compare row counts, keys, media digests, grants, denials, timestamps and paid status. Replay deltas under a write fence. Shadow read both versions and reconcile exceptions. Switch only after approval. Abort on unexplained deltas, broken foreign keys or broadened permissions. Preserve original readers and data until the rollback window closes. Roll back routing and replay post-cutover effects idempotently. Do not restore a revoked grant from a backup.

[Permission matrix](contracts/role-policy.csv) is a proposed deny-by-default design. Every conditional cell needs the stated gate plus valid tenant, project, active grant and resource status. Public access still checks publication state. Platform operator authority is neither automatic content access nor a studio role.
