# REQ-010: reversible template upgrade rehearsal (private, not released)

**Revision checked:** `2b0a15ae` on Spidy092/shubhavele. Pinned source blobs: `workers/application/template-version.mjs` eda8ef4a8a2d88fbee36797d7cde96028e01e26e; `template-comparison.mjs` 7b355241690353de0c0faba4907a4b00e1980ba8; `pinned-revision.mjs` 5fe96ee9a050d66f03ffa197036cacbf45fbda90; shared invitation normalizer 7b24457736d16d0c061dca7f83e11649f1c5fe3b; REQ-010 ticket 3616d5e3064c73ac7bf1bb4c0c2abb2d1e7d2b7a. The real registry accepts only v1. The prior Naadu→Classic Ivory preview does not migrate a stored project. This patch does not create a registered v2 or change common schemas, version selection, published bytes, media or payment code.

**Executable slice:** `tools/rehearsal/template-migration-desk.mjs`, Node 24 / built-in SQLite. Import a known **synthetic** pinned Naadu source into an isolated memory or newly created mode-0600 database. Plan a deliberate upgrade to an expressly non-renderable fixture whose display/event fields are grouped and whose gallery blocks are unsupported. Missing fields stay missing; explicit null/blank values stay explicit. A kept hidden block remains hidden, and positional v1 IDs are preserved even if a gallery before it is omitted. Photo references inside a supported invitation field remain ordinary references: no originals, selfies, proof credentials, photo-index data, Studio credentials or cross-product search are imported. Unknown fields or versions fail closed before persistence.

~~~js
import {openPrivateMigrationDesk} from './tools/rehearsal/template-migration-desk.mjs';
const desk = openPrivateMigrationDesk(); // private in-memory database
try {
  desk.seed('demo', {templateId:'naadu', _versions:{schema:1,template:1,renderer:1},
    sections:[{id:'g',type:'gallery',enabled:false,images:[]}]});
  const plan = desk.plan('demo'); // read-only; no customer text/filenames in report
  // Inspect plan.before, plan.after and plan.losses (count, type, position,
  // visibility, retention). This is a structural preview, not art/animation parity.
  const receipt = desk.apply({draftId:'demo',expectedRevision:plan.revision,
    planRef:plan.planRef,opId:'synthetic-upgrade'});
  desk.rollback({draftId:'demo',expectedRevision:receipt.recordedRevision,
    appliedOp:'synthetic-upgrade',opId:'synthetic-undo'});
} finally { desk.close(); }
~~~

The digest references a specific project, revision, entire original JSON, destination data and exact loss report; callers must deliberately submit that plan. This is local consistency checking, **not** consent or authorization proof. Applying records the original and a receipt atomically; undo checks both copies and the current active revision, restoring the exact prior JSON with a new monotonic revision. Replay returns the original operation’s revision separately from the present revision; an old replay never reinstates a previous transformation. An edited target, wrong source, changed plan, different project, unknown field, or corrupt escrow cannot silently replace content. The recovery journal retains hidden/private content: use fictional data only; no retention policy is inferred. A source file is never overwritten; the tool refuses overwriting existing files and rejects reopening a normal database.

**Checks executed:** `node --test tests/private-template-migration.test.mjs` → 7 passed, 0 failed/skipped. Covered the report before mutation, hidden/unsupported galleries/media, omitted/null/whitespace, unchanged old-renderer HTML after restoration, partial optional source shapes, unsupported target rejection by the actual pinned reader, reopen/undo, idempotent/reused/cross-project op IDs, newer edits, corrupted backup, deliberately failed journal and undo insertions (whole transaction rolls back), and two simultaneous worker threads on independent SQLite connections (one commit; one stale). The isolated photo-index side fixture was tested both absent and present/unchanged; this is not a hosted Studio integration test.

[SQLite transactions](https://www.sqlite.org/lang_transaction.html) and [Node’s built-in SQLite](https://nodejs.org/api/sqlite.html) were checked on 2026-12-23. The rehearsal uses an immediate SQLite transaction and rechecks the expected revision inside it. This is not proof of D1's deployed multi-operation behaviour; do not transplant it as a remote transaction.

**Open gates:** real authority and reviewed v2 schema/template/renderer, effects/media/rights mapping, an independently reviewed visual before/after, signed-in ownership/resource checks, D1 transaction/backup/recovery rehearsal and UI confirmation, any entitlement difference, approval/retention and explicit republish. No production job, alias, purchase, asset, active release or renderer changed. REQ-010 and AT-A07 are **not complete** on the strength of this fixture.
