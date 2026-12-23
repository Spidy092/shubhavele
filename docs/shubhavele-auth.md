# Shubhavele authentication verification and operation

Verified 15 December 2026 against Better Auth **1.7.30**, Miniflare **5.20261210.0**
and Workerd bundled with Miniflare. This adds one canonical Better Auth user ID for
invitations, preview allowance and payments; no production identity or sending provider was configured.

## Configuration

Application Worker only. Bind native D1 as `DB`, enable `nodejs_compat`, and apply
`workers/application/migrations/0001_auth.sql`. The Delivery Worker does not import
auth, D1 or email code.

| Binding or variable | Setting |
| --- | --- |
| `APP_ENV` | `development`, `staging`, or `production`. |
| `APP_ORIGIN` | Exact same origin serving Pages and the Application Worker routes. Use HTTPS outside explicit loopback development. |
| `BETTER_AUTH_SECRET` | Random secret, minimum 32 characters. Never put it in Pages variables, source or fixtures used outside tests. |
| `AUTH_EMAIL_OUTBOX_KEY` | A separate random secret, minimum 32 characters. This protects actionable outbox payloads with AES-GCM. |
| `AUTH_FROM`, `RESEND_API_KEY` | Verified transactional sender and provider API key. Sending requires an approved sending domain; avoid marketing permissions. |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | Configure for the correct environment and exact callback `<APP_ORIGIN>/api/auth/callback/google`. |
| `AUTH_LOCAL_DEV=true`, `AUTH_EMAIL_MODE=capture` | Loopback development only. Stores an encrypted test payload and sends nothing. No browser endpoint exposes captured links. |
| `AUTH_PRODUCTION_APPROVED=true` | Set only after approved, deployed auth, email, IP-header and CPU tests pass; otherwise production auth fails closed. |

The browser calls `GET /api/auth/capabilities` to tell whether auth methods
are configured; this is not a provider readiness probe. Verification and reset
messages go through the outbox: scheduled `runAuthMaintenance(env)` reclaims lost
leases, prunes expired payloads and retries transient failures while the token
remains useful. Resend 4xx failures other than timeout/conflict/429 terminate rather
than endlessly requeue. Quota/HTTP failure reporting stores only coarse codes,
never mail addresses, raw provider responses or tokens. Monitor the count of dead
rows, expired leases and queue age. Retain provider logs according to the approved
privacy policy. Never log raw auth URLs, request bodies, or query strings in host
traces; the reset link contains the token.

Resend Free describes **100 emails/day and 3,000/month** and does not establish a
cost or delivery guarantee. Verification, resend and recovery all consume sending
capacity. A quota-limited token may expire before quota resets; ask the customer
to request a fresh link after service recovers, not to retry an expired link. The
outbox retry schedule is bounded; successful provider acceptance is not proof of
inbox delivery. [Resend pricing](https://resend.com/pricing), [Send Email API](https://resend.com/docs/api-reference/emails/send-email),
[idempotency](https://resend.com/docs/dashboard/emails/idempotency-keys), verified 15 December 2026.

## Identity and abuse

- Native Better Auth password hashing is unchanged; required minimum 12 characters.
  Password login requires verified email; signup/verify does not automatically
  create a session. Recovery for Google-only customers creates a first password
  under the existing account, not a second account.
- Same-origin state changes, restricted return routes, strict route allowlist,
  HTTPS Secure HttpOnly host-only cookies, SameSite=Lax, and no session cookie
  cache. Successful JSON responses omit session tokens. Google is hosted,
  callback state/code and signed Google identity are validated by Better Auth.
- Implicit linking is disabled. To link Google, sign in to the existing verified
  account then initiate the explicit same-email Google flow. Different-email
  merging and linking an already-owned provider identity are not permitted.
  Google verifies the connection's identity; preview membership additionally
  requires a Gmail/Workspace claim authoritative under Google's guidance or
  a proof sent to the address by Shubhavele. Google asserting a verified address
  at an outside domain doesn't automatically establish mailbox ownership here.
  [Google backend auth](https://developers.google.com/identity/sign-in/web/backend-auth),
  [Better Auth account linking](https://better-auth.com/docs/concepts/users-accounts), verified 15 December 2026.
- One D1 conditional upsert per limiter key provides shared quotas across isolates
  for auth mutation endpoints and callback/token endpoints. Keys are HMACs, not
  raw email/IP values. Use Cloudflare's trusted connecting-IP header only on the
  intended route; keep public bypass routes disabled. Local test fallback is
  loopback-only. The only direct auth library operation in the application is
  read-only session lookup; do not add direct mutating library calls outside
  the shared limiter. Add boundary DDoS controls and monitor for write-quota
  pressure; the application D1 limiter alone doesn't stop distributed abuse.

## Evidence and limitations

`node --test tests/auth-workerd.integration.mjs` uses locally installed Node,
Workerd, actual **local D1** migrations, and fictional addresses only. The Google
host exchange is simulated by a fixture that issues a dynamically signed RS256
identity token and JWKS. A test transport simulates Resend 429/retry. Tests use the
same HTTP handlers as deployment, not a stub for D1/session state.

Verified: verification required; HttpOnly Secure host-only session cookies;
verified login and logout; Google callback and explicit linking preserve the
canonical ID, invitation, used preview slot and entitlement; rejects an unlinked
Google identity matching an existing email; non-authoritative Google email does
not claim named membership; Google-only verified user adds a password using
mailbox recovery; password rotation revokes sessions. Injecting an actual local
D1 error at the password-write stage consumed the reset token and revoked
sessions but left the old password working. Recovery was a fresh reset request,
not reusing the spent token. This is deliberately **not** an atomic rollback
claim. The outbox test observed an encrypted payload, bounded retry, stable
provider idempotency key and cleared payload after successful send.

No actual Google OAuth account, Resend delivery/quota, remote D1 interruption,
or production Worker CPU/error rates were tested. Test measurements emit local
response wall time after consuming the response body; wall time is not Workers
CPU. Re-run sign-up, wrong/correct login, change/reset and Google callback on the
actual target plan, with secure password parameters intact, before enabling
auth in production. If Free CPU cannot support those operations, report measured
evidence and obtain approval before selecting managed authentication or a paid plan.
[Better Auth native D1](https://better-auth.com/blog/1-5),
[Cloudflare Workers limits](https://developers.cloudflare.com/workers/platform/limits/),
verified 15 December 2026.

### Operational recovery

1. Diagnose provider quota versus expired token; do not replay an expired payload.
2. If the outbox key must rotate, allow pending links to finish or explicitly discard
   outstanding encrypted messages after coordinated approval; old ciphertext
   cannot be read with a new key. Require users to request fresh verification/reset.
3. If a password reset fails after revocation, verify the account still uses the
   prior password and that sessions were revoked; resend a new link through the
   standard flow. The account is not merged or recreated.
4. After D1 restore, invalidate restored sessions and reset tokens before reopening
   App routes; never clear orders or customer identity rows along with sessions.

### Live Google web-client contract (configuration, not a deployment)

For the now owner-selected root primary (23 December 2026), register an OAuth **Web application** only after actual legal/domain/access approval, with the exact redirect URI `https://shubhavele.life/api/auth/callback/google` (no final slash). Configure `APP_ORIGIN=https://shubhavele.life` and `APP_PRIMARY_HOST_TARGET=apex-primary`; it is also the only trusted app origin for this instance. If the Google client setup asks for a JavaScript origin, use `https://shubhavele.life` rather than a URL with a path. The previously planned live subdomain, www, customer delivery and pilot URLs are not aliases for this callback. The older live-primary deployment and preflight receipts remain historical evidence; an old approved policy/digest does not transfer between origins. This is the server-side hosted code flow, not Google One Tap. Keep the client secret in the app Worker's secret store, not in Pages or source.

Shubhavele asks for `openid email profile` only and does not request cumulative grants or offline access. The synthetic regression dispatches the production hostname to an in-process Worker with a disposable D1 database and locally signed fictional Google identity. It does not call the live site or Google's services. Actual credentials, console registration, consent settings, DNS/routing, hosted callback and a real owner sign-in still require verification. Never enable Cashfree as part of enabling Google sign-in.

Sources verified 2026-12-23: [Better Auth Google provider](https://better-auth.com/docs/authentication/google), [Google web-server flow and incremental authorization](https://developers.google.com/identity/protocols/oauth2/web-server), [Google OpenID Connect scopes](https://developers.google.com/identity/openid-connect/openid-connect).
