import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import {
  trialWindow,
  attribution,
  licensed,
  continuity,
  eventEstimate,
  rehearsal,
} from "../commercial-review.mjs";
function setup(t) {
  const db = new DatabaseSync(":memory:");
  t.after(() => db.close());
  let clock = 10,
    review = true;
  const pilot = rehearsal(db, {
    authority: (s, action) =>
      ["issue-trial", "convert"].includes(action)
        ? s === "team" && s
        : s === "anonymous"
          ? null
          : s,
    now: () => clock,
    verifyPurchase: (s, r) => s === "A" && r === "verified",
    reviewTransfer: () => review,
  });
  db.exec(
    "INSERT INTO pilot_claims VALUES ('site','A',1,'https://example.invalid/fixture',100,'selection1')",
  );
  return { pilot, db, tick: (n) => (clock = n), allow: (v) => (review = v) };
}
test("DEV-08 operator trial is bounded, non-repeatable, and converts in place only once", (t) => {
  const { pilot, tick, db } = setup(t);
  const policy = {
    studio: "A",
    durationMs: 20,
    features: ["gallery"],
    storageBytes: 10,
    employees: 1,
    projects: 1,
  };
  assert.throws(() => pilot.issue("customer", policy));
  const trial = pilot.issue("team", policy);
  assert.throws(() => pilot.issue("team", policy));
  const args = {
    trial,
    usage: { projects: 1, employees: 1, storageBytes: 10 },
    feature: "gallery",
    now: 29,
  };
  assert.ok(trialWindow(args));
  assert.ok(!trialWindow({ ...args, now: 30 }));
  for (const key of Object.keys(args.usage))
    assert.ok(!trialWindow({ ...args, usage: { ...args.usage, [key]: 99 } }));
  assert.ok(!trialWindow({ ...args, feature: "publish" }));
  tick(30);
  assert.equal(pilot.inspectTrial("team", "A").state, "expired");
  assert.throws(() => pilot.convert("team", "A", "other"));
  pilot.convert("team", "A", "verified");
  assert.throws(() => pilot.convert("team", "A", "verified"));
  assert.equal(pilot.inspectTrial("team", "A").state, "converted");
  assert.equal(
    db.prepare("SELECT manifest FROM pilot_claims").get().manifest,
    "selection1",
  );
});
test("REQ-103 approved identity never overrides platform facts or appears on a personal site", () => {
  const request = {
    platform: "payee",
    studio: "A",
    offer: "one",
    site: { kind: "studio", studio: "A", offer: "one", showBrand: true },
    review: {
      approved: true,
      studio: "A",
      offer: "one",
      name: "Fictional Studio",
      contact: "studio@example.invalid",
      logoDigest: "b".repeat(64),
      colour: "#770022",
    },
  };
  assert.equal(attribution(request).brand.name, "Fictional Studio");
  for (const patch of [
    { site: { kind: "personal" } },
    { studio: "B" },
    { offer: "two" },
    { review: { ...request.review, colour: "url(bad)" } },
  ])
    assert.deepEqual(attribution({ ...request, ...patch }), {
      platform: "payee",
    });
});
test("REQ-112 finished delivery never implies export or redistribution", () => {
  const grant = {
    scope: "studio",
    studio: "A",
    client: "X",
    start: 1,
    end: 50,
    revoked: false,
    offerVersion: "v1",
    operations: ["finished-delivery"],
  };
  const args = {
    studio: "A",
    client: "X",
    operation: "finished-delivery",
    offer: { version: "v1", grant },
    assets: [
      {
        id: "art",
        version: "v3",
        grant: { ...grant, assetId: "art", assetVersion: "v3" },
      },
    ],
    now: 12,
  };
  assert.ok(licensed(args));
  for (const patch of [
    { now: 50 },
    { operation: "export" },
    { operation: "redistribute" },
    { client: "Y" },
    { assets: [] },
    { assets: [{ ...args.assets[0], id: "other" }] },
    { assets: [{ ...args.assets[0], version: "v4" }] },
    { assets: [{ id: "art", grant: { ...grant, scope: "personal" } }] },
  ])
    assert.ok(!licensed({ ...args, ...patch }));
});
test("REQ-108 two-party handoff fences the old epoch and keeps remaining paid term and URL", (t) => {
  const { pilot, db, tick, allow } = setup(t);
  const request = () => pilot.request("A", "site", "B", 40);
  assert.throws(() => pilot.request("anonymous", "site", "B", 40));
  let id = request();
  assert.throws(request);
  assert.throws(() => pilot.decide("same-name", id, "accepted"));
  assert.equal(pilot.decide("B", id, "rejected"), "rejected");
  id = request();
  assert.equal(pilot.decide("A", id, "withdrawn"), "withdrawn");
  id = request();
  tick(40);
  assert.equal(pilot.decide("B", id, "accepted"), "expired");
  id = pilot.request("A", "site", "B", 80);
  allow(false);
  assert.throws(() => pilot.decide("B", id, "accepted"));
  assert.ok(pilot.canRead("A", "site", 1));
  allow(true);
  db.exec("UPDATE pilot_claims SET paid_until=110");
  assert.throws(() => pilot.decide("B", id, "accepted"));
  db.exec("UPDATE pilot_claims SET paid_until=100,url='https://other.invalid'");
  assert.throws(() => pilot.decide("B", id, "accepted"));
  db.exec("UPDATE pilot_claims SET url='https://example.invalid/fixture'");
  db.exec("UPDATE pilot_claims SET manifest='selection2'");
  assert.throws(() => pilot.decide("B", id, "accepted"));
  pilot.decide("A", id, "withdrawn");
  id = pilot.request("A", "site", "B", 80);
  assert.equal(pilot.decide("B", id, "accepted"), "accepted");
  assert.throws(() => pilot.decide("B", id, "accepted"));
  assert.ok(!pilot.canRead("A", "site", 1));
  assert.ok(pilot.canRead("B", "site", 2));
  assert.ok(!pilot.canRead("B", "site", 1));
  assert.deepEqual(
    { ...db.prepare("SELECT url,paid_until FROM pilot_claims").get() },
    { url: "https://example.invalid/fixture", paid_until: 100 },
  );
});
test("REQ-119 only verified, current and explicitly retained rights survive ordinary closure", () => {
  const request = {
    cause: "closure",
    paidUntil: 30,
    now: 10,
    verifiedClaim: true,
    rights: ["correct", "export", "admin"],
  };
  for (const cause of [
    "closure",
    "subscription-expired",
    "lost-admin",
    "departure",
  ])
    assert.deepEqual(continuity({ ...request, cause }), ["correct", "export"]);
  for (const patch of [
    { cause: "dispute" },
    { cause: "abuse" },
    { now: 30 },
    { verifiedClaim: false },
  ])
    assert.deepEqual(continuity({ ...request, ...patch }), []);
});
test("DEV-25 synthetic rate window, concurrent slots, adjacent events, overage and renewal", () => {
  const event = {
    start: 1,
    end: 5,
    photos: 1000,
    originalBytes: 1000000,
    derivedBytes: 100000,
    downloadBytes: 2000000000,
    months: 2,
    writes: 1000,
    reads: 2000,
    processingMinutes: 20,
    inferences: 100,
    supportMinutes: 5,
    extraGBMonth: 3,
  };
  const rates = {
    currency: "USD",
    source: "Synthetic example only",
    overage: "hold for approval",
    validFrom: 5,
    validUntil: 10,
    micros: {
      originalGBMonth: 200,
      derivedGBMonth: 200,
      downloadGB: 0,
      writes: 2,
      reads: 1,
      processingMinutes: 3,
      inferences: 3,
      supportMinutes: 10,
      extraGBMonth: 200,
      gatewaySlots: 100,
    },
  };
  const quote = eventEstimate(
    [event, event, { ...event, start: 5, end: 8 }],
    rates,
    9,
  );
  assert.equal(quote.units.gatewaySlots, 2);
  assert.equal(quote.units.originalGBMonth, 6);
  assert.equal(quote.totalMicros, 16550);
  assert.equal(quote.spendAuthorized, false);
  assert.throws(() => eventEstimate([event], rates, 10));
  assert.throws(() => eventEstimate([event], { ...rates, micros: {} }, 8));
});

test("REQ-112 mixed finished-delivery inventory fails closed for any invalid exact asset grant", () => {
  const fixtureGrant = {
    scope: "studio",
    studio: "fictional-studio",
    client: "fictional-client",
    offerVersion: "fictional-offer-v1",
    start: 10,
    end: 30,
    revoked: false,
    operations: ["finished-delivery"],
  };
  const asset = (id, version) => ({
    id, version,
    grant: { ...fixtureGrant, operations: [...fixtureGrant.operations], assetId: id, assetVersion: version },
  });
  const first = asset("fictional-art-a", "v1");
  const second = asset("fictional-art-b", "v2");
  const input = {
    studio: fixtureGrant.studio,
    client: fixtureGrant.client,
    operation: "finished-delivery",
    offer: { version: fixtureGrant.offerVersion, grant: { ...fixtureGrant, operations: [...fixtureGrant.operations] } },
    assets: [first, second],
    now: 20,
  };
  const original = structuredClone(input);
  assert.equal(licensed(input), true, "two separately exact fictional assets");
  const grantPatch = patch => ({ ...second, grant: { ...second.grant, ...patch } });
  const invalid = [
    ["missing grant", { id: second.id, version: second.version }],
    ["unknown grant", { ...second, grant: null }],
    ["wrong offer version", grantPatch({ offerVersion: "fictional-offer-v2" })],
    ["wrong studio", grantPatch({ studio: "another-fictional-studio" })],
    ["wrong client", grantPatch({ client: "another-fictional-client" })],
    ["another asset grant", grantPatch({ assetId: first.id })],
    ["stale asset version", grantPatch({ assetVersion: "v1" })],
    ["changed asset version", { ...second, version: "v3" }],
    ["revoked grant", grantPatch({ revoked: true })],
    ["unknown revocation", grantPatch({ revoked: undefined })],
    ["expired grant", grantPatch({ end: input.now })],
    ["future grant", grantPatch({ start: input.now + 1 })],
    ["personal-only scope", grantPatch({ scope: "personal" })],
    ["unknown scope", grantPatch({ scope: undefined })],
    ["missing operations", grantPatch({ operations: undefined })],
    ["another operation only", grantPatch({ operations: ["export"] })],
    ["no operation allowed", grantPatch({ operations: [] })],
  ];
  for (const [label, bad] of invalid) {
    assert.equal(licensed({ ...input, assets: [first, bad] }), false, label + " after valid asset");
    assert.equal(licensed({ ...input, assets: [bad, first] }), false, label + " before valid asset");
  }
  assert.deepEqual(input, original, "pure assessment does not change the offered inventory");
});

test("REQ-112 exact offer grant is also required and finished delivery never implies a second operation", () => {
  const grant = {
    scope: "studio", studio: "fictional-studio", client: "fictional-client",
    offerVersion: "fictional-offer-v1", start: 10, end: 30, revoked: false,
    operations: ["finished-delivery"],
  };
  const asset = id => ({ id, version: "v1", grant: { ...grant, operations: [...grant.operations], assetId: id, assetVersion: "v1" } });
  const input = {
    studio: grant.studio, client: grant.client, now: 20,
    operation: "finished-delivery",
    offer: { version: grant.offerVersion, grant },
    assets: [asset("fictional-one"), asset("fictional-two")],
  };
  assert.equal(licensed(input), true);
  for (const bad of [
    { version: input.offer.version },
    { ...input.offer, grant: null },
    { ...input.offer, version: "fictional-offer-v2" },
    { ...input.offer, grant: { ...grant, scope: "personal" } },
    { ...input.offer, grant: { ...grant, revoked: true } },
    { ...input.offer, grant: { ...grant, end: input.now } },
    { ...input.offer, grant: { ...grant, operations: [] } },
  ]) assert.equal(licensed({ ...input, offer: bad }), false);
  assert.equal(licensed({ ...input, assets: [] }), false);
  assert.equal(licensed({ ...input, assets: [input.assets[0], , input.assets[1]] }), false);
  assert.equal(licensed({ ...input, assets: [input.assets[0], null] }), false);
  for (const operation of ["template-use", "reusable-asset", "original", "export", "redistribute", "unknown-operation"])
    assert.equal(licensed({ ...input, operation }), false, operation);
  // Adding a fictional operation in only the offer or one asset is still
  // insufficient. This tests the existing supplied-operation contract only.
  const both = g => ({ ...g, operations: [...g.operations, "export"] });
  const offerOnly = { ...input, operation: "export", offer: { version: input.offer.version, grant: both(grant) } };
  assert.equal(licensed(offerOnly), false);
  assert.equal(licensed({ ...offerOnly, assets: [{ ...input.assets[0], grant: both(input.assets[0].grant) }, input.assets[1]] }), false);
  assert.equal(licensed({ ...input, operation: "export", assets: input.assets.map(x => ({ ...x, grant: both(x.grant) })) }), false);
  // No export is performed: the local predicate returns a boolean only for
  // explicitly supplied complete fictional operation grants.
  assert.equal(licensed({ ...offerOnly, assets: input.assets.map(x => ({ ...x, grant: both(x.grant) })) }), true);
});
