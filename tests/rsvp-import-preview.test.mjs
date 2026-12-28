import test from "node:test";
import assert from "node:assert/strict";
import { previewRsvpImport } from "../workers/application/rsvp-import-preview.mjs";

const mapping = Object.freeze({
  id: "Member",
  name: "Label",
  eventId: "Function",
  householdId: "Party",
});
const header = "Label,Member,Party,Function";
const preview = (body, existing = []) =>
  previewRsvpImport({
    mapping,
    csv: "\uFEFF" + header + "\r\n" + body,
    existing,
  });
const statuses = (...args) => preview(...args).map((r) => r.status);
const member = Object.freeze({
  householdId: "h",
  eventId: "dance",
  id: "g",
  name: 'Demo, "A"',
});

test("quoted commas, escaped quotes, BOM, reordered fields and exact repeat against snapshot", () => {
  const line = '"Demo, ""A""",g,h,dance';
  assert.deepEqual(statuses(line + "\r\n" + line + "\r\n"), [
    "new",
    "duplicate",
  ]);
  assert.deepEqual(statuses(line + "\n" + line, Object.freeze([member])), [
    "duplicate",
    "duplicate",
  ]);
});

test("invalid logical rows do not corrupt adjacent Unicode records or echo contents", () => {
  const rows = preview(
    'ಆಶಾ,a,h,dance\n"bad\nline",b,h,dance\nX,,h,dance\ninvalid,c,h\nआशा,d,h,dance',
  );
  assert.deepEqual(rows, [
    { row: 2, status: "new" },
    { row: 3, status: "invalid", field: "name" },
    { row: 4, status: "invalid", field: "id" },
    { row: 5, status: "invalid", field: "columns" },
    { row: 6, status: "new" },
  ]);
});

test("keys scoped by household and function, never by display text", () => {
  assert.deepEqual(
    statuses("Demo,g,h,dance\nDemo,g,j,dance\nDemo,g,h,dinner\nDemo,x,h,dance"),
    ["new", "new", "new", "new"],
  );
});

test("no first or last writer wins conflicts, including conflicts with prior synthetic state", () => {
  const data = "A,g,h,dance\nB,g,h,dance\nA,g,h,dance";
  assert.deepEqual(statuses(data), Array(3).fill("conflict"));
  assert.deepEqual(statuses("A,g,h,dance", [member]), ["conflict"]);
  assert.throws(() => preview(data, [member, member]), /invalid_snapshot/);
});

test("existing grant count and unique candidates enforce the 20-member boundary independently", () => {
  const lines = Array.from(
    { length: 20 },
    (_, i) => "Demo,x" + i + ",h,dance",
  ).join("\n");
  assert.deepEqual(statuses(lines), Array(20).fill("new"));
  assert.deepEqual(statuses(lines + "\nDemo,x,h,dinner", [member]), [
    ...Array(20).fill("grant_limit"),
    "new",
  ]);
});

test("ambiguous headers, extra sensitive columns, broken quotes and oversized files fail closed", () => {
  for (const csv of [
    "",
    "Label,Label,Party,Function\nA,g,h,dance",
    header + ",Phone\nDemo,g,h,dance,X",
    header + '\n"bad',
    header + '\n"bad"X,g,h,dance',
    "x".repeat(262145),
    header,
    header + "\n" + "A,g,h,dance\n".repeat(1001),
  ])
    assert.throws(() => previewRsvpImport({ mapping, csv }));
  assert.throws(
    () =>
      previewRsvpImport({
        mapping: { ...mapping, id: "Label" },
        csv: header + "\nA,g,h,dance",
      }),
    /invalid_mapping/,
  );
});

test("reject bad IDs, controls and overlong labels; diagnostic output contains no spreadsheet values", () => {
  const results = preview(
    "A,x/y,h,dance\nX\tY,g,h,dance\n" +
      "a".repeat(101) +
      ",g,h,dance\n=DEMO(),g,h,dance",
  );
  assert.deepEqual(
    results.map((r) => r.status),
    ["invalid", "invalid", "invalid", "new"],
  );
  assert.ok(!JSON.stringify(results).includes("DEMO"));
});
