# Studio production Worker

The first release uses `https://shubhavele.life/desk/sign-in/` and
`/desk/home/` on the existing website origin. The shared Better Auth cookie
is host-only. This preserves the current authentication boundary and avoids
sharing the cookie across subdomains.

The Studio Worker has its own D1 and private proofs bucket. Its `IDENTITY`
service binding points to the live application Worker. Only the application
Worker handles `/api/auth/*`. Studio receives the narrower routes declared in
this config. Optional operations, team provisioning routes and public review
routes are outside this first release. Do not use test operator roles or
fabricated purchase records to provision production workspaces.

Run the Wrangler dry run with this configuration. Before deployment, verify
the signed-out API returns 401, email verification works on the apex, the
Studio database has the three base migrations, and the proofs bucket has no
public URL or custom domain. Agent 3 must record independent results against
the exact candidate. After deployment use an approved verified Studio account
to confirm membership, dashboard access and private media authorization.

To reverse exposure, remove only the Studio route patterns declared here.
Keep the Studio D1 and proofs bucket. Do not change application auth routes,
Pages domains or invitation delivery routes.

### Before allowing production proof uploads

Use only this manifest's dedicated Studio database. Its production migration
directory contains byte-for-byte copies of the canonical base scripts (0001–0003)
and allowance schema (0011); the regression test rejects drift. Wrangler 4.173.1
skips symbolic links during migration discovery. 0012 rejects a proof if there is no
allowance row. Other proposed migrations
0004–0010 are not part of this release. No migration creates a customer,
purchase, membership, operator, entitlement, quota, or payment.

1. Check the D1 name and ID, private bucket (no custom domain or public
   development URL), service binding, current Worker version, and apex routes.
   Record a D1 Time Travel bookmark and rehearse the additive migrations
   against a disposable restoration. Do not apply to customer or pilot D1.
2. From the repo root, use the pinned Wrangler and the same config for every
   command: `npx --no-install wrangler d1 migrations list shubhavele-live-studio --remote --config ops/cloudflare/studio-production/wrangler.json`.
   An existing three-migration database must offer **only 0011 and 0012**.
   Stop if the list differs. Apply only after review, changing `list` to
   `apply`; then list again, verify the two allowance tables and three quota
   triggers, and check `PRAGMA foreign_key_check`. Dry-run the Worker before
   any route change. Check public bucket settings independently; an R2 binding
   or a passing health check does not prove the bucket is private.
3. Keep `STUDIO_PROOF_ALLOWANCE="enabled"`. With no approved allowance, the
   normal upload endpoint rejects before writing to R2. Production also refuses
   uploads if the flag is absent; do not turn it off as a rollback. The health
   route only reports infrastructure readiness, not the existence of a usable
   Studio account. Confirm a verified, authorized Studio member before testing
   private synthetic data; never fabricate a purchase or promote an email to a
   role. Leave payments, real biometric processing and optional modules off.
4. If a smoke test fails, remove only **this Studio Worker's exact route
   bindings** and preserve DB and objects. Never roll a production D1 database
   back merely to disable a route: doing so can erase later legitimate writes.
   The additive tables/triggers are intentionally retained. Compare owner and
   signed-out access, existing customer sign-in and a known guest invitation.
