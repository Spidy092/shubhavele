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
