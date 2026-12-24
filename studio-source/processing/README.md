# Phase 7 · Synthetic processor evidence

A test-only reference for Architecture v3 §2.5, §2.7–8 and §3, Phase 0 10-photography.md, DEV-17/18/19, LIVE-08 and LIVE-13, and field acceptance LP-26–32/34. No photos, biometric inputs, weights, dimensions, models, thresholds, providers or production accounts are involved.

Run: node --test studio-source/processing/tests/processor-evidence.test.mjs

- A caller supplies the authoritative committed route, not a proposed mode change or raw outbox event. The active workspace/project/event, mode, generation and opaque compatibility profile must match processor evidence. Equality only makes a completion eligible for the final transactional generation check; this is not a lease, idempotency ledger or permission to issue a response.
- Independent readiness requires observed visibility for the exact active index revision and a fresh independent test query for that route with the expected opaque fixture IDs. A mutation acknowledgment, old or wrong scope/profile/generation probe, local-dependent reply, or erroneous empty result never certifies readiness. The opaque challenge is a fixture freshness proof, not a proposed production API/nonce design.
- AI off refuses processing evidence and new search readiness immediately. Manual access is deliberately outside this helper and must keep its separate existing access and release checks. No deletion schedule, consumer entitlement, or release policy is inferred.
- LP-30 can keep the current route or visibly hold work; this helper does not choose. A requested route cannot accept work before the authorized cutover commits. The mode switch, approval, scheduling, conditional commit, and provider operations remain external. The tests do not establish network, device, or hosting behavior.

Before integrating: settle D21 privacy, compatibility/coverage evidence and approved processors; D22 charge authorization, plan limits and fallback approvals; the transactional generation/outbox effect and worker lease; how a fresh shutdown proof is recorded and invalidated; and LIVE-07 consent, LIVE-05/11 private delivery/revocation, and LIVE-13 operations. No actual cutoff, automatic fallback, or handover rule is selected here. Keep field rows Not run until independently qualified.

Malformed fixture checks also reject sparse asset-ID lists before they can certify a result.

## Synthetic durable generation fixture

Run on Node with built-in SQLite (verified on Node 24):
`node --test studio-source/processing/tests/*.test.mjs`.

The test-only adapter uses a disposable on-disk SQLite database and opaque
fixture IDs. It validates atomic generation/lease checks and one durable
receipt per scoped source-version, operation and compatibility profile.
Independent processes race for a lease, complete the same lease, and race a
cutover against completion. Old receipts can remain in the audit but are no
longer current after a cutover. Reopen the database to check exact replay.
The fixture does not elect a live route or grant delivery; it is not a D1
migration, production protocol, privacy retention choice, or proof of
remote index readiness. Disabled is terminal in this fixture only; re-enable
and rescheduling of suppressed work are not evaluated. No deployment or live
acceptance is implied.

See [candidate coverage, synthetic evaluation and guest status](candidate-evaluation.md) for the private scan contract and test commands.

## Independently reviewed processor dossier gate

[Provider qualification evidence and current model/compute research](../../docs/phase0/evidence/2026-12-24-processor-qualification.md). The private contract pins exact artifact, runtime, configuration and independent evidence records; real processing always remains disabled. Run `node --test studio-source/processing/tests/processor-qualification.test.mjs`. No provider, model or real data is loaded by this contract.
