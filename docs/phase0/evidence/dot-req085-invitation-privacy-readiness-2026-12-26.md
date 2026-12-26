# REQ085 · Owner privacy readiness only, native local observed metadata (26 Dec 2026 IST)

Owner #111 8099248744 approves optional configurable password protection, owner choose/change/revoke, initial 1-hour guest unlock configurable, all old aliases respect current access. Scope is policy intent, not actual role, password, credential or release. Root separately reserved these three new read-only local engineering paths; no existing source, schema, live operation, route, main/tracker/deployment. Current main6f8d1b8eb08aaf8ad6eb28601f76804e07bfa9f0. Existing merged #47 b98f55c901ab30599a2a3f4b06324dca464b2d53 optional delivery entry33a78d4a677db71f8f9157087e8950a14ed35f20 and original 7/7 credential/session tests66fdd02d010d07cca23e0170f6a2db9ada495987 remain untouched, unmounted, not rerun. Separate G read-only alias candidate no shared change.

Current actual delivery a88a57f2c60ea1be53645a09cfa1788e64caf425 serves anonymous canonical R2 GET/HEAD and ETag304; publicationMedia in existing application entry copies customer assets to public digest URLs with immutable year cache. Existing optional #47 authority uses dedicated access D1 but is not integrated with all actual delivery/cache/media/alias paths. A record in that store must not imply current protection. This helper deliberately **never returns deliveryProven:true**, does not independently authorize delivery, write a password, enable/change/revoke access, test a guest route, or offer a product control. Actual direct owner provenance, coherent current SYS policy, single authoritative write/fence, all-alias/backend/media revocation, cache/OG behavior, independently verified restore/tombstones, retention and controller activation remain held.

## Exact local source

- workers/application/invitation-privacy-readiness.mjs 0ef0463504177faf58dccf3df8f2225ae73ae037
- tests/invitation-privacy-readiness.workerd.test.mjs 1129073eda3fe693495cf8bc948cd6f84d11928b
- Existing actual publication status source workers/application/publication.mjs d5a71598e5d62f7ac5daf9c42bdd53e5f52f0a00, existing D1 0001_auth66e890ff37920d5bd7b39fcd6166159d689cfc0a/0002_invitations81d07e1f35445a273842526b84d902698741b221/0004_publication235d6edc4f80cb568e7116ba115fb82ebd459f9a, optional #47 access schema20b0797295dc7172b715d68a02498857cd54d8eb, lock7d0ea766868447205925898ca2dcd6b8c37f4f70. Exact local copied text only, no protected entry/test execution.

Strict default-off engineering local gate CUSTOMER_PRIVACY_READINESS_LOCAL=true/development/AUTH_LOCAL_DEV=true and canonical configured actual HTTPS loopback GET, existing verified current server-resolved owner and native session predicate; separate access D1 and native R2 HEAD only. The supplied owner/session is future trusted caller input, not an authentication/role issuer; this does not mount a route or establish current hosted provenance. Match actual owner+invitation/publication_live row, existing getPublicationStatus (live, exact generation/expiry and no pending/unverified recovery), a second actual native R2 HEAD for exact revision/publicId/generation/expiry/canonical metadata digest and ETag; no HTML/body/media read, actual delivered bytes/rights not proved. Exact narrow access SELECT only public_id,access_revision,publication_generation,mode,expires_ms,session_ttl_ms, never password/salt/hash, login details or guest-session records. Must match current publication generation and expiry; valid link/password metadata only, unpublished/unknown/mismatch unavailable.

Proposed trusted read-only one-row public-value key privacy.password_unlock_ttl_ms, explicit 1h owner initial is a fictional injected observed value, never automatic live/default setting. Positive safe integer <= existing #47 technical bound 86400000 ms, exact key/revision/time/within-current-call observation required, no arbitrary TTL. Future SYS producer establishes authority; reader receives only requestReceivedAt, not private IDs or invitation data. Two policy reads compare revision/value/recordedAt, three exact current owner/session, D1/R2/access observations compare full tuples, final expiry recheck. These sequential independent-store observations are NOT atomic authorization and cannot prove later delivery or revocation. Generic unavailable on missing/wrong/recovery-held/scope/version/error. Stable valid metadata returns only configured-record-only + deliveryProven:false, mode/revision/generation/expiry/recorded and configured TTL, explicit TTL mismatch false with no mutation or capability; link has null recorded TTL, no public URL or owner/site ID.

## Actual first and only local focused test

Node24.24.0, existing pinned dependency closure, native Workerd/Miniflare disposable application D1, separate optional #47-shaped archive/access D1, actual local R2 metadata fixtures. Pre-recorded inert fictional application user/session rows only (not auth route or actual user). Nine fictional invitations/live metadata, eight controlled record fixtures; password-mode row contains inert zero-byte-pattern placeholders solely to satisfy existing schema shape, not a derived verifier or actual credential. Source does not read those columns; test access DB wrapper asserts exact narrow SQL projection, app DB wrapper allows SELECT only, R2 binding exposes HEAD only. Test reads guest-session and login-attempt counts only to assert zero, never token/session contents. No KDF, actual password, role, guest delivery/route/network, real live publication or real migration.

    node --test --test-concurrency=1 tests/invitation-privacy-readiness.workerd.test.mjs

**2/2 PASS** pure2.989727ms / native9151.379799ms / process10477.353688ms, zero fail/skip/cancel, exit0. Pure strict fresh one-key TTL no fallback/invalid chronology/unknown or duplicate value; actual owner-local D1/R2 metadata link/password configured-record-only, alternate configured TTL precise mismatch, disabled gate or foreign owner/session no access or policy calls, absent access and wrong generation/expiry, pending tombstone, wrong R2 revision, expired and recovery-unverified all deny; changed policy between reads, deterministic fixture-only link access revision change, and deterministic fictional application session expiry between observations deny. Existing current link record re-observed only at exact new fixture access revision. Native original invitation/live row counts unchanged, zero controlled guest sessions/login attempts; no source writes or credentials read. Test-only fixture setup and state changes are not actual access/publication/role operations.

Actual terminal:
    ✔ fresh exact configured unlock TTL has no inferred default or authority (2.989727ms)
    ✔ native owner readiness matches exact observed D1/R2/access, never certifies protective delivery (9151.379799ms)
    ℹ Native owner/session and current live metadata, exact controlled record only, TTL mismatch explicit, missing/stale/pending/recovery held, changed access or policy and session loss fail closed, never claims delivery protection.
    ℹ tests 2
    ℹ suites 0
    ℹ pass 2
    ℹ fail 0
    ℹ cancelled 0
    ℹ skipped 0
    ℹ todo 0
    ℹ duration_ms 10477.353688

No existing #47 path modification or actual protected workflow test; actual real owner mode/config mutation and safe rollback across all delivery paths remain blocked on controller authority and infrastructure. Independent source/evidence peers required before branch. Quiet slot released on terminal, no main/tracker/remote/deployment.
