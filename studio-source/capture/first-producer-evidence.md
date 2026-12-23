# Phase 6 first producer: decisions and evidence

Verified against review commit `0fe6915454a749522910fa79cd1fab5d5ee53555`. The repository has a tested Linux/Node SQLite journal and receipt reconciliation for pre-authorized references. The existing Photo Studio browser folder/manual intake is not a qualified watcher, tether, card or camera. USB, manufacturer utilities, libgphoto2, hotspot/gateway and cloud are candidate paths, not supported device models. No model + firmware + OS + producer combination is established by D20 or LP-04–LP-19. A synthetic test is not a field check.

| To qualify the first producer | Evidence to record |
| --- | --- |
| Pick one existing combination: camera make/model/firmware, OS/version, connection, producer utility/version, output format, storage volume and two cards where applicable. | Label each combination tested/untested, not just “camera model supported.” Start with laptop-assisted ingest and a private manual fallback; this does not qualify laptop-free mode. |
| Confirm how the producer signals the last byte, where the operator grants and revokes access, and what happens if copies are interleaved. | A redacted trace for completed, still-writing, cancelled and retried files. Keep incomplete bytes outside the journal. A suffix, elapsed time, filesystem notification or camera UI “done” cannot count unless that producer's contract and replay prove it. |
| Agree which event/function is active and how the device and source/version ID survive a restart or card/filename rollover. | Two same-name frames on different cards remain distinct; rescan/replay of one frame is idempotent; edited bytes remain separate. Keep the camera originals and report an unknown denominator when the list is incomplete. |
| Run a controlled recording of a disconnect, laptop reboot and low-space pause; name the operator who resolves incomplete captures. | Report individually: captured locally, awaiting confirmation, recovered, invalid/unresolved and independently verified. Include pending count and the remaining card-import actions, not a generic “synced” success. |

Private staging, decode/format validation, verified immutable copy, real event pairing, retention, and end-to-end field qualification remain distinct gates. References in the control book: Phase 0 §10, Architecture v3 §2 and §3, LIVE-01/02/03/13, DEV-16/20, D20 and LP-01–19/25.

## Developer replay

`node --test studio-source/capture/tests/interrupted-candidate.test.mjs` uses only disposable synthetic bytes. At journal reopen, two healthy destination candidates pass the fixture's byte-count and SHA-256 gate. A truncated candidate and an equal-length changed candidate do not emit verified receipts. Replacing just the truncated one advances verification from 2/4 to 3/4; the changed one is still unresolved. The fixture reads its local stand-in inventory independently. It does not execute a decoder, actual upload, queue retry, mutability or storage failure tests, or update the scenario register.
