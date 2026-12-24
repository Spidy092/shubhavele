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
