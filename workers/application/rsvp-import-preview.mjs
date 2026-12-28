// Fictional, offline rehearsal only. No route, storage, credentials or grant creation.
// These parser ceilings bound local work. They are not product quotas.
const fields = ["householdId", "eventId", "id", "name"];
const key = /^[A-Za-z0-9_-]{1,100}$/;
const ceiling = 1000;
function check(condition, code) {
  if (!condition) throw new Error(code);
}

// Count logical records, including the header. A broken quote loses record
// boundaries, so reject the file rather than guessing where to resume.
function parse(csv) {
  check(typeof csv === "string" && csv.length <= 256 * 1024, "invalid_file");
  const data = csv.replace(/^\uFEFF/, "");
  const rows = [];
  let row = [],
    value = "",
    quoted = false,
    closed = false;
  for (let i = 0; i <= data.length; i++) {
    const c = data[i];
    if (quoted) {
      check(c !== undefined, "invalid_quotes");
      if (c !== '"') value += c;
      else if (data[i + 1] === '"') {
        value += '"';
        i++;
      } else {
        quoted = false;
        closed = true;
      }
    } else if (c === "," || c === "\n" || c === "\r" || c === undefined) {
      if (c === undefined && !row.length && !value && !closed) break;
      row.push(value);
      value = "";
      closed = false;
      if (c === ",") continue;
      if (c === "\r" && data[i + 1] === "\n") i++;
      rows.push(row);
      check(rows.length <= ceiling + 1, "too_many_records");
      row = [];
    } else {
      check(!closed, "invalid_quotes");
      if (c === '"') {
        check(!value, "invalid_quotes");
        quoted = true;
      } else value += c;
    }
  }
  return rows;
}

function exactShape(object) {
  return (
    object &&
    Object.keys(object).length === fields.length &&
    fields.every(
      (k) => Object.hasOwn(object, k) && typeof object[k] === "string",
    )
  );
}

// Match the existing RSVP grant member contract, including its per-grant limit.
function invalidField(record) {
  for (const k of fields.slice(0, 3)) if (!key.test(record[k])) return k;
  const { name } = record;
  if (
    name.length > 100 ||
    name !== name.trim() ||
    !/[^\p{C}\p{Z}]/u.test(name) ||
    /[\x00-\x1f\x7f\p{Cs}]/u.test(name)
  )
    return "name";
}

const group = (r) => r.householdId + ":" + r.eventId;
const identity = (r) => group(r) + ":" + r.id;

/**
 * Supply one fictional invitation revision per call. mapping maps each field
 * to its exact header. existing is a same-scope synthetic member snapshot.
 * Return only row numbers and diagnostics, never guest values or a write plan.
 */
export function previewRsvpImport({ csv, mapping, existing = [] }) {
  const [header, ...rows] = parse(csv);
  check(
    exactShape(mapping) &&
      header?.length === fields.length &&
      new Set(header).size === fields.length &&
      new Set(Object.values(mapping)).size === fields.length &&
      fields.every((k) => mapping[k].trim() && header.includes(mapping[k])),
    "invalid_mapping",
  );
  check(rows.length, "empty_file");
  const columns = fields.map((k) => header.indexOf(mapping[k]));
  const prior = new Map(),
    sizes = new Map(),
    candidates = new Map();
  function count(r) {
    const id = group(r);
    sizes.set(id, (sizes.get(id) || 0) + 1);
  }
  check(
    Array.isArray(existing) && existing.length <= ceiling,
    "invalid_snapshot",
  );
  for (const r of existing) {
    check(
      exactShape(r) && !invalidField(r) && !prior.has(identity(r)),
      "invalid_snapshot",
    );
    prior.set(identity(r), r.name);
    count(r);
    check(sizes.get(group(r)) <= 20, "invalid_snapshot");
  }
  const results = rows.map((cells, index) => {
    const row = index + 2;
    if (cells.length !== fields.length)
      return { row, status: "invalid", field: "columns" };
    const r = Object.fromEntries(fields.map((k, i) => [k, cells[columns[i]]]));
    const field = invalidField(r);
    if (field) return { row, status: "invalid", field };
    const id = identity(r);
    if (!candidates.has(id))
      candidates.set(id, { record: r, rows: [], conflict: false });
    const entry = candidates.get(id);
    if (
      entry.record.name !== r.name ||
      (prior.has(id) && prior.get(id) !== r.name)
    )
      entry.conflict = true;
    const result = { row, status: "duplicate" };
    entry.rows.push(result);
    return result;
  });
  // Never choose a winner for conflicting identities or an oversized group.
  for (const [id, entry] of candidates) {
    if (!entry.conflict && !prior.has(id)) count(entry.record);
  }
  for (const [id, entry] of candidates) {
    if (entry.conflict) for (const row of entry.rows) row.status = "conflict";
    else if (!prior.has(id)) {
      if (sizes.get(group(entry.record)) > 20)
        for (const row of entry.rows) row.status = "grant_limit";
      else entry.rows[0].status = "new";
    }
  }
  return results;
}
