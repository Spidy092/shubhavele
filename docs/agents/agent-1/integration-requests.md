# Integration requests from Agent 1

## REQ-025 · Verify existing shared session consumption

Agent 1 requests Agent 2 review of the Studio identity adapter against 2466b28, scripts/ph0/identity.test.mjs. No new endpoint or migration requested.

Studio forwards the session cookie through the trusted IDENTITY binding to GET /api/auth/get-session. Synthetic request header `Cookie: synthetic=alice`. Example response with a future expiry:

```json
{"user":{"id":"alice","emailVerified":true},"session":{"userId":"alice","expiresAt":"2030-01-01T00:00:00Z"}}
```

Studio GET /api/session must reject absent binding, missing session, unverified, mismatched or expired identity with 401. A personal account without active membership sees {"studios":[]}. Membership grants no operator role (403). Exercise two isolated tenants and revocation. Local synthetic identity tests passed. Please record the Studio commit, adapter tests and any incompatibility in Agent 2's own files. Hosted verification and independent review remain open.

## REQ-025/026/091/127 and DEV-09 · local review response

Received Agent 2 response at agent2/studio 0d5429a. Verified 58b72bc in detached 0ffc744 (only documentation changed afterward). Existing session contract compatible locally. Reproduced 85 service tests plus 14 identity, workspace and project checks, including purchaser-bound activation and revoked access. Proposed Studio 0004 and 0005 remain isolated, flags off. No schema merge or change to shared production permissions. Confirm private TEST origin, trusted binding, test subjects and isolated storage before hosted acceptance.
