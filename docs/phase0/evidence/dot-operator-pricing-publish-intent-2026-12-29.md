# Local invitation pricing Publish permission — 29 Dec 2026

Owner directly selected separate Publish permission after review (controller #111 comment 8180920694). This candidate is **unmounted local rehearsal only**. It does not provision a real operator, change a production scope, mount an HTTP route, apply a product migration, change a public offer or activate checkout.

## Boundary

Existing private Save remains unchanged (`pricing.edit`, separately verified native proof). The local publication-selection command requires the existing trusted owner/session/epoch/verified factor proof, an unrevoked existing `pricing.read` scope, and a distinct disposable `pricing.publish` scope granted before that proof. Edit alone grants no publication permission. Edit is not required for the independent selection command. No separate second approver is assumed. Exact selected current private revision and the separate expected public version are explicit command inputs. The command takes only identifiers/version/operation, never caller prices or a permission flag.

The same private D1 statement rechecks authority and current immutable draft revision, accepts compatible recorded hosted invitation terms only, and creates an immutable private selection receipt. Identical operation replay is matched to the original selection and denied after authority revocation. Save never creates a receipt or touches public D1. The existing separate public journal still fences its own public version; the synthetic test explicitly passes recorded receipt terms to that journal, not arbitrary private data. A stale public version can record a private selection but its journal submission fails. No actual cross-D1 outbox, transactional delivery, inspection of production routes or revalidation-at-delivery contract exists here, and a local selection is not a delivered publication. A reviewed production orchestration/authority design is required before mounting.

## Tests to execute

`node --test tests/operator-pricing-publish-intent.workerd.test.mjs` uses disposable Workerd D1 databases and fictional identities. It verifies default deny, distinction from read/edit, trusted proof and fresh scope, invalid/old revision or caller price rejection, explicit exact receipt, same-operation conflict/replay, no public changes from Save, separate public journal CAS, independent read+Publish after Edit revocation, Publish revocation denying replay, immutable receipt and private history, and no private or checkout fields in public output. Existing #500 local journal handoff remains separate evidence. No real user, route, provider, price or permission changed.

**Native execution status at authoring:** pending independent verification. No formal requirement acceptance or deployment is claimed.
