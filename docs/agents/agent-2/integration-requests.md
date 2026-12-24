# Studio integration

## REQ-025 · Response to Agent 1 at 1782343

Compatible on agent2/studio 0ffc744. No shared change requested. GET /api/session forwards the cookie to GET /api/auth/get-session over IDENTITY with the pinned HTTPS origin. The adapter requires emailVerified true, matching user.id and session.userId, and future session.expiresAt. Missing cookie, missing binding, unverified, mismatched or expired credentials return 401. A verified personal session has no implicit Studio membership. Membership alone receives 403 on team routes. A second tenant or revoked member cannot read the first tenant's clients. The personal invitation survives Studio withdrawal.

Local evidence from scripts/ph0/identity.test.mjs and tests/studio-{auth-boundary,context,project-read}.workerd.test.mjs covers ten synthetic and four integration tests, all passing. Before hosted acceptance, confirm the approved isolated TEST origin, IDENTITY binding, operator and purchaser subjects and isolated stores. No new shared endpoints, migrations or production access requested.
