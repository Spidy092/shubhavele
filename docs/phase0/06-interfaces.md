# 06 · Interface and job contracts

The OpenAPI 3.1 files are source-derived minimum operation inventories and a separate proposed interface. They do not warrant generated production clients. Verify exact responses against fixtures before freezing a consumer.

- [Main](contracts/observed-main.json) covers 37 principal operations. Application read handling also supports HEAD in selected branches. Better Auth supplies provider-specific fields. Guest delivery serves /i/{publicId} separately. Shared preview without authorization can return a generic shell. Never infer access from HTTP 200 alone.
- [Studio](contracts/observed-studio.json) covers 26 API operations. /desk/ and /review/ serve separate HTML. Manual pass or fragment becomes an in-memory bearer token. Do not log or place it in a query. Grant duration in the archive is 1–168 hours, unrelated to invitation slots.
- [Proposed vNext](contracts/proposed-vnext.json) reserves 15 review operations under a proposed namespace. No deployment is implied. Resolve session transport and response fixtures per endpoint. Never combine namespaces by silently changing existing clients.

## Payload and error rules

| Operation | Input and expected decision |
|---|---|
| Draft update | PUT with version and draft. Compare owner, template and stored version. Return current draft/version on conflict. No success before acknowledged mutation. |
| Preview issue | Idempotency key and permitted member emails. Verify policy and exact revision, prepare private snapshot and consume a slot once. On incompatible retry stop with conflict. |
| Payment | Phone and eligible draft from authenticated context. Server computes INR amount, freezes candidate and validates raw signature, provider order, capture and currency independently. Never use browser return as authority. |
| Studio selection | Require current revision and edition. Reject unknown or duplicate assets, expired role or missing proof. Family suggests. Only designated couple action creates the couple final. |
| Prototype upload | Invitation checks MIME and dimensions. Studio proof is PNG, subject to its separate validation. A future direct upload needs private staging and a verified immutable promotion before any release. |

Proposed failure contract maps invalid input to 400 or 422, expired authentication to 401, denial to 403 or a non-disclosing 404, stale revisions to 409, excessive content to 413, unsupported type to 415, throttling to 429 and unavailable dependencies to 503. Return opaque request ID, stable error code, safe field names and optional retry advice. Handle prior endpoint formats through adapters. Check same-origin policy for cookie mutations. Do not retry an ambiguous payment with a new key.

## Async processing

Use [schema](contracts/event.schema.json) and [sample](contracts/event.example.json) only for proposed internal outbox messages. Do not replace provider webhook payloads. Producers commit state and outbox atomically within their own database. Cross-store updates use a durable receipt and compensation. Consumer verifies event version, scope, current grant, intended purpose, revision and generation, then claims a timed lease. Deduplicate delivery by event ID and effects by resource, operation, revision and generation. Acknowledge only after durable commit. Quarantine unsupported versions. Recover missing work by scanning ledger and R2 inventory. Retry transient dependencies with bounded delay. Dead-letter permanent failures and expose them to operations.

| Producer | Consumer | Completion proof |
|---|---|---|
| Gateway or upload service | Intake verifier | Byte count, decode, scope, digest and accepted immutable key |
| Verifier | Rendition and approved indexing processor | Variant checksum and model generation. Submitted index write alone is not searchable. |
| Approval service | Delivery authorizer | Current release decision, suppression check and unexpired grant |
| Payment verifier | Publication coordinator | Authenticated capture, unique effect, selected revision and current generation |
| Retention scheduler | Storage and index cleanup | Immediate denied access followed by verified deletion receipts and restore exclusion |
