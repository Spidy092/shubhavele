# `workers/operator-access` — Production `OPERATOR_ACCESS` Service

Private service-binding-only Worker (`workers_dev = false`, `preview_urls = false`). It enforces session-bound, MFA-verified operator authorization for Super Admin (`/admin/`, `/admin/customers/`, `/admin/audit/`, `/admin/mfa/`, `/api/super-admin/*`) and Studio team administration (`/activate/team/*`, `/api/team/*`).

## Security Properties

- **Dedicated D1 database** (never reuse `shubhavele-live-app` or `shubhavele-live-studio`).
- **No default operators, no default passwords, no open registration.**
- **Mandatory Cloudflare Access edge identity + email cross-check** (`ACCESS_ISSUER` / `ACCESS_AUD` from `70695d8`): `user.email` must match the verified Access JWT `email` claim (`operator_identity_mismatch` `403`).
- **Self-contained RFC 6238 TOTP MFA** (`totp.mjs`, additive `migrations/0002_totp_mfa.sql`, zero dependencies, Web Crypto HMAC-SHA1, 6 digits, 30s step, `±1` skew):
  - Secrets stored **encrypted at rest** with AES-256-GCM using Worker secret `OPERATOR_TOTP_KEY` (32-byte base64).
  - **Atomic replay protection** via compare-and-set on `operator_mfa_state.last_totp_step`.
  - **Brute-force lockout** (5 failed attempts → 15-minute lockout).
  - **Atomic grant mint + audit commit** (fails closed with `503 operator_audit_unavailable` if audit write fails).
  - Mints **30-minute session-digest-bound grants** strictly limited to `operator_subject_scopes`.
- **Fail-closed audit & atomic revocation** (`70695d8`): allowed reads stop (`503`) if audit write fails; revocation commits grant/subject deactivation and audit record in one `DB.batch`.
- **Immutable append-only audit log** (`operator_audit_log` protected by `BEFORE UPDATE` and `BEFORE DELETE` triggers). Zero raw cookies, tokens, emails, TOTP secrets, or passwords stored.
- **Internal hostname check:** accepts `https://operator.internal/*` only via Cloudflare Worker service binding.

## Bindings & Secrets Required (Agent 4 Deployment)

On `shubhavele-live-operator-access` (see `wrangler.template.toml`):
- D1 binding `DB` → dedicated `shubhavele-live-operator-access` (apply `migrations/0001_operator_access.sql` and `migrations/0002_totp_mfa.sql`)
- Secret `OPERATOR_TOTP_KEY` → random 32-byte key, base64-encoded (`openssl rand -base64 32`)

On `shubhavele-live-application`:
- Service binding `OPERATOR_ACCESS` → `shubhavele-live-operator-access`
- Var `SUPER_ADMIN_ENABLED = "true"` (leave unset to keep `/admin/` disabled as `404`)
- Required vars `ACCESS_ISSUER` (`https://<team>.cloudflareaccess.com`) and `ACCESS_AUD` (per `70695d8` mandatory edge JWT check)
- Route patterns: `https://shubhavele.life/admin`, `https://shubhavele.life/admin/*`, `https://shubhavele.life/api/super-admin/*` (plus `/activate/team/*`, `/api/team/*` when `STUDIO` is attached)
- Optional: service binding `STUDIO` → `shubhavele-live-studio` (requires active `user.id` in Studio's `photo_team_operators` table as well; both Workers fail closed independently)

## Operator Enrollment Procedure (Out-of-Band by Agent 4 / Owner)

1. Owner signs up and verifies email via `https://shubhavele.life/app/`.
2. Agent 4 independently confirms the immutable Better Auth `user.id` with the owner.
3. Encrypt a Base32 TOTP secret via stdin (never pass plaintext secrets as CLI args):
   `OPERATOR_TOTP_KEY="<b64-key>" node workers/operator-access/encrypt-totp-secret.mjs`
4. Enroll subject, explicit allowed scopes, and encrypted MFA secret in `shubhavele-live-operator-access`:
   ```sql
   INSERT INTO operator_subjects (subject, role, active, mfa_enrolled_at, enrolled_by, created_at)
   VALUES ('<USER_ID>', 'super_admin', 1, <NOW_EPOCH_MS>, '<PROVISIONER>', <NOW_EPOCH_MS>);

   INSERT INTO operator_subject_scopes (subject, action, granted_by, granted_at) VALUES
     ('<USER_ID>', 'dashboard.read', '<PROVISIONER>', <NOW_EPOCH_MS>),
     ('<USER_ID>', 'customer.read', '<PROVISIONER>', <NOW_EPOCH_MS>),
     ('<USER_ID>', 'audit.read', '<PROVISIONER>', <NOW_EPOCH_MS>),
     ('<USER_ID>', 'studio.manage', '<PROVISIONER>', <NOW_EPOCH_MS>),
     ('<USER_ID>', 'operator.revoke', '<PROVISIONER>', <NOW_EPOCH_MS>);

   INSERT INTO operator_mfa_state (subject, totp_secret_enc, updated_at)
   VALUES ('<USER_ID>', 'v1:<IV_B64>:<CT_B64>', <NOW_EPOCH_MS>);
   ```
5. Owner visits `https://shubhavele.life/admin/` (through Cloudflare Access) → signs in via `/app/?entry=admin` → redirected to `/admin/mfa/` → enters 6-digit authenticator code → receives 30-minute session-bound grants for enrolled scopes only.
6. **Lock / Revocation:** Click **Lock admin session** (`POST /admin/mfa/lock`) to drop session grants atomically, or call `POST /api/super-admin/operators/revoke` (`{ "target": "<USER_ID>", "revokeSubject": true, "reason": "..." }`) with an active `operator.revoke` grant.
