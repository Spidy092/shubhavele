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

## REQ-040/042/057 · v1 local TEST hosting offer

Agent 1 owns the application and customer UI. No Studio migration or consumer change. Optional GET /api/templates hostingOffer {key,days} accompanies sandboxPrice. Owner POST /api/invitations/{id}/orders includes hostingOfferKey for new orders only. Reject changed terms (409) or invalid configuration (503). Application migration 0005 adds nullable order terms before enabling TEST_HOSTING_OFFER. Test synthetic checkout, stale key, expiry and replay. Disable new selection by removing the binding while retaining order columns and expiry-aware fulfilment. Hosted approval pending.
