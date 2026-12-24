# `workers/operator-access` — Production `OPERATOR_ACCESS` Service

Private service-binding-only Worker (`workers_dev = false`, `preview_urls = false`). It enforces session-bound, MFA-verified operator authorization for Super Admin (`/admin/`, `/api/super-admin/*`) and Studio team administration (`/activate/team/*`, `/api/team/*`).

## Security Properties

- **Dedicated D1 database** (never reuse `shubhavele-live-app` or `shubhavele-live-studio`).
- **No default operators, no default passwords, no open registration.**
- **Session-token SHA-256 digest binding** (`operator_grants.session_digest`): stolen/replayed grant IDs or raw cookies without matching active grant fail closed (`403`).
- **Mandatory MFA enrollment & verification** (`operator_subjects.mfa_enrolled_at IS NOT NULL` and `operator_grants.mfa_verified = 1`).
- **Immutable append-only audit log** (`operator_audit_log` protected by `BEFORE UPDATE` and `BEFORE DELETE` triggers). Zero raw cookies, tokens, emails, or passwords stored.
- **Internal hostname check:** accepts `https://operator.internal/*` only via Cloudflare Worker service binding.

## Bindings Required (Agent 4 Deployment)

| Binding | Type | Notes |
|---|---|---|
| `DB` | D1 database | Dedicated `shubhavele-live-operator-access` database (apply `migrations/0001_operator_access.sql`) |

On `shubhavele-live-application`:
- Service binding `OPERATOR_ACCESS` → `shubhavele-live-operator-access`
- Var `SUPER_ADMIN_ENABLED = "true"` (leave unset to keep `/admin/` disabled as `404`)
- Mandatory: `ACCESS_ISSUER` (`https://<team>.cloudflareaccess.com`) and `ACCESS_AUD` for the dedicated operator Access application, with a verified MFA-required policy and **no bypass/service-token allow path**. Protect all administrative routes including Studio team administration. The Worker verifies issuer, audience, token type and email against the independently verified application session; the JWT alone does not attest to the MFA policy.
- Optional: service binding `STUDIO` → `shubhavele-live-studio` (to enable Studio team administration delegation)

## Operator Provisioning Procedure (Out-of-Band by Agent 4 / Owner)

1. Owner signs up and verifies email via `https://shubhavele.life/app/`.
2. Agent 4 independently confirms the immutable Better Auth `user.id` with the owner.
3. Independently verify fresh MFA for this operator **and this session** against the dedicated Access policy before recording enrollment or issuing any grant. Do not collect or paste raw session cookies into chat or shell history. If authentic MFA evidence cannot be tied to this session, or the policy is not configured and independently verified, do not issue grants or enable the console. Enroll in `operator_subjects` (with verified MFA timestamp `mfa_enrolled_at` in UTC epoch ms):
   ```sql
   INSERT INTO operator_subjects (subject, role, active, mfa_enrolled_at, enrolled_by, created_at)
   VALUES ('<USER_ID>', 'super_admin', 1, <MFA_ENROLLED_EPOCH_MS>, '<PROVISIONER>', <NOW_EPOCH_MS>);
   ```
4. Issue short-lived, action-specific, session-bound grant (compute SHA-256 hex digest of the active Better Auth session cookie token — never log the raw token):
   ```sql
   INSERT INTO operator_grants (id, subject, action, session_digest, mfa_verified, issued_by, issued_at, expires_at)
   VALUES ('<UUID>', '<USER_ID>', 'dashboard.read', '<SHA256_HEX>', 1, '<PROVISIONER>', <NOW_MS>, <EXPIRES_MS>);
   ```
   Repeat for explicitly approved actions (`customer.read`, `audit.read`, `studio.manage`, `operator.revoke`). The `session_digest` is the lowercase hex SHA-256 of the exact cookie value sent in `__Secure-better-auth.session_token` (or `better-auth.session_token`).
   For Studio team operations (`/activate/team/*`, `/api/team/*`), the operator's Better Auth `user.id` must also be active in `shubhavele-live-studio`'s `photo_team_operators` table; both services fail closed independently.
5. **Revocation / Recovery:** Set `operator_grants.revoked = 1` (and `operator_subjects.active = 0, revoked_at = <NOW_MS>` for full deactivation), call `POST https://operator.internal/revoke` with a valid `operator.revoke` grant, or call `POST /api/super-admin/operators/revoke` with `{ "target": "<USER_ID>", "revokeSubject": true, "reason": "..." }` from an active operator session. Re-enrolling requires fresh MFA verification.

Rollback: disable the application flag, restore the prior application Worker version/configuration, and remove the new routes/bindings where applicable. Preserve the dedicated operator database and audit history; do not roll back production customer tables. Confirm ordinary sign-in is unchanged and administrative calls cannot reach the new handler. Verify the MFA policy (https://developers.cloudflare.com/cloudflare-one/access-controls/policies/mfa-requirements/) separately from the application token (https://developers.cloudflare.com/cloudflare-one/access-controls/applications/http-apps/authorization-cookie/application-token/).


## Native owner read-only dashboard (opt-in candidate; not activated)

The native application MFA implementation uses Better Auth 1.7.30. Do not install a second OTP verifier, duplicate factor secrets or expose a raw-code endpoint on `/admin/`. Existing Access-based operator admission remains unchanged unless the application is explicitly switched to native-owner mode. An explicitly configured REQUIRE_CLOUDFLARE_ACCESS=true refuses the native-only mode; switching a live configuration is a separate reviewed operation.

**Native mode is limited to GET/HEAD /admin/ and /api/super-admin/summary.** It neither grants customer directory/audit history access nor authorizes Studio staff management or any other write. The recovered customer and audit HTML views retain their existing Access-mode action checks. Do not approve these broader scopes merely to test the screen.

Release gates (all separate from the default-disabled source patch):

- Verify the exact owner app subject and email, provision the app's optional native-factor migration, and complete the approved private enrollment ceremony described in `../application/optional-migrations/operator-native-totp/README.md`. No identities or scope rows are seeded.
- Verify that the Operator Access Worker has no public route, no workers.dev endpoint, and only the intended trusted application service binding can reach it. The private adapter receives server-resolved receipt claims, never raw cookies, OTP codes, or caller-supplied proof. Its trust boundary is the private binding, not the string "operator.internal".
- Apply `0001_operator_access.sql` and additive `0002_native_dashboard.sql` to the **dedicated operator-access D1 only**, after backup and isolated preflight. Do not apply to the app or Studio DB. Only after confirmed enrollment, privately provision the same immutable subject in `operator_subjects` with role super_admin and the actual enrollment time. Obtain explicit approval for the native dashboard.read scope and create `operator_native_dashboard_scopes(subject,granted_by,granted_at)` with the real authorization time. No legacy grant insertion is needed.
- Only after independent review, configure the application: SUPER_ADMIN_ENABLED=true, OPERATOR_MFA_MODE=native-owner, OPERATOR_TOTP_ENABLED=true, and OPERATOR_TOTP_OWNER_ID equal to the provisioned subject. Configure the dedicated operator Worker: OPERATOR_NATIVE_DASHBOARD_ENABLED=true and OPERATOR_NATIVE_OWNER_ID equal to that same subject. The app has to be on the approved HTTPS production apex with password auth enabled. Neither set of flags is changed in this commit.
- Require a fresh password challenge followed by the verified library TOTP factor. Setup, OAuth, existing-session verification, backup codes, stale tokens and trusted-device state do not constitute native administrative assurance. Each request re-resolves the current app receipt, records a durable conditional audit insert against the active explicitly scoped operator in the second database, and rechecks the app receipt. Proof lasts at most five minutes. No native session grant is minted.
- Validate actual authenticated owner and ordinary-user denial on the hosted route after activation. Confirm no cross-domain access, no new scopes, provider auth unchanged, audit append-only, and immediate denial after owner scope revocation or receipt/session invalidation. The two D1 databases are not a distributed transaction; authorization is a point-in-time read decision, not a continuing grant.
- Recovery/rollback: disable both native and Super Admin activation flags rather than falling back to legacy grants; revoke the native dashboard scope, deactivate private subject provisioning if appropriate, invalidate app proof/session and preserve audit history. Full operator deactivation retires the native dashboard scope; subject reactivation alone does not restore it. A fresh scope authorization time and fresh MFA are required. Owner factor loss recovery remains a separately authorized, out-of-band operational process.

### Reconciliation evidence (24 December 2026)

Compared Antigravity candidate 8603b92e721541ee7b9b6fa49dd0f8d76db32381 with its exact parent 2ec7219dbf07be60a86adcabbae2157ed975151e. Reused the server-rendered, action-scoped views, shared styling, escaped search and favicon links on current main 57d452155d2959c300120d802a27d3cce06b919a. Did not adopt the custom OTP verifier, secret encryption command, its independent secret storage or 30-minute automatic grant-minting workflow. Its failed-attempt update and lockout check are not atomic; verification, counter consumption and grant issuance lack an unchanged subject/scope/secret fence spanning the changes. The existing verified Better Auth challenge foundation avoids another secret store and remains the sole native MFA implementation. Reference: [Better Auth two-factor plugin](https://better-auth.com/docs/plugins/2fa), verified 24 December 2026. The separate deployment-enrollment UI is reviewed independently.

Local synthetic test command:
```sh
node --test tests/operator-native-totp.workerd.test.mjs tests/super-admin.workerd.test.mjs tests/auth-workerd.integration.mjs
```
20 tests passed, zero failures or skips (18.64 seconds on the isolated test copy; exact source and disposable D1, pinned Better Auth package). Includes actual library credential challenge, native owner read-only route, private scope grant chronology, no Access fallback, denied broader routes, existing Access views with escaped customer fields and literal wildcard searches, owner reactivation denial and durable audit outage. No actual administrator, camera, real payments, or hosted acceptance was exercised. No production configuration or database has been changed. Full-repository CI and independent UI/release review remain required.

Chromium visual follow-up: rendered the actual local fixture responses for dashboard, customer directory and audit log at 320/360/390/768/1440 (15 views). Initial narrow tables escaped viewport overflow detection but visually broke labels into individual letters. Fixed a readable minimum table width, explicit scroll cue, keyboard-focusable horizontal region and narrow overflow containment. The 15 corrected fixture views showed no document overflow, external requests or page errors; verified the two narrow table regions scroll while keyboard-focusable and inspected the customer mobile capture. The 13 final native/admin test results (excluding unchanged 7 auth regression cases already run above) passed, zero failures/skips. This is local fixture evidence, not an authenticated hosted browser session or owner visual sign-off.
