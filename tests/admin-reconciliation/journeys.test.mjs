import test from "node:test";
import assert from "node:assert/strict";
import {
  summarizeRehearsals,
  measureDemos,
} from "../../tools/admin-reconciliation/journeys.mjs";
const sample = (lane, outcome = "completed", elapsedMs = 10) => ({
  lane,
  outcome,
  elapsedMs,
});
test("recovered tasks count once, with separate role denominators and no assumed success for missing journeys", () => {
  const totals = summarizeRehearsals([
    sample("direct"),
    sample("studio", "failed"),
    sample("direct", "abandoned"),
    sample("client-review", "recovered"),
  ]);
  assert.equal(totals.direct.attempts, 2);
  assert.equal(totals.direct.successful, 1);
  assert.equal(totals.studio.successful, 0);
  assert.equal(totals["client-review"].successful, 1);
  assert.equal(totals["client-review"].attempts, 1);
  assert.equal(totals["custom-inquiry"].p95Ms, null);
});
test("nearest rank includes failures, leaving caller samples unchanged", () => {
  const rows = Array.from({ length: 20 }, (_, i) =>
    sample("studio", i < 2 ? "failed" : "completed", 20 - i),
  );
  const { studio } = summarizeRehearsals(rows);
  assert.equal(studio.p50Ms, 10);
  assert.equal(studio.p95Ms, 19);
  assert.equal(rows[0].elapsedMs, 20);
});
test("identifying fields and invalid samples are rejected without echo", () => {
  for (const entry of [
    { ...sample("studio"), email: "demo@example.invalid" },
    sample("unknown"),
    sample("direct", "unknown"),
    sample("studio", "failed", Infinity),
    sample("studio", "failed", -1),
    {
      ...sample("studio"),
      get lane() {
        throw Error("accessor invoked");
      },
    },
  ])
    assert.throws(
      () => summarizeRehearsals([entry]),
      /^Error: unexpected sample$/,
    );
});
test("invalid measurement rounds rejected before opening browser", async () => {
  await assert.rejects(measureDemos({ runs: 0 }), /positive run count/);
});
