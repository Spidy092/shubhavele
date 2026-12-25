export function configured(p) {
  return (
    p?.mode === "local-rehearsal" &&
    ["ref", "consent", "origin"].every(
      (k) => typeof p[k] === "string" && p[k].trim(),
    ) &&
    ["page", "max", "bytes", "ttl"].every(
      (k) => Number.isSafeInteger(p[k]) && p[k] > 0,
    ) &&
    Number.isSafeInteger(Date.now() + p.ttl) &&
    ["identity", "direct", "delivery", "ready", "admit"].every(
      (k) => typeof p[k] === "function",
    )
  );
}

const pageSize = 1000;
function encode(ids) {
  if (
    !Array.isArray(ids) ||
    ids.length > pageSize ||
    Array.from(ids).some((id) => typeof id !== "string" || !id.trim())
  )
    throw new RangeError("Invalid suppression page");
  return JSON.stringify([...new Set(ids)]);
}

// The controller owns the independent binding and its retention horizon.
// Never advance the source cursor until this write and readback succeed.
export async function checkpoint(archive, ids, now = Date.now()) {
  const payload = encode(ids);
  if (!archive || !Number.isSafeInteger(now) || now < 0)
    throw new Error("Independent checkpoint required");
  const [, proof] = await archive.batch([
    archive
      .prepare(
        `INSERT OR IGNORE INTO gb_suppressions(message,recorded_at)
      SELECT value,? FROM json_each(?)`,
      )
      .bind(now, payload),
    archive
      .prepare(
        `SELECT value FROM json_each(?) EXCEPT SELECT message FROM gb_suppressions`,
      )
      .bind(payload),
  ]);
  if (proof.results.length) throw new Error("Incomplete checkpoint");
}

// Quiesce writers and hold readiness closed throughout recovery.
// One bounded expiry page per call. Repeat until remaining is false.
export async function reconcile(db, suppressed, now = Date.now(), archive) {
  const payload = encode(suppressed);
  if (!Number.isSafeInteger(now) || now < 0) throw new RangeError();
  const expired = await db
    .prepare(
      "SELECT id FROM gb_messages WHERE expires<=? ORDER BY expires,seq LIMIT ?",
    )
    .bind(now, pageSize)
    .all();
  const ids = expired.results.map((row) => row.id);
  if (ids.length) {
    if (archive === db) throw new Error("Independent checkpoint required");
    await checkpoint(archive, ids, now);
  }
  const expiry = encode(ids);
  const q = (sql, ...args) => db.prepare(sql).bind(...args);
  const [, events, messages, proof] = await db.batch([
    q(
      `UPDATE gb_messages SET body=NULL,state='deleted',version=version+1,
      action=lower(hex(randomblob(16))),actor=NULL,updated=?
      WHERE id IN (SELECT value FROM json_each(?)) AND state!='deleted'`,
      now,
      payload,
    ),
    q(
      `DELETE FROM gb_events WHERE message IN
       (SELECT id FROM gb_messages WHERE expires<=? AND id IN (SELECT value FROM json_each(?)))`,
      now,
      expiry,
    ),
    q(
      "DELETE FROM gb_messages WHERE expires<=? AND id IN (SELECT value FROM json_each(?))",
      now,
      expiry,
    ),
    q(
      `SELECT EXISTS(SELECT 1 FROM gb_messages WHERE id IN (SELECT value FROM json_each(?))
       AND (body IS NOT NULL OR state!='deleted')) OR EXISTS(
       SELECT 1 FROM gb_events WHERE message IN (SELECT value FROM json_each(?))) AS invalid,
       EXISTS(SELECT 1 FROM gb_messages WHERE expires<=?) AS remaining`,
      payload,
      expiry,
      now,
    ),
  ]);
  const { invalid, remaining } = proof.results[0];
  if (invalid || messages.meta.changes !== ids.length)
    throw new Error("Unverified reconciliation");
  return {
    expired: ids.length,
    eventsRemoved: events.meta.changes,
    remaining: !!remaining,
  };
}

async function page(db, after, limit, source) {
  if (
    !Number.isSafeInteger(after) ||
    after < 0 ||
    !Number.isSafeInteger(limit) ||
    limit < 1 ||
    limit > pageSize
  )
    throw new RangeError();
  const { results } = await db
    .prepare(`SELECT seq,message FROM ${source} AND seq>? ORDER BY seq LIMIT ?`)
    .bind(after, limit)
    .all();
  return {
    ids: [...new Set(results.map((row) => row.message))],
    after: results.at(-1)?.seq ?? after,
  };
}

export function suppressionPage(db, after, limit) {
  return page(
    db,
    after,
    limit,
    "gb_events WHERE state IN ('removed','rejected','deleted')",
  );
}

export function checkpointPage(archive, after, limit) {
  return page(archive, after, limit, "gb_suppressions WHERE 1");
}
