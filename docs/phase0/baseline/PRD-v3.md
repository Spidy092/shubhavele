# Shubhavele | Product requirements v3

**22 December 2026 · India first · Product scope and release decisions**

The studio sells a celebration service. Shubhavele must help it prepare invitations, deliver private event photographs and turn approved selections into an album. A direct customer can still make an invitation independently. These journeys share identity, assets and billing controls while keeping private projects and audience permissions separate.

**How to use this specification.** Sections A–F govern changes since the 12 December baseline. Sections 1–22 retain the full invitation, client review and commerce detail with targeted revisions. Historical research and repository observations retain their dates. The v3 architecture governs infrastructure. Use the v3 backlog for delivery and the LP cases for field acceptance. Requirements describe target behavior. No hardware, price, compliance or production approval follows from inclusion here.

## A. Scope and commitments

| Confirmed direction | Implementation boundary |
|---|---|
| Personal celebrations in India, international readiness later | Keep Unicode names, locale, currencies, functions and time zones independent. Language launch list needs fluent review. |
| Personal dashboard and separate approved studio dashboard | A person can hold both contexts. Clear cached client data on switch. Platform operators use a third restricted dashboard. |
| Four studio deliverables | Invitation websites, editable cards, digital albums and Live Photos can be ordered separately. A booking does not unlock every deliverable. |
| Studio bills its own client initially | Track external receipts separately. Shubhavele sells platform services to the studio. Platform collection on the studio’s behalf remains a later decision. |
| Laptop and laptop-free operation | Allow simultaneous upload sources and deliberate processor selection. Show cost, prerequisites and consequences before switching. |
| Cloudflare first with R2 primary | Pay for required capacity when bookings justify it. AWS is a future migration option. No automatic purchase, no permanent free-only constraint. |

## B. Journeys and permissions

### Customer

Browse the catalogue, inspect a working design, personalize sample text and local images, preview on phone and desktop, then sign in for durable saving, sharing or checkout. Explain what stays on the device. Keep edits through sign-in failure. Verify before claiming a draft and reconcile conflicts. Allow Google or email/password with verification and recovery. Additional providers require approval.

Personal preview spends no shared credit. Use the existing baseline of three shared snapshots across the account, one hour per snapshot. Make credits, expiry including a two-hour option, recipient count, account versus snapshot scope, owner inclusion, replacements, watermark and grants individually manageable. The three-member audience rule is independent of credits. Record which policy applied at issue. Concurrent retries return the original snapshot and expiry. Later edits never mutate a shared or purchased version.

Show editable and fixed capabilities per template. Preserve undo and redo, keyboard and drag ordering, independent section visibility, extra text and images, optional audio, crop, font, colour and motion controls. Publish a validated revision to its own stable URL after verified payment. Future edits remain private until republished. Design changes need a compatibility preview and reversible migration.

### Studio and client

The team grants studio authority. A public application can request a trial. Production activation still requires operator approval. Show limits before activation. Link a verified purchase only when required by the chosen offer. Provision through a one-use invitation. Never send a shared password. Distinguish owner, assigned photographer, designer, reviewer, approver and billing permissions. The same individual may hold multiple grants.

The studio dashboard groups bookings, clients, projects, invitations, stationery, Live Photos, galleries, selections, albums, staff, branding, storage, invoices and support. Show empty, blocked and recovery states. Detect conflicting dates and staff assignments. Support multiple functions, rescheduling, cancellation, creative review and handover. Clients receive scoped links for intake, proof review, permitted edits and final delivery. A link never grants studio membership.

| Deliverable | Studio workflow | Client outcome |
|---|---|---|
| Website | Choose distinct design, set reveal and content, add formal invitation section, review changes, approve exact revision and publish | Stable guest URL with private corrections and controlled republishing |
| Static card | Select editable edition, layer images, typography and ornaments, align, crop, rotate, preview and export | Approved JPG, PNG or PDF with verified fonts, QR and output dimensions |
| Gallery | Organize by ceremony, compare and zoom, review family suggestions separately from couple picks and capture retouching notes | Frozen selection manifest with stable IDs, available hashes, paths and exact counts |
| Album | Use approved selections, cover, single pages or full spreads, grids, crop, captions, reorder and duplicate pages | Private book with optional flip, accessible viewer, controlled comments, edits, approval and downloads |
| Live Photos | Register devices, check capacity, select modes, approve release policy, monitor and reconcile | Private event discovery and authorized downloads for the contracted term |

### Operator

Use MFA and role checks for provisioning, trial extensions, feature policy, pricing, studio approval, storage, credits, template releases, refunds, disputes, host expiry, takedown, support, usage alerts and provider changes. Record actor, scope, reason, effective time and previous value. Require case-specific authority for private media. A revised commercial policy cannot silently alter a sold term.

## C. Live Photos operating contract

**Before quoting.** Record event functions, actual camera model and firmware, capture format, shooters, expected frames, measured file sizes, venue upload speed, peak guest traffic, processing target, approval owner, retention dates, download quality, accessibility and fallback. A model name alone cannot guarantee transfer. Use a consented test shot and a second guest device. Decline an unsupported promise or offer manual delivery.

| Selected mode | Studio computer needed | What the guest can do after shutdown |
|---|---|---|
| Local | Required for local processing and new local searches | Previously released cloud photos remain accessible under valid grants. Show unavailable or manual request for new searches. |
| Hybrid | Required for local indexing until private images and approved vectors synchronize | Fresh searches require confirmed index visibility and a working compatible browser or cloud query processor. |
| Full cloud | None for a certified camera and gateway path | Search and download while the contracted services are active. Verify using a second network with all studio computers off. |
| AI disabled | Depends on upload source | Private manual delivery remains available. Do not create a biometric index. |

Allow gateway FTPS or SFTP where supported, tethering, watched folders, editing exports, manual, SD card and later mobile transfer independently. Plain internet FTP is excluded from the recommended design. Display per-device heartbeat, last verified receipt, outstanding bytes, failed items, upload speed, oldest pending item, processing delay, approved counts and quota headroom.

**During the event.** Preserve camera originals. Show local capture status separately from gateway acknowledgement, cloud verification, processing, search readiness and guest release. Stop uncertain routing. Offer reconnection, alternate verified source, manual import or delayed processing. Let the photographer cull, replace, embargo or suppress photographs. Protect frozen proofs when later work arrives.

**Guest access.** A QR opens an event landing page. Obtain an independent event grant and any necessary person-specific release authorization. An event PIN alone may be shared. Offer a private manual request without requiring a selfie. For permitted face search, explain purpose, withdrawal and retention, capture a suitable selfie, check compatibility, allow no result, and show only authorized matches. Provide freshness status, favourites, individual or selected downloads, accessible guidance, contact, correction and removal. Never expose candidate lists or scores to other guests.

**After the shoot.** Reconcile the eligible source list against verified, rejected, unresolved and intentionally skipped images. Without a reliable source inventory report the captured total as unknown. Do not infer completeness from an empty queue. Before promising unattended search, repeat a fresh search after shutdown. Export an exception report with assigned actions. Close intake separately from viewing, search, download, album access and website hosting.

## D. Privacy and commercial safeguards

Obtain an India-specific legal and operational review before real biometric processing. Cover subjects of event photographs, group shots, children, bystanders, processors, locations, retention, access, export, withdrawal and deletion. Selfie consent cannot authorize indexing everyone else. If clearance is unresolved, disable biometric processing for affected material. Never build global identities, reuse guest data for training or expose vectors to the guest browser. Use consented fixtures and private manual distribution during evaluation.

Separate orders, service activation, membership, website, storage, indexing, guest access and download rights. For a confirmed event evaluate a managed gateway and paid processing. Quote one-off, monthly and annual plans as options. Show quality limits, expiry dates, taxes, approved spend, overage action and responsible support contact. No prices, plan limits, trial length, gateway or launch date are approved by this document. Archive and delete only under the applicable policy. Warn that copies already downloaded cannot be recalled.

## E. Release evidence and decisions

The main branch at [e1bb23b7](https://github.com/Spidy092/shubhavele/commit/e1bb23b7f11f8e6ebd0803291b37359ab754399b) and the [owner pilot](https://github.com/Spidy092/shubhavele/commit/c78fd242f0d398d1e8183fe7975ae03530cbfaf7) remain distinct. Main has 29 registered themes including Midnight Groove. Seven Save the Dates and the separate Vikram & Kavya demo are outside that registry. The earlier 36-design source, the isolated 28-design pilot, the Naadu handoff and six proposed additions are inventories to reconcile by ID. Do not add their counts or promise that all are editable. Retain different layouts, cultural styling, reveal sequences, realistic rain and water movement where designed, optional effects and low-motion alternatives.

The separate studio source provides local projects, gallery, selection, stationery and album prototypes and a distinct Worker for private review. The event invitation kit provides three layout studies. Neither archive proves hosted integration. Main includes sandbox payment and a separate guest delivery path. The owner-only pilot intentionally pauses sharing, checkout and publishing. The Naadu handoff holds public launch. A local rerun of six selected suites passed 52 tests. No end-to-end camera, biometric, deployment or commercial readiness test is implied.

| Decision | Remains open | Evidence owner proposed |
|---|---|---|
| D17 | Three-member scope, owner inclusion, verification and preview override policy | Product and QA test concurrent grants |
| D18 | Launch manifest, rights, editor parity, supported motion and printed outputs | Design and QA sign each design independently |
| D19 | Trial request versus sandbox self-service, verification conditions, bookings and cancellation | Studio operations approve a permissions matrix |
| D20 | Camera and firmware support, gateway, offline inventory, venue throughput | Capture engineering supply transfer logs |
| D21 | Lawful processing, models, licenses, release policy, thresholds and acceptable error rates | Privacy reviewer, studio and engineering approve evidence |
| D22 | Plans, purchased service periods, providers, overages and cancellation terms | Commercial owner approves dated quotes |
| D23 | Load, latency, recovery, deletion, backup and support objectives | Operations approve measured test results |

## F. Delivery order and field acceptance

Proposed sequence follows risk. Preserve customer invitations and integrate studio identity first. Prove protected manual delivery and reconciliation before camera automation. Qualify local, hybrid and full cloud separately. Keep cards and albums independently releasable. Enable a paid pilot only after its applicable business, privacy and operational checks pass. The invitation release alone does not qualify Live Photos.

Use all 65 distinct AT scenarios in section 20 and LP-01 through LP-64 in the field register. Each field check requires an event-specific owner, test evidence and disposition. Hold the affected feature for any unresolved unauthorized release, unaccounted source gap presented as complete, tenant crossover, lost purchase or unsupported always-on promise. Any exclusion requires a recorded reason. Retest after gateway, camera, model, permissions or plan changes.


## 1. Executive product decision

Build Shubhavele as a shared celebration publishing platform with a reusable template catalogue, structured editor, direct-customer experience and studio client-workspace experience.

**Confirmed access-policy rule:** direct customers can self-register and create their own invitations in a customer dashboard. Studio access is granted by Shubhavele and opens a separate studio dashboard. Public customer registration grants only personal access; studio membership and client-project access require their own authorization. Customer and studio journeys share the underlying template, payment and publication services while retaining distinct navigation and work areas.

Confirmed direct-customer journey, with the following proposed implementation:

1. Browse templates by occasion and style without signing in.
2. Open a full working demo and read exactly what the design supports.
3. Select a template and start a private local draft.
4. Edit content, appearance, images and sections locally.
5. Preview the actual personalized result on phone and desktop.
6. Sign in to claim the draft, share or buy. Review the price, hosting term, URL, editing rights and policies.
7. Choose Pay and publish; the system verifies payment and publishes the reviewed revision.
8. Share the stable event URL and make later corrections through a separate draft-and-publish process.
9. Renew, archive, export or remove the site under clearly stated terms.

This purchase pattern has direct precedents: Riley & Grey documents free creation followed by paid publishing, and Wedsaro and InviteFlow document comparable flows for Indian invitations. Those examples validate the existence of the model, not a particular price, conversion rate or forecast for Shubhavele. [C01](https://www.rileygrey.com/pricing), [C10](https://www.wedsaro.com/), [C20](https://inviteflow.in/online-wedding-invitation/)

**Each reusable template should have its own detail/demo URL. Each customer's celebration should also have its own independent published URL. Those requirements do not require a separate server, hosting account or application deployment for every customer.** A shared application can route many customer URLs to their own content and template versions. That is the recommended architecture; the competitors' public documentation does not reveal their internal deployment designs. [T02](https://vercel.com/docs/platforms), [T03](https://developers.cloudflare.com/cloudflare-for-platforms/cloudflare-for-saas/)

The central product work is turning authored visual demonstrations into durable customer projects with safe editing, payments, publication and operations. More designs can be added continuously once that contract works.

### 1.1 Two entry paths, one product foundation

Provide separate customer and studio entry paths and dashboards. Studio access is provisioned through Shubhavele’s controlled approval/activation flow; choosing a public option never grants studio privileges. The studio workspace contains clients, invitations, assigned staff, proofs, billing and delivery status. Direct customers can self-register and create, customize, purchase and publish their own invitations through their personal dashboard. A person may hold separately authorized contexts without mixing their data.

Recommended studio journey: choose/create client → collect brief and assets → create draft → send private proof → resolve changes → obtain approval of a specific revision → confirm platform entitlement → publish → deliver → handle corrections and eventual handover/expiry.

Studio approval does not prove client approval, client payment to a studio does not prove payment to Shubhavele, and studio membership does not automatically define a client's hosting end date. The implementation must keep those facts separate.

Confirmed initial commercial model: a studio charges its client for creative/service work and pays Shubhavele for the defined platform service. Direct customers purchase from Shubhavele through their own checkout. The owner also confirmed eventual platform-collected studio-client payments. That later direction requires its own provider, settlement and refund design before release; it is not part of launch checkout.

## 2. Goals, users and boundaries

### 2.1 Product goals

- Help an Indian direct customer choose a suitable celebration design, supply accurate content, customize, review, purchase and publish their own hosted invitation.
- Help studios deliver multiple clients’ invitations with clear assignments, proofs, approval, branding and purchased hosting.
- Give studio clients understandable control over their facts, approved deliverable and service terms without requiring them to learn studio administration.
- Give every sellable template a truthful, testable customization contract.
- Preserve the individual visual character of the existing designs while sharing the underlying editor, data and publishing services.
- Let guests find dates, functions, directions and contact information quickly on ordinary phones.
- Earn revenue through a clearly priced hosted site and optional additional services.
- Let the owner operate the business: manage designs, orders, failed publication, refunds, support, abuse and renewals.
- Keep the data model ready for more languages and countries without claiming untested international coverage.

### 2.2 Primary users and jobs

| User | Job to accomplish | Proposed product requirement |
| --- | --- | --- |
| Direct customer / family host | Choose a design, create, review, purchase and share their celebration | Customer dashboard with a personal workspace and simple self-service journey |
| Studio owner / administrator | Deliver client work reliably and operate the studio account | Client/project organization, staff access, offers, brand defaults and operational overview |
| Studio designer / operator | Prepare assigned invitations and corrections | Assigned-project editor, reusable design presets and visible review status |
| Studio finance user, if separately assigned | Pay Shubhavele and inspect platform charges | Billing permission without automatic access to private creative content |
| Studio client / designated approver | Supply facts/photos, review the result and authorize agreed work | Project-scoped mobile portal with comprehensible proof, changes and delivery information |
| Other client reviewer | Give feedback within the assigned project | Review/comment permission without automatic approval, billing or publishing authority |
| Guest | Read the invitation and reach the event | Fast, readable guest experience under the selected access policy |
| Shubhavele operator | Recover failures and handle scoped support cases | Audited tools and case-specific access |
| Template designer | Create consistent, distinctive sellable designs | Versioned manifest, rights records and release certificate |

These are capability bundles to validate, not evidence that every studio employs a separate person for each role. One small-studio owner can hold several permissions. Never grant access solely because an account has a studio-sounding email address or a matching client name.

### 2.3 Launch scope

The confirmed market is India. The confirmed subject is personal celebrations. The existing four occasion families provide a concrete starting point: wedding, birthday, housewarming and baby shower. Engagements, anniversaries, naming ceremonies and similar occasions can follow through the same data model and a reviewed content pack.

A wedding site may contain several functions, each with its own date, time, location and notes. Purchasing one celebration site should ordinarily cover its related functions; a separate birthday or unrelated customer event is a new site. This is a proposed entitlement rule, to be approved with pricing.

Save the Date should become a stage or presentation of the same celebration project when appropriate. Customers should be able to grow it into a full invitation without changing their established URL. A standalone Save the Date product can also be offered, but its upgrade credit and hosting period must be explicit.

Studio operation for personal celebrations is in P0. Business-event products, attendee ticket sales, seating plans, hotel inventory, vendor marketplaces and full event-management software are outside the recommended P0. They introduce different buying and operational requirements. The data model may leave room for them, but they should not delay personal-celebration publishing.

### 2.4 RSVP baseline

Current repository tests intentionally prohibit RSVP/attendance controls on invitation pages. The latest source status documents their removal. Therefore the proposed launch preserves that baseline. RSVP, guest lists, household responses and audience-specific event visibility are specified as optional P1 capabilities requiring an explicit product decision. Competitor research is not permission to reverse an existing product choice. [R08](https://github.com/Spidy092/shubhavele/blob/ff407059f2a697bc398ba3471a9ed78e528c5333/tests/no-rsvp.spec.ts), [R09](https://github.com/Spidy092/shubhavele/blob/ff407059f2a697bc398ba3471a9ed78e528c5333/docs/PROJECT-STATUS.md)

A non-RSVP launch still supports useful event information, schedule, maps, galleries and sharing. It must not display sample guest counts, pretend wishes are persisted, or advertise reply collection that has not been implemented.

## 3. Historical December 12 baseline and reuse

For the December 22 branch evidence use section E. Earlier counts and gaps below refer to that older audit.

### 3.1 Source inspected

The initial audit examined main at commit ff407059f2a697bc398ba3471a9ed78e528c5333, dated 10 December 2026. A fresh GitHub check for this revision on 12 December 2026 confirmed the same main commit. The recursive tree was complete. Relevant application files, all invitation fixtures, selected tests, existing product/architecture documents and skill guidance were read through the GitHub connection.

**Branch reconciliation:** All four feature branches were already integrated into main. PR #1 (Mallige) and PR #2 (Save the Date) have ancestor branch heads. PR #3 (Vikram & Kavya) and PR #4 (catalogue restoration) were squash-merged; their original complete trees exactly match the corresponding squash commits, which are ancestors of main. The complete branch/PR inventories contain no outstanding work. No new merge or branch deletion was necessary. Main remains ff407059f2a697bc398ba3471a9ed78e528c5333. [R16](https://github.com/Spidy092/shubhavele/pulls?q=is%3Apr+is%3Amerged)

| Feature branch | Existing integration | Verification |
| --- | --- | --- |
| charan/mallige-jasmine-bloom | [PR #1](https://github.com/Spidy092/shubhavele/pull/1), merged 9 December 2026 | Branch head is an ancestor of main; zero commits ahead |
| feat/save-the-date-collection | [PR #2](https://github.com/Spidy092/shubhavele/pull/2), merged 10 December 2026 | Branch head is an ancestor of main; zero commits ahead |
| dot/vikram-kavya-invitation | [PR #3](https://github.com/Spidy092/shubhavele/pull/3), squash-merged 9 December 2026 | Original complete tree equals the squash tree; squash commit is in main |
| dot/restore-27-invitations | [PR #4](https://github.com/Spidy092/shubhavele/pull/4), squash-merged 9 December 2026 | Original complete tree equals the squash tree; squash commit is in main |

This was a source/commit reconciliation, with no new merge content to build. No new build, runtime test or deployment was performed for this PRD; historical test reports and committed test files are not represented as current execution results.

| Area | Repository-verified finding | Implication for this PRD |
| --- | --- | --- |
| Framework | Astro static output, TypeScript and Zod | Keep the rendering foundation unless an implementation spike proves a blocker |
| Invitation catalogue | 27 layouts: 24 wedding, one birthday, one housewarming and one baby shower | Strong visual inventory; non-wedding depth needs expansion after the editor contract |
| Save the Date | Seven additional designs and preview routes | Convert fixed sample content into customer project data |
| Other invitation | One bespoke Vikram & Kavya route outside the catalogue | Treat as a separate authored example until certified |
| Editing | 20 of 27 invitation layouts expose a temporary four-field form | This is not a durable, complete customer editor |
| Data model | Template fixture mixes design metadata and fictional event content | Split reusable design, sample data and customer-owned content |
| Sections and style | No customer section-order/visibility model or common style-token contract | Implement a manifest and section-instance system |
| Commercial backend | No account, customer draft, order, payment or paid-publication service in current application source | Build the commercial service layer |
| Languages/time | Partial English/Kannada labels and India-specific date handling | Audit actual language coverage; introduce explicit locale and time-zone fields |
| Calendar | Shared helpers and limited invitation routes | Generalize function calendars to every sold occasion |
| Quality assets | 37 committed Playwright spec files | Extend the established test conventions; existence is not passing evidence |
| Skills | 28 SKILL.md files and 26 lock entries | Select relevant workflows rather than add overlapping design tools |

Sources: [R02](https://github.com/Spidy092/shubhavele/blob/ff407059f2a697bc398ba3471a9ed78e528c5333/package.json), [R03](https://github.com/Spidy092/shubhavele/blob/ff407059f2a697bc398ba3471a9ed78e528c5333/astro.config.mjs), [R04](https://github.com/Spidy092/shubhavele/blob/ff407059f2a697bc398ba3471a9ed78e528c5333/src/lib/templates.ts), [R05](https://github.com/Spidy092/shubhavele/blob/ff407059f2a697bc398ba3471a9ed78e528c5333/src/pages/invitations/%5Bid%5D.astro), [R06](https://github.com/Spidy092/shubhavele/blob/ff407059f2a697bc398ba3471a9ed78e528c5333/src/lib/invitation-client.ts), [R07](https://github.com/Spidy092/shubhavele/blob/ff407059f2a697bc398ba3471a9ed78e528c5333/src/lib/save-dates.ts), [R08](https://github.com/Spidy092/shubhavele/blob/ff407059f2a697bc398ba3471a9ed78e528c5333/tests/no-rsvp.spec.ts), [R09](https://github.com/Spidy092/shubhavele/blob/ff407059f2a697bc398ba3471a9ed78e528c5333/docs/PROJECT-STATUS.md), [R10](https://github.com/Spidy092/shubhavele/blob/ff407059f2a697bc398ba3471a9ed78e528c5333/skills-lock.json).

The README still describes four original demos. Current source establishes the larger catalogue, so the old count must not drive product planning. The seven invitation layouts lacking the temporary edit form are cinematic-night, deepa-muhurtham, deepotsav, ivory-editorial, kankotri, panna and thiruvathira. This distinction matters: a design cannot be sold as fully editable simply because its route exists.

Historical notes describe an external RSVP demo server and SQLite data outside the repository. That service's present implementation and deployment were not inspected. The correct finding is that the current audited application source lacks the commercial backend; it is not a claim that no server has ever existed. [R09](https://github.com/Spidy092/shubhavele/blob/ff407059f2a697bc398ba3471a9ed78e528c5333/docs/PROJECT-STATUS.md)

### 3.2 Three.js and assets

The current client dynamically loads recovered lantern, petal and motion bundles. The lantern and petal bundles import a bundled Three.js module even though package.json has no direct Three.js dependency. There is real WebGL behavior in some paths; a filename containing “3d” does not establish that every design uses it. [R02](https://github.com/Spidy092/shubhavele/blob/ff407059f2a697bc398ba3471a9ed78e528c5333/package.json), [R06](https://github.com/Spidy092/shubhavele/blob/ff407059f2a697bc398ba3471a9ed78e528c5333/src/lib/invitation-client.ts)

Before commercializing those paths, recover or retain reproducible source, identify the exact dependency version, verify asset/software licenses, and bring the bundles into a documented build. Preserve their visual behavior while measuring loading, cleanup, low-power fallback and reduced motion. Do not perform an unrelated framework or dependency upgrade as part of productization.

### 3.3 Reuse and migration priorities

Reuse the existing artwork where its rights are established, distinct compositions, opening interactions, readable DOM text, calendar helpers, Zod validation and responsive tests. Audit hardcoded names, family copy, captions and other prose in every launch layout.

Create a migration adapter from existing fixtures into the new template definition plus sample-site data. Keep existing demo routes working during migration. A customer site must not share the mutable fixture used by other customers. The shared Base.astro currently does not emit noindex and demos appear in the sitemap, despite older architecture prose describing noindex demos; the new privacy/indexing policy needs implementation and verification. [R13](https://github.com/Spidy092/shubhavele/blob/ff407059f2a697bc398ba3471a9ed78e528c5333/src/layouts/Base.astro), [R14](https://github.com/Spidy092/shubhavele/blob/ff407059f2a697bc398ba3471a9ed78e528c5333/docs/ARCHITECTURE.md) Existing data must not be silently rewritten merely to fit a new design.

The common editor contract should standardize what data means and how it is edited, while letting each template render it with its own composition. It should not flatten all designs into an identical sequence of boxes.

### 3.4 Where the current product and v1 fall short

This is a gap assessment against the confirmed scope. Severity is an implementation judgment, not a market ranking or measured customer complaint frequency.

| Gap | Evidence or current limitation | Consequence if ignored | Required response |
| --- | --- | --- | --- |
| Studio treated as a later audience | v1 §2.2, §14.3, phase F and REQ-068/078 | The foundation cannot represent the confirmed users | Promote studio workspace and collaboration foundations to P0 |
| Temporary authoring | Current four-field edits do not persist as customer projects | Hosts and studios can lose preparation work | Durable drafts, clear save status, upload recovery and revision history |
| Missing commercial service | Current source lacks the paid-publication service | Attractive demos cannot be sold as a complete hosted workflow | Implement accounts, orders, verified entitlement, publication and operations |
| Single-owner shorthand | v1 often merges host, payer and editor | Wrong access, invoices, approval or transfer | Separate workspace, client, project membership, payer, approver and publisher |
| No client work cycle | v1 has no concrete brief-to-proof-to-delivery flow | Feedback can be lost and the wrong design can go live | Project stages, scoped intake, comments, revision-bound approval and delivery receipt |
| Subscription dependence unclear | Studio plan and site hosting were not defined independently | A renewal failure could unexpectedly break a sold client link | Costed per-site hosting entitlement and explicit studio lapse rules |
| Reuse can copy personal data | Existing sample fixtures are not a safe studio preset system | Another client's names, photos or approval can leak into a new job | Separate reusable design from private project data; sanitize duplication |
| Branding and financial privacy incomplete | No studio/client disclosure contract in v1 | Client-facing screens can expose wholesale charges or unwanted branding | Brand layers, permission rules and client-facing commercial summaries |
| Offboarding not operational | v1 mentions transfer without a procedure | Staff departure or studio closure can strand work | Revocation, verified transfer, continuity, export and support case rules |
| Language/occasion readiness unproven | Partial English/Kannada and wedding-heavy catalogue | A supported-looking template may fail on real client content | Per-occasion and per-language certification |
| Best-product claim has no user evidence | No observed studio/customer task study or paid pilot | Features may add complexity without improving delivery | Test both journeys and measure unplanned rework, task success and support burden |

The first three are verified source/scope gaps. The later consequences are risks inferred from the proposed workflow, not claims of incidents that already occurred. Specifying a remedy does not mark the implementation gap as closed.

## 4. Competitor evidence and product implications

### 4.1 Research method

Seventeen distinct services were researched using official product, help or pricing pages: the original fourteen consumer/event services plus Duda, Webflow and Aisle Planner. Wix Studio extends the existing Wix comparison. They include direct Indian invitation services, wedding website builders, general invitation tools and one broad website-builder benchmark. Prices below are snapshots accessed on 12 December 2026. They are not verified checkout quotes, guaranteed tax-inclusive totals or evidence of Indian willingness to pay.

No paid checkout, authenticated editor trial, real guest invitation, uptime test or refund execution was performed. “Unknown” means not established from the reviewed material. It must not be rewritten as “feature absent.” Market share, testimonials and vendor performance claims were not used as proof of product quality.

### 4.2 Consumer and event-product comparison

| Service | Documented pattern | Important requirement learned | Evidence |
| --- | --- | --- | --- |
| Riley & Grey | Free editing; publish at US$39/month or US$299/year; template controls vary | Show each design's capabilities; preserve content on switching; explicitly choose draft versus immediate-live saves | [C01](https://www.rileygrey.com/pricing), [C02](https://help.rileygrey.com/article/133-template-based-designs) |
| Joy | Free core website with paid extras; page controls and compatible motion options | Hide must preserve content; layout/effect compatibility belongs in the manifest | [C03](https://withjoy.com/pricing/), [C04](https://withjoy.com/help/en/articles/8293966-change-page-order-names-and-hide-pages), [C05](https://withjoy.com/help/en/articles/11832050-how-to-design-your-website-layouts-colors-themes-and-fonts), [C06](https://withjoy.com/help/en/articles/8320150-general-faqs-custom-domains) |
| Zola | Free website model; hide/reorder pages; optional domain forwarding | A hidden/private event is not necessarily shown in a personalized schedule; specify the actual guest experience | [C07](https://www.zola.com/faq/115001755251-how-do-i-hide-or-reorder-my-wedding-website-pages-), [C08](https://www.zola.com/faq/115001755451-does-zola-sell-custom-domain-names-), [C09](https://www.zola.com/faq/360003210671-what-is-a-private-event-and-who-can-see-it-on-my-website-), [C34](https://www.zola.com/wedding-planning/website) |
| Wedsaro | One-time ₹799–₹3,999 design tiers; wedding plus two months hosting; 96-hour editing window | Disclose term and edit rights; propose ordinary corrections throughout Shubhavele's paid term | [C10](https://www.wedsaro.com/) |
| WedSites | Displayed $39/$99/$199 one-time plans with 6/12/24 months hosting | Clear section ordering, theme preservation, paid domain mapping and optional guest-specific visibility | [C11](https://wedsites.com/pricing/), [C12](https://help.wedsites.com/en/articles/14455889-reordering-sections), [C13](https://help.wedsites.com/en/articles/14455971-applying-themes), [C14](https://help.wedsites.com/en/articles/14455519-can-i-use-my-own-domain-name), [C15](https://help.wedsites.com/en/articles/14456015-how-do-i-show-different-content-to-different-guests) |
| Maṅgalya | Regional invitation content; publish from ₹799 with 60 days stated hosting | Script support, free-text family/ceremony names and full interface translation are different claims | [C17](https://mangalya.app/south-indian-wedding-invitations), [C18](https://mangalya.app/templates) |
| eInvit | Multi-occasion guide; free and paid plans, ₹499/30 days through ₹4,999/730 days | Stable provider URLs, explicit feature toggles and plan entitlements; keep marketing and actual limits consistent | [C19](https://einvit.in/user-manual) |
| InviteFlow | Free customize/preview; website from ₹299; event plus one week, capped at six months | Separate hosted website, printable card and video deliverables; verify conflicting studio-editor claims | [C20](https://inviteflow.in/online-wedding-invitation/), [C33](https://inviteflow.in/studio/), [C35](https://inviteflow.in/pricing/) |
| Bliss & Bone | Seven-day trial; US$17/month or US$159/year Standard; US$29/month or US$269/year Premium | Sections and page permissions can be tiered; domains and hosting must be explained separately | [C25](https://blissandbone.com/wedding-website/features-and-pricing), [C26](https://blissandbone.com/help-center/website-custom-url-setup), [C27](https://blissandbone.com/help-center/website-section-design) |
| Paperless Post | Card/Flyer features and distribution metered in Coins; pricing rollout varies by cohort | A customizable provider slug is not a customer-owned domain; recipient pricing is a distinct business model | [C21](https://paperlesspost.zendesk.com/hc/en-us/articles/48175034941851-Feature-Set-Pricing), [C22](https://paperlesspost.zendesk.com/hc/en-us/articles/34377522587675-How-much-does-a-Shareable-Link-cost-for-my-event) |
| Partiful | Free core event/invitation product; optional premium designs/subscription and ticket fees | Personal-event hosts have free alternatives, so paid value must be validated | [C23](https://help.partiful.com/en-us/articles/15525600-how-does-partiful-make-money), [C24](https://help.partiful.com/en-us/articles/15525299-creating-your-first-partiful-event) |
| Wix | Broad website builder; one paid plan per premium site; template replacement requires a new site | Portable celebration content and reversible design switching can be a useful product advantage | [C28](https://support.wix.com/en/article/about-templates) |
| InviteMart | Primarily assisted image/PDF/video delivery; a separate website product is advertised | Assisted design and browser self-service need separate scopes, turnaround and hosting terms | [C29](https://invitemart.com/), [C30](https://invitemart.com/collections/website-invitation/products/wedding-website-pop-up-book-invitation-flipbook-style-e-invite-web-01) |
| RSVPify | Personal-event free tier and paid registration tools; unique event addresses | Useful benchmark for later RSVP/capacity requirements, not a reason to add ticketing to P0 | [C31](https://rsvpify.com/pricing/personal-events/), [C32](https://help.rsvpify.com/en/articles/5270511-where-do-i-find-my-event-url-how-should-i-list-it-on-my-event-invitations) |

WedSites' retrieved price page uses a dollar symbol without a currency label in the extracted pricing text; retain “displayed $” until checkout currency is confirmed. Do not convert competitor prices to INR without an exchange-rate and tax basis.

### 4.3 Evidence conflicts and exclusions

- WedSites' current pricing and newer FAQ support custom domains on every paid plan; older help limits them to Standard/Pro. Use the newer direct product documents provisionally and verify the paid entitlement before any vendor purchase.
- Paperless Post explicitly calls its feature-set pricing a progressive rollout. Its 0/2/5/8 Coins per recipient and other share-link charges must not be collapsed into one universal rate.
- Zola's desktop page reordering is documented; the mobile article contains inconsistent instructions. Its private events appear to invited guests in RSVP, while the Schedule hides them from everyone.
- Maṅgalya's current catalogue extraction did not reliably establish a design count; no template-count or product-scale claim is used.
- InviteFlow's consumer and studio offers differ. The fresh FAQ advertises advanced editing and prices that differ from older indexed pricing; direct pricing retrieval redirects to signup. The latest directly read terms confirm a 24-hour trial. Current editor availability and final studio price remain untested at checkout; section 4.5 records the updated evidence. [C20](https://inviteflow.in/online-wedding-invitation/), [C33](https://inviteflow.in/studio/), [C35](https://inviteflow.in/pricing/)
- eInvit's guide contains feature/plan language that requires checkout validation, including a broad gallery claim alongside finite plan photo limits.
- Nivresh Invites appears in repository history as creative inspiration. Its current official pages could not be retrieved, so current capabilities and operating status remain unverified.
- An InviteMart website product page mixes website claims with generic file-delivery wording. Hosting duration, customer editor access and exact URL terms remain unresolved.

### 4.4 Recommended differentiation to validate

The proposed value is distinctive celebration design with dependable direct self-service and studio delivery: regional visual options, editable live text, optional cinematic openings, easy section controls, reliable phone viewing, predictable hosted URLs and corrections throughout the paid term.

This is a positioning hypothesis. It needs observed customer choices and paid-pilot evidence. Neither a large template count nor complicated animation alone establishes that customers will pay.

### 4.5 Studio and agency workflow evidence

The additional research broadens the original consumer comparison. Agency builders are workflow benchmarks, not claims of identical Indian celebration demand.

| Source | Vendor-documented observation | Implication / boundary |
| --- | --- | --- |
| Maṅgalya professionals | Client/team workspace, studio branding and a stated ₹479 studio release fee versus ₹799 personal release [S02](https://mangalya.app/professionals) | Supports separate professional and direct offers; does not verify a self-service studio shop or transfer process |
| InviteFlow FAQ and business page | Studios collect their own client price; guest invitations use studio branding; live hosting depends on the studio plan [S01](https://inviteflow.in/faq/), [S03](https://inviteflow.in/business/) | Separate the two payment relationships and explain continuity; actual checkout was not tested |
| Maṅgalya professional terms | Authorizes studio client work while reserving platform design rights [S05](https://mangalya.app/terms) | Write explicit rights for finished client deliverables and reusable templates |
| Maṅgalya retention page | Studio records survive an individual staff member leaving [S06](https://mangalya.app/trust/data-retention) | Records belong to a workspace, not the employee who created them |
| Duda | Client accounts, site permissions, intake and agency-site operations are distinct functions [S08](https://support.duda.co/hc/en-us/articles/26519392519575-Manage-Clients), [S09](https://support.duda.co/hc/en-us/articles/26519965613847-Import-and-Collect-Content) | A client portal needs its own data and authorization contract |
| Wix Studio | Client content editing and feedback are documented workflows [S12](https://support.wix.com/en/article/wix-studio-inviting-a-client-to-join-a-site), [S13](https://support.wix.com/en/article/wix-studio-getting-client-feedback) | Offer controlled client changes and review; feedback on a saved site is not proof of immutable approval |
| Webflow | Site-specific client seats and client payments are separate from workspace ownership [S14](https://help.webflow.com/hc/en-us/articles/48418767041427-Manage-client-seats), [S15](https://help.webflow.com/hc/en-us/articles/35335039878035-Client-payments) | Separate access, payment responsibility and ownership |
| Aisle Planner | Event-project client collaboration provides a relevant professional-workflow comparison [S16](https://help.aisleplanner.com/en/articles/3525544-what-privacy-settings-does-aisle-planner-have-in-each-project) | Validate the minimum invitation workflow; do not inherit a full planner suite |

Fresh InviteFlow FAQ prices and editor claims differ from older indexed studio pricing. Its latest directly retrieved terms agree on a 24-hour trial. The older seven-day wording is stale evidence, not a current terms contradiction. Treat price/advanced-editor availability as unresolved without a current trial or checkout. [S01](https://inviteflow.in/faq/), [S04](https://inviteflow.in/terms-and-conditions/), [C35](https://inviteflow.in/pricing/)

Do not extend consumer licensing into studio resale by assumption. For example, eInvit's reviewed terms describe personal-event use and require separate authorization for commercial exploitation. It remains a consumer comparator unless a professional agreement is established. [S07](https://einvit.in/terms)

Handover is not universally seamless: Duda documents unpublishing and a new site subscription on transfer, while Webflow documents a supported paid-site transfer path with continuity. Shubhavele’s stable-URL handover is a proposed requirement with its own acceptance gate. [S10](https://support.duda.co/hc/en-us/articles/26519246911639-Transfer-a-Site-to-a-Different-Account), [S15](https://help.webflow.com/hc/en-us/articles/35335039878035-Client-payments)

Agency client billing is also distinct from an ordinary hosting purchase: Duda documents an integration with a location-dependent payment provider. This does not establish merchant availability for every Indian studio. [S11](https://support.duda.co/hc/en-us/articles/26519437186199-Client-Billing)

### 4.6 Proposed product advantage and its proof

The proposed advantage is dependable studio delivery combined with a simple customer experience: distinctive editable designs, secure content collection, an understandable proof, controlled revisions, stable paid hosting and clear handover. These are hypotheses to test. Public documentation does not prove competitors lack the same capabilities.

The differentiator should be demonstrated by real tasks: a studio completes a client job with less unplanned rework, a client understands what they approved and purchased, and a direct customer can publish without learning studio operations. Do not market Shubhavele as best, fastest or most reliable without comparable measured evidence.

## 5. Product concepts and information architecture

### 5.1 Keep these objects distinct

| Concept | Meaning | Changes independently of |
| --- | --- | --- |
| Occasion category | Wedding, birthday, housewarming, baby shower or other approved celebration | The visual template |
| Template definition/version | Reusable layout, controls, sections, defaults and licensed assets | Customer facts and ownership |
| Demo | Synthetic sample rendered with a template | Every customer's private or published content |
| Event site/project | A celebration in a personal or studio workspace with explicit client/payer/grant relationships | Other projects using the same design |
| Function | A ceremony/gathering inside the celebration | The site's primary title and other functions |
| Draft revision | Saved working content | The current guest-visible revision |
| Published revision | Validated, immutable content/template snapshot | Continuing editor changes |
| Offer/entitlement | Purchased rights, limits and service term | Payment attempt and visual theme |
| Domain mapping | A verified address routed to the site | Domain registration and site payment |
| Invitation message/export | An optional delivery artifact pointing to the site | The hosted website itself |

Do not use “event” interchangeably for a site, a ceremony and an outbound invitation. The user interface may say “Your celebration” and “Functions,” while the data model keeps those identities stable.

### 5.2 Proposed screens

Public surfaces: home, occasion collection, search/filter results, template detail, full demo, pricing/how it works, policy/help pages.

Direct-customer surfaces: self-registration/sign-in/recovery, customer dashboard, setup, editor, media manager, preview, checkout, payment status, publication status, sharing, orders/receipts, site settings, renewal/archive/delete and support.

Studio surfaces: workspace switcher, client/project list, assigned work, brief collection, private presets, draft editor, proofs/comments/approval, brand settings, platform billing, delivery, team permissions and lifecycle queue.

Studio-client surfaces: scoped project portal, content request, proof, feedback, approval, permitted correction fields, delivered URL/files, hosting/edit terms and support. These do not expose the studio’s other clients, internal notes or wholesale bills.

Operator surfaces: template catalogue/version approval, orders and refunds, failed publishing/reconciliation queue, customer-access assistance, abuse/takedown handling, asset-rights records, audit log and operational metrics.

The editor should expose a small set of understandable work areas: Content, Sections, Design, Media and Settings. A live preview sits alongside them on desktop. On phones, switch cleanly between controls and preview; do not squeeze desktop panels into unusable columns.

### 5.3 Navigation and minimum useful content

Navigation is derived from reachable visible sections. When a section hides, its link and empty spacing disappear. When section order changes, reading order and navigation follow.

A Save the Date may use a date or an explicit date-to-be-announced state and omit a venue. A full invitation can omit story, family names, gifts, gallery, music and other optional sections. Publishing validation must respect the selected stage and visibility; it must not force the customer to disclose a private address or insert fictional information.

Require a meaningful site title and enough customer-approved information for the chosen stage. Empty required slots are identified in the editor; optional empty sections collapse safely.

### 5.4 Workspace and project structure

| Object | Meaning | Boundary |
| --- | --- | --- |
| User identity | A person signing in | Can have memberships in multiple workspaces |
| Personal workspace | A direct customer's own projects and purchases | Does not expose studio administration or grant rights to a studio-managed client project |
| Studio workspace | A business team's client work and platform account | Owns operational records independently from a staff account |
| Client record | Studio-managed contact/brief relationship | Not automatically a login, project owner or permission grant |
| Project / celebration site | A particular client's celebration and invitation deliverable | Has one custodial workspace at a time and explicit external client grants |
| Membership / project grant | An actor's permissions and scope | Workspace membership is distinct from access to a selected client project |
| Billing account | The payer for a platform order | Does not imply content ownership, client approval or publish authority |
| Proof / approval | Reviewable version and decision | Bound to the selected project, revision and designated approver |
| Studio preset | Reusable licensed design/settings | Excludes client facts, media, comments, approval and financial records |

Keep the workspace name and current project visible in operational screens. Switching context must invalidate scoped caches and prevent an upload, checkout, export or background task from targeting the previously selected workspace. A studio client sees only their assigned project portal, not the studio dashboard.

### 5.5 Invitation as a workspace area and a website section

The owner confirmed both of the following:

- **Invitations area:** a top-level studio product area listing invitation projects, drafts, review states, delivery and expiry. A studio can filter by client, assigned person, occasion, event date and status. The separate customer dashboard provides a simple own-invitations area for direct customers.
- **Invitation section:** an editable formal invitation block in a celebration site, alongside schedule, venue, story, gallery and other supported sections. It contains inviting parties, invitation wording, selected function references, images/motifs where supported, and calls to action.

A template is the design system, an invitation section is an instance of content, and a customer project is the durable workspace record. Hiding the invitation block must not delete the project, cancel hosting or erase event data. A supported invitation-only presentation can use a minimal set of sections; a full celebration website can use additional sections.

The approved product direction now includes studio client management, bookings, photo proofing, albums and optional Live Photos. Section C governs operating limits. A ticket marketplace remains separate.

### 5.6 Controlled studio provisioning and creator access

The owner’s latest instruction is that Shubhavele issues studio access. The proposed concrete flow is platform operator approval → create the studio workspace and designated initial administrator → send a one-use activation invitation → recipient verifies identity and sets up secure sign-in → activate only the approved studio role. Public registration, a URL parameter or an email domain cannot grant studio privileges.

Do not send shared passwords or derive a password from a phone number. Activation is recipient/workspace/role bound, expires, can be revoked and is recorded in an audit log. Reissued invitations invalidate superseded ones. An account cannot activate into an unapproved workspace by changing an identifier.

Studio staff additions require the capability explicitly granted by Shubhavele’s provisioning policy. Until that delegation is selected, the operator controls creator-account provisioning; a studio owner does not automatically obtain authority to create more studios or unrestricted creator accounts.

The owner confirmed that direct customers can still sign up and create their own invitations. Customer registration creates personal access only. An existing customer's identity can also hold a separately authorized studio membership or client-review grant; neither is inferred from a matching email, customer record or public signup. A studio client who self-registers does not thereby gain editor or owner rights over the studio-managed project. Review, approval and any limited client editing remain explicitly scoped.

### 5.7 Separate customer and studio dashboards

Separate dashboards are confirmed scope. Give each audience its own landing experience, navigation, summary cards, lists and primary actions. Shared backend services and reusable interface components are appropriate, but the product must not make a direct customer navigate studio operations or make a studio manage client jobs through a personal-only project list.

| Surface | Primary information | Main actions and navigation | Access boundary |
| --- | --- | --- | --- |
| Customer dashboard | Own invitations, draft/live status, event date, purchased hosting and next action | Create invitation, browse templates, edit, preview, pay/publish, share, orders, renewal and support | Personal projects and purchases only; no studio client list, staff controls or wholesale billing |
| Studio dashboard | Permitted client jobs, brief/review/approval queues, assigned work, delivery status and site expiry | Clients, Invitations, proofs/reviews, assigned staff, approved brand presets, platform billing and support | Granted workspace/project capabilities; finance and staff administration appear only to authorized roles |
| Client review portal | The assigned studio project's brief, proof, comments, approval and delivered link | Supply details, review, request changes, approve as designated client and use permitted correction fields | A scoped project experience; it does not grant studio dashboard access or unrestricted ownership |

The platform operator uses a separate restricted administration area for studio approvals, account activation/revocation, template/offer management and audited support. This is not a studio role.

Proposed route distinction: `/dashboard` for customers, `/studio` for approved studio work and `/admin` for authorized platform operators. Exact paths are an implementation choice. A person authorized for both personal and studio work can deliberately switch context; the destination visibly identifies the workspace, and switching clears or re-keys scoped data. Route knowledge does not grant permission.

Acceptance requires distinct customer and studio landing/navigation behavior on desktop and mobile, correct post-login routing, sensible empty/error states, and server-side checks when the wrong dashboard or resource is requested directly. Studio client-review links open the scoped portal rather than exposing either full workspace by default.

## 6. Customer journeys and required states

### 6.1 Browse and select

Catalogue cards show occasion, design style, actual example image, whether motion is optional, supported scripts, price or truthful starting price, and material limitations. Avoid unverified badges such as “most popular.” Filters should reflect reviewed metadata, not infer religion or language from a person's name.

A detail page has a full demo, supported sections/controls, phone preview, plan restrictions, hosting explanation, asset replacement rules and a clear Use this template action. Viewing should not require payment or an account.

### 6.2 Create and save

Create a distinct project from the selected template version and synthetic starter content. Mark sample fields explicitly. Before publication, the customer must replace or deliberately confirm publishable values; unused sample stories, dates, names, captions and contact details are omitted or block publication, never silently shipped as customer facts. Use a short guided setup for occasion, title/hosts, primary date or TBA and relevant functions.

Customers personalize and preview before registration. Use local files for temporary exploration. Verify identity at durable save, shared preview or checkout and require verification for durable cloud uploads. Section B governs draft recovery. Studio and client access remain independently scoped.

The dashboard displays saved projects with distinct Draft, Payment pending, Paid/unpublished, Publishing, Live, Expired and Archived labels. Billing, publication and event status are independent; a paid but failed publication is recoverable without repurchase.

### 6.3 Customize and preview

Every accepted edit is represented in the persisted model. The interface shows Unsaved, Saving, Saved, Offline/Retry and Conflict states. Saved means a server acknowledgement exists. A preview-only DOM change is insufficient.

Use the same rendering logic for personalized preview and publication. Show mobile and desktop views, including the opening state, opened content, reduced-motion fallback and important long-text cases. A preview link is private or deliberately created with revocable access; it never becomes public just because the URL is hard to guess.

### 6.4 Review, pay and publish

The review screen identifies the selected site, exact draft revision, template/version, customer URL, package, tax treatment, amount, hosting duration/start rule, editing entitlement and applicable policies.

For a direct customer, recommend a Pay and publish button binding their action to the reviewed revision. After verified payment and all publication gates pass, publish that revision. For a studio project, payment may be completed before approval, but publication additionally requires the designated client approval and an authorized publisher. Show Paid — awaiting approval when that is the true state. Pay now, publish later is a separate explicit choice. A later autosaved draft must never be silently substituted.

Payment pending or a closed checkout leaves the project intact. A provider-confirmed payment with failed publishing produces Paid — publication needs attention, with an idempotent retry and operator support.

### 6.5 Edit after publication

Continue editing a working draft while guests see the current published revision. Show “Unpublished changes” and Preview changes. Publish changes validates current permission, approval policy, entitlement and privacy before atomically promoting the chosen revision. Ordinary content corrections during the active term should not require another site purchase.

Switching to a design with a higher entitlement may require an upgrade, but preview the differences and price before applying it. Store the prior revision so the customer can recover from a mistaken switch.

### 6.6 Event and hosting lifecycle

An authorized host/publisher can publish a postponed or canceled-event notice through the applicable approval policy without deleting the site or canceling the hosting entitlement. A past event gets a meaningful countdown/heading state. Calendar and venue details must agree with the published event status.

At expiry, apply the approved hosting and retention policy. Show the owner clear renewal/export choices. Guest output should be a neutral unavailable/expired message without leaking personal content. Renewal restores the appropriate retained site; it must not invent recovery after deletion.

### 6.7 Studio preparation and client intake

Create or select a client, then create a project with occasion, event date/TBA, assigned staff, expected deliverable, designated approver and contact/access preferences. Show a short checklist of missing facts and media. A client may have several independent projects; related ceremonies remain functions within one project.

Provide a project-scoped content request. The client can supply reviewed spelling, dates, venues and permitted photos on a phone, save partial work and resume. Instructions must explain which fields are necessary and which are optional. Uploads are private until the publication policy permits disclosure; possession of a public file URL is not the intended intake access control.

New client submissions create a reviewable intake revision. They must not blindly overwrite a designer's newer changes or publish immediately. Show differences and provenance so the studio can accept fields deliberately. Original values and the last saved client submission remain recoverable under the stated retention rules.

Recommended operational stages are Brief needed, Drafting, Internal review, Client review, Changes requested, Approved, Ready to publish, Live and Delivered. These are task stages separate from payment, hosting and access states. Do not create a full CRM merely to support this compact production queue.

### 6.8 Proof, feedback and approval

A proof is a private snapshot of a specific candidate revision, not a URL that silently follows every saved edit. Include its version, preview date, relevant deliverable and a plain-language explanation of what approval means. The studio can issue a new proof, expire or revoke a previous one, and see whether feedback applies to an older revision.

Client comments and internal studio notes have separate visibility. A comment should refer to the proof revision and a stable section/field when possible. Acknowledging a comment, resolving it and accepting the overall design are different actions. A published invitation never includes review notes.

Recommend one designated client approver for P0, with additional reviewers who can comment. Record the chosen policy per project. The approver confirms through a verified account or appropriately scoped verified review flow; merely loading an anonymous preview cannot mark the project approved. A studio member cannot impersonate the client or create a client-approval record by toggling a front-end status.

Approval records bind the project, immutable candidate revision, template version, assets/crops, visible content, design, branding, public metadata and disclosure/access choices. A guest-visible change produces a new candidate and invalidates approval for that candidate. Internal notes that do not affect the deliverable need not invalidate design approval. A rejected or superseded proof cannot authorize publication.

The record covers the canonical URL and intended sharing outputs where applicable. Time-dependent display such as an agreed countdown is evaluated from the approved event-time inputs; its ordinary passage of time is not a content edit. Replacing the designated approver or changing the approval policy requires verified authority under the agreed client contract and recorded recipient acceptance, with a conservative default of fresh approval before the next publication. A studio administrator cannot appoint itself or an associate as the client approver to bypass sign-off. Pending proof/publish authority is invalidated when the authorized approver changes. Preserve historical attribution without granting a former participant continuing access.

Payment approval, design approval and publish permission are distinct. The publication worker checks all required permissions, valid entitlement and the approved candidate at the moment it promotes the snapshot. A direct customer's deliberate reviewed Publish action can satisfy their own approval requirement without a fictitious external reviewer.

If the studio already paid for this site's offer before the client requests a correction, create and approve the corrected candidate without buying the same entitlement again. The payment order preserves its original quoted revision as evidence; the entitlement permits later authorized revisions within the purchased capabilities and term. A new premium feature or other price-changing scope requires an explained additional quote. Never substitute a later candidate into an earlier automatic Pay and publish instruction without a new deliberate publication action.

Urgent corrections follow the authority agreed for that project. If the client has not delegated the relevant change, obtain approval of the correction. Emergency unpublish for privacy/security can be separately authorized and audited. Do not add an unrestricted studio override that makes the approval promise meaningless.

### 6.9 Delivery, corrections and handover

Delivery shows the live canonical URL/QR, included deliverables, hosting end date, who to contact, which edits the client can make and what happens at expiry. Confirm the actual live revision; a copied link is a delivery action, not proof that a client or guest read it.

Client content edits use an intentionally limited mode. Expose only permitted fields, preserve design constraints, and send changes through the project's review/publish policy. Studios can retain the design task without forcing clients to use a full design editor for a spelling correction.

P0 includes a controlled transfer workflow, which may be operator-assisted initially. Verify the source custodian, recipient identity and accepted transfer scope. Preserve the project's public URL, content history needed for operation, paid hosting end date and eligible assets. Transfer only the selected project's rights and data; studio-only notes, wholesale invoices, other clients and unrelated studio presets do not move.

Financial records remain attributed to the original transaction. Future payer changes are explicit. Existing domain control and shared asset references must be resolved before transfer. Revoke obsolete staff/client tokens and grants after completion; any retained studio collaborator access requires the recipient's explicit choice.

If a studio closes, loses its owner account or disputes a client request, route the case through a documented evidence and dispute process. A claimed name or possession of a public URL is insufficient to seize a project. Ordinary studio non-renewal follows the previously purchased site-entitlement policy; abuse suspension follows a separate policy.

## 7. Template system and customization contract

### 7.1 Required per-template manifest

Every sellable template version must declare:

- Stable template ID, version, display name, occasion compatibility and draft/published/retired status.
- Supported section types, repeatability, minimum/maximum instance rules and any fixed structural anchors.
- Editable field schema: text lengths, optionality, defaults, validation, safe link types and locale handling.
- Theme controls: permitted palette tokens, font choices, size range, backgrounds, spacing/density and alignment where supported.
- Media slots: type, aspect ratios, recommended resolution, focal point, crop modes and mobile overrides.
- Motion/audio capabilities, user controls, reduced-motion behavior and static/failure fallbacks.
- Compatible optional modules and any price/plan restrictions.
- Renderer/source version, sample fixture, preview assets, asset-license references and test evidence.
- Migration rules and a compatibility report for switching from other template versions.

The manifest must govern the editor, server validation, preview and publisher. A button hidden in the editor is not a security or data-validation boundary.

### 7.2 What customers should be able to edit

| Area | Proposed P0 controls | Constraints that must be visible |
| --- | --- | --- |
| Text | Titles, names, role labels, welcome text, story, captions, FAQs, dress notes and calls to action | Length guidance, Unicode support and meaningful validation |
| Event facts | Functions, dates/TBA, time zones, venues, map URLs, contact information | No automatic fabrication of missing details |
| Images | Replace approved slots, crop, focal point, caption and alternative text | File/slot limits and desktop/mobile differences |
| Design | Approved colors, fonts, type sizes, backgrounds and style variants | Some artwork or composition may remain fixed |
| Sections | Add, hide/show, reorder, duplicate where meaningful, delete and recover | Compatibility, multiplicity and structural anchors |
| Opening | Use/skip supported reveal, replay, select available motion variant | Essential content remains independently accessible |
| Audio | Choose permitted soundtrack or silence; guest play/mute | Licensed tracks and browser gesture requirements |
| Sharing | Public title/image/description and customer URL settings | Privacy rules and slug availability |

Do not promise unrestricted visual design when the implementation offers a curated editor. Conversely, a common editing contract must not become an excuse to leave ordinary names, labels or paragraphs hardcoded.

### 7.3 Hide, delete and access control

| Action | Stored content | Guest result |
| --- | --- | --- |
| Hide section | Retained in the draft | Omitted from guest HTML/data/navigation after deliberate republishing |
| Show section | Restored unchanged | Included after intentional republishing |
| Delete section | Removed from active draft; recoverable under revision policy | Omitted after publishing |
| Remove from navigation | Retained and potentially reachable | Only navigation changes; never label this private |
| Restrict access | Retained behind an authorization rule | Returned only to an authorized guest |
| Unpublish site | Draft/history retained under policy | No guest access to the event content |

Hiding must not merely apply CSS display:none to sensitive content. Revoke or protect currently controlled asset access and invalidate relevant caches when needed. Previously downloaded files, screenshots and third-party copies cannot be recalled; the product must not promise that hiding erases every prior copy.

P0 supports whole-site access policy and section hiding. Guest/group-specific restrictions are P1 with an actual authorization design; they are not implied by the hide switch.

### 7.4 Reordering, duplication and dependencies

Sections have immutable IDs independent of their current position. Reordering works with drag-and-drop plus move-up/down controls for keyboard and touch accessibility. Fixed reveal/header/footer positions are permitted only when declared and explained before purchase.

Duplicates get new identities; their text is independently editable. Shared media references can remain shared until replaced. Dynamic modules that should exist once cannot be duplicated arbitrarily.

When a dependent section is disabled, preserve its values and explain the consequence. Examples: hiding all functions may remove schedule navigation; disabling a map must not remove the human-readable venue; disabling music must not affect the reveal.

### 7.5 Design switching and versioning

Preview the current customer content in the candidate design before switching. Identify incompatible sections, effects, fonts or media ratios. Keep unsupported content recoverable in the draft and allow cancellation without mutation.

A published site pins its template version and content revision. Releasing a new template version must not restyle every paid site unexpectedly. Security fixes need a documented compatibility path; optional visual upgrades are deliberate.

Retiring a template stops new purchases while keeping existing entitled sites renderable. Assets and renderer versions required by retained paid sites must remain available or be migrated with verified fidelity.

### 7.6 Template release certificate

A template becomes sellable only after its schema, complete editable text inventory, media/crop behavior, hidden-section behavior, order constraints, content switching, supported languages, responsive rendering, accessibility, motion fallback and rights record pass review.

The launch catalogue is the set that passes this certificate. Do not set “all 27” as a launch commitment before the conversion work is measured. A pilot should cover the four existing occasion families, a simple design, a complex animated design and the Save the Date transition. Expand in batches after the common contract is stable.

### 7.7 Formal invitation section contract

Declare invitation wording, inviting parties/roles, optional honorifics, reviewed regional text, selected function IDs, supported imagery, display style and buttons in the manifest. Keep essential names and event facts in editable text. A text-only minimal invitation must remain valid without a photograph, soundtrack or religious motif.

Dates and venues shown in the invitation section must reference the project's canonical function data. The schedule, directions and calendar use the same facts. A date correction must show its impact across these surfaces. A function subset within a section is a presentation choice, not an authenticated guest entitlement; do not claim it hides other functions from a guest unless the access model enforces that behavior everywhere.

Allow hide/show and permitted ordering with the same semantics as other sections. Validate a minimal usable published result when sections are hidden; do not force unnecessary private details. Exported cards/videos, if later purchased, are separately versioned outputs. Correcting the live website does not magically replace a file already downloaded or sent.

### 7.8 Studio reuse without client-data leakage

Wix Studio documents reusable templates for future sites and independence of existing sites. That supports separating reusable design updates from deliberate customer publication; it does not establish unrestricted cross-template switching. [S17](https://support.wix.com/en/article/wix-studio-creating-and-using-custom-templates)

Studios may save eligible palette, typography, section layout and licensed studio assets as private presets. A preset has a workspace owner, version, supported template/section versions and rights. Studio logos are separate from client photographs.

Starting a new client project from a preset creates new project/section IDs and clean placeholders. It excludes personal names, contact details, client originals, comments, approvals, tracking identifiers, orders, access tokens and URL claims. Copying content intentionally within the same authorized client context is a separate operation with a visible scope.

Applying a new studio brand or preset to existing projects must show which drafts are affected. It never silently updates a live client site or changes a previously approved proof. Previously purchased site rights and pinned renderers survive an ordinary future catalogue or membership change under the purchased support terms; any rights-related exception requires a visible remedy.

## 8. Occasion content and language requirements

### 8.1 Occasion-specific packs

| Occasion | Required modelling differences | Optional sections |
| --- | --- | --- |
| Wedding | Multiple hosts/subjects and functions; configurable family/role names | Story, family, travel, dress code, rituals, gallery |
| Birthday | Celebrated person or group; age can be omitted | Party instructions, theme, hosts, gallery |
| Housewarming | Household hosts, address visibility, ceremony/open-house timing | Welcome/blessing, parking, access instructions |
| Baby shower | Configurable parent/host/subject names; sensitive facts optional | Wishes, family message, gift links |
| Save the Date | Stage with date/TBA and possibly no venue | Short announcement, reveal, later full invitation |
| Other personal celebration | Editable title, roles, functions and appropriate reviewed wording | Modules selected from the approved section library |

Names and roles must not be fixed to bride/groom or one family structure. Religious motifs and ritual wording are explicit customer choices. Do not infer them from identity or automatically insert them because a customer selected a color palette.

### 8.2 Language scope

India first does not establish which Indian languages are launch requirements. The repository currently has partial English/Kannada elements. Recommend English plus one or more owner-selected regional languages that can receive fluent review; record the final list in D03.

Treat four capabilities separately: Unicode/script rendering, translated guest interface labels, customer-written multilingual content, and a translated authoring interface. A font file supports glyphs; it does not prove translation completeness.

P0 must preserve Unicode, use font fallbacks appropriate to every advertised script, prevent long-name clipping, set correct language metadata, and allow the host to supply reviewed wording. P1 can add parallel language versions, per-language preview and translation assistance. RTL support is advertised only after explicit layout/reading-order testing.

### 8.3 Dates, time zones and calendars

Store each function's local date/time, IANA time-zone identity and normalized instant where determinable. India can default to Asia/Kolkata; a destination function can override it. Do not derive every event from the viewer's local time or append a fixed offset to all data.

Model TBA, all-day, start/end times, date-only and postponed/canceled states explicitly. Countdown, event labels and calendar files derive from the same published function data. Give calendar events stable identifiers so a correction can be related to the original event. Test date boundaries and later international daylight-saving cases without claiming those markets are launched.

Directions should have a clear external map link and a readable address or host-approved alternative. A failed map embed must not block the invitation. Shared location is a host decision, especially for private homes.

## 9. URLs, hosting and domain behavior

### 9.1 Proposed URL map

The following use the reserved .example domain for illustration. They do not assert ownership or registration of a real Shubhavele domain.

| Surface | Example | Access / purpose |
| --- | --- | --- |
| Template detail | https://shubhavele.example/templates/mysuru-royal | Public sales/catalogue page |
| Template demo | https://shubhavele.example/demo/mysuru-royal | Public synthetic example |
| Owner project | https://shubhavele.example/app/sites/site_123 | Authenticated editor/dashboard |
| Review link | https://shubhavele.example/preview/opaque-token | Explicitly created, revocable preview access |
| Customer site, recommended P0 | https://shubhavele.example/e/asha-rohan | Stable purchased celebration URL |
| Customer subdomain, possible later | https://asha-rohan.shubhavele.example | Alternative routing model, not a separate hosting account |
| Customer-owned domain, P1 | https://ashaandrohan.example | Verified mapped alias for the same event site |

The product can launch with a provider path URL. Choose one canonical customer URL pattern and preserve it. Short paths avoid the DNS/certificate onboarding needed for every external domain, while satisfying the user's request for separate event addresses.

Template demo URLs represent reusable products. Customer URLs represent independent purchased sites. Ten customers using Mysuru Royal get ten projects, ten sets of private content and ten customer URLs.

### 9.2 What competitors actually establish

Joy documents a free path under withjoy.com and custom-domain forwarding; the provider address remains visible after redirection. Zola's help instructs a 302 redirect. WedSites documents a provider subdomain plus DNS-based custom-domain connection with SSL. Bliss & Bone states that a customer buys a domain separately and does not need an additional hosting package. These are different customer-facing models, not evidence of competitors' server topology. [C06](https://withjoy.com/help/en/articles/8320150-general-faqs-custom-domains), [C08](https://www.zola.com/faq/115001755451-does-zola-sell-custom-domain-names-), [C14](https://help.wedsites.com/en/articles/14455519-can-i-use-my-own-domain-name), [C26](https://blissandbone.com/help-center/website-custom-url-setup)

For Shubhavele, recommend true domain mapping if a custom-domain product is eventually sold: the purchased domain remains in the browser and routes to the customer's site. A cheaper forwarding-only option may be offered, but must be named accurately and demonstrated.

### 9.3 URL rules

- A site has a permanent internal ID; a human-friendly slug is an alias.
- Normalize and atomically reserve slugs; prevent collisions, case-equivalent duplicates and reserved platform names.
- Permit non-name slugs so the customer need not expose personal names in the URL.
- Changing content, date, template or language does not change the URL.
- If renaming is offered, warn about printed invitations/QR codes and retain a safe redirect or explicit retirement behavior.
- A deleted or expired site's old slug must not silently point to a new customer's celebration.
- Unpublished sites, private previews and owner settings never appear in public sitemaps.
- Personal sites default to search exclusion; the catalogue can be indexed. Search exclusion is not authentication.
- Every link/QR is generated from the canonical site mapping, not the currently open editor route.

### 9.4 Custom-domain lifecycle, P1

Track requested, ownership pending, DNS pending, certificate pending, active, failing, disconnected and retired states. A valid mapping requires verified ownership, uniqueness, a working certificate and a defined apex/www policy.

The customer retains domain ownership unless a separate registration service is explicitly sold. Domain registration renewal and Shubhavele service renewal are independent. Display both responsibilities clearly; a domain purchase is not lifetime hosting.

DNS or certificate failure leaves the provider URL usable. Disconnecting a domain removes the mapping and requires fresh verification before reassignment. Customer sessions and editing tokens remain on the platform's trusted application origin; guest domains are not a place to distribute privileged cookies.

Provider-specific apex and wildcard constraints must be tested before marketing the feature. Cloudflare and Vercel document different onboarding requirements; neither service choice is assumed by this PRD. [T02](https://vercel.com/docs/platforms), [T03](https://developers.cloudflare.com/cloudflare-for-platforms/cloudflare-for-saas/)

### 9.5 Studio identity, portal and optional storefront

Use stable internal project IDs independent of studio name, employee account or branding. A studio portal can use a provider path such as /app/studios/studio_123; a client review portal uses explicit scoped access, and the published celebration keeps its own canonical URL. The .example convention above applies to all illustrations.

Treat four separate features distinctly: branding on a guest invitation, branding on a client portal, a public studio showcase, and a custom-domain/white-label editor. Basic studio identity and accurate client-facing branding belong in P0. An independently configurable storefront with retail prices, lead routing or checkout is a P1 decision. Advanced white-label domains and removal of every platform reference require separate scope, rights and support terms.

Define which logo/name/contact appears on the invitation, proof, QR, share preview, client portal and receipt. Client approval includes the applicable public branding. Platform legal/payee identity and necessary service notices remain truthful. Wholesale prices and studio margin must not appear in client HTML, APIs, share metadata, proof exports or notifications.

Do not convert a private client project into a public portfolio item without appropriate permission. A branded showcase should use synthetic samples or specifically authorized work. Direct customers do not receive a studio footer unless they have intentionally engaged that studio under an approved relationship.

## 10. Commerce, plans and payment reliability

### 10.1 Recommended commercial model

For direct customers, start with a one-time purchase per celebration site, with a clearly bounded hosting term and normal self-service corrections included during that term. For studios, evaluate a separately priced per-site platform release/hosting offer; sections 10.6–10.7 define the proposed commercial separation and continuity rules. Offer premium creative designs or assistance separately. Keep guest viewing free and avoid a per-visitor fee at launch.

A concrete hosting hypothesis to validate is twelve months from first successful publication, with a separately priced extension. If Pay now, publish later is offered, disclose any activation deadline and the paid-unpublished retention policy before payment. This is a recommendation for D05, not an approved promise or an estimate of service cost. Compare it with shorter event-linked terms in customer trials. The chosen term must be configured in the offer and disclosed before checkout.

Do not set a selling price merely by copying the lowest competitor. The research shows both free alternatives and paid Indian offerings. Final prices require a contribution-margin model and customer evidence.

| Proposed offer type | What it includes | Decision still required |
| --- | --- | --- |
| Standard site | Approved template, editor, provider URL, fixed hosting term and normal edits | Price, term, media allowance and included designs |
| Premium design upgrade | More elaborate licensed art/reveal or a premium template family | Incremental fee and upgrade-credit policy |
| Assisted setup | A human prepares content within an agreed scope | Turnaround, revision rounds and fee |
| Hosting extension | Continues the existing site and URL | Extension interval, price and grace behavior |
| Custom domain | Verified mapping, potentially with separate setup service | Launch timing, connection fee and ownership model |
| Optional exports | Print-ready card, branded QR sheet or video | Formats, generation limits and delivery terms |

Basic section hiding/reordering and ordinary text correction should remain core editing features. Charging per ordinary section risks making customization feel unpredictable; validate any usage-based model before adopting it.

### 10.2 Offer and checkout contract

A server-owned offer version defines currency, amount, tax treatment, eligible templates/modules, hosting duration and start rule, usage allowances, revision/export rights, cancellation/refund policy and policy version. Orders store the exact purchased offer so later pricing changes do not rewrite earlier entitlements. Each quote has a configured validity window and pins its offer, eligible template version, site, reviewed revision, amount and currency. An expired unpaid quote requires an explained re-quote. A valid captured payment is fulfilled under its recorded terms even if prices subsequently change; unavailable template/asset rights route to a visible remedy/refund path rather than silent substitution.

Before payment, show the duration and start rule, and an end date when it is determinable. If hosting begins on first successful publication, show the final actual start/end dates when activation occurs. Payment grants a publishable entitlement before activation; activated_at and expires_at initially remain unset. First successful promotion assigns them exactly once. Retries and later republishes do not restart the term. A publication outage therefore does not silently consume hosting days. Do not charge against an invented date or silently shorten the purchased duration because publication was delayed.

Keep the purchased site entitlement separate from a publication instruction. An order records the quoted revision and commercial scope; a publish instruction records the exact candidate and the actor authorizing publication. Direct Pay and publish creates both deliberately. A studio finance user can fund the site without gaining access to private proof content or authorizing publication. Later corrections within the purchased capabilities use the existing entitlement, but require a new deliberate candidate selection and the applicable approval. A paid quote must never cause a background worker to publish whichever draft happens to be newest.

The customer sees a full total, not only a base price. If GST or another tax applies, the merchant's verified status and applicable rules determine calculation and invoice fields. Do not hard-code a tax rate or claim registration without the owner's business details.

### 10.3 Payment implementation requirements

Razorpay is a candidate for India, subject to the owner's merchant eligibility and chosen contract. Its official integration requires a server-created order, server signature verification and verification of payment status. Its webhook documentation explicitly describes duplicate events and non-guaranteed event order. [T04](https://razorpay.com/docs/payments/payment-gateway/web-integration/standard/integration-steps), [T05](https://razorpay.com/docs/webhooks/validate-test)

The platform must:

- Resolve plan and price server-side and bind the order to the correct customer, site and reviewed revision.
- Treat a browser success callback as a user-interface signal, not payment authority.
- Verify provider signature and order correspondence, including amount, currency, merchant account and final payment state.
- Grant the purchased entitlement once under concurrent, repeated or delayed notifications.
- Keep immutable financial records and a processed-event ledger for deduplication.
- Tolerate out-of-order events; an old pending/failure event must not overwrite a later verified success.
- Reconcile uncertain payments through provider APIs and an operator queue.
- Preserve drafts after canceled/failed checkout and avoid charging an already paid order again.
- Show paid-but-unpublished separately and retry fulfillment without another charge.
- Keep refunds, partial refunds, disputes and manual corrections auditable and distinct from content deletion.

No card number, CVV or gateway secret belongs in customer site data or frontend bundles. Checkout should use the chosen provider's supported hosted/client flow with secrets held server-side.

### 10.4 Separate state machines

| Object | Representative states |
| --- | --- |
| Order/payment | Created, pending, paid, failed/canceled, partially refunded, refunded, disputed |
| Studio production | Brief needed, drafting, internal review, client review, changes requested, approved, delivered |
| Proof approval | Pending, changes requested, approved for revision, superseded, revoked |
| Workspace access/plan | Active, downgrade scheduled, limited, expired, suspended |
| Entitlement | Unpurchased, granted/unactivated, active, grace if offered, expired, suspended |
| Publication | Draft, queued, publishing, live, failed, unpublished |
| Event | Scheduled, TBA, postponed, canceled, completed |
| Data retention | Active, archived, deletion scheduled, deleted |

These states interact through explicit rules; they must not be collapsed into one “status” string. A payment refund does not automatically authorize destruction of content. A postponed wedding does not automatically change the hosting expiry.

### 10.5 Cost model and validation

Calculate contribution per site using collected revenue minus payment/refund costs, tax treatment, allocated hosting/storage/egress, media processing, optional messaging, licensing, support minutes and any included domain costs. Separate fixed engineering/platform costs from per-site costs.

Evaluate at multiple owner-supplied volumes and traffic patterns, including a large invitation-sharing burst. Model media-heavy designs separately from mostly static ones. Track support cost for assisted versus self-service customers. No reliable operating-cost or profit forecast is claimed until these inputs are known.

Use a pilot to test the price and package: observe completion, support needed, paid conversion, refund reasons and actual storage/traffic. Recommend interviewing prospective hosts across the four launch occasions, then using synthetic prototypes and a consented paid pilot. Any proposed sample size is a research-plan choice, not statistical proof.

### 10.6 Direct and studio commercial relationships

The confirmed launch money flow supports direct purchases from Shubhavele and studio publishing/hosting purchases. Studios charge their own clients for creative/service work; Shubhavele does not collect or settle those studio retail funds in the launch flow. Direct customers pay Shubhavele through their customer checkout. Maṅgalya and InviteFlow document professional relationships where the studio sets or collects its client price. [S02](https://mangalya.app/professionals), [S03](https://inviteflow.in/business/)

| Record | What it proves | What it does not prove |
| --- | --- | --- |
| Platform order/payment | Shubhavele received the verified payment for a specified offer | The studio's client paid the studio |
| Site entitlement | The project has defined publication/hosting/edit rights | Every member can publish or approve |
| Studio-client service order/reference | The agreed creative/service scope and recorded client-payment status | A valid platform payment or legal collection by Shubhavele |
| Design approval | A designated person approved a particular deliverable revision | Payment, ownership transfer or unlimited changes |

Provide clear receipts to the actual payer. A studio finance user may see wholesale platform charges; a client sees only the permitted client-facing order/delivery information. Do not hide unresolved taxes, silently resell a domain under the wrong owner, or describe a manually entered paid status as gateway verified.

Recommend a per-site release/hosting charge for the first studio pilot because it makes the sold hosting obligation explicit. Evaluate optional studio membership for team tools and rate benefits only after usage/cost evidence. Credits, pooled allowances and unlimited-live-site plans are alternatives, not presumed requirements. If credits are introduced, specify reservation, consumption, reversal, expiry and idempotency without treating them as withdrawable customer money by default.

The owner selected platform-collected studio-client payments as a later direction. Before releasing that later flow, add merchant/vendor onboarding, provider eligibility, linked-account verification, commission/settlement terms, refunds, reversals, disputes, reconciliation and applicable tax responsibility. A public studio storefront is a separate scope decision; platform collection can also start from a private client order. Razorpay Route documents a separate multi-party payment product with eligibility requirements; ordinary checkout integration does not establish that Shubhavele is eligible for it. [T12](https://razorpay.com/docs/payments/route)

### 10.7 Studio plan lapse and paid-client continuity

Recommended rule: an already purchased client site's hosting remains active through its recorded end date when the studio stops renewing authoring membership. Membership expiry may stop new unfunded purchases, premium tools or new-team invitations according to the sold offer, but it does not silently shorten a separately purchased hosting term. Already funded, unactivated site entitlements remain eligible for their first publication through their disclosed activation deadline, subject to current approval, rights and authorization; membership lapse alone cannot force a second purchase.

Keep a minimum continuity path for authorized correction, export, renewal and transfer during the purchased site term, even when advanced studio tools lapse. Define those rights and their limits before sale. Price the hosting obligation; do not promise indefinite service from a one-time uncosted fee. Retention after term expiry and dormant paid-unpublished deadlines remain explicit decisions.

| Event | Required proposed outcome |
| --- | --- |
| Studio membership expires | Block only the rights that expire; honor existing paid-site terms and show renewal options |
| Client site's hosting expires | Apply that site's disclosed expiry/grace/retention rules |
| Studio staff member leaves | Revoke the member; retain workspace/client records |
| Studio owner loses access | Use verified recovery/succession; do not auto-delete all projects |
| Client pays the studio but platform order fails | Keep the project recoverable; explain the missing platform entitlement |
| Studio platform payment succeeds but client has not approved | Preserve entitlement; publication waits for the required approval |
| Refund, chargeback or abuse suspension | Apply the approved policy to the affected rights with an audit trail and appropriate notice |

If the owner instead chooses plan-dependent hosting for every client site, the alternative must be explicit in studio checkout and client delivery terms. It changes the commercial contract and acceptance expectations; it cannot be introduced as a hidden implementation shortcut.

## 11. Invitation architecture and data contracts

Use the companion Architecture v3 for the selected Cloudflare deployment and provider boundaries.

### 11.1 Recommended approach

Retain Astro for the public catalogue and guest rendering where it remains suitable. Add a server runtime/adapter and a modular service layer for accounts, drafts, payments, publishing and administration. Astro's official documentation supports adding on-demand routes alongside prerendered routes; a framework rewrite is not required merely to introduce dynamic pages. [T01](https://docs.astro.build/en/guides/on-demand-rendering/)

Use one shared application with tenant-scoped data and stable site routing. Vercel explicitly documents one deployment serving many tenants; Cloudflare documents custom hostnames routing to an origin. These establish feasibility, not the cheapest provider for this repository. [T02](https://vercel.com/docs/platforms), [T03](https://developers.cloudflare.com/cloudflare-for-platforms/cloudflare-for-saas/)

A managed relational database is a reasonable proposed source of truth for customer projects, revisions, orders and entitlements. Object storage holds validated media and derived assets. A queue handles media processing and publication. A CDN serves eligible published content. Provider selection must check the installed Astro version, supported runtime, region, backup/restore needs, commercial limits and measured operating cost.

### 11.2 Publication pipeline

1. Authorize the requesting actor for the current workspace, project and publish operation.
2. Read the explicitly selected draft revision and pinned template version.
3. Check valid site entitlement, the required approval of this candidate revision, and all schema, media, locale and privacy requirements.
4. Produce a complete publication snapshot and required derived assets.
5. Run publication preflight and a health/readability check.
6. Recheck current workspace custody, actor/grants, required approval, entitlement, privacy and publication generation, then atomically update the active published-revision pointer only if this request is still current. A delayed job cannot supersede a newer publication, rollback, unpublish or suspension.
7. Invalidate or version affected caches and update sharing metadata.
8. Record the result and show the live URL only after the correct revision is available.

A missing or incompatible pinned renderer is a publication error, not permission to silently substitute the legacy design. A failed job retains the last working publication while its entitlement, access policy and rights remain valid. A retry refers to the same job/revision and cannot create a duplicate site or charge. Application deployment and customer publication are separate operations: editing a customer's venue should not require a full repository rebuild for all customers.

Rollback is a new publication request for a retained snapshot. It must pass the current approval policy, actor grants, entitlement, privacy and asset-rights checks. Historical publication or sign-off does not authorize restoration if approval was revoked, the designated approver/policy changed or the target content is no longer eligible. Apply this rule to operator rollback as well. When the target cannot pass, preserve the current eligible site and explain the action required.

For public/link-only sites, precomputed HTML or cached rendering is appropriate. Password-protected content requires an access check before returning the body, assets or downloadable calendar. Do not place a private snapshot on an openly accessible CDN key and rely on a login screen elsewhere.

### 11.3 Core records

| Record | Essential responsibility |
| --- | --- |
| Identity / workspace / membership | Personal and studio contexts, recovery, operational roles and scoped authorization |
| Client / project grant | Client relationship and explicit access to selected project operations |
| Brief / proof / approval / comments | Versioned intake, review snapshot, designated decision and internal/client visibility |
| Studio profile / preset | Branding and licensed reusable design/settings without client data |
| Transfer record | Accepted custody change, scope, retained entitlement and revoked access |
| Template / template version | Capabilities, renderer reference, assets, lifecycle and migration |
| Event site | Custodial workspace, client/host reference, internal ID, occasion, stage, slug, locale and access policy |
| Function | Stable ID, title, time model, venue and status |
| Draft / revision | Versioned content and editor concurrency token |
| Section instance | Stable ID, type, ordered placement, content and visibility |
| Media asset | Ownership, original/derived files, processing status, crop, alt and rights |
| Offer / order / payment | Payer, direct/studio offer, quoted contract and provider-confirmed financial state |
| Entitlement | Rights, allowances, activation and expiry |
| Publish job / publication | Selected revision, result, active snapshot and rollback reference |
| Domain mapping | Verified hostname, certificate and routing state |
| Audit / operation | Actor, action, object, timestamp, reason and safe diagnostic context |

Later guest, household, invitation, response and message records belong outside the template content. Switching a theme must never recreate their identities or destroy response history.

### 11.4 Key invariants

- Every project-owned record and operation is scoped to the correct workspace/project and explicit actor permissions.
- A template version cannot mutate an already published customer snapshot implicitly.
- A section/function ID does not change because its position or label changes.
- Saved draft revision numbers support optimistic concurrency.
- Public rendering returns only the data allowed by the current publication and access policy.
- Prices, role permissions and paid capabilities are checked on the server.
- Active publication points to a complete valid revision or is absent.
- Restoration changes content history deliberately; it does not rewind financial records, revive revoked access or reverse custody transfers.
- A custom hostname maps to at most one authorized active site.
- Required renderer/assets remain available for retained publications.

Row-level security can add a database boundary if the selected platform supports it, but it does not replace application authorization. Supabase documents RLS as one such mechanism; OWASP's multitenant guidance also covers query, cache and storage isolation. [T06](https://cheatsheetseries.owasp.org/cheatsheets/Multi_Tenant_Security_Cheat_Sheet.html), [T07](https://supabase.com/docs/guides/database/postgres/row-level-security)

### 11.5 API/service boundaries

Use separate authenticated/scoped operations for create workspace/client/project, invite/accept/revoke membership or project access, submit intake, update draft, upload media, preview, issue proof, comment, approve, switch template, quote, create payment order, reconcile payment, publish, unpublish, renew, export, transfer and delete.

The payment webhook is authenticated by provider-signature verification. Guest reads use the site access policy. Optional guest submissions use a separate limited API. An operator cannot obtain global customer access merely by changing a frontend role value.

Endpoint naming is an implementation choice. The required behavior is stable ownership, revision, entitlement and idempotency contracts with documented error responses.

### 11.6 Authorization and versioned studio workflow

Add workspace, workspace membership, client record, project membership, brief submission, proof revision, approval, comment visibility, studio profile/preset and transfer records. Store custodial workspace, client/host relationship, billing account, required approver and permitted publisher independently. A client record is not an authority to impersonate that client.

Server authorization evaluates both workspace scope and project/operation scope. A designer assigned to client A cannot enumerate client B within the same studio. A client portal grant cannot access the studio dashboard or finances. A finance role does not automatically permit reading personal media. Background workers, support tools, exports, upload tokens and cached reads enforce the same boundaries. OWASP recommends deny-by-default and checking permissions on every request, including static resources. [T13](https://cheatsheetseries.owasp.org/cheatsheets/Authorization_Cheat_Sheet.html)

| Actor | Default proposed scope | Explicitly separate permissions |
| --- | --- | --- |
| Studio owner/admin | Workspace operation and permitted membership management | Billing and sensitive actions are separately controlled; studio administration cannot grant itself client-approval authority |
| Assigned designer/operator | Assigned project content, drafts and proofs | Paying, transferring, deleting, approving as client and publishing are not implied |
| Finance user | Authorized orders, receipts and entitlement status | Client media and design access require another grant |
| Client approver | Own project brief, proof and approval | Other clients, studio costs and staff management are inaccessible |
| Client reviewer | Assigned proof and comments | Approval and publishing are unavailable unless separately granted |
| Direct owner | Own project creation, review, payment and publication | No access to any studio solely through using the same account |
| Platform support | Scoped case operations with reason and audit | Unrestricted silent impersonation is not a normal support mechanism |

The publish candidate contains a deterministic snapshot/hash of all deliverable-relevant inputs and pins immutable asset versions. At promotion, recheck actor/grant validity, proof approval, entitlement, privacy, generation and current candidate. A queued job cannot survive a revoked publisher or changed approval by relying on an earlier UI check.

Transferring a project is a controlled operation with preflight, accepted target, stable URL/entitlement checks, scoped data manifest and atomic custody change. Keep historic financial attribution and audit provenance while removing stale access. If a dependency cannot be transferred safely, explain it and preserve existing service within its valid hosting entitlement and asset rights while resolving handover. Do not silently end service early or extend its term. If continuity cannot be retained, show the applicable alternative or refund remedy and its consequences before completing transfer.

## 12. Privacy, security, media and operations

### 12.1 Whole-site privacy

Proposed P0 offers two understandable modes:

| Mode | Meaning |
| --- | --- |
| Anyone with the link | Guest content is accessible to people who receive/discover the link; search exclusion is a separate setting |
| Password protected | The server checks access before returning protected content; sharing the password grants access |

On a public-to-protected transition or unpublish, revoke or gate controlled old snapshot and customer-media URLs and purge their caches, not just the current HTML response. Shared licensed template assets may remain public. Previously downloaded or third-party copies cannot be recalled. Private preview and owner editor are separate from these guest modes. P1 can add per-guest or group authorization. Name lookup alone should not be described as strong identity verification.

For protected sites, use generic social metadata unless the customer explicitly chooses a safe public preview. Private names, home addresses, unpublished photos and access tokens must not leak through OG tags, calendars, API JSON, error pages, logs or cache keys.

### 12.2 Media handling

Validate actual file type and configured size/dimensions, not just filename extension. Use tenant-scoped uploads, signed upload permissions when appropriate, processing states and error recovery. Sanitize risky formats or restrict uploads to safe supported types. Remove unnecessary location/EXIF metadata according to policy.

Retain the original where needed for recropping; generate responsive derivatives without overwriting source quality. Maintain alt text and declared decorative images. Unreferenced drafts can be cleaned up under a documented schedule, but never delete assets still referenced by a retained live revision.

Template artwork, fonts, music and customer uploads need clear permitted-use records. A reference image found online is not a license to redistribute it in a paid template. This commercial rights review remains a launch gate even where older prototype notes record creative inspiration. [R11](https://github.com/Spidy092/shubhavele/blob/ff407059f2a697bc398ba3471a9ed78e528c5333/AGENTS.md)

### 12.3 Accounts and abuse protection

Protect authentication, account recovery, uploads and payment endpoints against abuse and enumeration. Use secure sessions, least-privilege roles, validation, safe text rendering and request limits appropriate to measured traffic.

A customer's editor does not execute arbitrary supplied JavaScript. Prefer constrained text, links, tokens and section data. Custom CSS/HTML can be evaluated later with a different security and support contract.

Provide abuse reporting and a reversible suspension workflow. Operators record a reason and only use the access needed for the case. No unrestricted silent impersonation is required for routine support.

### 12.4 Retention, export and deletion

Record retention rules separately for drafts, published revisions, uploaded originals, guest information if later collected, financial records, logs and backups. Expiry of public hosting does not by itself define how long data is retained.

P0 includes a basic export of customer-entered structured content (documented JSON) and customer-owned uploaded originals/media in an archive, subject to access and retention policy. Provide the format version and a readable manifest. This is available during the paid term and the approved retained owner-access period after expiry. Before deletion, offer that eligible content export and explain what it contains. In studio projects, verify the requesting role and the export’s client/workspace scope; client export excludes internal notes, wholesale invoices, other clients and unlicensed shared assets. A structured content/media export does not automatically grant redistribution rights to licensed template code, art or soundtracks. Full standalone website export is a separate product decision.

Delete or revoke access across controlled storage and caches within the approved operational target. Backup expiry follows the documented retention policy. Restore workflows must prevent another customer's data from being exposed and must not revive information that policy requires to remain deleted.

### 12.5 India legal readiness

For the India launch, the owner must finalize merchant identity, consumer/refund terms, privacy notice, customer content rights, applicable tax/invoice handling and a support/grievance process. Collect the minimum personal data needed for each feature.

The official DPDP commencement notification uses staged effective dates; it does not support saying all provisions took effect together. Apply the provisions and Rules relevant at the actual launch date and to the actual processing, with qualified review. The PRD requires notice, purpose limitation, appropriate access/deletion handling and child-related care where applicable, without pretending this research is a completed legal assessment. [T10](https://www.meity.gov.in/static/uploads/2025/11/c56ceae6c383460ca69577428d36828b.pdf)

Birthday/baby-shower pages may contain children's names or photographs. Product defaults should avoid unnecessary public disclosure and should not introduce child accounts as a prerequisite for hosting a celebration.

### 12.6 Operational readiness

Monitor publication failures, captured-payment-without-entitlement cases, paid-but-unpublished sites, webhook backlogs, media failures, certificate issues, uptime and unexpected cost growth.

Document restore, rollback, payment reconciliation, emergency unpublish, failed-domain and lost-access procedures. Service promises must reflect the operator's actual coverage. Do not advertise round-the-clock human support without staffing.

Use safe identifiers for diagnostics; avoid copying invitation text, guest contact lists or gateway secrets into analytics/logging systems. Scheduled jobs and workers must enforce the same tenant boundaries as interactive requests.

### 12.7 Studio-client privacy, licensing and support

Workspace custody does not transfer underlying content or intellectual-property rights. Clients, studios and other contributors retain their respective existing rights. Shubhavele and an authorized studio receive only the permissions necessary for agreed creation, hosting, maintenance, support and delivery. Administration or export does not authorize selling personal data, reusing another client’s media, portfolio publication or model training; additional uses require their own valid permission and applicable rights.

Set visibility independently for client briefs, originals, proof comments, internal notes, platform invoices, client order references, licensed studio assets and published content. A client portal does not by itself make file URLs private. Duda's intake documentation, for example, warns that uploaded files may be publicly available; Shubhavele should specify and verify its own protected-intake behavior. [S09](https://support.duda.co/hc/en-us/articles/26519965613847-Import-and-Collect-Content)

Studio operators must have authority to upload client content and invite colleagues. Explain the roles and purposes in the applicable studio/customer terms. Legal data roles depend on the actual relationship and processing; this PRD does not assume one universal controller/processor allocation. Keep public portfolio consent separate from consent to create the client's invitation.

Explicitly license authorized studio delivery of finished client work while preserving third-party and platform rights in code, reusable templates, artwork, fonts and music. Export rights apply to declared formats and periods. A video/PDF purchase does not imply editable source ownership. Account deletion by a departing employee must not destroy workspace-owned client records; Maṅgalya documents this distinction as a relevant benchmark. [S05](https://mangalya.app/terms), [S06](https://mangalya.app/trust/data-retention)

The client delivery view identifies who handles creative corrections, hosting incidents, billing questions and privacy requests. Studio creative support and platform technical support are separate responsibilities. Provide a platform route for verified access/privacy/service incidents without treating a studio's client as a lead for unsolicited direct marketing. Resolve studio-client commercial disputes through the stated process; support cannot automatically seize or delete a project on an unsupported claim.

## 13. Guest experience, accessibility and performance

### 13.1 Guest requirements

Essential information is readable without completing an animation, installing an app or creating a guest account in the P0 flow. Dates, functions, directions and contact actions remain easy to locate. Copy-link and ordinary URL access remain fallbacks when browser share features are unavailable.

A full-screen opening has a clear skip option, keyboard operability and predictable focus. Sound begins only through an appropriate user action and can be stopped. An animation failure, blocked soundtrack or unsupported WebGL must not hide the event details.

### 13.2 Accessibility target

Propose WCAG 2.2 AA as the design and verification target for the catalogue, editor and guest templates. Use semantic headings, labels, visible focus, understandable validation, sufficient contrast, accessible dialogs, non-drag alternatives and suitable touch targets. A conformance claim requires actual review of the shipped implementation. [T09](https://www.w3.org/TR/WCAG22/)

Test the combinations that customization can break: long names, regional scripts, user-chosen colors, image captions, hidden sections, reordered navigation, absent optional content and maximum supported galleries.

### 13.3 Performance budget

Google defines good field thresholds at the 75th percentile of LCP at or below 2.5 seconds, INP at or below 200 milliseconds and CLS at or below 0.1. Use them as targets, evaluated separately for mobile and desktop. A Lighthouse score or one headless run is not evidence that real-user field thresholds are met. [T08](https://web.dev/articles/vitals)

Other proposed engineering starting points are deliberately provisional:

| Metric | Proposed starting budget | How to validate |
| --- | --- | --- |
| Core guest content | Usable before optional effects finish | Cold-load trace and task completion |
| Active 3D median frame time | At most 33.3 ms mobile, prefer 16.7 ms | Representative real-device interaction trace |
| Initial optional 3D transfer | At most 3 MiB on mobile as a starting constraint | Actual transfer including textures/decoders |
| Idle/background graphics | Stop unnecessary rendering | Observe frame activity and cleanup |
| Editor save acknowledgement | Target to be set after a measured prototype | Real network save/retry tests |
| Publication completion | Target to be set from the chosen runtime | Queue-to-live measurements and failure recovery |

The 3D starting values come from the reviewed performance skill's heuristics, not a standard or measured property of the current repository. Adjust against visual requirements and representative device results. A static/CSS/SVG design should not incur a Three.js bundle merely because other templates use it.

Test an agreed mid-range Android phone, iPhone/Safari and desktop browser, plus narrow layouts down to 320 CSS pixels where applicable. Record exact device/browser, content, network conditions and whether results are physical-device or emulated. Optional advanced effects get their own loading/error/retry and reduced-quality path.

## 14. Optional P1 and P2 modules

### 14.1 RSVP and guest management, P1 decision

If adopted, build a separate response service with site, function, household, named guest, allowed companion and invitation records. A guest may be invited to one function and not another. Preserve stable identities when templates change or events reorder.

Support a deadline/closed state, attendance choices, conditional questions, response edits, duplicate-submission handling, host exports and privacy controls. Version questions so removing a field does not silently erase historical answers. Capacity must be transactional if advertised.

Guest-only functions must not leak through public schedule JSON, calendars or share previews. Give the host a preview-as-guest tool. Keep core invitation pages usable when RSVP is disabled. Only replace the current no-RSVP regression guard when this feature's scope and replacement tests are approved. [R08; C09, C15, C31]

### 14.2 Messaging

P0 provides manual sharing initiated by the customer through a link, device share or WhatsApp composer. This does not mean Shubhavele sent a message or can report delivery.

Managed WhatsApp/email reminders are a later module with recipient consent, channel policy, opt-out, template approval where required, cost, delivery status and deduplication. Meta's business messaging documentation describes distinct requirements for business-initiated messages; verify the current provider policy and tariff before implementation. [T11](https://whatsappbusiness.com/products/business-platform-features/)

### 14.3 Optional platform-operated assistance and advanced studio features

An assistance order defines who supplies content, scope, turnaround, included revisions, additional-change quotes and final approval. The customer should retain ordinary self-service access according to their purchased plan.

Basic studio workspaces, assigned staff, client review, roles and controlled handover are P0 under the confirmed dual-audience scope. This P1 assistance order refers specifically to a Shubhavele-operated concierge service. Advanced white-label editor domains, studio retail storefronts and broader planner software remain separate decisions. Their deferral does not defer the core studio workflow.

### 14.4 Later expansion

Branded cards, printable PDFs, videos, guestbook/photo submissions and customer analytics are candidate P1 features. Moderate public guest submissions and state export/license limitations.

Paid attendee ticketing, seating/hotel management and AI writing/translation/design are P2. Ticket purchases are a different financial flow from the host paying Shubhavele for a website. AI suggestions remain drafts and must not invent ritual facts or publish unreviewed translations.

## 15. Measurement and success criteria

### 15.1 Funnel instrumentation

Record catalogue view, template detail/demo view, template selection, project created, first saved draft, preview, checkout started, payment verified, publication succeeded, share action, republish, renewal, cancellation and support request.

Use anonymous/session identifiers where suitable and scoped internal IDs after sign-in. Do not send event names, private addresses, photos or personal guest messages into funnel analytics.

### 15.2 Product and business metrics

| Metric | Definition / use |
| --- | --- |
| Activation | Proportion of created projects reaching a valid saved personalized preview |
| Checkout conversion | Verified paid orders divided by checkout starts, with failed/pending cases separated |
| Paid fulfillment | Paid orders with successful publication, including time to recover failures |
| Time to publish | Distribution from first meaningful edit to first publication |
| Edit success | Completion of common corrections without support |
| Guest task success | Ability to find correct date/function/directions on target phones |
| Support burden | Minutes and requests per self-service or assisted order |
| Refund reasons | Design mismatch, usability, payment duplication, service failure or policy-defined categories |
| Template health | Conversion/support/performance by actual template version |
| Contribution margin | Revenue less directly attributable costs under the approved model |

Do not count a copied share link as a delivered invitation or a page visit as a unique guest. Optional RSVP counts are different metrics.

Set initial targets after a prototype/pilot baseline. Revenue, conversion and lifetime-value forecasts are open until observed data exists. Release-critical integrity requirements—no unpaid publication, no cross-tenant disclosure and no lost paid entitlement—are correctness gates, not aspirational conversion targets.

### 15.3 Studio and client success measures

| Audience / area | Measure | Why it matters |
| --- | --- | --- |
| Studio | Time from usable brief to first reviewable proof | Separates creative work from missing client inputs |
| Studio | Manual re-entry, unplanned revision cycles and support minutes per delivered project | Tests whether the workflow reduces operational effort |
| Studio | Share of approved paid projects delivered without an operator rescue | Measures dependable fulfillment |
| Client | Ability to submit facts/photos and request a correction on a phone | Tests the client experience directly |
| Client | Correct understanding of approved version, branding, hosting end date and edit rights | Prevents a visually attractive but misunderstood purchase |
| Direct customer | Completion and time for create → personalize → preview → pay → publish | Ensures studio capability does not burden personal use |
| Both | Lost edits, wrong-version publication, privacy incidents, duplicate charges and broken paid links | Release integrity guards |
| Guests | Ability to find the correct function/date/directions under realistic mobile conditions | Protects the purpose of the invitation |
| Business | Contribution per direct/studio site, staff support load, renewals and actual retained-hosting cost | Tests the economics of the selected offer |

Separate studio production metrics from direct acquisition/conversion. Do not call a studio subscription renewal client satisfaction, or a proof page view approval. Collect satisfaction and reasons at the correct stage; do not average away failure in one audience with success in the other.

### 15.4 Research needed before a best-product claim

Use a staged study with consented participants: independent direct hosts, studio owners, studio operators where applicable, and actual studio clients. Recruit for relevant workflows and occasions; do not infer that all studios are photographers or all customers are wedding couples.

Start with workflow interviews and a review of their current tools, content collection, revisions, pricing and delivery problems. Then observe a prototype: direct creation, studio client setup, client intake, proof comments, wrong-date correction, approval, paid publication, staff departure, hosting lapse and transfer. Use synthetic or appropriately permitted content.

Record the task, assistance needed, failure, completion time and the participant's own explanation. Compare the studio's observed baseline with the proposed workflow, not a guessed time saving. Test pricing/hosting comprehension before asking willingness to pay. Keep research recruitment separate from promotional messaging.

As a proposed qualitative starting plan, recruit 5–8 direct customers and 5–8 studio businesses, plus 5–8 studio clients for the client-facing tasks; include staff where the business uses them. These are planning ranges, not a statistically representative sample or proof of market demand. Adjust until the important workflow patterns and serious failures are understood. A later consented paid pilot tests actual cost and fulfillment.

Correctness gates are explicit: no observed cross-project disclosure, no wrong/unapproved revision publication, no duplicated financial fulfillment, no unexplained loss of saved work, and fulfillment of the purchased hosting promise in the tested scenarios. Quantitative usability/conversion targets should be set from the prototype baseline and approved before the paid pilot. Passing a small study is evidence for the tested contexts, not universal product superiority.

## 16. Invitation delivery plan and release gates

### 16.1 Work sequence for both audiences

| Phase | Output | Exit condition |
| --- | --- | --- |
| A. Product contracts and foundation | Personal/studio workspace model, separate dashboards, client/project grants, invitation definition, offers and ownership/continuity decisions | Confirmed access rules and chosen commercial policies can be implemented without guessing |
| B. Shared editable vertical slice | One simple and one complex template; persisted media/content; customer self-registration and controlled studio entry | Save/reload, section changes, conflict recovery and preview work through the distinct customer and studio experiences |
| C. Studio collaboration slice | Client brief, assigned staff, proof, comments, approval, branding and handover preflight | Clients see only their work; edits invalidate relevant approval; staff removal preserves work |
| D. Paid delivery slice | Verified platform payments, independent site entitlement, approved publication, stable URL and operator recovery | Delayed/duplicate/failed payment and publish scenarios pass for direct and studio orders |
| E. Four-occasion dual-audience pilot | Certified designs, guest/privacy/language review, studio and customer task observation | Both audiences can complete agreed tasks; purchased hosting and support paths are understood |
| F. Catalogue and studio scale | Additional certified designs, optional showcases, allowances or advanced team features | Each addition has measured demand, rights, operating cost and its own acceptance evidence |
| G. Optional products | Domains, creative exports, RSVP, managed delivery or other modules explicitly selected | No unselected module is required for core delivery |

Do not estimate a launch date from template count alone. Measure the first representative conversions, collaboration slice and provider integration against the actual team's capacity. Studio foundation is a dependency of the dual-audience pilot, not a later marketing add-on.

### 16.2 Definition of ready for implementation

A requirement has a priority, an owner, clear acceptance behavior, dependencies and any unresolved decision. Design screens cover loading, empty, error, conflict and success states. Backend requirements identify authorization, ownership, state transitions and recovery.

Prices/terms may remain open during foundational implementation if represented as configuration. They cannot remain undefined in a real checkout. Similarly, a custom-domain module can remain P1 while provider path URLs launch.

### 16.3 Definition of done for paid pilot

Complete synthetic direct-customer and studio-client journeys work across catalogue, customer self-registration, controlled studio activation, their separate dashboards, scoped intake, editing, proof/approval, payment sandbox, verified entitlement, publication, sharing, later correction, transfer and retirement. Direct customers complete their own creation and publication journey without mandatory studio setup. Studio clients see only assigned projects and permitted commercial terms through scoped access. All P0 acceptance cases have recorded results. The owner can identify and recover a paid-but-unpublished order. Restore and rollback have been exercised.

For a new visual direction, approve desktop/mobile comps and one representative rendered page before extending it. Compare actual captures at 1440, 768, 390 and 360 pixels, retain 320-pixel functional checks, run automated audits and obtain independent visual critique. Scanner results do not replace that reviewer. Each advertised template is tested with representative maximum content, supported scripts, hide/reorder combinations and optional motion failures. Rights and cultural language reviews are recorded. Any physical-device, legal, provider or operational gap is a named launch gate, not hidden behind a general “production-ready” label.

## 17. Skills and engineering workflow

### 17.1 Findings

The repository already contains 28 skill instruction files and 26 upstream lock entries. Its project instructions require evidence-based research, editable DOM text, cultural/fluent review, asset provenance, responsive visual verification and one lead design workflow per pass. [R10](https://github.com/Spidy092/shubhavele/blob/ff407059f2a697bc398ba3471a9ed78e528c5333/skills-lock.json), [R11](https://github.com/Spidy092/shubhavele/blob/ff407059f2a697bc398ba3471a9ed78e528c5333/AGENTS.md), [R12](https://github.com/Spidy092/shubhavele/blob/ff407059f2a697bc398ba3471a9ed78e528c5333/.agents/skills/shubhavele-design/SKILL.md), [R15](https://github.com/Spidy092/shubhavele/blob/ff407059f2a697bc398ba3471a9ed78e528c5333/research/skills/skill-comparison.md)

The available Three.js performance skill was read, including its budget and measurement guidance. It is relevant to actual WebGL effects and recovered-bundle modernization. It is not a reason to implement every design in 3D.

The available Template Creator skill packages reusable ChatGPT artifact skills. That is a different task from implementing runtime template manifests, customer content and billing inside Shubhavele. It does not supply this product's editing or hosting engine.

### 17.2 Recommended use

| Guidance | Apply it to | Boundary |
| --- | --- | --- |
| shubhavele-design | Lead visual direction, approved composition and responsive evidence | Preserve current approved brand/design direction |
| frontend-design | Scoped new template art direction | Do not activate competing playbooks simultaneously |
| Impeccable | Source/render UX checks and refinement | Keep hooks disabled; scanner output does not replace an independent reviewer |
| webapp-testing, Playwright and axe | Authoring, guest, accessibility and failure journeys | Test actual behavior; historical reports are not new results |
| web-design-guidelines | Bounded usability/accessibility review | Use the inspected/pinned guidance |
| Animation/performance guidance | Motion timing, interruption, reduced motion and device measurements | Apply to measured problems |
| Three.js performance | Actual WebGL assets, renderer lifecycle and mobile fallback | Keep provisional budgets distinct from results |

Native/Expo/Swift guidance does not serve the confirmed browser-based launch. The presence of React/Astryx packages does not itself justify a frontend rewrite.

### 17.3 Focused runbooks to add during implementation

Recommend small project-specific guides for template authoring/version migration, client intake/proof/approval, workspace/project authorization, studio billing and site continuity, custody transfer/offboarding, content/media validation, payment/webhook reconciliation, publication/domains/rollback, localization/cultural review and template release QA.

Each should define inputs, outputs, invariants, required evidence and recovery steps. Adding skill files is not a substitute for implementing services or testing them. Existing skill license/lock entries should be reviewed before updates; no unsupported claim is made that a new skill was installed or created during this PRD work.

## 18. Decision register

| ID | Decision | Status | Recommended next action |
| --- | --- | --- | --- |
| D01 | Market | Confirmed: India first; international later | Keep India merchant evaluation and international-ready data |
| D02 | Occasion scope | Confirmed: personal celebrations | Begin with reviewed wedding, birthday, housewarming and baby-shower designs |
| D03 | Launch languages | Open | Choose languages with fluent reviewers; distinguish scripts, guest UI and authoring UI |
| D04 | Direct and studio offers/prices | Open | Cost both relationships; evaluate per-site studio release before credits/unlimited plans |
| D05 | Hosting, activation, renewal and grace | Open | Cost the fixed term and protect purchased client terms; define dormant paid-project and retention rules |
| D06 | Custom domains | Open; proposed P1 | Start with stable provider URLs; distinguish customer domains from studio portal domains |
| D07 | RSVP/guest management | Open; current no-RSVP baseline retained | Validate studio/client need explicitly before changing the guard |
| D08 | Infrastructure, identity and payments | Cloudflare first, R2 primary, AWS later | Qualify current Better Auth, Resend, Cashfree and selected gateway independently. |
| D09 | Assistance, support and service objectives | Open | Separate studio creative support from platform technical recovery |
| D10 | Privacy, access, rights and retention | Open | Approve the per-actor data/rights matrix and applicable policies |
| D11 | Studio-client money flow | Confirmed: studio bills client at launch; platform-collected client payments later | Keep launch platform and studio-client ledgers separate; gate later settlements on provider and commercial readiness |
| D12 | Customer groups | Confirmed: studios and direct customers are core | Both dashboard experiences, studio workspace, permissions and client contribution/review are P0 |
| D13 | Client control, approval and handover | Open policy details | Set designated approver, correction authority, transfer consent and closure/dispute process |
| D14 | Invitation section and dashboard | Confirmed: both | Implement the formal invitation section and studio Invitations dashboard; see sections A–C for the expanded studio scope |
| D15 | Studio storefront and advanced white label | Open; proposed P1 | Distinguish basic branding from public retail shop/checkout and custom editor domain |
| D16 | Creator login, studio provisioning and dashboards | Confirmed: Shubhavele grants studio access; direct customers can self-register and create invitations; dashboards are separate | Implement controlled studio activation, personal customer signup and distinct dashboard experiences with scoped permissions |

The remaining open decisions do not prevent reversible foundation work. They must be settled before making the dependent commercial promises or claiming release readiness. A recommendation in this document is not a user approval. D11, D14 and D16 reflect the owner’s explicit answers and are applied across onboarding, roles, dashboards, journeys and acceptance tests.

## 19. Risks and mitigations

| Risk | Evidence / reason | Required mitigation |
| --- | --- | --- |
| Attractive demos mistaken for a finished editor | Current edits are temporary and incomplete | Certify each sellable template against the common editor contract |
| Too many designs before platform reliability | Existing catalogue is wedding-heavy | Measure representative conversions, then expand with shared services |
| Unsupported “change everything” claims | Competitors themselves document layout restrictions | Publish a per-template capability list before purchase |
| Unpaid or duplicate fulfillment | Asynchronous payment events and client callbacks | Server verification, idempotency, reconciliation and distinct financial states |
| Accidental live changes | Editor and publication can otherwise share one mutable record | Separate drafts, explicit reviewed revision and atomic promotion |
| Private-data leakage | Hidden UI/robots metadata do not enforce access | Filter at authorization/render/storage/cache boundaries |
| Broken printed links | Slugs/domains can be renamed or reassigned | Stable internal IDs, aliases and safe retirement rules |
| Uncosted long-term hosting | One-time revenue with continuing service cost | Fixed terms, measured unit costs and transparent extensions |
| Script/cultural mistakes | Existing language coverage is partial | Per-language tests, fluent review and customer-approved wording |
| Motion harms mobile usability | Optional WebGL and large assets | HTML-first information, skip/fallback, source provenance and measured budgets |
| Wrong client proof goes live | Collaborative editing and mutable drafts | Bind approval to an immutable candidate and revalidate at publication |
| Studio renewal breaks client hosting | Workspace and site entitlements can be conflated | Honor disclosed per-site rights and price continuity explicitly |
| Reuse leaks another client’s data | Copying complete projects is convenient but unsafe | Reuse licensed design presets with fresh private data and IDs |
| Channel conflict or exposed wholesale prices | Studio and direct commercial relationships differ | Disclosed brand/support roles and separate authorized commercial views |
| Direct experience becomes complicated | Studio operations add screens and permissions | Separate onboarding and test both audience journeys |

## 20. Acceptance gates and requirement backlog

The v3 register contains 127 retained REQ rows, 14 LIVE requirements and 30 DEV implementation items. Priorities on inherited rows describe their original product scope. Pilot gates apply to the selected service. Delivery order is proposed, and the 65 distinct AT cases below are supplemented by 64 LP field checks. No priority or scenario is a claim of completion.

### Gate A — Template and content integrity

| ID | Scope | Acceptance scenario | Expected result |
| --- | --- | --- | --- |
| AT-A01 | P0 | Open every launch category and template in catalog, preview, editor and published views. | Event fields and labels match the category; no RSVP/attendance collection appears under the baseline scope. Event details and any supported wishes section remain available unless the owner intentionally hides them; demo wishes are not represented as durable production storage. |
| AT-A02 | P0 | Attempt every declared customization and try an undeclared or invalid property through the UI and API. | The editor exposes the template's supported controls, constraints and accurate preview. The server validates the same versioned capability schema and rejects unsupported values without silently corrupting or stripping saved content. |
| AT-A03 | P0 | Replace supported names, titles, dates, descriptions, links, photos, palette tokens and font choices; save and reload. | Accepted changes survive reload and render consistently in preview and published output after publication. Empty optional values, long text and replaced assets leave no sample names, broken placeholders or fabricated information. |
| AT-A04 | P0 | Populate a section, hide it, publish, then show it again. | Hidden content retains its stored values and returns intact when shown; it is excluded from guest rendering, public content payloads and generated navigation while hidden. Hiding must not falsely promise removal from prior screenshots, third-party caches or previously shared asset URLs. |
| AT-A05 | P0 | Reorder sections with mouse, keyboard and touch, including a template with fixed-position sections. | Permitted order changes persist and match the accessible reading order and navigation; prohibited moves explain the relevant layout constraint. Stable section IDs and links are retained rather than regenerated from their position. |
| AT-A06 | P0 | Add a supported section, duplicate it, edit the duplicate, delete one copy and use the defined recovery action. | Copies have independent IDs and editable values while referenced media follows the documented sharing model; editing one copy does not mutate the other. Deletion is distinguishable from hiding, and the documented undo/recovery behavior restores the intended item without overwriting unrelated edits. |
| AT-A07 | P0 | Switch a populated site to another compatible template, then try one missing some source capabilities. | Shared content and stable site identity survive; a before/after preview identifies unsupported fields, sections and effects before acceptance. Unsupported values remain recoverable, premium entitlement differences are disclosed, and canceling the switch leaves the original draft untouched. |

### Gate B — Draft, preview and publication integrity

| ID | Scope | Acceptance scenario | Expected result |
| --- | --- | --- | --- |
| AT-B01 | P0 | Edit content, interrupt network saving, reload and reopen the same account on another device. | The interface distinguishes unsaved, saving, saved and failed states; it never claims server persistence before acknowledgement. Retry/recovery preserves the last confirmed version and exposes any unsaved work according to the declared recovery policy. |
| AT-B02 | P0 | Edit the same section in two tabs or authorized editor sessions. | A revision conflict is surfaced or safely merged under a documented rule; the later save cannot silently overwrite unrelated newer edits. The customer can recover the losing version or compare the conflict before continuing. |
| AT-B03 | P0 | Open a draft/preview link as its owner, a permitted reviewer, an unauthorized viewer and after preview revocation/expiry. | Access follows its explicitly chosen mode; a private preview cannot become public through URL guessing, APIs, social metadata or cache reuse. Public demo previews use synthetic data, and search exclusion is not presented as authentication. |
| AT-B04 | P0 | Publish revision A, continue editing draft B, and trigger failures during snapshot generation/promotion. | Guests see a complete previously published revision or the complete newly promoted revision, never mixed content. Edits made after the selected purchase/publish revision are not exposed until deliberately published, and published history records the exact revision. |
| AT-B05 | P0 | Publish A, publish B, then request rollback to A after changing or revoking its approval, access policy or asset rights. | An ineligible target remains blocked while the current eligible publication is preserved. After the required current approval, permissions, entitlement, privacy and rights checks pass, restoring the chosen snapshot preserves the share URL and financial/audit history. Historical publication alone grants no authority, and rollback cannot resurrect deleted private data or revoked access. |

### Gate C — Payment and publication recovery

| ID | Scope | Acceptance scenario | Expected result |
| --- | --- | --- | --- |
| AT-C01 | P0 | Manipulate the browser checkout response, success URL, plan identifier, price or local paid flag. | None grants a paid entitlement or publishes a site. Authoritative prices and entitlement eligibility are resolved server-side against the actual order, authorized payer/billing account, project/workspace and purchased entitlement. |
| AT-C02 | P0 | Deliver a provider event with bad signature, modified body, wrong order, currency, amount, account or payment state. | The payment is not treated as successful until authenticity and order correspondence are verified under the provider's documented integration. Rejection is recorded without logging secrets or treating client-provided metadata as authority. |
| AT-C03 | P0 | Deliver valid payment events repeatedly, concurrently and out of order; retry the publish worker after interruption. | Each successful order grants its entitlement once, and retries cannot create duplicate charges, sites or conflicting published revisions. Old pending/failure events cannot regress a later verified paid state; reconciliation handles ambiguous ordering. |
| AT-C04 | P0 | Cancel checkout, abandon the return page, receive a delayed success event, then return to the dashboard. | Drafts remain recoverable and the dashboard reflects the server's actual payment state. A verified late payment unlocks the purchased service without requiring another charge, with publication following the explicit choice attached to that order. |
| AT-C05 | P0 | Complete payment successfully while publication, media processing or the hosting provider fails. | The site is shown as paid with publication pending/failed, retaining a retry path and a support-visible failure record. Retrying resumes fulfillment without another purchase or exposing an incomplete site. |
| AT-C06 | P0 | Process an authorized refund, partial refund, chargeback or manual entitlement correction. | Order, payment and site-access states follow the approved commercial policy and remain independently auditable. Duplicate events do not repeat refunds, and destructive content deletion is never an accidental side effect of a billing-state change. |

### Gate D — Tenant isolation, safe media and operations

| ID | Scope | Acceptance scenario | Expected result |
| --- | --- | --- | --- |
| AT-D01 | P0 | User A requests User B's drafts, media originals, orders, edit/publish endpoints or exports using guessed IDs and modified request fields. | Every server operation enforces authorization on the target object and related tenant; access is denied without disclosing another site's private content. UI filtering alone does not count as isolation. |
| AT-D02 | P0 | Request different sites through provider URLs, preview URLs and hosts; reuse caches and switch signed-in users on one device. | Cache keys and storage boundaries prevent cross-site content, private preview data or credentials from appearing under another user/host. Public snapshots contain only publishable fields and no editing tokens, order details or internal annotations. |
| AT-D03 | P0 | Enter script-like text, unsafe URLs and malformed media; upload mislabeled, oversized or otherwise disallowed files. | Rendering escapes/sanitizes content and accepts only supported link protocols and validated media types; upload limits fail clearly before unsafe content is published. Any accepted image transformation preserves the intended crop and removes disallowed metadata according to policy. |
| AT-D04 | P0 | Restore one site's backup, revoke an editor and carry out a permitted account/site deletion. | Restore is scoped to the intended tenant and revision, revoked access stops promptly, and deletion/retention behavior is consistent across database, media and backups. Operators can identify the action and responsible actor without exposing secrets or unnecessarily retaining personal content in logs. |

### Gate E — URL, domain and event lifecycle

| ID | Scope | Acceptance scenario | Expected result |
| --- | --- | --- | --- |
| AT-E01 | P0 | Two customers claim the same slug concurrently; try reserved, invalid, case-equivalent and normalized-equivalent names. | The canonical uniqueness rule is applied atomically and only one claim succeeds. The other receives a clear alternative; reserved platform routes and existing customer sites cannot be taken over. |
| AT-E02 | P0 | Edit content, switch templates, change the event date and republish after sharing a URL/QR code. | The published site identity and shared URL remain stable, and the same QR code resolves to the active published revision. Template IDs and mutable titles are not used as the customer's permanent identity. |
| AT-E03 | P0 if rename offered | Rename a published slug and request its old address. | The product follows an explicit redirect/retirement policy so printed links do not unexpectedly break or point to another customer's site. The UI explains consequences before confirmation and preserves existing safety restrictions on retired slugs. |
| AT-E04 | P1-domain | Attach a domain with valid ownership proof, missing proof, pending DNS, a failed certificate and an existing competing claim. | Only a verified, uniquely assigned domain becomes active, with HTTPS and canonical apex/www behavior as declared. DNS/certificate failures leave the provider URL usable and expose actionable status without marking the domain connected prematurely. |
| AT-E05 | P1-domain | Disconnect, expire or transfer a custom domain; attempt to reuse its stale mapping. | Unbinding, ownership revalidation and safe reassignment prevent a stale claim from serving another site's content. Domain registration/renewal and Shubhavele hosting entitlement remain separate states, with clear customer responsibility and provider-URL fallback. |
| AT-E06 | P0 | Reach service-term expiry, enter the proposed grace/archive state, renew within retention and attempt recovery after deletion. | The exact approved dates and transition rules govern publication, editing and export access; notices and renewal prices are visible before expiry. Recovery preserves eligible content, while the interface never promises restoration after the documented retention boundary. |
| AT-E07 | P0 | Mark an event postponed or canceled while the paid service is still active. | The owner can intentionally publish the chosen update without silently canceling billing, deleting the site or changing its URL. Dates, countdown, calendar download and venue information agree with the published status and do not continue presenting obsolete details. |

### Gate F — Localization, accessibility and animated resilience

| ID | Scope | Acceptance scenario | Expected result |
| --- | --- | --- | --- |
| AT-F01 | P0 | Fill supported languages with long names, combining characters, mixed scripts and category-specific wording. | Text is preserved through editing, preview, save and publish, with readable fonts, wrapping and correct language metadata. Untranslated fields are disclosed rather than silently fabricated; right-to-left support is claimed only for templates that have passed an explicit RTL review. |
| AT-F02 | P0 | Enter an event time zone different from the viewer's, cross a date boundary, omit a time as TBA and pass the event date. | On-page times, countdowns and calendar downloads use the defined event-time model consistently and label any conversion. TBA and past events render useful states without false dates, negative countdowns or double conversion. |
| AT-F03 | P0 | Disable JavaScript/WebGL, lose the graphics context, block an optional asset and load slowly on the agreed reference device. | Essential event details, directions and contact/share actions remain usable via the defined HTML/static fallback. The opening animation is skippable and cannot trap access to content; optional effects can fail independently. |
| AT-F04 | P0 | Enable reduced motion, enter with muted audio and interrupt the page while an animation runs. | Motion preferences are respected on first render and after template changes; sound requires the intended user gesture and has an operable stop/mute control. Pausing/backgrounding the page stops unnecessary work without leaving content hidden. |
| AT-F05 | P0 | Complete browse, edit, hide/reorder, preview, checkout return and guest viewing using keyboard, screen reader and touch. | Focus order, labels, validation errors, dialogs and visible focus support the same essential tasks without pointer-only interactions. Hidden sections are absent from accessible navigation, and each supported template passes the agreed accessibility review. |
| AT-F06 | P0 | Measure representative cold-load and interaction paths with documented device/network conditions and realistic content. | Results are recorded against the approved performance budget; a lab result is not represented as field Core Web Vitals evidence. A template that exceeds the budget must receive an optimized/fallback mode or remain unavailable for launch until its acceptance condition is met. |


### Additional publication and commercial integrity cases

| ID | Scope | Acceptance scenario | Expected result |
| --- | --- | --- | --- |
| AT-A08 | P0 | Attempt to publish an untouched demo fixture or hidden sample content later made visible. | Sample markers cause explicit replacement/confirmation or omission; fictional names, dates and stories never masquerade as customer facts. |
| AT-A09 | P0 | Remove or incompatibly change the pinned renderer/required asset before a publish retry. | Publication fails clearly and preserves the last valid site; no legacy fallback or unrelated design is silently substituted. |
| AT-B06 | P0 | Delay publication A, then complete publication B, rollback, unpublish or suspend before A resumes. | The stale job fails its generation/state checks and cannot override the latest authorized state; entitlement and privacy are revalidated at promotion. |
| AT-C07 | P0 | Pay before publication, fail the first publication, retry successfully, then republish later. | Entitlement is granted without an active clock; first successful promotion activates the purchased term once. Retries/republishes do not charge twice or reset the clock. |
| AT-C08 | P0 | Change price, retire a template or expire the quote while checkout and a delayed captured payment are in flight. | An unpaid expired quote requires explicit re-quote. A valid paid order retains its recorded terms or receives a visible remedy; no silent price or design substitution occurs. |
| AT-D05 | P0 | Change a previously public site to password protected, then request old controlled snapshot and customer-media URLs. | Access is gated/revoked and applicable caches are purged. Public licensed template art can remain public; downloaded third-party copies are not claimed to be recallable. |

### Gate G — Studio delivery and controlled access

The following 20 P0 scenarios cover studio/client delivery, direct customers, separate dashboards and controlled studio provisioning. The four P1 scenarios apply only when their selected or confirmed later capability is released. D11, D14 and D16 are confirmed. Requirement references are listed separately below so the test tables remain readable.

#### Core studio and customer behavior

| ID | Scope | Acceptance scenario | Expected result |
| --- | --- | --- | --- |
| AT-G01 | P0 | Register as a direct customer, then attempt public signup with a studio/admin role parameter. An authorized platform operator approves a studio and issues its initial administrator an activation link. Try expired, reused and revoked links, and a studio invitation beyond the delegated provisioning policy. | Direct signup grants personal creator access and opens the customer dashboard. Public signup cannot grant studio/admin authority. Only the approved person activates the intended studio workspace once and enters its separate dashboard. The audit records the operator, scope and outcome; an existing studio administrator cannot exceed delegated provisioning rights. |
| AT-G02 | P0 | Use one authorized identity in a personal workspace and two studios, with two clients in each studio. Change workspace/client/site identifiers in reads, search, uploads, exports and checkout while a request is in flight. | Every operation remains bound to its original authorized workspace/site. Context changes clear or re-key scoped caches. Assigned staff cannot enumerate unassigned clients, and a client reviewer cannot access another client or the studio dashboard. A direct site does not require a studio client record. Personal signup does not grant rights to an existing studio-managed project. |
| AT-G03 | P0 | On a narrow mobile screen and interrupted connection, a client supplies an incomplete brief and photos, resumes later, and submits while a designer edits the same fields. Revoke or expire the intake grant and retry an upload. | Partial progress and valid uploads remain recoverable. Submitted data has provenance and is deliberately accepted or reconciled; it cannot overwrite the newer designer revision silently. Expired/revoked grants cannot add or retrieve private media, and the client never receives broad editor or billing rights. |
| AT-G04 | P0 | Issue proof A for saved candidate A, then save candidate B, replace a photo and change the template version. Open the original proof from an authorized client session, then after proof expiry/revocation. | Proof A still identifies and renders its exact pinned content, template and media rather than B. Viewing is not approval. Expired/revoked proof access fails according to the retention policy, and no proof reveals internal notes, private prices or unrelated assets. |
| AT-G05 | P0 | Add a client comment and an internal studio note to proof A, issue proof B, resolve one comment, export permitted client content and generate notifications. | Comments retain their proof/field attribution. Resolution is not approval. Only permitted recipients can see internal notes, including through APIs, exports, rendered previews, search snippets and notifications. Older feedback cannot silently attach to a different field or proof. |
| AT-G06 | P0 | Approve candidate A using the configured authorized approver. Change one guest-visible name, section visibility, crop, branding choice, OG field, privacy setting or template version; separately add only an internal note. Attempt to publish with the earlier approval, or restore an old draft. | Every approval-relevant change creates a different unapproved candidate and blocks reuse of A's approval. Internal-only notes do not invalidate design approval. The approval records the designated identity and deterministic candidate hash; viewing, a designer toggle or restoring content cannot fabricate client approval. |
| AT-G07 | P0 | Give different people designer, finance, reviewer, approver and publisher permissions. Try each action with the wrong role, including a payer who is not a publisher. Let a studio administrator assign itself the client-approver role or alter the client record. Run the direct-owner journey separately. | Edit, approve, bill, publish, export, delete and transfer are checked separately on the server. Payment creates no extra content authority. A studio administrator cannot manufacture client approval through role/client-record changes; changing the client approver requires independently verified client authority and audit. A client can edit only granted fields. An authorized direct owner's deliberate reviewed Publish action can self-approve without an artificial studio-client approval step. |
| AT-G08 | P0 | A studio charges its client outside Shubhavele, records an optional service-payment reference, and separately purchases the platform product. A client opens its project portal, exports permitted data and receives an applicable receipt/notification. Repeat with a direct platform buyer through the customer dashboard. | The external client payment cannot pay the Shubhavele order or create publication entitlement. The platform receipt identifies the actual authorized purchaser. Studio costs, margins and unrelated invoices remain private from client views and derived artifacts. Workflow labels do not change payment or hosting states. |
| AT-G09 | P0 | Pay for candidate A before client approval, delay and repeat the gateway notification, then correct and approve candidate B within the purchased capabilities. Retry publication before and after approval and explicit candidate selection. | Payment is reconciled once to the intended order/site. A paid but unapproved candidate stays recoverable and unpublished. B can use A's valid purchased rights after explicit selection and current checks, without repurchase or silent candidate substitution. One successful publication activates the purchased term once; retries neither charge again nor restart it. A UI return URL alone does not prove payment. |
| AT-G10 | P0 | Queue publication of A, then invalidate A's approval, publish B, revoke the publisher, unpublish the site or transfer custody before A's worker promotes it. Repeat with delayed retries. Attempt rollback to an older revision after privacy, approval or licensed rights have changed. | Immediately before promotion, the worker revalidates the current generation, authority, entitlement, required approval, privacy and licensed rights. A stale job cannot supersede the newer decision or restore old custody/access. Rollback is a new publication subject to those current gates, not a way to restore old consent or expired rights. Failed jobs retain the last valid live snapshot and a clear recoverable outcome. |
| AT-G11 | P0 | Let studio authoring access lapse while one client site is funded but not yet activated and others have distinct unexpired hosting terms. Attempt first publication before and after the unactivated order's activation deadline; request an eligible correction, export, renewal and verified recovery. | Separately purchased site terms remain accurate under D05 rather than expiring with studio membership. Before its activation deadline, the funded unactivated site can first publish through a currently authorized publisher or verified continuity route after all current content, approval and rights checks; lapse alone cannot demand repurchase. The expired-deadline case follows the disclosed remedy. Eligible correction/export/renewal routes remain available, and renewing one site neither charges another nor resets activation history. |
| AT-G12 | P0 | Remove a designer or the initial studio administrator, revoke an external client participant, and exercise an already issued upload/save/export operation. Restore a content backup and request administrator recovery using only a public site URL. | Revocation blocks subsequent protected operations and is rechecked by queued work. Workspace-owned projects and historical attribution remain. Content restoration cannot restore revoked authority. Administrator recovery verifies the claimant and never grants custody solely from knowledge of a public invitation URL. |
| AT-G13 | P0 | Save a licensed studio preset from client A's project containing hidden personal sections, photos, OG content and calendar references. Create client B's project, then update/delete the reusable brand asset or preset. Exercise an explicitly permitted same-client content copy separately. | The new project starts with fresh site, URL, proof, approval, payment/entitlement, analytics and calendar identities. Cross-client defaults contain no personal content, including hidden fields or originals. An authorized same-client copy transfers only permitted content/media, never financial or access authority. Pinned existing proofs/sites keep their compatible versions and licensed assets; studio presets cannot become global executable templates. |
| AT-G14 | P0 | Initiate a project handover, reject or cancel it, retry it, and complete it with a verified accepting recipient. Introduce a pending publish or payment response during transfer, and separately test a required asset whose rights cannot transfer. | Every intermediate outcome leaves coherent custody. Success preserves the provider site URL and remaining valid paid term for transferable licensed content; it does not create expired or missing rights. A blocked rights dependency has an explicit remedy before completion. Old grants are revoked unless retained by the recipient. A delayed payment stays attributable to the original payer, and transfer neither charges the recipient nor extends the hosting term automatically. |
| AT-G15 | P0 | Transfer a project that uses a studio-owned domain, licensed shared font/brand asset, client originals, internal notes and wholesale invoices. Restore an older backup afterward. | The transfer manifest explains movable content and unresolved rights. Unrelated clients, internal notes and private wholesale invoices remain outside the recipient's package; the original financial attribution persists. Domain control and licensing are revalidated separately. The existing live site has a clear continuity/remedy path, and backup recovery cannot revert accepted custody or revoked access. |
| AT-G16 | P0 | Raise creative, hosting, payment and privacy issues from the client portal; retry queued approval/payment/handover notices after permission changes. Ask support to transfer a site based on an unverified client claim. | The project shows the responsible studio/platform support route. Case data and messages reach only currently authorized recipients, duplicates are controlled, and internal notes/private prices are excluded. Support records authority and reasons, does not seize the project on a claim alone, and never reports transactional notices or opened share composers as delivered guest invitations. |
| AT-G17 | P0 | Open the separate studio and customer dashboards. In the studio Invitations area, select one client's project. Hide the formal invitation section in its draft, reorder it, preview it and publish through required review. Check another project and the customer's own-invitations list. Try the wrong dashboard route and resources directly. | Studio navigation supports permitted client/job operations; customer navigation supports own invitation creation, editing, purchase and sharing. Server authorization blocks ungranted dashboard/resources. Both meanings of Invitations work independently. Hiding/reordering affects only the selected draft until authorized publication; canonical facts remain consistent. It does not delete the project, cancel hosting, unpublish the site, change a workflow stage or introduce RSVP. |
| AT-G18 | P0 | Apply the permitted studio logo/contact and platform attribution rules to a site, proof, client portal, share card and QR download; change a guest-visible branding choice after approval. Open the platform checkout/receipt. | Approved basic branding is consistent across the relevant surfaces and remains within the purchased license. A guest-visible branding change invalidates the affected approval. Wholesale charges are absent from client-facing material, while legal and payee identification on checkout/receipts stays truthful. Advanced admin/domain white label is not required for this P0 flow. |
| AT-G19 | P0 | Complete a direct purchase, a studio purchase, a client approval loop, failed/retried publishing and an expired studio site; inspect permitted product/operational events. | Metrics distinguish the audience journeys, studio activation, project/client counts, approval/rework, payment and publication outcomes without counting one order or retry twice. General analytics do not receive private briefs, photos, comments or wholesale amounts. Operational stage, review stage, platform payment and hosting remain separately measurable. |
| AT-G20 | P0 | Run customer self-registration and own-invitation creation through the customer dashboard, plus platform-issued studio activation and client delivery through the studio dashboard. Cover launch occasions on representative low-end mobile, keyboard/accessibility and interruption scenarios. Include brief intake, proof, payment, approval, publication, correction and controlled handover. | Each audience completes its intended tasks through distinct navigation without unrelated workspace administration. Studio client reviewers stay in scoped project access. A dual-context user can switch deliberately without data leakage. Evidence records completion, failure recovery, correctness, accessibility, loading performance and support needs by audience. Launch requires the chosen policy gates and existing V1 release criteria. |

#### Later and conditional studio capabilities

| ID | Scope | Acceptance scenario | Expected result |
| --- | --- | --- | --- |
| AT-G21 | P1 | If a shareable studio catalog or storefront is selected, publish licensed sample designs and permitted portfolio material. Try adding another client's private invitation, an unauthorized asset and a checkout destination not enabled for that studio. | Only synthetic/consented, authorized material is public. A storefront identifies its studio, offer and terms and routes a request to the chosen process. A catalog view or lead request never creates an order, charge or payout by itself. Platform-collected checkout, if used, must additionally satisfy REQ-126; the catalog/storefront is not required for later collection to work. |
| AT-G22 | P1 | Concurrently reserve the last available studio credit for two sites; retry consumption, cancel one reservation, apply expiry and an authorized refund/reversal. Transfer a credited site. | Atomic balance/ledger rules permit only valid reservations and one consumption per purchased right. Every reversal is attributable and idempotent; balance display reconciles with records. Credits cannot bypass approval/publication gates, and transfer neither duplicates value nor rewrites the original buyer's financial history. |
| AT-G23 | P1 | Configure an approved branded client/admin domain, fail verification or TLS renewal, change studio access and hand over a related client site. Inspect legal/payment surfaces. | Domain ownership and supported branding are verified, failures show a recoverable state, and the provider site URL continues under the disclosed policy. White-label presentation cannot misidentify the actual merchant/payee or silently change a site's paid term. Domain possession does not confer project custody. |
| AT-G24 | P1 | After merchant/provider approval, collect one studio-client retail payment through the platform, duplicate events, fail onboarding/settlement, and process a refund/dispute before and after settlement. Run this from a permitted project payment link without a storefront. | The actual client payer, seller/payee, studio amount, platform amount, receipt, refund responsibility and settlement state remain explicit and reconcilable. Duplicate events cannot charge or settle twice; ineligible accounts cannot collect. Refunds/disputes preserve ledger history and follow approved recovery rules. A storefront is unnecessary, and the launch studio-pays-platform flow remains available for unenabled accounts. |

#### Studio scenario traceability

| Scenario | Requirements |
| --- | --- |
| AT-G01 | REQ-025, REQ-026, REQ-068, REQ-094, REQ-127 |
| AT-G02 | REQ-026, REQ-027, REQ-036, REQ-091, REQ-092, REQ-093, REQ-107 |
| AT-G03 | REQ-028, REQ-031, REQ-035, REQ-036, REQ-095 |
| AT-G04 | REQ-023, REQ-032, REQ-038, REQ-097, REQ-099 |
| AT-G05 | REQ-059, REQ-093, REQ-097, REQ-098, REQ-114 |
| AT-G06 | REQ-031, REQ-032, REQ-099, REQ-100, REQ-101, REQ-102 |
| AT-G07 | REQ-026, REQ-068, REQ-094, REQ-099, REQ-101, REQ-102, REQ-104 |
| AT-G08 | REQ-040, REQ-041, REQ-042, REQ-047, REQ-052, REQ-096, REQ-104, REQ-106 |
| AT-G09 | REQ-040, REQ-043, REQ-044, REQ-045, REQ-052, REQ-053, REQ-054, REQ-087, REQ-099, REQ-102 |
| AT-G10 | REQ-053, REQ-056, REQ-088, REQ-099, REQ-100, REQ-108, REQ-109 |
| AT-G11 | REQ-047, REQ-052, REQ-054, REQ-057, REQ-058, REQ-087, REQ-105, REQ-119 |
| AT-G12 | REQ-026, REQ-032, REQ-068, REQ-093, REQ-109, REQ-119, REQ-127 |
| AT-G13 | REQ-005, REQ-036, REQ-039, REQ-086, REQ-110, REQ-111, REQ-112, REQ-121 |
| AT-G14 | REQ-049, REQ-054, REQ-058, REQ-105, REQ-107, REQ-108, REQ-120 |
| AT-G15 | REQ-036, REQ-039, REQ-047, REQ-058, REQ-064, REQ-108, REQ-120, REQ-121 |
| AT-G16 | REQ-059, REQ-061, REQ-096, REQ-098, REQ-113, REQ-114 |
| AT-G17 | REQ-009, REQ-014, REQ-019, REQ-083, REQ-084, REQ-086, REQ-089, REQ-096, REQ-115, REQ-116 |
| AT-G18 | REQ-002, REQ-039, REQ-041, REQ-055, REQ-059, REQ-099, REQ-100, REQ-103, REQ-112 |
| AT-G19 | REQ-059, REQ-065, REQ-096, REQ-114, REQ-117 |
| AT-G20 | REQ-062, REQ-063, REQ-064, REQ-102, REQ-105, REQ-108, REQ-115, REQ-116, REQ-117, REQ-118, REQ-127 |
| AT-G21 | REQ-103, REQ-110, REQ-112, REQ-122, REQ-125 |
| AT-G22 | REQ-040, REQ-044, REQ-046, REQ-104, REQ-105, REQ-123 |
| AT-G23 | REQ-049, REQ-067, REQ-103, REQ-105, REQ-108, REQ-124 |
| AT-G24 | REQ-042, REQ-043, REQ-044, REQ-048, REQ-104, REQ-106, REQ-112, REQ-126 |


### Traceability

| Gate | Principal requirement coverage |
| --- | --- |
| A: Template/content integrity | REQ-001 through REQ-024, REQ-066, REQ-086, REQ-089, REQ-090 |
| B: Draft/publication integrity | REQ-022 through REQ-034, REQ-052 through REQ-056, REQ-088 |
| C: Payment/fulfillment | REQ-040 through REQ-048, REQ-052, REQ-087 |
| D: Isolation/media/operations | REQ-025, REQ-026, REQ-035 through REQ-039, REQ-058 through REQ-065, REQ-085 |
| E: URL/domain/lifecycle | REQ-049 through REQ-058, REQ-067, REQ-084 |
| F: Localization/accessibility/performance | REQ-009, REQ-024, REQ-038, REQ-062, REQ-063, REQ-075, REQ-083 |
| G: Studio/client workflow and provisioning | REQ-068, REQ-078, REQ-091 through REQ-127 plus the shared requirements identified in the studio scenario traceability |

For each executed scenario, record the template/version, site/revision, actor, device/browser, expected and observed result, timestamp and safe server-event references. A requirement document or test file is not a passing result. Optional RSVP requires a separate acceptance gate covering authorization, households, plus-ones, deadlines, duplicate writes, question versions, privacy and export.


## 21. Research limits and verification needed before launch

This research establishes the current repository source, documented consumer/studio patterns and a concrete proposed specification for both confirmed audiences. It does not establish customer demand, willingness to pay, market share, real-device performance, payment-account activation, legal compliance, asset redistribution rights or operational uptime.

Before a commercial release, complete the chosen provider spike, test actual checkout/renewal/refund recovery in the supported environments, verify language/assets, run the acceptance gates for both audiences, and observe studio, studio-client and direct-customer tasks in the pilot. Claims in the catalogue must match those outcomes.

## 22. Historical invitation research source register

All sources were accessed on 12 December 2026. Repository sources are pinned to the audited commit, freshly confirmed unchanged for v2. Public competitor documents are vendor descriptions, not authenticated product tests. Source IDs from v1 remain stable; S01–S17 and T12–T13 support the studio revision. Selected GitHub links require repository access.

### Repository sources

| ID | Source | Use and qualification |
| --- | --- | --- |
| R01 | [Repository README](https://github.com/Spidy092/shubhavele/blob/ff407059f2a697bc398ba3471a9ed78e528c5333/README.md) | Historical overview; catalogue count is older than current source. |
| R02 | [Package manifest](https://github.com/Spidy092/shubhavele/blob/ff407059f2a697bc398ba3471a9ed78e528c5333/package.json) | Framework, validation, scripts and direct dependency declarations. |
| R03 | [Astro configuration](https://github.com/Spidy092/shubhavele/blob/ff407059f2a697bc398ba3471a9ed78e528c5333/astro.config.mjs) | Static output baseline. |
| R04 | [Template loader and schema](https://github.com/Spidy092/shubhavele/blob/ff407059f2a697bc398ba3471a9ed78e528c5333/src/lib/templates.ts) | Template metadata, event fixture and feature schema; catalogue fixtures inspected separately. |
| R05 | [Invitation route and layouts](https://github.com/Spidy092/shubhavele/blob/ff407059f2a697bc398ba3471a9ed78e528c5333/src/pages/invitations/%5Bid%5D.astro) | Rendered catalogue layouts, hardcoded content and per-layout controls. |
| R06 | [Invitation client](https://github.com/Spidy092/shubhavele/blob/ff407059f2a697bc398ba3471a9ed78e528c5333/src/lib/invitation-client.ts) | Temporary four-field editing, motion imports and client behavior. |
| R07 | [Save the Date definitions](https://github.com/Spidy092/shubhavele/blob/ff407059f2a697bc398ba3471a9ed78e528c5333/src/lib/save-dates.ts) | Seven designs and fixed sample data. |
| R08 | [No-RSVP regression specification](https://github.com/Spidy092/shubhavele/blob/ff407059f2a697bc398ba3471a9ed78e528c5333/tests/no-rsvp.spec.ts) | Explicit current absence of attendance controls. |
| R09 | [Project status](https://github.com/Spidy092/shubhavele/blob/ff407059f2a697bc398ba3471a9ed78e528c5333/docs/PROJECT-STATUS.md) | RSVP removal and historical implementation notes. |
| R10 | [Skill lock manifest](https://github.com/Spidy092/shubhavele/blob/ff407059f2a697bc398ba3471a9ed78e528c5333/skills-lock.json) | 26 locked entries; recursive tree separately contains 28 SKILL.md files. |
| R11 | [Project agent instructions](https://github.com/Spidy092/shubhavele/blob/ff407059f2a697bc398ba3471a9ed78e528c5333/AGENTS.md) | Research, provenance, visual review, brand and implementation requirements. |
| R12 | [Shubhavele design skill](https://github.com/Spidy092/shubhavele/blob/ff407059f2a697bc398ba3471a9ed78e528c5333/.agents/skills/shubhavele-design/SKILL.md) | Lead design workflow and visual evidence expectations. |
| R13 | [Shared page layout](https://github.com/Spidy092/shubhavele/blob/ff407059f2a697bc398ba3471a9ed78e528c5333/src/layouts/Base.astro) | Current head metadata and indexing behavior. |
| R14 | [Existing architecture notes](https://github.com/Spidy092/shubhavele/blob/ff407059f2a697bc398ba3471a9ed78e528c5333/docs/ARCHITECTURE.md) | Historical intended architecture; compared against current code. |
| R15 | [Repository skill comparison](https://github.com/Spidy092/shubhavele/blob/ff407059f2a697bc398ba3471a9ed78e528c5333/research/skills/skill-comparison.md) | Existing design/testing guidance and workflow overlap. |
| R16 | [Branch integration — merged pull requests](https://github.com/Spidy092/shubhavele/pulls?q=is%3Apr+is%3Amerged) | Full branch/PR pagination and GitHub commit/tree comparisons, including squash-tree equality. PRs #1–#4 are linked below. |

### Competitor sources

| ID | Source | Use and qualification |
| --- | --- | --- |
| C01 | [Riley & Grey — Pricing](https://www.rileygrey.com/pricing) | Free creation and paid publication; subscription and included-domain terms. |
| C02 | [Riley & Grey — Template-based designs](https://help.rileygrey.com/article/133-template-based-designs) | Per-design controls, content transfer and published-edit behavior. |
| C03 | [Joy — Pricing](https://withjoy.com/pricing/) | Free core product and paid extras. |
| C04 | [Joy — Page order, names and hiding](https://withjoy.com/help/en/articles/8293966-change-page-order-names-and-hide-pages) | Hide without deleting, reorder and rename. |
| C05 | [Joy — Layouts, colors, themes and fonts](https://withjoy.com/help/en/articles/11832050-how-to-design-your-website-layouts-colors-themes-and-fonts) | Customization and compatible layout/motion controls. |
| C06 | [Joy — Custom-domain FAQ](https://withjoy.com/help/en/articles/8320150-general-faqs-custom-domains) | Provider path and forwarding behavior; domain purchase distinction. |
| C07 | [Zola — Hide or reorder pages](https://www.zola.com/faq/115001755251-how-do-i-hide-or-reorder-my-wedding-website-pages-) | Documented page controls; mobile wording caveat. |
| C08 | [Zola — Custom-domain names](https://www.zola.com/faq/115001755451-does-zola-sell-custom-domain-names-) | Optional domain sale and forwarding behavior. |
| C09 | [Zola — Private events](https://www.zola.com/faq/360003210671-what-is-a-private-event-and-who-can-see-it-on-my-website-) | Schedule visibility differs from invited-guest RSVP visibility. |
| C10 | [Wedsaro — Official product and pricing](https://www.wedsaro.com/) | Indian paid publishing, displayed design prices, hosting and edit window. |
| C11 | [WedSites — Pricing](https://wedsites.com/pricing/) | One-time plans, hosting periods and included features; currency label not established in extract. |
| C12 | [WedSites — Reordering sections](https://help.wedsites.com/en/articles/14455889-reordering-sections) | Drag and arrow controls for section order. |
| C13 | [WedSites — Applying themes](https://help.wedsites.com/en/articles/14455971-applying-themes) | Content preservation and immediate theme-change behavior. |
| C14 | [WedSites — Own domain](https://help.wedsites.com/en/articles/14455519-can-i-use-my-own-domain-name) | Paid-plan domain mapping, DNS and SSL; older help differs. |
| C15 | [WedSites — Different content for different guests](https://help.wedsites.com/en/articles/14456015-how-do-i-show-different-content-to-different-guests) | Optional audience-specific visibility. |
| C16 | [WedSites — Multilingual website](https://wedsites.com/multilingual-wedding-website) | Language-support benchmark. |
| C17 | [Maṅgalya — South Indian invitations](https://mangalya.app/south-indian-wedding-invitations) | Regional scripts, stated ₹799 starting price and 60-day hosting. |
| C18 | [Maṅgalya — Template catalogue](https://mangalya.app/templates) | Occasion/template context; extracted count was unreliable. |
| C19 | [eInvit — User manual](https://einvit.in/user-manual) | Independent event URLs, content/style controls, plan terms and feature caveats. |
| C20 | [InviteFlow — Consumer invitation product](https://inviteflow.in/online-wedding-invitation/) | Consumer free-preview journey and separate website/card/video deliverables. |
| C21 | [Paperless Post — Feature-set pricing](https://paperlesspost.zendesk.com/hc/en-us/articles/48175034941851-Feature-Set-Pricing) | Coins-based pricing and explicit progressive-rollout caveat. |
| C22 | [Paperless Post — Shareable-link cost](https://paperlesspost.zendesk.com/hc/en-us/articles/34377522587675-How-much-does-a-Shareable-Link-cost-for-my-event) | Share-link charges and provider-slug customization. |
| C23 | [Partiful — Revenue model](https://help.partiful.com/en-us/articles/15525600-how-does-partiful-make-money) | Free core and optional paid features/ticket revenue. |
| C24 | [Partiful — Creating an event](https://help.partiful.com/en-us/articles/15525299-creating-your-first-partiful-event) | General personal-event creation benchmark. |
| C25 | [Bliss & Bone — Features and pricing](https://blissandbone.com/wedding-website/features-and-pricing) | Trial, subscriptions and feature tiers. |
| C26 | [Bliss & Bone — Custom URL](https://blissandbone.com/help-center/website-custom-url-setup) | Customer domain connection without separate hosting purchase. |
| C27 | [Bliss & Bone — Section design](https://blissandbone.com/help-center/website-section-design) | Section controls and design structure. |
| C28 | [Wix — About templates](https://support.wix.com/en/article/about-templates) | Template replacement/new-site implications and site-plan scope. |
| C29 | [InviteMart — Official catalogue](https://invitemart.com/) | Assisted file-delivery products. |
| C30 | [InviteMart — Website invitation product](https://invitemart.com/collections/website-invitation/products/wedding-website-pop-up-book-invitation-flipbook-style-e-invite-web-01) | Website claim with unresolved editor/hosting and mixed delivery wording. |
| C31 | [RSVPify — Personal-event pricing](https://rsvpify.com/pricing/personal-events/) | Free/paid personal-event response benchmark. |
| C32 | [RSVPify — Event URL](https://help.rsvpify.com/en/articles/5270511-where-do-i-find-my-event-url-how-should-i-list-it-on-my-event-invitations) | Unique event-address behavior. |
| C33 | [InviteFlow — Studio offer](https://inviteflow.in/studio/) | Studio workflow and branding claims; v2 FAQ and terms provide fresher context. No authenticated editor trial performed. |
| C34 | [Zola — Wedding websites](https://www.zola.com/wedding-planning/website) | Free website offering. |
| C35 | [InviteFlow — Indexed studio pricing](https://inviteflow.in/pricing/) | Older indexed pricing/editor claims; direct URL redirects to signup. Not a current verified studio quote. |

### Studio and agency sources

| ID | Source | Use and qualification |
| --- | --- | --- |
| S01 | [InviteFlow — Studio FAQ](https://inviteflow.in/faq/) | Current studio plan, branding and plan-dependent hosting claims; prices/editor claims conflict with older indexed material. |
| S02 | [Maṅgalya — Professionals](https://mangalya.app/professionals) | Client/team workspace, explicit studio versus personal release offer and studio service billing. |
| S03 | [InviteFlow — Invitation business](https://inviteflow.in/business/) | Studio sets/collects its client price and delivers finished links; no split-settlement proof. |
| S04 | [InviteFlow — Terms](https://inviteflow.in/terms-and-conditions/) | Fresh direct retrieval confirms 24-hour trial and prepaid studio periods; platform rights remain reserved. |
| S05 | [Maṅgalya — Terms](https://mangalya.app/terms) | Authorized studio client delivery, separate platform rights, hosting and export terms; root retrieval updated8December2026. |
| S06 | [Maṅgalya — Data retention](https://mangalya.app/trust/data-retention) | Studio records survive individual team-member departure; no general client-custody rescue guarantee established. |
| S07 | [eInvit — Terms](https://einvit.in/terms) | Personal-event license and separate commercial authorization boundary. |
| S08 | [Duda — Manage clients](https://support.duda.co/hc/en-us/articles/26519392519575-Manage-Clients) | Client records, site-specific access and separate permissions. |
| S09 | [Duda — Import and collect content](https://support.duda.co/hc/en-us/articles/26519965613847-Import-and-Collect-Content) | Intake integration, replacement semantics and public-upload caution. |
| S10 | [Duda — Transfer a site](https://support.duda.co/hc/en-us/articles/26519246911639-Transfer-a-Site-to-a-Different-Account) | Transfer exclusions and explicit unpublish/new-subscription behavior. |
| S11 | [Duda — Client billing](https://support.duda.co/hc/en-us/articles/26519437186199-Client-Billing) | Separate client-service charges and Stripe/location requirement; not a selected India provider. |
| S12 | [Wix Studio — Invite a client](https://support.wix.com/en/article/wix-studio-inviting-a-client-to-join-a-site) | Client site roles, controlled access and workspace/site distinction. |
| S13 | [Wix Studio — Client feedback](https://support.wix.com/en/article/wix-studio-getting-client-feedback) | Feedback on last saved site; no immutable approval gate established by this source. |
| S14 | [Webflow — Client seats](https://help.webflow.com/hc/en-us/articles/48418767041427-Manage-client-seats) | Site-scoped reviewer/content/marketer access; publish/payment permissions separately controlled. |
| S15 | [Webflow — Client payments](https://help.webflow.com/hc/en-us/articles/35335039878035-Client-payments) | Billing responsibility can change independently of site control; supported paid-site transfer has specific continuity rules. |
| S16 | [Aisle Planner — Project privacy](https://help.aisleplanner.com/en/articles/3525544-what-privacy-settings-does-aisle-planner-have-in-each-project) | Event-project preparation, per-client visibility and access scopes. |
| S17 | [Wix Studio — Custom templates](https://support.wix.com/en/article/wix-studio-creating-and-using-custom-templates) | Reuse for future sites, exclusions and independent existing sites; not in-place template swapping. |

### Technical sources

| ID | Source | Use and qualification |
| --- | --- | --- |
| T01 | [Astro — On-demand rendering](https://docs.astro.build/en/guides/on-demand-rendering/) | Retain static pages while adding an adapter/server-rendered routes. |
| T02 | [Vercel — Platforms architecture](https://vercel.com/docs/platforms) | Shared multi-tenant application compared with separate projects; example provider, not a selected contract. |
| T03 | [Cloudflare — SaaS custom hostnames](https://developers.cloudflare.com/cloudflare-for-platforms/cloudflare-for-saas/) | Shared-origin routing and mapped customer hostnames; alternative provider. |
| T04 | [Razorpay — Standard checkout integration](https://razorpay.com/docs/payments/payment-gateway/web-integration/standard/integration-steps) | Server-created order, signature validation and verified payment status. |
| T05 | [Razorpay — Validate and test webhooks](https://razorpay.com/docs/webhooks/validate-test) | Raw-body signatures, duplicate delivery, unique event IDs and event ordering. |
| T06 | [OWASP — Multi-tenant security](https://cheatsheetseries.owasp.org/cheatsheets/Multi_Tenant_Security_Cheat_Sheet.html) | Tenant authorization and isolation requirements. |
| T07 | [Supabase — Row-level security](https://supabase.com/docs/guides/database/postgres/row-level-security) | Database isolation mechanism if this provider is selected. |
| T08 | [web.dev — Web Vitals](https://web.dev/articles/vitals) | Field performance metrics and good thresholds. |
| T09 | [W3C — WCAG 2.2](https://www.w3.org/TR/WCAG22/) | Accessibility conformance target. |
| T10 | [MeitY — DPDP commencement notification](https://www.meity.gov.in/static/uploads/2025/11/c56ceae6c383460ca69577428d36828b.pdf) | Staged commencement; not an assertion that all obligations are already effective. |
| T11 | [WhatsApp — Business Platform features](https://whatsappbusiness.com/products/business-platform-features/) | Managed business messaging differs from user-initiated manual sharing. |
| T12 | [Razorpay — Route](https://razorpay.com/docs/payments/route) | Multi-party collection/transfer is a separate product with eligibility and linked-account requirements. |
| T13 | [OWASP — Authorization](https://cheatsheetseries.owasp.org/cheatsheets/Authorization_Cheat_Sheet.html) | Least privilege, deny by default and request/resource authorization checks. |

### Skill and audit provenance

The pinned repository instructions, skill inventory and relevant Three.js performance guidance were reviewed in v1 and retained. V2 adds required studio-workflow runbooks; no new skill installation is claimed. The attached v1 PDF was read and compared with the editable source. Fresh GitHub main remains ff407059f2a697bc398ba3471a9ed78e528c5333; earlier branch integration findings remain valid. No new build, payment, competitor account, customer interview or deployment was performed by producing this specification.

## 23. Live Photos field register

Each LP case is proposed and unexecuted. Run against the selected camera, firmware, network, plan and privacy configuration. Capture owner, time, evidence reference, outcome, blocker and retest date. The role is a proposed assignment. Keep credentials and personal media out of test reports.

### Before the event

**LP-01 · Two studios create “Rahul wedding” on the same date**  
LIVE-01 · Studio lead  
Pair each camera and scan both codes. Compare studio, project and function IDs before accepting a test shot.  
**Expected:** Block mismatches. Require a new pairing. Save two redacted event manifests.

**LP-02 · Photographer selects yesterday’s event**  
LIVE-01 · Studio lead  
Test a previously paired device after close. Show client, date and function at start and on reconnect.  
**Expected:** Quarantine uncertain images. Never move them automatically. Record device history.

**LP-03 · Second shooter joins for one ceremony**  
LIVE-01 · Studio lead  
Grant upload only. Attempt to view guest results or upload to another function.  
**Expected:** Deny unrelated actions. Revoke the device at checkout. Record the permission matrix.

**LP-04 · Unknown camera or firmware**  
LIVE-02 · Studio lead  
Record exact model, firmware, Wi-Fi mode, FTPS certificate and network. Shoot, disconnect, reconnect and verify a private test image.  
**Expected:** Mark unsupported combinations clearly. Offer watched folder or card import. Save compatibility log.

**LP-05 · Venue Wi-Fi requires browser sign-in or blocks transfer**  
LIVE-02 · Studio lead  
Attempt an actual camera upload at the shooting position, including the data connection.  
**Expected:** Switch to a tested hotspot or local capture. Show offline status and a verified cloud receipt.

**LP-06 · Gateway password expires or certificate fails**  
LIVE-02 · Studio lead  
Rotate credentials while transferring test images. Check trust and device-specific expiry.  
**Expected:** Pause and reconnect securely. No plaintext downgrade. Record recovery steps.

**LP-07 · Studio fits the plan but shared account is nearly full**  
LIVE-04 · Studio lead  
Simulate competing events and low R2, D1, queue, Worker and search headroom.  
**Expected:** Reserve capacity or decline live mode before the shoot. Keep guest delivery separate. Save quota readings.

**LP-08 · Host requests face search for an event with children or bystanders**  
LIVE-07 · Studio lead  
Verify authority for processing everyone indexed before enabling indexing. Include a guest who declines.  
**Expected:** Keep face processing off where permissions are unresolved. Offer private manual delivery and record the decision.

### Capture and recovery

**LP-09 · Mobile hotspot fails during a burst**  
LIVE-02 · Sync engineering  
Shoot numbered frames before, during and after disconnect. Reconnect and compare the card list against cloud acknowledgements.  
**Expected:** Show pending and failed counts. Recover missing frames by retry or card import. Attach the difference report.

**LP-10 · Camera powers off or card changes mid-transfer**  
LIVE-02 · Sync engineering  
Swap battery and card, including overlapping image numbers. Compare recovered files with both cards.  
**Expected:** Preserve originals. Show exactly which frames need import. Record the device-specific retry behavior.

**LP-11 · Camera reports success before gateway forwards to R2**  
LIVE-02 · Sync engineering  
Pause forwarding after the gateway acknowledges receipt. Compare camera, gateway and R2 counts.  
**Expected:** Display awaiting cloud confirmation. Reconcile from card or gateway manifest before marking complete.

**LP-12 · Two cameras send IMG_0001.JPG**  
LIVE-02 · Sync engineering  
Upload different photos with the same name simultaneously, then retry both.  
**Expected:** Keep both distinct. Deduplicate exact retries within scope. Record object IDs and checksums.

**LP-13 · Same image through laptop and gateway**  
LIVE-02 · Sync engineering  
Enable both sources. Upload the same bytes twice and then an edited JPEG with the same filename.  
**Expected:** One logical original and one distinct edit. No duplicate charges or results. Compare ledger entries.

**LP-14 · Camera produces RAW plus JPEG**  
LIVE-02 · Sync engineering  
Transfer pairs, sidecar files and a JPEG that is still being written.  
**Expected:** Use only supported complete renditions. Keep originals. List skipped formats with reasons.

**LP-15 · Camera clocks disagree or roll past midnight**  
LIVE-02 · Sync engineering  
Send photos from two time zones and an overnight ceremony.  
**Expected:** Use the assigned function ID. Correct display time independently. Record the final event mapping.

**LP-16 · Laptop sleeps, restarts or runs out of disk**  
LIVE-02 · Sync engineering  
Stop the desktop process during a batch and restart with low disk space.  
**Expected:** Persist unfinished work. Pause before losing source files. Show recovery count after restart.

**LP-17 · Partial or corrupted upload**  
LIVE-03 · Sync engineering  
Interrupt PUT and send a truncated JPEG. Compare size, decode and content hash against source when available.  
**Expected:** Quarantine invalid data. Retry to a fresh staging key. Record rejection reasons.

**LP-18 · Temporary upload URL reused**  
LIVE-03 · Sync engineering  
Upload different test bytes to the same staging URL after acceptance.  
**Expected:** Previously approved media stays immutable. Reject changed object versions. Save before and after hashes.

**LP-19 · Gateway credentials cross studio boundaries**  
LIVE-03 · Sync engineering  
Test a device paired to studio A using studio B’s test destination.  
**Expected:** Deny or isolate at intake. Restrict gateway credentials to staging. Record the denied operation.

**LP-20 · Two shooters consume the last allowance**  
LIVE-04 · Sync engineering  
Submit concurrent batches that exceed the remaining limit together.  
**Expected:** Reserve atomically. Release failed reservations. Offer local holding or a plan upgrade. Check usage totals.

**LP-21 · Fast bursts exceed sustained uplink**  
LIVE-04 · Sync engineering  
Replay actual burst sizes on measured venue bandwidth and log oldest pending age.  
**Expected:** Report backlog and estimated drain time. Prioritize delivery JPEGs. Never label a queued file live.

### Processing and switching

**LP-22 · Queue sends the same job twice**  
LIVE-13 · Platform engineering  
Replay a completed processing event after a worker restart.  
**Expected:** Apply each asset and model version once. Compare counts for vectors, variants, notifications and billing.

**LP-23 · Cloud pipeline offline longer than queue retention**  
LIVE-13 · Platform engineering  
Leave staged test objects without queue messages and resume the consumer.  
**Expected:** Rebuild missing work from durable records plus R2 inventory. Check that no object silently disappears.

**LP-24 · Two workers write the same destination**  
LIVE-13 · Platform engineering  
Simulate competing processors and a throttled R2 write.  
**Expected:** Use immutable keys, a generation check and bounded retries. Record the winning revision.

**LP-25 · One invalid file blocks a batch**  
LIVE-13 · Platform engineering  
Mix malformed and valid inputs and exhaust retries for the bad file.  
**Expected:** Isolate the failure, continue others and provide manual retry. Record final counts.

**LP-26 · Hybrid laptop shut down too early**  
LIVE-08 · Platform engineering  
Power off after photo upload but before vector sync. Search from a second device.  
**Expected:** Report pending indexing. Offer reconnect or permitted cloud processing. Keep existing photos available.

**LP-27 · Hybrid shutdown after successful sync**  
LIVE-08 · Platform engineering  
Confirm index visibility, shut down the laptop and start a fresh guest search from a new phone.  
**Expected:** Search works without local services within the active period. Record phone, model version and result IDs.

**LP-28 · Cloud-only shoot**  
LIVE-08 · Platform engineering  
Power off every studio computer. Transfer from the actual camera through the selected gateway, index, search and download on another network.  
**Expected:** Prove the full path with timestamps. If any step needs a laptop, disable the cloud-only label.

**LP-29 · Switch local to cloud during a batch**  
LIVE-08 · Platform engineering  
Change processor with active leases and duplicate completions. Confirm cost approval and processing permissions.  
**Expected:** Fence stale jobs, finish each asset once and preserve prior approvals. Save the transition log.

**LP-30 · Switch cloud to local when laptop is unavailable**  
LIVE-08 · Platform engineering  
Select local processing with no connected device.  
**Expected:** Hold new jobs visibly or keep current mode until connected. No silent paid fallback. Save the user message.

**LP-31 · Turn face search off mid-event**  
LIVE-08 · Platform engineering  
Disable while indexing and querying. Try old sessions and delayed jobs.  
**Expected:** Stop new searches and pending releases immediately. Handle deletion per policy. Preserve permitted manual delivery.

**LP-32 · Different model versions on laptop and phone**  
LIVE-08 · Platform engineering  
Use incompatible model versions or preprocessing. Compare known consented test pairs.  
**Expected:** Reject incompatible vectors. Reindex under a separate version before switching. Save model IDs.

**LP-33 · Cloud processor startup fails or times out**  
LIVE-13 · Platform engineering  
Simulate a cold start and a timeout followed by a retry.  
**Expected:** Display processing, retry safely and escalate persistent failure. Capture delay and backlog age.

**LP-34 · Index write accepted but invisible**  
LIVE-13 · Platform engineering  
Query immediately after indexing and later from another device.  
**Expected:** Show processing until visibility is confirmed. Avoid a false no-match message. Record mutation and visibility times.

### Guest access and accuracy

**LP-35 · QR photographed and forwarded**  
LIVE-06 · Privacy and QA  
Open it outside the venue using a fresh device with no guest grant.  
**Expected:** Only the landing page is public. Require independent authorization. Record a redacted screen.

**LP-36 · QR printed before a venue or date change**  
LIVE-06 · Privacy and QA  
Scan the original print after editing function details, then revoke the code.  
**Expected:** Keep legitimate routes stable. Revoked codes reveal no media. Verify a replacement code.

**LP-37 · Phone blocks camera or opens an in-app browser**  
LIVE-06 · Privacy and QA  
Test denied permissions, low memory and a browser without working inference.  
**Expected:** Offer open-in-browser instructions and private manual request. Never expose the full gallery.

**LP-38 · Guest refuses consent or withdraws later**  
LIVE-07 · Privacy and QA  
Decline, then exercise withdrawal on a separate test account with pending work.  
**Expected:** No automatic enrollment. Stop affected processing and give a deletion receipt. Verify manual access separately.

**LP-39 · Guest is absent from photos**  
LIVE-09 · Privacy and QA  
Search with consented subjects known to be absent and compare with ground truth.  
**Expected:** Allow no match. Never force a result. Report false candidates separately from false releases.

**LP-40 · Similar relatives, twins or heavy makeup**  
LIVE-09 · Privacy and QA  
Run labeled cases with consenting adults under multiple poses and lighting conditions.  
**Expected:** Route uncertain results to private review. Record incorrect releases, missed photos and denominators.

**LP-41 · Group photographs include restricted participants**  
LIVE-09 · Privacy and QA  
Test an approved guest in a group photo that lacks clearance for distribution.  
**Expected:** Exclude the photo until permitted or appropriately edited. Verify thumbnails too.

**LP-42 · Guest appears in more than 100 images**  
LIVE-09 · Privacy and QA  
Use a labeled set exceeding one vector query, including several faces per photo.  
**Expected:** Retrieve across partitions or indexed groups, deduplicate and compare with the full expected list. No silent cutoff.

**LP-43 · Guest searches before new photos arrive**  
LIVE-09 · Privacy and QA  
Search during capture, then upload later approved photographs.  
**Expected:** Show last processed time and refresh. Do not retain selfies for future searches without permission.

**LP-44 · Printed face, screenshot or another person’s selfie**  
LIVE-10 · Privacy and QA  
Run approved replay fixtures using a test account.  
**Expected:** Similarity cannot authorize release. Require separate authorization and hold suspicious results. Save decision records.

**LP-45 · Many attempts from a shared venue network**  
LIVE-10 · Privacy and QA  
Mix legitimate guests and repeated requests with a single shared IP.  
**Expected:** Limit abuse per session and event without blocking the entire venue. Record successful legitimate access.

**LP-46 · Guest forwards a private download link**  
LIVE-11 · Privacy and QA  
Open from a fresh session, then revoke the original grant and repeat.  
**Expected:** Use checked delivery for revocable content. Deny unauthorised requests including thumbnails and cached responses.

**LP-47 · Wrong match reported during reception**  
LIVE-11 · Privacy and QA  
Use a synthetic incident. Report the image and test access from two phones.  
**Expected:** Hide disputed assets immediately, pause affected releases, notify the responsible studio and preserve minimal audit evidence.

**LP-48 · Whole venue scans at once**  
LIVE-11 · Privacy and QA  
Replay agreed peak guest volume while cameras upload. Measure search and download separately.  
**Expected:** Queue fairly, show wait state and maintain isolation. Record p50, p95, failure rate and cost.

### Delivery and business continuity

**LP-49 · Photographer wants culling before release**  
LIVE-05 · Studio operations  
Upload rejected shots, edits and an approved photo. Compare private storage, search and guest output.  
**Expected:** Only approved versions reach guests. A failed edit never displaces a valid release.

**LP-50 · Couple has already approved album selections**  
LIVE-05 · Studio operations  
Upload more photographs and change a live version after proof approval.  
**Expected:** Preserve frozen proof and original selection IDs. Require a fresh review for changed deliverables.

**LP-51 · Guest has limited mobile data**  
LIVE-11 · Studio operations  
Open results on a slow phone connection and interrupt a download.  
**Expected:** Offer thumbnails and permitted file sizes. Retry privately. Keep original-quality labels accurate.

**LP-52 · Client wants downloads disabled**  
LIVE-11 · Studio operations  
Allow viewing and disable downloads mid-session.  
**Expected:** Stop new download grants. Explain that screenshots and previous copies cannot be recalled.

**LP-53 · Event closes before gallery expiry**  
LIVE-12 · Studio operations  
Stop new intake while website and gallery validity differ.  
**Expected:** Retain previously authorized access only through its own expiry. Test exact boundary and renewal.

**LP-54 · Guest removes a photo while deletion is pending**  
LIVE-12 · Studio operations  
Revoke while an index mutation is delayed. Restore an earlier backup in isolation.  
**Expected:** Deny immediately at delivery, remove variants and vectors, replay tombstones and verify no resurrection.

**LP-55 · Studio subscription expires during a paid event**  
LIVE-12 · Studio operations  
Test existing guest rights, renewal, device pairing and new intake separately.  
**Expected:** Enforce disclosed terms. Prevent silent deletion or extension. Keep separate entitlement records.

**LP-56 · Gateway or AI vendor becomes unavailable**  
LIVE-13 · Studio operations  
Disable the provider during capture and during search.  
**Expected:** Keep local copies, offer card intake or manual delivery, alert the operator and record recovery time.

**LP-57 · Existing invitations share the same Cloudflare quotas**  
LIVE-13 · Studio operations  
Run guest downloads alongside invitation preview, checkout and publishing tests near the budget limit.  
**Expected:** Throttle new photography work first. Verify existing routes and payments. Record headroom and any shared outage.

**LP-58 · Event handover at end of night**  
LIVE-13 · Studio operations  
Reconcile eligible source list against verified R2 objects, rejected items, pending jobs and release decisions.  
**Expected:** Block a clean handover with unresolved gaps. Export exceptions. Require named studio acceptance.

**LP-59 · Storage migration or rollback**  
LIVE-14 · Studio operations  
Copy synthetic objects to a second test adapter, compare checksums and switch reads back.  
**Expected:** Maintain guest routes, permissions and revocations. Record counts and rollback results.

### Booking and costs

**LP-60 · Booking pending or cancelled**  
LIVE-04 · Operations lead  
Test inquiry, deposit, confirmation, cancellation and rescheduling with no assumed trigger for provider purchases.  
**Expected:** Require recorded approval for each new spend. Release unused reservations and flag any committed fee.

**LP-61 · Two bookings share one paid account**  
LIVE-04 · Operations lead  
Compare actual billing windows, shared allowances and aggregate peak demand.  
**Expected:** Charge shared fees once internally. Check separate event budgets and customer commitments.

**LP-62 · Guest access crosses a billing date**  
LIVE-04 · Operations lead  
Simulate next renewal while guests still have search rights. Test a proposed downgrade before authorizing it.  
**Expected:** Keep necessary services through the promised period or prove replacement service first. Record renewal owner and date.

**LP-63 · Unexpected overage during a live event**  
LIVE-04 · Operations lead  
Cross the agreed forecast threshold with guest and camera traffic active.  
**Expected:** Alert the owner, defer optional work and follow the agreed continuity plan. No automatic extra purchase or surprise client charge.

**LP-64 · Studio sells cloud mode before compatibility check**  
LIVE-04 · Operations lead  
Test onboarding with an unverified gateway, unknown firmware or unpaid provider account.  
**Expected:** Block a guaranteed live claim. Offer only demonstrated capabilities and document the accepted fallback.

## 24. Development work added in v3

The CSV includes all original acceptance criteria, impact notes, dependencies and scenario references. Acceptance remains pending until release evidence is recorded.

**LIVE-01 · Event setup**  
Create two studios with identical event names. Pair a device once and block all actions against the other event.

**LIVE-02 · Camera sync**  
Record model, firmware, OS and tested connection method. Compare camera frame IDs with the local queue after burst capture, restart and card import.

**LIVE-03 · Private R2 intake**  
Reject invalid types and oversize uploads. Reuse a staging link and confirm it cannot replace an approved object. Verify checksum and object size.

**LIVE-04 · Capacity**  
Reserve bytes before upload. Stop cloud intake on quota pressure, keep local copies and alert the studio. Test concurrent cameras.

**LIVE-05 · Photo release**  
Keep unpublished images inaccessible. Require release before serving a preview. Test revocation during an active session.

**LIVE-06 · Guest entry**  
A forwarded QR alone reveals no photos. Require a separate guest pass or studio approval and a short event session.

**LIVE-07 · Permission**  
Record the notice version and permitted purpose. Refusal must allow manual delivery. Exclude unapproved people and children from biometric processing.

**LIVE-08 · Local matching**  
Run a studio-side search on approved images only. Delete temporary selfie after processing. Return candidate IDs only to the server. Test service offline.

**LIVE-09 · Accuracy**  
Use consented ground truth. Measure false releases, missed matches and no-match outcomes across lighting, poses, group shots, relatives and absent guests.

**LIVE-10 · Abuse prevention**  
Test a second-hand selfie, screenshot, repeated queries and QR forwarding. Route suspicious attempts to review. Never release solely on similarity.

**LIVE-11 · Private delivery**  
Check every thumbnail and download against an approved event and guest grant. Test expired links, revoked access and direct object requests.

**LIVE-12 · Deletion**  
Delete temporary queries, index entries, cached previews and expired files on schedule. Confirm restored backups cannot re-enable old grants.

**LIVE-13 · Operations**  
Show device heartbeat, pending, failed, indexed and released counts. Compare cloud receipts to local manifest. Time capture to approved delivery.

**LIVE-14 · AWS portability**  
Export synthetic event records and objects to a test storage adapter. Verify counts, checksums, denial rules, stable public routes and rollback.

**DEV-01 · Anonymous editing — Personalize before login, including local photos and mobile or desktop preview.**  
Reload, cancel auth and switch accounts. Explain local loss risk and claim the exact draft once after verification. Never attach it to the wrong identity.

**DEV-02 · Share policy — Make account credits, duration, audience size, owner inclusion, scope, watermark and replenishment configurable independently.**  
Test parallel last-credit requests, repeat keys, revoked links, frozen media and exact expiry. One account across two projects spends no more than configured.

**DEV-03 · Design parity — Reconcile 36-source, Naadu, 28 pilot, 29 main, seven Save the Dates, bespoke demo and Midnight Groove against stable IDs.**  
Approve each distinct design across demo, editor, private preview, paid output and reduced motion. Publish a capability manifest and hold unapproved designs.

**DEV-04 · Advanced controls — Provide undo, redo, free text and image blocks, reveal, drop, scripting presets, music, video and optional animation controls.**  
Test each supported control including keyboard alternatives, muted start, restored state and static fallback. Block raw user scripts.

**DEV-05 · Event sections — Add toggleable banner, details, schedule, ticket information, performers, guests, rules, countdown, maps, multiple venues, gallery and gift links.**  
Each block preserves hidden content and disappears from guest output. Ticket display grants no checkout or attendance access.

**DEV-06 · Commerce cutover — Keep Cashfree test and production separate. Integrate verified email and Google with Resend delivery and recovery.**  
Verify authorized sandbox checkout, signature failure, replay, wrong amount, paid but failed publication and recovery. Record separate live approval.

**DEV-07 · Admin controls — Provide an operator dashboard with MFA, scopes and audit for policy, templates, plans, promotions, payment, refund, support and suspension.**  
Log actor, change and effective date. Deny studio actors. Changing a plan cannot silently shorten purchased terms.

**DEV-08 · Studio trial — Support team provisioning and limited trial applications with configurable time, storage, seats, projects and feature limits.**  
Self-registration cannot activate a real studio. Test expired and repeated trials, purchase references, one-use activation and conversion without data loss.

**DEV-09 · Client booking — Record inquiry, booking, dates, locations, assigned staff, deposits as external references, reschedule, cancellation and delivery.**  
Show conflicts across functions. Reschedule without changing ownership or automatically buying infrastructure. Cancellation preserves audit and agreed terms.

**DEV-10 · Private review integration — Integrate desk and review service with verified memberships and scoped family and couple passes.**  
Revoke a pass, reject a stale approval, preserve exact selection counts and prove notes stay private across two studios.

**DEV-11 · Card designer — Provide editable static stationery with layers, typography, snap guides, crop, rotate, branding, undo and redo.**  
Export JPG, PNG and PDF from the approved revision. Validate print settings, fonts, rights, safe margins, QR readability and phone sharing.

**DEV-12 · Selection handoff — Support ceremony contact sheets, zoom, comparison, favourites, suggestions, couple picks and retouching notes.**  
Export approved immutable photo IDs, paths and available hashes. Resolve duplicate names, escape spreadsheet formulas and reject missing selections.

**DEV-13 · Album editor — Design cover, single pages and continuous spreads with rows, columns, drag and drop, crop, captions, reorder and duplication.**  
Approved selection drives layout. Review a version, change it, reject stale review and verify current proof and independent original.

**DEV-14 · Album delivery — Deliver a private book viewer with smooth page turns, fullscreen, touch, keyboard, reduced motion, passwords, download settings and optional client edits.**  
Test restricted guest, reviewer and editor, static fallback, revoked share and permitted PDF or portable export on a second device.

**DEV-15 · Studio plans — Support per-event, monthly and annual offers plus storage, original delivery, branding, seats, hosting and processing add-ons.**  
Compare renewal, credit, refund and expiry outcomes across invitation, album and guest gallery. No implied unlimited usage.

**DEV-16 · Source controls — Enable multiple cameras, secure gateway, USB, watched folder, SD card, manual and optional mobile upload independently.**  
Mix sources in a single event. Deny stale credentials and unsupported camera modes. Preserve working sources when one fails.

**DEV-17 · Cloud-only delivery — Upload by verified gateway to R2 and run approved inference and guest search without a studio computer.**  
Run the entire shoot with studio computers off. Use a second network, restart the processor and verify new searches and protected delivery.

**DEV-18 · Hybrid delivery — Generate embeddings locally, synchronize private approved assets and event index, then allow a new search after shutdown.**  
Test early and complete shutdown separately. Require cloud visibility and compatible query processing before reporting ready.

**DEV-19 · Processor switching — Support local, hybrid and full cloud modes, disabled AI and explicit fallback without mixing model versions.**  
Fence in-flight jobs, change direction twice, verify result integrity, consent and a single charge. No silent paid upgrade.

**DEV-20 · Durable ledger — Reconcile source manifests, gateway receipts, R2 versions, processing, vector visibility and release independently.**  
Recover after queue expiry, stale notifications and replay. Require evidence for all expected files or label total unknown.

**DEV-21 · Complete results — Retrieve permitted matches beyond a single vector result limit and handle late arrivals.**  
Compare a labeled set over 100 photos and frequent subjects against exhaustive ground truth. Never call a truncated result complete.

**DEV-22 · Guest portal — Offer browser QR access, permission guidance, individual and selected downloads, favourites, fresh results, support, removal and missing-photo requests.**  
Test Kannada and English candidates, WhatsApp browser, weak phone, camera refusal and manual request. No guest must install an app.

**DEV-23 · Release controls — Separate consent, match, authorization and studio release. Support culling, watermark, originals, embargo and takedown.**  
Hold disputed, restricted or ambiguous photos. Recheck thumbnails, alternate variants and links even while asynchronous deletion is pending.

**DEV-24 · Model evaluation — Benchmark approved models on documented consented ground truth and representative hardware.**  
Report denominators, precision, recall, false releases, latency, absent users, difficult conditions and model hashes. Reject unlicensed weights.

**DEV-25 · Event costing — Quote storage, gallery term, active processing, transfer, support and shared account charges before service activation.**  
Model concurrent bookings and a renewal boundary. Show currency, dated quotes, valid dates, overage plan and explicit spend approval.

**DEV-26 · Readiness and handover — Provide preflight, operator alerts, outage recovery, delivery report and event sign-off.**  
Run all applicable LP cases. Explain exceptions, final missing IDs, guest expiry, support owner, downgrade checks and unresolved incidents.

**DEV-27 · Repository integration — Compare pilot deltas and independent studio archive with pinned main. Isolate owner restrictions, integrate fixes and preserve test-only checkout.**  
Prove no owner bypass, loss of catalogue entries or production activation. Identify release hash and retain rollback artifacts.

**DEV-28 · Tool qualification — Maintain a software and model inventory for gateways, capture, inference, editors and media libraries.**  
Record version, checksums, licensing, data rights, support, fallback, benchmarks and decision for each shipped dependency.

**DEV-29 · Operational isolation — Separate environments, queues, credentials, backups, costs and limits. Protect invitation traffic from photography bursts.**  
Test restore with revocations, degraded mode, queue backlog, exhausted quotas and checkout protection. Exercise rollback.

**DEV-30 · Provider portability — Keep data, job, identity, media, search and payment interfaces portable to AWS.**  
Rehearse restore and rollback with synthetic data, parity of access decisions and hashes. Keep R2 independently replaceable.

