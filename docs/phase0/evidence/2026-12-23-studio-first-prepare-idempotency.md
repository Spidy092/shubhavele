# Studio first TEST: one pending workspace per verified purchase

Pinned [review `86625b6`](https://github.com/Spidy092/shubhavele/commit/86625b6467e1ecf4f6ceb419f7b15f87c41f6a81).
This is the pre-activation handoff of [REQ-127](../tickets/REQ-127.md) and
[D16-A](../registers/decisions-log.csv), not link issuance, MFA,
support/admin authority or a payment integration.

## Existing shared call

The [Team Desk](../../../studio-source/service/owner-activation.mjs) uses
[the Studio Worker's](../../../studio-source/service/worker.mjs)
`POST /api/team/studios` with the verified Studio purchase reference, recorded
owner subject and exact studio name. In a separately approved synthetic
environment, the caller must already be an authenticated, active fulfilment
operator and the private Studio purchase ledger entry must already match
the owner and be active. Neither a direct-customer order, a studio's retail
invoice, a name nor a pasted reference is evidence for that approval.
The application and Studio billing responsibilities stay separate; see
[commerce](../11-commerce.md).

A new matching preparation returns `201` with one pending workspace ID,
generation zero and no deadline. A repeat with the same purchase, owner and
name returns `200` with the same workspace. A different name for that same
verified purchase returns `409` without changing the prepared workspace.
Preparing never writes an activation issue event, returns a raw link, grants
membership or changes what a customer can do; the team must explicitly issue
the activation separately. The first test should record the opaque workspace
reference and stop for an inconsistent purchase record instead of creating
another workspace or changing names by guess.

## Local check

Two simultaneous ordinary preparations use the same existing synthetic
verified operator and purchase. Native Workerd/D1 returns one `201` and one
`200`, both the exact same pending response. The inconsistent name is denied;
an explicit repeat returns the pinned response. One original workspace with its
unchanged owner/actor, zero active memberships, no activation deadline or token
digest, and zero issuance events are observed before the existing activation
suite resumes.

```sh
node --test tests/studio-auth-boundary.workerd.test.mjs
```

There is no runtime change. The initial test still needs a separately approved
private Studio origin, trusted host-only identity, an independent migrated
Studio database and private proof store, one named fictional owner and verified
disposable purchase, and independent evidence. See the [sign-in
preflight](2026-12-22-photo-studio-signin-preflight.md). No hosting or real
purchases, credentials, external requests, privilege changes or release.
