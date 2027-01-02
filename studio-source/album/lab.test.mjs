import test from "node:test";
import assert from "node:assert/strict";
import { readSpec, estimate } from "./lab.mjs";
const fields = {
  width: 254,
  height: 254,
  bleed: 0,
  gutter: 10,
  margin: 6,
  ppi: 300,
  colour: "Synthetic",
  output: "Test",
};
const frame = {
  width: 0.5,
  height: 0.5,
  pixelsX: 3000,
  pixelsY: 2000,
  rotation: 0,
  zoom: 100,
};
test("lab planning requires explicit dimensions and a usable area", () => {
  for (const invalid of [
    { width: "" },
    { output: "" },
    { margin: 130 },
    { gutter: 250 },
    { bleed: -1 },
    { ppi: 0 },
    { height: Infinity },
  ])
    assert.throws(() => readSpec({ ...fields, ...invalid }));
});
test("rotation, bleed and zoom change estimated resolution", () => {
  const spec = readSpec(fields);
  assert.equal(estimate(spec, frame), 300);
  assert.equal(estimate(spec, { ...frame, rotation: 90 }), 200);
  assert.equal(estimate(spec, { ...frame, zoom: 150 }), 200);
  assert.ok(estimate({ ...spec, bleed: 5 }, frame) < 300);
  assert.throws(() => estimate(spec, { ...frame, pixelsX: 0 }));
});
test("extreme positive lab dimensions never yield an infinite resolution estimate", () => {
  const spec = readSpec({ ...fields, width: "1e-307", height: "1e-307", gutter: 0, margin: 0 });
  assert.throws(
    () => estimate(spec, frame),
    /Estimated resolution unavailable for these dimensions/,
  );
});
