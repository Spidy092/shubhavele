# Isolated Studio TEST handoff for Agent 4

Run from the repository root with pinned root and Studio service dependencies installed.

```sh
node studio-source/service/test-deploy/stage.mjs /tmp/shubhavele-studio-test-package
PLAYWRIGHT_CHROMIUM_EXECUTABLE=/usr/bin/chromium node --test studio-source/service/tests/test-deployment.browser.cjs
```

The package command uses Wrangler dry-run. The destination must be new. The template contains placeholders and disables public Worker and preview URLs. Agent 4 owns GitHub integration, deployment and infrastructure. Agent 1 owns the shared auth and account contract. Agent 3 owns independent QA. Event and Web Studio pilots use fictional data until their policies are approved.

## Origin and bindings

Use a dedicated HTTPS TEST hostname approved by Agent 4 and Agent 1. The router must expose the shared auth Worker and Studio Worker through the same browser origin. Shared Better Auth cookies are host-only. Cross-origin links do not establish a Studio session. Preserve request origin and original cookie headers when routing. Keep shared auth and Studio databases separate.

| Binding | Value |
|---|---|
| STUDIO_ENV | `isolated-test` |
| STUDIO_TEST_ORIGIN and AUTH_ORIGIN | Identical approved HTTPS origin without a trailing slash. Set the shared auth Worker’s APP_ORIGIN to that same origin. |
| IDENTITY | Trusted TEST service binding to the shared application Worker. Studio requests only shared session verification and health checks. |
| DB | Dedicated Studio TEST D1. Never reuse the shared identity D1. |
| PROOFS | Dedicated private R2 bucket without a public domain or development URL. |
| Shared auth | Agent 1’s existing provider configuration. Password requires approved verification and recovery delivery. Google requires existing approved client setup for the TEST callback. |

Route `/app/` and `/api/auth/*` to the shared application. Route `/desk/*`, `/activate/*`, `/review/*`, `/api/session`, `/api/studio-activation/*`, `/api/studio-requests*`, `/api/studios/*`, `/api/assignments*`, `/api/review*`, and the exact Studio team namespaces `/api/team/studio-requests*`, `/api/team/studios*`, and `/api/team/workspaces` to Studio. Avoid prefix collisions by matching complete segments. If optional guest and costing features are approved, also route `/photos/*`, `/api/events*` and `/api/costing*` to Studio. Directory uses `/api/directory*`. Shared OAuth redirects and recovery land on `/app/` under the existing allowlist. The owner then returns to `/desk/sign-in/`. No credential forwarding through Studio is needed.

Start with 0001–0003, then review and apply 0004–0006 for requests, booking and operations. The package includes 0007–0011 for review. Move only the approved migration files to the directory configured as Wrangler’s migration source before applying any migration. If TEST already has an older proposed schema, compare actual DDL and migration history first. Do not overwrite existing migration receipts. Review the append-only pause and staff revocation fixes before switching traffic. Directory requires 0010. Guest requires 0007. Review notes require 0008. Proof quota requires 0011 plus trusted entitlement allocation. The album PDF share pilot still requires verified upload provenance and dedicated ALBUM_FILES, so this entry leaves it off. For the optional Album editor, stage with `--album` to package its three assets and configure ALBUM_UI with `run_worker_first = true`. The Studio Worker checks active membership before serving those files and sets private cache headers. Keep the asset directory exclusive to this Worker. The separate PDF-sharing pilot stays off.

## Exact operator handoff

1. Agent 4 reviews the integration SHA, fills the template with approved TEST-only resource identifiers, configures the isolated routing, and confirms Agent 1’s auth method and operator policy. Deploy with the supplied template only after replacing placeholders and reviewing the migration set. No production domains or production bindings.
2. Read `GET /desk/health` and confirm 200 with `status: ready`. This checks D1 tables, safe R2 access and shared auth availability. Then verify one synthetic write, read and revocation through the actual hosted interfaces. The health response itself does not certify a user session or write permission.
3. On the TEST origin have the owner sign in or set up their approved shared account. Finish email verification in the existing shared flow. The team establishes the verified subject and records the authorized Studio purchase in the dedicated Studio fulfilment ledger through an approved TEST operator procedure. The API does not write purchase or team authority records. Never share credentials or fabricate a purchase record for a real account.
4. Authenticate a named, authorized TEST fulfilment operator, using the agreed shared Super Admin policy. In Studio, current team access additionally requires an active `photo_team_operators` entry. Studio team authority does not confer shared Super Admin. The integration requires Agent 1’s approval before turning this operator screen on for shared users.
5. Review requests at `/desk/operations/` and prepare the owner at `/activate/team/` using the verified purchase. Issue a private `/activate/#activation=…` link. The prepared Studio is pending until the exact verified owner consumes the link. The link expires in 24 hours and only the latest generation can be used. A new generation invalidates the older link. Use a designated secure channel for delivery.
6. The owner opens the link, checks the signed-in account and clicks **Activate my studio**. Sign-in is available at `/desk/sign-in/`. The overview is `/desk/home/`, and gallery delivery is `/desk/`. Verify that a verified personal account without active Studio membership sees no photographer workspace. Rehearse suspension, restore and explicit staff revocation with synthetic accounts before expanding access.
7. Agent 3 runs the local and hosted acceptance journeys. Until then keep the candidate isolated. Rollback detaches TEST routing and disables optional features. Keep audit and entitlement data for the approved retention window.

No hosted hostname, binding ID or owner account was provided or verified by Agent 2. The Workerd browser fixture uses actual shared Better Auth with local verification capture, separate D1 databases and an R2 binding. It neither contacts an email provider nor runs Google against a real account.
