import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { Miniflare, convertV4MiniflareOptions } from "miniflare";
import {
  configureAliasNamespace,
  changeAlias,
} from "../../workers/application/hosting-alias-ledger.mjs";
import { readHostingAliasDeliveryCandidate as lookup } from "../../workers/application/hosting-alias-delivery-candidate.mjs";
import { rehearse } from "../agent3-wave5-rehearsal.mjs";

const site = "fictional-stable-site-1",
  namespace = "fictional-public",
  version = "demo-policy";
const labels = ["first", "second", "third", "current"];
async function ledger(t) {
  const runtime = new Miniflare(
    convertV4MiniflareOptions({
      workers: [
        {
          name: "local",
          modules: true,
          compatibilityDate: "2026-12-10",
          script:
            "export default {fetch(){return new Response(null,{status:404})}}",
          d1Databases: ["DB"],
        },
      ],
    }),
  );
  t.after(() => runtime.dispose());
  const db = await runtime.getD1Database("DB", "local");
  const sql = await readFile(
    new URL("../../tools/rehearsal/hosting-alias.sql", import.meta.url),
    "utf8",
  );
  await db.batch(
    sql
      .replace(/^\s*--.*$/gm, "")
      .split(";")
      .filter((x) => x.trim())
      .map((x) => db.prepare(x)),
  );
  assert.equal(
    (
      await configureAliasNamespace(db, {
        namespace,
        version,
        syntax: "lowercase-ascii-label",
        retirement: "hold-no-reuse",
        rename: "redirect-to-current",
        minLength: 1,
        maxLength: 63,
        reserved: ["reserved"],
      })
    ).status,
    "configured",
  );
  for (const [i, slug] of labels.entries())
    assert.equal(
      (
        await changeAlias(db, {
          site,
          namespace,
          version,
          slug,
          request: "demo-" + i,
          expectedRevision: i,
          verb: i ? "rename" : "claim",
        })
      ).status,
      "recorded",
    );
  return db;
}
const unavailable = { status: "unavailable" };
function observe(db, slug, second) {
  let calls = 0;
  return lookup(db, {
    namespace,
    policyVersion: version,
    slug,
    readCurrentAccess: async ({ requestReceivedAt }) => {
      const current = {
        site,
        kind: "live",
        publicationGeneration: 4,
        accessRevision: 7,
        allowed: true,
        mode: "public",
        observedAt: requestReceivedAt,
        expiresAt: null,
      };
      return ++calls === 2 ? second(current) : current;
    },
  });
}
test("all historical labels follow one canonical site and deny second-read authority changes", async (t) => {
  const db = await ledger(t);
  for (const slug of labels) {
    const candidate = await observe(db, slug, (x) => x);
    assert.deepEqual(candidate, {
      status: "candidate",
      site,
      canonicalSlug: "current",
      aliasRevision: 4,
      publicationGeneration: 4,
      accessRevision: 7,
      expiresAt: null,
    });
    for (const patch of [
      { site: "fictional-stable-site-2" },
      { accessRevision: 8 },
      { publicationGeneration: 5 },
      { mode: "password" },
      { kind: "tombstone" },
      { allowed: false },
      { expiresAt: 1 },
    ]) {
      assert.deepEqual(
        await observe(db, slug, (x) => ({ ...x, ...patch })),
        unavailable,
      );
    }
  }
});
test("retirement during final access observation suppresses entire chain and prevents transfer by name", async (t) => {
  const db = await ledger(t);
  let retired;
  assert.deepEqual(
    await observe(db, labels[0], async (x) => {
      retired = await changeAlias(db, {
        namespace,
        version,
        site,
        request: "demo-retire",
        expectedRevision: 4,
        verb: "retire",
      });
      return x;
    }),
    unavailable,
  );
  assert.equal(retired.status, "recorded");
  for (const slug of labels) {
    const result = await changeAlias(db, {
      namespace,
      version,
      site: "fictional-stable-site-2",
      request: "claim-" + slug,
      expectedRevision: 0,
      verb: "claim",
      slug,
    });
    assert.notEqual(result.status, "recorded");
    assert.deepEqual(await observe(db, slug, (x) => x), unavailable);
  }
});
// A public site candidate grants no right to restore a private response.
test("public alias remains distinct from a restored household response after custody or consent changes", async (t) => {
  const db = await ledger(t);
  const record = {
    tenantId: "demo",
    recordId: "demo-response",
    service: "rsvp",
    subjectId: "demo-person",
    actorId: "demo-person",
    triggerAtMs: 0,
    purpose: "attendance",
    policyVersion: "v1",
    roleVersion: "v1",
    generation: 4,
    revisionId: "demo-revision",
  };
  const policy = { ...record, version: "v1", retentionDays: 2 };
  const current = {
    ...record,
    complete: true,
    live: true,
    revoked: false,
    hold: false,
    consent: "granted",
    directAuthority: true,
    tombstones: [],
  };
  assert.equal(rehearse(record, current, policy, 1).visible, true);
  for (const slug of labels) {
    assert.equal((await observe(db, slug, (x) => x)).status, "candidate");
    for (const patch of [
      { complete: false },
      { roleVersion: "v2" },
      { actorId: "demo-other" },
      { tombstones: [record] },
      { withdrawnAtMs: 1 },
      { generation: 5 },
      { revisionId: "new" },
      { directAuthority: false },
    ]) {
      const decision = rehearse(record, { ...current, ...patch }, policy, 1);
      assert.equal(decision.visible, false);
      assert.equal(decision.dryRunOnly, true);
      assert.equal(decision.preserveReceipt, true);
    }
  }
});
