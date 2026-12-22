# Photo Studio · Owner activation reply lost

**23 December 2026 · baseline `43615d06c9f2407ab84f024208b8f83324dfda91` (verified Studio service and test source blobs).** Local, private synthetic evidence for the D16-A owner handoff. This does not close another AT row, REQ-127, hosted authentication or Phase 8.

## Exact result

The verified fixture owner's keyboard activated one paid-fixture Studio. Native Workerd/D1 committed and returned 200; the test discarded that successful reply before the browser received it. Before the change, the status correctly did not claim success, but the browser left focus on the document body rather than **Open studio desk**. With the owner-page fix, uncertain activation puts focus on that existing link if the activation control lost focus. It does not pull focus away from a different control. The keyboard can then go to the existing read-only Desk without another activation request.

The Desk showed only that purchased Studio to the intended fixture owner. There was one active membership and exactly one scope-bound issue event and consume event, with the original issue generation and correct actors. The used token digest was cleared. No extra consume, issue, prepare, billing operation, provider action or outgoing request occurred. No credential, route, role, expiry, issuance, confirmation or database behavior changed.

```sh
node --check studio-source/service/owner-activation.mjs
node --check studio-source/service/tests/owner-activation-recovery.browser.cjs
CHROME_BINARY=/tmp/chromium node --test studio-source/service/tests/owner-activation-recovery.browser.cjs
CHROME_BINARY=/tmp/chromium node --test --test-concurrency=1 studio-source/service/tests/owner-activation-recovery.browser.cjs studio-source/service/tests/team-access-retry.browser.cjs
git diff --cached --check
```

The focused preimage failed the keyboard focus assertion after an actual committed fixture activation. The exact candidate combined run passed 2/2, with no skips, on Chromium (owner 390 × 844, existing Team Desk 320 × 760). The trusted identity service in this test is the documented local fixture adapter, not a live sign-in. AT-G01 separately covers actual local Better Auth creation and verification.

## First private hosted Studio test: go/no-go

1. **Confirm the exact isolated Studio HTTPS origin and an authorized release owner.** The invitation-owner pilot is not an approved Photo Studio host. Identify the exact candidate revision and route inventory first. Leave customer release and live Cashfree off.
2. **Confirm dedicated storage and authentication.** Separate Studio D1 with migrations `0001` → `0002` → `0003` before the Studio Worker; a private `PROOFS` bucket; trusted `IDENTITY` service binding and the exact canonical HTTPS `AUTH_ORIGIN`. A same-origin verified sign-in path with the right host-only session must actually work. Do not fall back to an older Worker that grants membership immediately.
3. **Confirm the approved people, evidence and delivery.** Name the authorized fulfiller and exact verified buyer under [D16-A](../registers/decisions-log.csv). Record separate qualifying Studio purchase evidence; a direct invitation order, manual reference or local fixture does not prove a Studio purchase. Approve the private one-use link delivery channel and intended recipient before using it.
4. **Run the first owned flow with disposable non-identifying media and record both boundaries.** Verify team Prepare/Issue (no grant while pending), intended owner browser activation, sign-in/role separation, read-only recovery after an uncertain reply, denial or revocation with no unnecessary reissue, and a private proof/photo review and read-back in the scoped Studio. Keep raw links and credentials out of evidence. Approval of this one TEST does not authorize real clients, capture, indexing/biometrics, production marketing, billing or public host rollout.
5. **Stop/rollback if identity, storage, delivery or audit cannot be established.** Keep new onboarding closed; preserve existing memberships and approved proofs. Have the named release owner record observed runtime revision, permission/audit outcomes and a safe rollback before declaring Phase 8 ready.

No second formal Studio scenario is asserted by this patch. Examples still blocked: AT-G02 needs actual project-granted staff and full context scoping; AT-G03 needs secure resumable client intake; AT-G04/05 need the exact versioned branded proof/comments and approved retention/notification policies; AT-G12 needs an approved restore and verified claimant authority. Local Photo Studio photo passes and a role fixture do not satisfy those contracts.
