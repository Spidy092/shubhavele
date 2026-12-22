# Photo Studio verified sign-in preflight

Checked 22 December 2026. Code and local tests; no Cloudflare account inspection, production requests, hosted tests or deployment.

## Which surface is which

- The only checked-in hosted owner pilot is [`pilot/owner-studio-28@c78fd24`](https://github.com/Spidy092/shubhavele/blob/c78fd242f0d398d1e8183fe7975ae03530cbfaf7/workers/owner-pilot/wrangler.toml). Its `studio-pilot.shubhavele.life` custom domain is configured for the **invitation editor's owner test**. Its staging wrapper and single-owner policy protect application routes. The committed assets and pass-through configure `/app/`, `/api/*`, `/preview/*` and `/share-preview/*`; there is no photographer desk, activation, recipient review or Photo Studio identity binding. “Studio” in that hostname does not mean it hosts the Photo Studio.
- The Photo Studio [service contract](../../../studio-source/service/README.md) is distinct. It needs its own D1, private PROOFS, trusted IDENTITY binding and exact HTTPS AUTH_ORIGIN, plus the `/desk/`, `/activate/`, `/review/` and API routes. The review branch has local-only invitation and delivery Wrangler manifests and no committed Photo Studio hosted domain. No actual Photo Studio host or sign-in endpoint is evidenced.
- The [existing sign-in implementation](../../../workers/application/auth.mjs) uses a secure, HttpOnly, SameSite=Lax, **host-only** session cookie. It does not create a cookie for another subdomain; a private service binding alone cannot fix a missing browser session. Existing auth redirects are restricted to the configured host's `/app/`. Do not copy a signed-in browser cookie or secret from the owner pilot, broaden the cookie's Domain, use an activation fragment as a login callback, or expose auth API or registrations by deploying the fixture entry point.

## Recommendation and single decision

Approve an **exact dedicated HTTPS hostname** for the first private Photo Studio sign-in and review pilot, separate from the invitation owner pilot and public catalogue. Start with an allowlisted internal operator and one fictional purchased owner. Bring trusted auth and Studio behind a reviewed same-browser-origin entry point on that host, keeping the databases separate, and let the trusted identity service issue its own host-only cookie. Agree how the initial verified identities are provisioned; test any chosen email or OAuth provider and its exact callback before enabling external invitations. Until then, the local activation page safely instructs the owner to use the verified account and retry; it does not guess a login URL.

For a future shared-account approach, choose a documented identity-provider sign-in flow that establishes a separate Photo Studio host-only session. It is a different routing and product change, not a domain-wide cookie or a copied pilot credential.

## Staging checklist (only after approval)

1. Record the exact studio and identity origins, allowed auth methods and callback URLs, private service-binding target, synthetic operator and purchase IDs, and operator/owner allowlist in restricted deployment records. Keep customer signup unchanged.
2. Bind a dedicated Studio D1, apply `0001` → `0002` → `0003` before enabling the Worker, and bind private PROOFS. Verify that the trusted identity server's host validation accepts the configured `AUTH_ORIGIN` and that its session endpoint can be reached by the binding without public session transport.
3. Open the studio signed out. Unverified and ordinary accounts may not provision; a purchaser is denied before activation; only the intended verified owner can confirm the 24-hour link. Never transmit or retain the activation secret in the auth redirect, query, metrics, browser storage or email tooling outside the approved private channel.
4. Check for correct secure host-only cookie, wrong-host rejection, logout and expiry; validate resend, optional approved auth, withdrawal of access and matched customer/studio separation. Record exact hosted configuration and device evidence. No paid operation or general signup until separately approved.

## Runnable evidence

`node --test tests/studio-auth-boundary.workerd.test.mjs` uses the unmodified production auth and studio handlers over two actual Workerd services and separate synthetic D1 stores. A local bound router puts both behind one fictional HTTPS loopback origin, without real cookies, recipients, keys, provider requests or hosting. It exercises local email verification, real signup/sign-in cookies issued by Better Auth, verified team provisioning, rejected ordinary and unverified identities, redemption by the purchased owner, replay denial, missing or noncanonical deployment configuration, logout and durable access after fresh sign-in. The full local lane also runs this test. This proves handler and session compatibility only; it is not a hosted sign-in design approval.
