# Shubhavele | Architecture v3

**22 December 2026 · Technical design for review · Cloudflare first, R2 primary**

## 1. Service boundaries

Retain the Astro catalogue and current invitation Workers while introducing modules behind explicit service interfaces. Keep a modular application until load or risk justifies separation. Existing code uses JavaScript, Workers, Better Auth, D1 and R2. React dashboards, desktop sync, cloud inference and connected studio services are target designs. The field register describes how to qualify them.

| Surface or service | Responsibility and authority | Failure boundary |
|---|---|---|
| Customer, studio, operator | React and TypeScript dashboard candidates alongside Astro. Server resolves actor, membership, project, role and action. Use scoped Better Auth email or Google sessions with Resend for verified messages. | Clear context on switch. Operators need MFA and a scoped support purpose. No identity binding means no privileged access. |
| Catalogue and builder | Versioned manifests, immutable revisions, validated blocks and trusted renderers shared by demo, preview and publish | No arbitrary scripts, fictional content leakage or silent fallback to another design |
| Commerce | Server pricing, Cashfree order per exact candidate, authenticated raw webhook, independent capture verification, idempotent grant, reconciliation and refund records | Never release on browser redirect. Mismatched amount, account, currency or revision stays unresolved. |
| Publication | Private R2 drafts and frozen previews, separate approved public variants, conditional live pointer and tombstones | Preserve previous live revision on failure. Enforce term, revocation and password gate at delivery even on cache hits. |
| Photo intake | Device-scoped gateway, watched folder, browser, card import and staging keys | Do not expose storage credentials to guest or camera. Keep raw sources and untrusted input private. |
| Processing | Durable jobs in D1, Cloudflare Queues dispatch, local agent or paid cloud processor | Ledger reconciles missing notifications. Jobs do not grant delivery. |
| Search and delivery | Protected event partitions, transient query, scoped grants, private photo Worker | No release based solely on visual similarity. No global index query or public fallback. |
| Studio review | Connect separate staff desk and recipient Worker to trusted identity and event IDs | Guest, reviewer, family, couple, author and approver are distinct. New files do not rewrite a frozen selection. |
| Operations | Cloudflare logs and metrics, scheduled reconciliation, retention, export, support, audit and cost alerts | Log opaque references. Keep personal content, vectors, signed URLs and credentials out of diagnostics. |

## 2. Capture, ingestion and delivery

1. The operator grants a studio membership. An authorized studio creates the client, booking, project, event and functions. Give each device a short-lived pairing code and revocable scope. Verify a numbered test frame before accepting live mode.
2. For laptop capture, write completed files from USB, camera utility, local secure receiver, editing export or SD card into a watched folder. Persist source path, capture ID, checksum and retry cursor locally. Detect completed writes before processing. Keep originals on camera or studio storage. A manual browser path remains available.
3. For laptop-free capture, use a tested camera over venue Wi-Fi or hotspot to an approved secure gateway, then HTTPS to R2. Standard FTP settings cannot be pointed at an R2 URL. Use direct S3 only for a device proven to support the custom endpoint and credentials. Record FTPS mode, certificate trust, firmware, passive network support, retry and file naming. Test the provider's retention and delivery receipts. Never assume the gateway can read a camera card.
4. Reserve capacity for concurrent sources and issue a short-lived staged PUT or use an isolated gateway intake bucket. A presigned PUT can be reused. Pin the accepted object version by checked copy to a new immutable key. Recheck bytes, integrity, size, signature, decoded dimensions, type and scope before promotion. Reject corrupt, incomplete or unsupported files with an actionable reason. Bound decode resources and remove location metadata from guest derivatives.
5. R2 notifications on intake feed Queues. Exclude derivatives from triggers. Persist a job with unique logical key of workspace, event, asset version, operation and model version. A duplicate event can acknowledge existing work. Acquire a timed lease with increasing generation, write new results, conditionally commit the current generation and then acknowledge. Retry transient failures with backoff and a limit. Quarantine permanent failures. Rebuild missing jobs from intake inventory and ledger after outages.
6. Use content hashes within the authorized project plus source references. Two filenames can coincide. Exact retries share an asset while edited bytes make a new version. Maintain original to optimized JPEG, preview, thumbnail, optional watermark and album references. Do not count derived files as new captured photographs.
7. A cleared local agent or container detects and aligns faces, records quality, computes embeddings and writes an event and model specific protected index. Local mode may keep the index on-device. Hybrid must confirm remote visibility before shutdown. Cloud uses an independently available query processor. A successful mutation submission is insufficient.
8. Validate a guest grant before accepting a transient query. Derive tenant and event from the server session. Handle unsuitable, ambiguous, multiple or absent faces explicitly. Search only the authorized partition. Verify match policy, asset rights, participant restrictions, studio release and active grant on every variant. Recheck current generation before issuing a response. Delete temporary queries and record minimal evidence.
9. For strongly revocable content stream through an authorization Worker with private cache settings. A signed URL remains usable until expiry. Disclose residual exposure if an approved flow uses one. Never cache private HTML or thumbnails under public keys. Deliver after shutdown only if a fresh second-device test succeeds.

## 3. Modes, failover and completeness

| Source or processor change | Preconditions | Recovery |
|---|---|---|
| Concurrent laptop and gateway | Distinct device credentials, same authorized event, shared asset ledger | Merge exact retries and preserve distinct edits. Reconcile per source. |
| Local to hybrid | Permission to synchronize representations, approved cloud region and compatible model | Backfill vectors, compare counts, confirm queries, keep pending status until complete |
| Hybrid or local to cloud | Approved processor, active budget, clear data rights and accessible inputs | Increment generation, fence stale workers, resume outstanding jobs only. No hidden charge. |
| Cloud to local | Live device heartbeat, available disk and correct model | Keep current route or hold visibly until ready. Never silently lose guest access already sold. |
| Disable processing | Authorized policy change taking effect immediately | Refuse new searches, suppress stale completions, reconcile deletion and retain permitted manual access |
| Network or provider fails | Source retention and a recorded fallback | Continue local shooting where possible, estimate delay, prioritize approved delivery copies and reconcile after reconnect |

**Separate states.** Capture is expected, queued, transferred, verified, rejected or unresolved. Processing is pending, leased, retried, indexed, failed or suppressed. Release is held, approved, disputed, revoked or expired. Gallery hosting and website hosting each have independent activation and end dates. Financial states never substitute for consent.

**Reconciliation.** For a known manifest, every eligible source ID must have exactly one final accounting category of verified, rejected with reason, deliberately excluded or unresolved. Multiple sources may map to one original. List missing IDs and unmatched cloud objects separately. Unknown source population means no completeness percentage. Index coverage counts cleared eligible faces and assets separately. End-of-night handover includes rejected, pending, unindexed and unreleased exceptions and assigned actions.

**Search completeness.** Vectorize currently caps one query at 100 results without values or metadata and 50 with them. Approximate retrieval cannot establish that all photos were found. Partition by authorized event, model and bounded shard, then union by asset version. Compare with an exhaustive reference on labeled samples including 800 appearances. For guaranteed exhaustive comparison evaluate an authorized exact scan over bounded event vectors. A missing shard or delayed index produces partial status. Never paginate by rerunning the identical nearest-neighbor request.

## 4. Proposed data contracts

| Domain | Records and integrity constraints |
|---|---|
| Access | users, workspaces, memberships, role grants, trial applications, activation tokens and operators. One-use token and explicit workspace on every protected record. |
| Studio | clients, bookings, assignments, projects, functions, galleries, proofs, review grants, approvals, selections, stationery editions, album spreads and exports. Freeze exact asset references. |
| Invitation | template manifest and version, invitation, revision, media, preview grant and policy version. Unique account slot and request key. |
| Finance | plans, dated rates, orders, captures, entitlement grants, credit ledger, refunds, invoices, hosting periods and domains. Unique provider transaction and effect. |
| Capture | events, devices, pairing sessions, upload batches, source manifests, reservations, source receipts, asset variants. Bind device, event and function before intake. |
| Processing | jobs, leases, model releases, index versions, shard manifest, verification receipts and error records. Only current generation can promote results. |
| Privacy | permitted purposes, notices, consent and withdrawal, guest sessions, access grants, transient searches, release decisions, suppression records, expiry and deletion receipts. Keep vectors outside general analytics. |
| Operations | provider commitments, usage, limits, outbox, audit, support incidents and restore checkpoints. Use opaque subject references. |

Reconcile main's four migrations and 16 tables with the separate studio service's 12 tables. Map existing photo_studios, photo_studio_memberships, photo_clients, photo_projects, photo_galleries, photo_gallery_revisions, photo_gallery_approvals, photo_team_operators, photo_verified_purchases, photo_review_grants, photo_couple_final and photo_proofs before adding equivalents. Never join accounts by similar names. Dry-run a mapping and reverse it against synthetic tenants before moving real data.

Use separate storage boundaries for invitation drafts, approved guest HTML, public design assets, isolated photo intake, private variants, albums and temporary exports. Suggested private path is `studio/{id}/project/{id}/event/{id}/asset/{id}/version/{id}/{variant}`. Keys cannot authorize access. Allocate no permanent public photo bucket.

### API contracts for engineering review

| Proposed operation | Server obligation |
|---|---|
| POST /drafts/claim | Verified user, draft nonce and revision. Return previous success on retry and refuse competing account claims. |
| POST /invitations/{id}/previews | Snapshot approved inputs, reserve credit atomically and return the same expiration on retry. |
| POST /events/{id}/devices | Validate staff assignment and provisioning scope. Return single-use pairing with expiry. |
| POST /events/{id}/uploads | Check declared size, quota and device scope. Return a staging reference and limited upload authorization. |
| POST /uploads/{id}/complete | Independently validate stored content and return verified, pending or rejected. A webhook alone cannot attest bytes. |
| PATCH /events/{id}/mode | Require prior generation, actor, reason, allowed fallback and approved spend reference. Return conflict on stale update. |
| POST /g/{code}/sessions | Resolve an active event, enforce separate authorization, rate controls and consent choices. Return no photo list. |
| POST /sessions/{id}/searches | Verify current rights and model version, limit attempts and return scoped asynchronous status. No raw similarity scores. |
| GET /media/{id}/{variant} | Recheck scope, release, suppression, term and download policy. Return a generic denial on failure. |
| POST /events/{id}/reports | Record an incorrect photo or privacy request. Suppress disputed delivery and route escalation. |
| GET /events/{id}/reconciliation | Return per-source coverage, overdue jobs, model visibility, cost and exceptions only to assigned operators. |

## 5. Tool and provider choices

These are evaluation candidates unless explicitly identified as current code. Pin exact artifacts, transitive dependencies, licenses, model weights, geographic processing and support obligations in the release inventory. Open-source code does not establish commercial rights to every bundled model.

| Component | Candidate and evaluation |
|---|---|
| Current application | Astro, npm, Workers, Wrangler, D1, R2, Better Auth, Zod and Playwright. Retain useful code. Test verified Google linking, Resend and Cashfree under isolated credentials. |
| Dashboard | React, TypeScript, TanStack Query, Zustand, Tailwind CSS and shadcn/ui. Validate keyboard and mobile authoring. Turborepo and pnpm are optional repository changes. |
| Editors | dnd-kit for ordering, Fabric.js for static cards, React Konva for album layouts, StPageFlip for accessible book prototype. Validate licensed fonts, exports, undo and equivalents without dragging. |
| Motion | CSS, Motion, GSAP and selective Three.js. Require original layouts, fallback stills, reduced motion and measured mobile budgets. |
| Desktop | [Tauri](https://tauri.app/), Rust, SQLite and OS watchers. Test [libgphoto2](https://github.com/gphoto/libgphoto2), manufacturer utilities, USB and watched folders per device. |
| Upload | [Uppy](https://uppy.io/) and [tus](https://tus.io/) as candidates. Test resumable server adapter or R2 multipart. Do not assume native tus support. |
| Gateway | [ZenTransfer](https://zentransfer.io/features/ftp-to-amazon-s3) documents R2. Compare [Rilavek](https://rilavek.com/) and self-hosted [SFTPGo](https://github.com/drakkan/sftpgo) Community AGPLv3. Review obligations and test S3 rename, which can involve copy then delete. Spectrum is a proxy and not an included Free FTP server. |
| Images and video | [Sharp](https://github.com/lovell/sharp) with libvips in a compatible processor, FFmpeg for optional video. Check codecs, licensing, orientation, colour, memory and metadata removal. |
| AI | [YuNet](https://github.com/opencv/opencv_zoo/tree/main/models/face_detection_yunet) MIT directory and [SFace](https://github.com/opencv/opencv_zoo/tree/main/models/face_recognition_sface) Apache 2.0 directory for trials. [ONNX Runtime Web](https://onnxruntime.ai/docs/get-started/with-javascript/web.html) for device compatibility studies. Browser embeddings are untrusted input. [InsightFace](https://github.com/deepinsight/insightface) restricted weights require appropriate commercial rights. |
| Compute and search | Local ONNX Runtime plus [FAISS](https://github.com/facebookresearch/faiss) or exact comparator. Evaluate paid Cloudflare Containers through Workers and Durable Objects for hosted inference. Workers AI needs verified model suitability. Protected Vectorize namespaces for cloud lookup. [pgvector](https://github.com/pgvector/pgvector) is an AWS-stage option. |
| Reference projects | [PartySnap](https://github.com/Minhen96/PartySnap) MIT reference for event entry and search. [Immich issue 28821](https://github.com/immich-app/immich/issues/28821) reports duplicate or offset detections. Test orientation and imported Lightroom tags independently. No third-party deployment is assumed. |

## 6. Capacity, costs and operation

Use dated vendor quotes in the billing currency. Record included account capacity once across concurrent events, expiry dates, taxes, exchange rate if converted, fee allocation and unused commitments. A dashboard toggle never buys a service. Check renewal dates and do not downgrade while a contracted search still depends on it.

- Storage estimate sums bytes per retained variant times retained days divided by billing-period days. Include staging, incomplete uploads, backups and earlier events. Validate actual provider metering and rounding.
- Upload lower bound in seconds equals total bytes times eight divided by measured upstream bits per second. Add processing, bursts, packet loss and recovery. If incoming bytes per second exceed sustained upload, the backlog grows. Show drain time only when net drain is positive.
- Count unique faces times model dimensions for storage. Budget search, writes and reindexing using the current vendor formula. Measure ingestion time, query latency, cold starts, false releases, misses, high-percentile download delay, support time and cost per completed event.
- Estimate incremental spend from gateway, storage, requests, queues, compute, search, messaging, taxes, support and approved contingency. Add shared plan allocation separately for margin. Compare against quote for combined events. Require a decision before optional overages.
- Recheck [Workers](https://developers.cloudflare.com/workers/platform/pricing/), [Containers](https://developers.cloudflare.com/containers/platform/pricing/), [R2](https://developers.cloudflare.com/r2/pricing/) and [Vectorize](https://developers.cloudflare.com/vectorize/platform/pricing/) before quoting. Workers Paid has a USD 5 account monthly minimum. Containers consume metered resources. R2 Standard includes 10 GB-month and has a dated price transition in 2027. Store rates as effective-dated configuration.
- Monitor [queue retention](https://developers.cloudflare.com/queues/platform/limits/) and [duplicate delivery](https://developers.cloudflare.com/queues/reference/delivery-guarantees/). Free retention is 24 hours. Check [mutation visibility](https://developers.cloudflare.com/vectorize/reference/client-api/), [search limits](https://developers.cloudflare.com/vectorize/platform/limits/), [presigned URL reuse](https://developers.cloudflare.com/r2/api/s3/presigned-urls/) and [R2 notifications](https://developers.cloudflare.com/r2/buckets/event-notifications/). Free allowances are shared operational constraints.
- Separate local, development, staging and production secrets, storage, payment modes and identities. Protect guest and checkout traffic with scoped budgets, rate limits and Turnstile where appropriate. Track queue age, throttling, retries, spend forecast and deletion lag. Escalate service loss to assigned operations, wrong release to privacy and studio leads, and unexpected charges to the budget owner.
- On wrong release, deny affected objects immediately, revoke grants, isolate event and processing as needed, preserve minimal evidence, investigate the scope, follow approved notification procedures, test remediation and require recorded reopening. Previously downloaded copies remain outside technical revocation.
- CI proposal uses GitHub Actions for typecheck, migrations on synthetic data, Node tests, Worker integration, browser checks, artifact fingerprints and rollback drills. Enforce a separate production approval. Restore backups in isolation, replay deletions before access and verify grant parity. Never copy unapproved production biometrics into testing.

## 7. Portability and market evidence

Keep interfaces for object operations, queue, identity, relational persistence, inference, vector retrieval and payment. For a future AWS trial compare retaining R2 against S3, CloudFront, ECS Fargate or Lambda, RDS PostgreSQL, SQS, EventBridge, ECR, ACM, Secrets Manager, CloudWatch, WAF and Backup. Evaluate Express and Prisma only if justified. Benchmark Tokyo and Mumbai against latency, contractual geography and cost. No region change is authorized here. Rehearse counts, checksums, permission parity, shadow reads, write freeze, final delta, reversible routing and recovery before cutover.

Published market references guide tests. [Kwikpic](https://www.kwikpic.in/helpdesk/upload/upload-photos-instantly-from-your-camera/) informs folder monitoring. [Premagic](https://premagic.com/blog/faqs/) informs connectivity recovery. [Photier](https://photier.com/photier-pro/) informs multiple photographers. [Pixieset](https://help.pixieset.com/hc/en-us/articles/115003733511-Downloading-photos-to-mobile-devices) informs phone-specific downloads. [Snaptrace](https://snaptrace.in/pricing) informs event and monthly offers. [Canon](https://cam.start.canon/en/C017/manual/html/UG-06_Network_0060.html) and [Sony](https://helpguide.sony.net/di/ftp_2110/v1/en/contents/TP1000657887.html) are model-specific references. These sources do not prove our compatibility, demand, pricing or accuracy.

## 8. Procurement and pilot evidence

Before a booking, compare a managed transfer demonstration with a self-hosted receiver using the same test frames. Require credential rotation, isolated write destinations, certificate renewal handling, gateway retry and deletion terms, regional processing information, an itemized quotation and a recovery contact. Confirm a complete JPEG reaches the selected R2 prefix. Validate image orientation, embedded Lightroom face tags, edited copies, mixed camera clocks, failed transfers and battery swaps. A vendor page establishes a candidate only.

For mobile use, measure capture permission failures in in-app browsers, slow connections, low memory, language comprehension and accessible recovery. Evaluate a phone companion only after testing background restrictions, battery drain and a practical workflow with photographers. Compare browser inference with hosted inference on the same authorized fixtures. If query computation is unavailable, provide a manual path rather than revealing an event gallery.

Record a booking-specific decision with these fields.

| Evidence | Required record |
|---|---|
| Service | Offer, event code, functions, approved devices, modes, venue uplink, promised access, expiry and exclusions |
| Capacity | Expected volume, storage mix, concurrent guests, measured burst capacity, booked headroom and limits |
| Model | Model and preprocessing versions, device set, test population, consent record reference, missed and wrong results, reviewer and decision |
| Commercial | Provider rates, billing dates, total exposure, renewal owner, quote validity, refunds, incident response and overage authorization |
| Handover | Source evidence, pending exceptions, remediation owner, confirmed downloads and fresh search after shutdown, retention dates and sign-off |

Additional operational candidates include Terraform for reproducible environments, GitHub Actions for tests and deployment, Sentry for redacted errors and Redis only after measured cache demand. Future managed AI comparisons may include AWS Rekognition with independent model, processing-rights, cost and accuracy review. None of these selections authorizes purchasing or migrating data.
