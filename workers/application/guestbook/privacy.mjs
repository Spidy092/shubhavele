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
// Trusted maintenance only. Hold the readiness barrier throughout restore.
export async function reconcile(db, suppressed, now = Date.now()) {
  for (const id of suppressed)
    await db
      .prepare(
        "UPDATE gb_messages SET body=NULL,state='deleted',version=version+1,action=?,actor=NULL,updated=? WHERE id=? AND state!='deleted'",
      )
      .bind(crypto.randomUUID(), now, id)
      .run();
  await db.batch([
    db
      .prepare(
        "DELETE FROM gb_events WHERE message IN (SELECT id FROM gb_messages WHERE expires<=?)",
      )
      .bind(now),
    db.prepare("DELETE FROM gb_messages WHERE expires<=?").bind(now),
  ]);
}

// Read only from a trusted, current source outside the database being restored.
// Export no messages, actor IDs or guest request keys.
export async function suppressionPage(db, after, limit) {
  if (
    !Number.isSafeInteger(after) ||
    after < 0 ||
    !Number.isSafeInteger(limit) ||
    limit < 1
  )
    throw new RangeError();
  const { results } = await db
    .prepare(
      "SELECT seq,message FROM gb_events WHERE seq>? AND state IN ('removed','rejected','deleted') ORDER BY seq LIMIT ?",
    )
    .bind(after, limit)
    .all();
  return {
    ids: results.map((row) => row.message),
    after: results.at(-1)?.seq ?? after,
  };
}
