# Studio first-test stop condition: purchase eligibility changed

Pinned review [`6e9b367`](https://github.com/Spidy092/shubhavele/commit/6e9b3673ac690431139a944aa33c7ffccf74d4bf).
[REQ-127](../tickets/REQ-127.md) and [D16-A](../registers/decisions-log.csv)
require team provisioning against a verified purchase, single-use 24-hour
owner activation and separate direct signup. [Phase 8](../registers/phases.csv)
requires actual evidence, exceptions, recovery and operational sign-off;
a passing local onboarding check is not that gate.

**Plan correction:** a Team Desk readout of `issued` is link lifecycle
metadata. It is not the purchase ledger or permission to activate. The
existing [activation code](../../../studio-source/service/owner-activation.mjs)
checks active purchase eligibility separately when issuing and accepting a
link; its read-only status does not reflect a later withdrawal. Do not turn an
issued-but-ineligible link into approval, rotate it repeatedly, or transfer
access to a different owner to make a test pass. Refer the exception to the
approved fulfilment authority. There is no policy here for refunds, reinstating
purchase evidence, or withdrawing the memberships of already activated
studios. Link expiry alone does not expire an activated account.

## Focused native check

The existing local Better Auth + Workerd test issues a link for a separate
verified fictional purchase, then marks just that disposable row inactive
before the intended verified owner redeems. The readout still reports the
original issued generation and exact deadline. The operator cannot prepare
again or replace the link; the owner cannot activate or read that Studio.
No consume/replace audit, membership or new generation is created. The
owner's separate frozen personal invitation, draft, media and preview expiry
stay unchanged. The ordinary eligible Studio activation still succeeds in the
same run. No external calls or real purchase occurred.

```sh
node --test tests/studio-auth-boundary.workerd.test.mjs
```

## Before any real first-test request

- Keep the invitation owner pilot separate. Confirm the exact approved
  private Studio origin, independent Studio D1 and private proof binding,
  trusted same-origin identity path with host-only cookie, and reviewed
  Studio migrations order before attaching test identities.
- Use a named approved fulfilment operator and a verified fictional
  owner/purchase; record eligibility before issue and before activation.
  Exercise the expected owner and scoped denial, including a held purchase,
  without external messages or live payment.
- Record the pinned build, binding and migration evidence, what failed,
  an owner for retest and rollback/isolation. Hosted identity, delivery
  and Phase 8 acceptance remain separate; no route or policy is changed here.

See the [Studio sign-in preflight](2026-12-22-photo-studio-signin-preflight.md)
and [operations gates](../14-operations.md). This adds only a local test and
evidence note. Nothing is granted, deployed, or approved by this change.
