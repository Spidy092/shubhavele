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
