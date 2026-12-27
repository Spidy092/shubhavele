import { configured } from "./privacy.mjs";
const reply = (status, data = {}) =>
  Response.json(data, {
    status,
    headers: {
      "cache-control": "private, no-store",
      "x-content-type-options": "nosniff",
    },
  });
const uuid = (x) =>
  typeof x === "string" &&
  /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/.test(x);
const positive = (x) => Number.isSafeInteger(x) && x > 0;
const scope = "site=? AND owner=? AND generation=? AND revision=? AND policy=?";
const live = `SELECT i.id site,i.owner_id owner,l.generation,l.revision_id revision FROM invitations i JOIN publication_live l ON i.id=l.invitation_id AND i.public_id=l.public_id WHERE l.kind='live' AND (l.expires_at IS NULL OR l.expires_at>?)`;
async function payload(r, max) {
  if (!/^application\/json(?:;|$)/i.test(r.headers.get("content-type") || ""))
    return;
  const reader = r.body?.getReader();
  if (!reader) return;
  let size = 0,
    s = "";
  const decoder = new TextDecoder("utf8", { fatal: true });
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if ((size += value.length) > max) {
        await reader.cancel();
        return;
      }
      s += decoder.decode(value, { stream: true });
    }
    return JSON.parse(s + decoder.decode());
  } catch {
    return;
  }
}
// Route parameters and authority adapters come exclusively from the host.
export async function guestbook(r, db, { view, id }, p) {
  try {
    if (
      !configured(p) ||
      !id ||
      !["guest", "owner"].includes(view) ||
      (await p.ready()) !== true
    )
      return reply(503);
    const owner = view === "owner",
      url = new URL(r.url),
      post = r.method === "POST";
    if (!post && r.method !== "GET") return reply(405);
    if (
      url.origin !== p.origin ||
      (post && r.headers.get("origin") !== p.origin)
    )
      return reply(403);
    const q = (sql, ...args) => db.prepare(sql).bind(...args);
    const lookup = () =>
      q(
        live + (owner ? " AND i.id=?" : " AND l.public_id=?"),
        Date.now(),
        id,
      ).first();
    const ctx = await lookup();
    if (!ctx) return reply(404);
    async function authorized() {
      if (!owner) return (await p.delivery(r, ctx)) === true;
      const user = await p.identity(r);
      return (
        user?.emailVerified === true &&
        user.id === ctx.owner &&
        r.headers.get("x-invitation-context") === encodeURIComponent(user.id) &&
        (await p.direct(ctx)) === true
      );
    }
    if (!(await authorized())) return reply(owner ? 403 : 404);
    const args = [ctx.site, ctx.owner, ctx.generation, ctx.revision, p.ref];
    const book = await q(
      "SELECT version,enabled FROM gb_books WHERE " + scope,
      ...args,
    ).first();
    const version = book?.version || 0,
      enabled = !!book?.enabled;
    if (!owner && !enabled) return reply(404);
    const guard = `EXISTS(SELECT 1 FROM (${live}) WHERE site=? AND owner=? AND generation=? AND revision=?)`;
    const valid = `${guard} AND EXISTS(SELECT 1 FROM gb_books WHERE ${scope} AND version=?)`;
    const check = () => [Date.now(), ...args.slice(0, 4), ...args, version];
    // Public freshness marker, never authority. Keep internal IDs out of the DTO.
    const noticeRef = async () => {
      const bytes = new TextEncoder().encode(JSON.stringify([
        "guestbook-notice-v1", id, ctx.generation, ctx.revision, p.ref, p.consent, version,
      ]));
      const digest = await crypto.subtle.digest("SHA-256", bytes);
      return Array.from(new Uint8Array(digest), n => n.toString(16).padStart(2, "0")).join("");
    };
    const conflict = () => reply(409);
    if (!post) {
      const state = owner
        ? url.searchParams.get("state") || "pending"
        : "approved";
      const cursor = url.searchParams.get("after");
      let after = 0;
      if (cursor && cursor !== "0") {
        if (!/^[a-f0-9]{32}$/.test(cursor)) return reply(400);
        after = await q(
          "SELECT seq FROM gb_messages WHERE " + scope + " AND cursor=?",
          ...args,
          cursor,
        ).first("seq");
        if (!after) return conflict();
      }
      if (
        !["approved", "pending", "history"].includes(state) ||
        !(after === 0 || positive(after))
      )
        return reply(400);
      const where = scope + " AND expires>?";
      const filter =
        state === "history"
          ? "state IN ('removed','deleted','rejected')"
          : "state='" + state + "'";
      const now = Date.now();
      const [rows, counts] = await db.batch([
        q(
          `SELECT cursor,${owner ? "id,state,version,updated," : ""}body FROM gb_messages WHERE ${where} AND ${filter} AND seq>? ORDER BY seq LIMIT ?`,
          ...args,
          now,
          after,
          p.page + 1,
        ),
        q(
          `SELECT state,count(*) n FROM gb_messages WHERE ${where} AND state IN ('approved','pending') GROUP BY state`,
          ...args,
          now,
        ),
      ]);
      if (
        !(await authorized()) ||
        (await p.ready()) !== true ||
        (book && !(await q("SELECT 1 WHERE " + valid, ...check()).first()))
      )
        return reply(404);
      const items = rows.results.slice(0, p.page);
      return reply(200, {
        ...(owner ? { generation: ctx.generation } : { noticeRef: await noticeRef() }),
        version,
        max: p.max,
        consent: p.consent,
        ...(owner
          ? {
              policy: p.ref,
              enabled,
              counts: Object.fromEntries(
                counts.results.map((x) => [x.state, x.n]),
              ),
            }
          : {}),
        items: items.map(({ cursor, ...item }) => item),
        next: rows.results.length > p.page ? items.at(-1).cursor : null,
      });
    }
    const b = await payload(r, p.bytes);
    if (!b || !uuid(b.key) || !Number.isSafeInteger(b.version))
      return reply(400);
    const only = (keys) =>
      Object.keys(b).every((k) => ["version", "key", ...keys].includes(k));
    if (b.version !== version) return conflict();
    if (!(await authorized()) || (await p.ready()) !== true) return reply(403);
    const now = Date.now();
    if (!owner) {
      const body = typeof b.body === "string" && b.body;
      if (
        !only(["body", "consent", "noticeRef"]) ||
        b.consent !== true ||
        !body ||
        !body.replace(/[\p{C}\p{Z}]/gu, "") ||
        /[\p{Cs}\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/u.test(body) ||
        [...body].length > p.max
      )
        return reply(400);
      if (b.noticeRef !== await noticeRef()) return conflict();
      if ((await p.admit(r, ctx, b.key)) !== true) return reply(429);
      if (!(await authorized()) || (await p.ready()) !== true)
        return reply(404);
      const saved = await q(
        `INSERT INTO gb_messages(site,owner,generation,revision,policy,id,request,body,created,expires,updated,action) SELECT ?,?,?,?,?,?,?,?,?,?,?,? WHERE ${valid} ON CONFLICT(site,request) DO NOTHING`,
        ...args,
        crypto.randomUUID(),
        b.key,
        body,
        now,
        now + p.ttl,
        now,
        crypto.randomUUID(),
        ...check(),
      ).run();
      if (
        !saved.meta.changes &&
        !(await q(
          `SELECT 1 FROM gb_messages WHERE ${scope} AND request=? AND body=? AND expires>?`,
          ...args,
          b.key,
          body,
          now,
        ).first())
      )
        return conflict();
      return reply(202, { received: true });
    }
    if (
      b.generation === ctx.generation &&
      only(["enabled", "generation"]) &&
      typeof b.enabled === "boolean"
    ) {
      const result = await q(
        `INSERT INTO gb_books(site,owner,generation,revision,policy,enabled,version,created,updated) SELECT ?,?,?,?,?,?,1,?,? WHERE ${guard} ON CONFLICT(site) DO UPDATE SET owner=excluded.owner,generation=excluded.generation,revision=excluded.revision,policy=excluded.policy,enabled=excluded.enabled,version=gb_books.version+1,updated=excluded.updated WHERE CASE WHEN ${scope} THEN version ELSE 0 END=?`,
        ...args,
        +b.enabled,
        now,
        now,
        now,
        ...args.slice(0, 4),
        ...args,
        version,
      ).run();
      return result.meta.changes ? reply(200) : conflict();
    }
    const from = new Map([
      ["approved", ["pending"]],
      ["rejected", ["pending"]],
      ["removed", ["approved"]],
      ["deleted", ["pending", "approved", "removed", "rejected"]],
    ]).get(b.state);
    if (
      !from ||
      !only(["id", "state", "expected"]) ||
      !uuid(b.id) ||
      !positive(b.expected)
    )
      return reply(400);
    const result = await q(
      `UPDATE gb_messages SET state=?,body=CASE WHEN ?='approved' THEN body END,actor=?,action=?,updated=?,version=version+1 WHERE ${scope} AND id=? AND version=? AND expires>? AND state IN (${from.map(() => "?")}) AND ${valid} AND NOT EXISTS(SELECT 1 FROM gb_events WHERE site=? AND message=? AND action=?)`,
      b.state,
      b.state,
      ctx.owner,
      b.key,
      now,
      ...args,
      b.id,
      b.expected,
      now,
      ...from,
      ...check(),
      ctx.site,
      b.id,
      b.key,
    ).run();
    if (
      result.meta.changes ||
      (await q(
        `SELECT 1 FROM gb_messages WHERE ${scope} AND id=? AND action=? AND state=? AND version=?`,
        ...args,
        b.id,
        b.key,
        b.state,
        b.expected + 1,
      ).first())
    )
      return reply(200);
    return conflict();
  } catch {
    return reply(503);
  }
}
