# Private customer TEST rollout

Release Ops must confirm the existing customer staging D1 ID against pilot.jsonc and identity.jsonc and authorize a snapshot before migration. Confirm separate private TEST buckets for DRAFTS and PUBLISHED_HTML, approve MAX_UPLOAD_BYTES, MAX_IMAGE_DIMENSION and MAX_IMAGES_PER_INVITATION, and set them as pilot variables. Keep public bucket access off. Review account and CPU limits. Use the fixed APP_ORIGIN in pilot.jsonc for every callback. Keep Pages for static review.

1. Protect the entire staging hostname with Cloudflare Access and a named tester allowlist. Set ACCESS_ISSUER to the exact HTTPS team origin without a trailing slash and ACCESS_AUD to the application audience. The gateway validates Access signatures. Set all secrets via Wrangler secret put with the corresponding --config. Use a shared random TEST BETTER_AUTH_SECRET on identity and pilot, a separate AUTH_EMAIL_OUTBOX_KEY, approved AUTH_FROM and TEST RESEND_API_KEY on pilot. Use at least 32 random bytes for each key. Optional Google needs both GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET and the exact /api/auth/callback/google on that origin.
2. Run from the repository root. Inspect and apply only the six application migrations with Wrangler using the command below. Verify the ledger, PRAGMA integrity_check and PRAGMA foreign_key_check. Deploy the private identity service first. Agent 2 must bind IDENTITY to shubhavele-identity-test, AUTH_ORIGIN to APP_ORIGIN, and separate Studio DB and PROOFS to shubhavele-studio-test. Require Agent 2 migration evidence before routing.
3. Require the approved operator service shubhavele-operator-access-test. Enroll the owner through /app/ and verify the mailbox. Independently confirm the immutable Better Auth user ID with the owner. The approved service administrator must register that ID, require MFA and issue session-bound dashboard.read and separately approved studio.manage grants using the existing OPERATOR_ACCESS contract. Recovery requires revoking old grants and sessions, independently confirming the owner, then re-enrolling MFA. Record each decision. Absence of a named owner, service or MFA denies console access.
4. After binding approval, run the following in order with authenticated Wrangler. Review the dry run before deploying.

```sh
npm exec -- wrangler d1 migrations list DB --remote --config deploy/customer-staging/pilot.jsonc
npm exec -- wrangler d1 migrations apply DB --remote --config deploy/customer-staging/pilot.jsonc
npm exec -- wrangler deploy --config deploy/customer-staging/identity.jsonc
SHUBHAVELE_PRIVATE_PILOT=1 npm run build:customer-staging
node deploy/customer-staging/verify-assets.mjs
npm exec -- wrangler deploy --dry-run --config deploy/customer-staging/pilot.jsonc
npm exec -- wrangler deploy --config deploy/customer-staging/pilot.jsonc
node deploy/customer-staging/verify-host.mjs
```

Supply only an Access session cookie via protected TEST_ACCESS_COOKIE for the signed-out probe. Verify email registration, logout, recovery, private upload after reload, denial from another account, Studio membership and MFA revocation with fictional fixtures. Keep payment and publication disabled. Roll back to the recorded previous Worker version with Wrangler rollback using the pilot config. Retain D1, private buckets and Access protection. Recheck disabled capabilities and blocked writes. Never reverse migrations by deleting data.
