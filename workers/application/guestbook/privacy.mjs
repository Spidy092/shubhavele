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
