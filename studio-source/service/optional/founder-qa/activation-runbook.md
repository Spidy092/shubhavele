# Owner-only Studio rehearsal on shubhavele.life

This runbook is not an activation. One authorized release operator owns the change; a second verifies tests and target IDs. Never create a payment, edit memberships in commercial Studio, publish private invitations, or process real photos/biometrics for this rehearsal.

## 1. Gate, identity and limits

* Record reviewed commit, approved integration SHA, previous Studio Worker deployment ID, the verified account, existing routes and database identifiers separately in restricted operations records. If this is the first Studio Worker deployment and no prior version can be rolled back to, record the exact routes newly added and a tested fallback Worker deployment procedure. The customer Worker/Pages and its root routes are not replaced.
* Verify the specific owner against the apex application’s existing signed-in account. Confirm exactly one match on the actual customer-auth D1 with a **parameterized, read-only** query: `SELECT id FROM "user" WHERE email=? COLLATE NOCASE AND emailVerified=1;` (source: workers/application/migrations/0001_auth.sql). Check that the current verified session has the same user ID. Ask the owner to sign in on the apex if they have not done so. Never log/query auth tokens, collect cookies, grant by email alone, or substitute a pilot identity. Store the resulting immutable subject privately, not in GitHub.
* Record issued_by as an accountable internal operator identity, decision_ref as an authentic owner authorization reference, exact UTC start/end, max album edits, max workspace actions and max per-request bytes. Example **proposed private QA settings, not commercial terms or an issued grant**: one workspace, 24 hours after activation, 40 album edits, 100 workspace writes, 16,384 bytes per request (the album form has an additional 192-byte cap); no binary uploads. Set up a reviewed retention/cleanup schedule for this isolated fictional dataset; expiry stops access but does not erase it. If the operator does not have approved limits/retention, leave the grant unissued. Do not invent a purchase ID or a subscription.
* Check in Cloudflare that the selected account is on Workers Free, has an unused D1 slot and headroom for all existing workloads, and requires no upgrade. Free is a shared account allowance, currently 10 databases, 5 GB total, 500 MB/database, 5M rows read / 100k rows written daily; recheck at operation time. Do not activate paid resources.

## 2. Isolated database and Worker release

1. Inventory ALL D1 bindings and IDs in this account. Create a *new empty* database named `shubhavele-founder-qa` on the verified free account only when the review and authorization gates pass. If the name exists, do not reuse until its ID, contents and purpose are independently verified. Record the returned UUID. Stop if it equals any application, commercial Studio, admin, or staging D1.
2. Create a private release-only Wrangler config in the same directory as the production Studio config (to preserve relative paths). Copy the exact reviewed production config unchanged; append **only** binding `FOUNDER_STUDIO_DB` with this UUID, the dedicated database name, and `migrations_dir: "../../../studio-source/service/optional/founder-qa"`. Preserve original `DB`, `PROOFS`, `IDENTITY`, current runtime settings and routes. Confirm only migrations 0013 and 0014 are discovered for the new binding; no shared/paid migrations should appear.
3. From the pinned repo Wrangler use `wrangler d1 migrations list FOUNDER_STUDIO_DB --config <release-config> --remote` and review the target UUID and just the two filenames before `wrangler d1 migrations apply FOUNDER_STUDIO_DB --config <release-config> --remote`. Capture the new ledger and confirm no pending migrations. Via a read-only query against **founder D1 only**, verify `photo_studios` and `photo_studio_memberships` are views, no `photo_verified_purchases` table exists, both protected founder tables (grants/revocations) are present, there are zero grant rows before issue, and `PRAGMA foreign_key_check` returns no rows. Do not run counterpart paid migrations during this step. The base Studio release separately requires its reviewed quota guards and rollback evidence.
4. Dry-run the exact Worker bundle. Stage the dedicated binding on the Studio Worker with `STUDIO_FOUNDER_QA` disabled and record the version ID. Verify /desk/health and the normal customer route haven't regressed and the founder path does not disclose anything. Do not replace Worker routes, secrets, OAuth settings, or Pages to activate the lane.

## 3. Issue one controlled lease and verify

Use D1 parameter binding within the authorized ops context; never pass personally identifying values as unquoted SQL or leave generated enrollment SQL in a shared file. The following SQL is a template, not a command to execute blindly. Inputs are the already approved privately held fields; database ID is the newly distinct founder UUID:
```sql
INSERT INTO founder_qa_grants
 (id,kind,owner_subject,issued_by,decision_ref,starts_at,expires_at,max_edits,max_workspace_actions,max_payload_bytes)
VALUES (lower(hex(randomblob(16))),'founder_qa',?,?,?,?,?,?,?,?) RETURNING id;
```
Check UTC epoch seconds and caps before executing. Record only one returned 32-hex ID, in restricted operations evidence. A retry after uncertain execution must **read the known owner's grant** before issuing anything; never issue a replacement on a network timeout.

Activate only the reviewed source and settings in the Studio Worker: `STUDIO_FOUNDER_QA=enabled`, `STUDIO_FOUNDER_SUBJECT=<verified immutable subject>` (set privately in environment, not source). Verify on **https://shubhavele.life/desk/founder-qa/**: signed out cannot enter, unrelated accounts cannot enter, the verified owner sees the private workspace, makes one fictional client→project→gallery→revision→staff approval, changes a sample layout, sees no guest sharing, payment, uploads or team enrollment, and quota use matches action history. The owner should sign in personally; do not request passwords or session tokens. No internet test against another person's tenant. Production-wide Studio is not thereby approved. Keep shell/HTTP logs and user-facing evidence free of identities and secrets.

## 4. Revocation, rollback, expiry

* Immediate revocation: parameterized `INSERT INTO founder_qa_revocations(grant_id,revoked_by,reason) VALUES(?,?,?);` in founder D1 only. Confirm no rows for that grant in founder_qa_active, and ordinary owner reads and writes no longer work. Do not revoke early while the owner is testing unless the operator is rehearsing a disposable distinct test lease or stopping an incident. An expired or revoked grant cannot be reused; no silent renewal.
* Disable STUDIO_FOUNDER_QA and roll back only the Studio Worker to the recorded known-good deployment without founder access. On a first-ever Studio deployment follow the recorded fallback; remove only newly cut over routes after positively identifying prior routing. Never restore/delete customer or commercial databases to roll back a code version. D1 and R2 contents are not rolled back by a Worker rollback. Dispose of the isolated test dataset only on the agreed schedule, through a separately authorized operation; never change the paid workspace.
* If identity, lease, migrations, unauthorized-denial, quota/permissions or hosted checks disagree, leave lane closed. A passing local browser test does not prove a hosted login or deployment.

Official references checked December 24, 2026: [D1 limits](https://developers.cloudflare.com/d1/platform/limits/), [D1 pricing](https://developers.cloudflare.com/d1/platform/pricing/), [D1 CLI and Wrangler commands](https://developers.cloudflare.com/d1/cli-commands/), [Worker rollbacks](https://developers.cloudflare.com/workers/versions-and-deployments/rollbacks/). No special jurisdiction, billable region, or guaranteed zero-overage claim is implied.

## Reviewed private config builder

The separately versioned `ops/cloudflare/studio-production/founder-release-config.mjs` generates only the optional binding and fail-closed enablement variables from the exact reviewed baseline. It does not create a database, contact Cloudflare, or enroll a user. It rejects any change to the reviewed Studio manifest, inconsistent inventories, a preexisting founder database, a full free-plan inventory, and any creation other than the single new dedicated database. It validates existing D1 names/IDs against the checked-in customer, staging and Studio manifests. No account subject or runtime identifier for the founder database is committed.

After all authorization and independent release checks, in the pinned checkout use the repo's Wrangler 4.173.1, with a properly authorized operator session:

```sh
umask 077
C0=ops/cloudflare/studio-production/wrangler.json
# Save inventories in a restricted, non-repository directory.
wrangler d1 list --json --config "$C0" > "$PRIVATE_OPS/before.json"
# Recheck current Free plan, headroom, the correct account, and name absence.
# This single new resource is the only allowed creation; stop on a permission denial.
wrangler d1 create shubhavele-founder-qa --location apac --config "$C0" --update-config=false
wrangler d1 list --json --config "$C0" > "$PRIVATE_OPS/after.json"
node ops/cloudflare/studio-production/founder-release-config.mjs "$PWD" "$PRIVATE_OPS/before.json" "$PRIVATE_OPS/after.json" off
C=ops/cloudflare/studio-production/.founder-off.wrangler.local.json
wrangler d1 migrations list FOUNDER_STUDIO_DB --config "$C" --remote
# Only when the two migration names and UUID have independently matched:
wrangler d1 migrations apply FOUNDER_STUDIO_DB --config "$C" --remote
wrangler d1 migrations list FOUNDER_STUDIO_DB --config "$C" --remote
wrangler deploy --dry-run --config "$C"
# After checking prior deployment and routes, then only with explicit live release approval:
wrangler deploy --config "$C"
```

The unused founder database remains inert with the flag disabled. Verify health of the customer application and Studio, and unauthenticated denial on the founder path before considering phase 2. The founder-specific readiness check is the two read-only views, absence of any purchase table, zero grant rows before issue, and zero FK errors. Asia-Pacific is only a location hint for an isolated fictional test dataset, not a data residency commitment.

Once the **specific existing apex account** and the current verified subject are independently confirmed, and the release operator approves phase 2, record the separately approved owner-only limits and retention according to section 1; its 24-hour / 40-edit / 100-write / 16,384-byte example remains a proposal, never automatic authorization. Without the approved limits and retention, leave the grant unissued. Issue the typed grant exactly once using D1's documented bound-parameter API and the decision reference. Generate the `on` configuration using the same restricted before/after inventories (retain both; do not create another database on retry) and the independently held private environment variable `SHUBHAVELE_VERIFIED_OWNER_SUBJECT`; never print or commit this value. The builder cannot itself verify an account or approve a grant. Its 0600 local output is ignored by Git and must never be added to a release commit. Dry-run and deploy the `.founder-on.wrangler.local.json` only under the approved live scope.

For owner testing, first sign in at **https://shubhavele.life/app/** and visit **https://shubhavele.life/desk/founder-qa/**. The ordinary paid Studio dashboard at `/desk/home/` does not inherit this limited grant.

The current deployment version and underlying route snapshot must be retained in restrictive operations evidence. If setup is the first Studio deployment, the fallback is removal of only freshly introduced Studio-specific routing. Never delete data or change another Worker to undo founder exposure. Test the config generator with `node --test ops/cloudflare/studio-production/founder-release-config.test.mjs` before operational use.
