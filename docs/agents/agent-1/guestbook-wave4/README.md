# REQ-076 · Guestbook rehearsal

[Owner record, 25 Dec 2026, 16:36 IST](https://github.com/Spidy092/shubhavele/issues/111#issuecomment-8064258260) · [Path reservation](https://github.com/Spidy092/shubhavele/issues/111#issuecomment-8066187739)

“Messages only, owner approves.” Optional and off by default. No photos, guest identifiers, RSVP, analytics, links, contact lookup or automatic publication. D07 remains separate. The server only accepts a local rehearsal policy. No production routes, bindings, migration runner, deployment or shared UI changed. #166 is independent presentation evidence.

## Proposed mount for controller and shared file owners

1. Application owner — add one exact handler before the general invitation handler for GET/POST `/api/invitations/:id/guestbook`. Use the existing authenticated, verified customer session and existing same-origin protections. Pass the internal invitation ID and account context. No manual role overrides. The `x-invitation-context` header only detects stale account state. The D1 owner, verified account and independent direct ownership decision must all match. Reject Studio invitations until the designated customer and transfer contract is established.
2. Delivery owner — handle only GET/POST `/i/:publicId/guestbook` under the invitation origin. Preserve the scoped cookie and forward through a private service boundary. Never accept forwarded authority headers from the browser. Derive the current canonical publication from the existing delivery source and require the same public ID, revision, generation, live kind, unexpired status and access policy. D1 publication_live alone cannot prove currency. For controlled access call `resolveControlledInvitationAuthority(request, env, publicId, ctx.generation)` from #47 on every check. Missing proof or unknown mode must deny. No legacy fallback. Keep existing CSP and protected media controls. Any new script/connect policy needs separate review.
3. Both dispatchers can use the following minimal interface, with view and decoded id selected by the route. Use the application DB primary. The harness exercises this boundary with synthetic adapters. It separately exercises the actual #47 resolver with a dedicated access D1. No real account or public delivery route is wired.

```js
import { guestbook } from './guestbook/service.mjs'
return guestbook(request, env.DB, {view, id}, policy)
```

Policy is server-owned. Supply an exact trusted origin, mode `local-rehearsal`, immutable D10 policy ref, consent display text, positive integer max (trimmed Unicode code points), bytes (whole JSON), page and ttl (ms). Change ref whenever the terms change. No built-in limits or legal text. Require all five adapters.

| Adapter | Required evidence |
| --- | --- |
| identity(request) | Existing getIdentity result with id and emailVerified |
| direct(ctx) | Current direct customer ownership including invitation provenance |
| delivery(request, ctx) | Authoritative delivery decision above, including any required current invite grant |
| admit(request, ctx, key) | Approved abuse and capacity limits with retry handling |
| ready() | Current access, erasure and restore controls healthy, no recovery in progress |

Context includes site, owner, generation and revision, for trusted use only. Bind adapter decisions to the route id. Boolean gates require literal true. Use the policy version and locale approved together. Test values in tests/guestbook/harness.mjs are fictional, including cookies. Never use those adapters outside the test.

4. Invitation template and dashboard owners — append a dedicated empty section after static content, import panel.css and call the module from the existing bundle. Leave event information available without JS. Apply approved invitation colors via --guestbook-paper and --guestbook-ink. Pass account and invitation title only in the owner shell. Dispose before switching account or invitation. Wire subscribe to current access, publication and moderation invalidations and return an unsubscribe function. Without those signals, existing open tabs revalidate on refresh, interaction or visibility changes, with no cross-device push guarantee.

```js
import {mountGuestbook} from './lib/guestbook/panel.mjs'
import './styles/guestbook/panel.css'
const dispose = mountGuestbook(section, {endpoint, locale, reviewed, subscribe,
  ...(isOwnerView ? {account: identity.id, invitation: title} : {})})
```

SYS-A — D03 resolveLocale selects the resource. locales.mjs lists English and draft Kannada/Hindi strings. Supply reviewed[locale] with reviewRef and complete text keyed by the inventory after fluent and host review. Otherwise the entire panel uses English and lang=en. Customer text is preserved as text with automatic direction. Consent comes only from policy.

## Protocol and lifecycle

GET returns version, consent, max, items and next. Guest rows contain body alone. Forward next as after, restart on conflict. The cursor is random and unrelated to submission keys. Ascending sequence is stable across removals. Refresh from the beginning to see earlier pending messages approved later. Owner GET supports state=pending, approved or history and returns counts, generation, policy and enabled. History shows terminal state and time. The internal event stream holds transitions without bodies.

POST exact JSON forms all carry a fresh UUID key and current book version. Retry unchanged requests with the same key. Configuration also needs generation and boolean enabled. Guest submission needs body and consent=true. A 202 acknowledges receipt only. Owner action needs message id, expected message version and target state. Pending can become approved or rejected. Approved can become removed. Any non-deleted state may become deleted. No reverse transitions. Reject/remove/delete clear text in the same statement that triggers history. Conditional updates guard invitation, current owner, scope and versions. Stale actions yield 409. Configuration retries can yield 409 and reload. Malformed inputs yield 400, denied or unavailable 403/404, throttling 429 and missing dependencies 503. Responses are private and uncached. No service logs or draft storage. Retry state lives only in the open page.

Disabling hides public reads and submissions. Re-enabling the same scope resumes eligible messages. A new generation, revision, policy or owner requires reconfiguration and cannot see the prior queue. Retire prior scopes through D10. Prevent reuse of publication generations or ownership epochs after transfers. Leave transfers disabled until this is enforced.

## D10 recovery and rollback

Agent 3 review requested via #111. No RSVP erasure tables are shared. Read suppressionPage(currentDb, after, limit) only in trusted maintenance, starting at zero. Durably checkpoint IDs independently of the restore set before advancing the cursor or purging expired rows. Hold ready false through restore. Replay all applicable IDs with reconcile(restoredDb, ids, nowMs), which also expires messages and history. Replay is idempotent. Validate the latest checkpoint, publication state, consent, ownership and revoked access before reopening. Never rely on a restored checkpoint alone. The test copies a pre-removal snapshot into a second local D1 and checks replay there. Independent durable export, backup horizon, scheduler, retention categories, privacy request authority and recovery sign-off remain operational dependencies. Do not reopen on a missing feed or interrupted replay.

Only in disposable application D1 after invitations and publication_live, apply workers/application/optional-migrations/guestbook/0001.sql. To reverse, remove the mounts first, keep service inactive and use sibling rollback.sql.txt only on disposable data. This destroys guestbook rows. SQLite tests apply, reverse and reapply while retaining invitations. Reverting the isolated source requires no shared routing rollback today.

## Local evidence

Run with pinned dependencies and a Playwright Chromium installation or set PLAYWRIGHT_CHROMIUM_EXECUTABLE. Use node --test tests/guestbook/journey.test.mjs. GB_CAPTURE=1 refreshes only these four captures. The test host supplies the page shell and static assets while requests reach Workerd. It tests 320, 360, 390, 768 and 1440 CSS pixels, 200% text sizing, reduced motion, keyboard submission, named controls, lost acknowledgement and retry. This does not constitute assistive technology, fluent-speaker, template or controller acceptance.

| View | Mobile | Desktop |
| --- | --- | --- |
| Guest | [320](guest-320.png) | [1440](guest-1440.png) |
| Owner | [320](owner-320.png) | [1440](owner-1440.png) |
