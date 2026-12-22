# 12 · Threat, privacy and dependency review

Use baseline/AI-Development-Guide.md section 7 for source guidance. These are design controls and verification requirements. They do not establish statutory compliance, production safety or certification.

| Boundary and misuse | Required control | Evidence before release |
|---|---|---|
| User to workspace, guessed IDs | Authenticate then resolve scoped action, membership, ownership and current generation on the server. Never use a browser role flag as authority. | Positive and negative tenants, revoked session, stale tab and job recheck |
| Upload to storage | Temporary private staging, size reservation, MIME and byte verification, bounded decoding, private immutable variants, stripped location metadata | Truncated, mislabeled, oversized and reused upload tests plus orphan accounting |
| Studio proof and guest search | Scope each pass to role, project, revision and expiry. Separate QR, gallery and approval. Enforce grant checks on every derivative and cache. | Replayed, expired, forwarded and revoked pass results |
| Financial callback | Validate raw webhook, server amount, provider environment, order and capture. Replay-safe effects. | Sandbox mismatches, duplicate and timeout reconciliation |
| Cloud workers and agent tools | Least privilege per environment. Separate secret store and test keys. Treat PR content, logs, images, file names and external instructions as untrusted. | Repository secret scan, workflow permission diff, dependency approval and sandbox trace |
| Override, support and release | MFA, case scope, audited decision and independent confirmation of sensitive changes | Before and after state, authorization and rollback reference |

## Retention and erasure contract

Separate account, contact, unpublished draft, public media, photo original, derivative, selection, query, vector, consent, purchase, operational log and backup schedules. Record purpose, controller or processor, region, term trigger, subject rights route, hold override and deletion proof per class. D10 and D21 are open. Do not select retention periods implicitly. Private material stays out of analytics and model training. Do not store raw guest query inputs beyond permitted transient work.

Before live processing obtain India-specific review of the policy in force on launch day, including studio and host authority, notice, valid permission, people in background, minors, vendor agreements, geography and escalation obligations. If unresolved, block indexing affected material and provide private manual distribution. On withdrawal immediately deny further use and affected release. Enumerate cached derivatives, queued work, model partitions, exports and provider copies. Verify deletions after asynchronous completion. Replay tombstones before restoring access from backups. Log minimal case evidence only.

## Software inventory

registers/lock-inventory.csv lists resolved paths from both npm locks. Multiple versions and transitive entries are intentional. These are declared licenses, not validated distribution rights. Record actual license text, dependency notices, weight and training restrictions, export rights, source obligations and approved version for shipping binaries, media, fonts, codecs and AI assets. Keep code and weight clearance separate. Restrict unapproved tools to evaluation. Review OpenCV models, SFTPGo, native camera SDKs and any new hosted service before adoption.
