// Injection-only synthetic Workerd rehearsal. Separate storage for studio-generated PDFs.
const hash = async (bytes) =>
  Array.from(
    new Uint8Array(await crypto.subtle.digest("SHA-256", bytes)),
    (n) => n.toString(16).padStart(2, "0"),
  ).join("");
const fields =
  "id,version,edition,digest,until,created,decision,feedback,decided,delivered";
const source = `FROM photo_couple_final f JOIN photo_studios s ON s.id=f.studio_id
 JOIN photo_studio_memberships m ON m.studio_id=s.id AND m.subject=s.owner_subject
 WHERE f.gallery_id=? AND f.version=? AND m.subject=? AND m.active=1
 AND f.version=(SELECT max(version) FROM photo_gallery_revisions WHERE gallery_id=f.gallery_id)`;
async function api({
  request,
  db,
  actor,
  env,
  parts,
  url,
  all,
  first,
  run,
  json,
  reject,
  jsonBody,
  notFound,
  subject,
  version,
}) {
  if (request.headers.get("x-studio-context") !== encodeURIComponent(actor))
    reject(403, "Refresh account");
  if (!env.ALBUM_FILES) reject(503, "Storage unavailable");
  const [, , id, action] = parts,
    method = request.method;
  if (parts.length === 2 && method === "GET")
    return json(
      await all(
        db,
        `SELECT ${fields} FROM photo_album_current WHERE recipient=? ORDER BY created DESC`,
        actor,
      ),
    );
  if (parts.length === 3 && method === "GET") {
    if (
      !(await first(
        db,
        `SELECT 1 ${source}`,
        id,
        version(Number(url.searchParams.get("version"))),
        actor,
      ))
    )
      notFound();
    return json(
      await all(
        db,
        `SELECT ${fields},recipient,closed,EXISTS(SELECT 1 FROM photo_album_current c WHERE c.id=h.id) AS current
     FROM photo_album_history h WHERE h.gallery_id=? AND h.owner=? ORDER BY edition DESC`,
        id,
        actor,
      ),
    );
  }
  if (parts.length === 3 && method === "PUT") {
    let recipient;
    try {
      recipient = subject(
        decodeURIComponent(request.headers.get("x-recipient") || ""),
      );
    } catch {
      reject(400, "Check the recipient account");
    }
    const rev = version(Number(request.headers.get("x-version")));
    const expected = version(Number(request.headers.get("x-edition")), true),
      minutes = version(Number(request.headers.get("x-minutes")));
    if (
      minutes > 1440 ||
      recipient === actor ||
      request.headers.get("content-type") !== "application/pdf"
    )
      reject(400, "Check recipient, lifetime and proof format");
    const params = [id, rev, actor];
    if (!(await first(db, `SELECT 1 ${source}`, ...params))) notFound();
    if (
      !request.body ||
      !Number(request.headers.get("content-length")) ||
      Number(request.headers.get("content-length")) > 16 * 1024 * 1024
    )
      reject(413, "Proof must fit in 16 MiB");
    const bytes = await request.arrayBuffer(),
      decode = new TextDecoder();
    if (
      !decode.decode(bytes.slice(0, 9)).startsWith("%PDF-1.4") ||
      !decode.decode(bytes.slice(-6)).startsWith("%%EOF")
    )
      reject(400, "Expected a Studio proof");
    const digest = await hash(bytes),
      offer = crypto.randomUUID(),
      key = crypto.randomUUID();
    if (request.headers.get("x-digest") !== digest)
      reject(400, "Proof bytes changed");
    await env.ALBUM_FILES.put(key, bytes);
    try {
      const stored = await env.ALBUM_FILES.get(key);
      if (!stored || (await hash(await stored.arrayBuffer())) !== digest)
        reject(503, "Proof could not be verified");
    } catch (failure) {
      // No database insert has been attempted for this fresh random key.
      await env.ALBUM_FILES.delete(key);
      throw failure;
    }
    const result = await run(
      db,
      `INSERT INTO photo_album_offers(id,studio_id,gallery_id,version,edition,owner,recipient,storage_key,digest,until)
    SELECT ?,f.studio_id,f.gallery_id,f.version,?,m.subject,?,?,?,unixepoch()+? ${source}
    AND ?=coalesce((SELECT max(edition) FROM photo_album_offers WHERE gallery_id=f.gallery_id),0)`,
      offer,
      expected + 1,
      recipient,
      key,
      digest,
      minutes * 60,
      ...params,
      expected,
    );
    if (!result.meta.changes) {
      await env.ALBUM_FILES.delete(key);
      reject(409, "Proof history changed. Reload the latest version.");
    }
    return json({ id: offer, digest }, 201);
  }
  if (parts.length !== 4) notFound();
  const allowed = () =>
    first(
      db,
      `SELECT * FROM photo_album_current WHERE id=? AND recipient=?`,
      id,
      actor,
    );
  if (method === "GET" && ["proof", "delivery"].includes(action)) {
    const row = await allowed();
    if (!row || (action === "delivery" && !row.delivered)) notFound();
    const obj = await env.ALBUM_FILES.get(row.storage_key);
    if (!obj) notFound();
    const bytes = await obj.arrayBuffer();
    if ((await hash(bytes)) !== row.digest || !(await allowed())) notFound();
    return new Response(bytes, {
      headers: {
        "content-type": "application/pdf",
        "content-disposition":
          'attachment; filename="album-' + action + "-" + row.edition + '.pdf"',
        "cache-control": "private, no-store",
        "x-content-type-options": "nosniff",
        "content-security-policy": "default-src 'none'; sandbox",
      },
    });
  }
  if (method !== "POST") notFound();
  const b = await jsonBody(request);
  if (typeof b.digest !== "string") reject(400, "Check the proof");
  let result;
  if (action === "revoke")
    result = await run(
      db,
      "UPDATE photo_album_offers SET closed=1 WHERE id=? AND digest=? AND owner=? AND closed=0 AND id IN (SELECT id FROM photo_album_current)",
      id,
      b.digest,
      actor,
    );
  else if (action === "deliver") {
    const row = await first(
      db,
      "SELECT storage_key FROM photo_album_current WHERE id=? AND digest=? AND owner=? AND decision='approved'",
      id,
      b.digest,
      actor,
    );
    if (!row) notFound();
    const file = await env.ALBUM_FILES.get(row.storage_key);
    if (!file || (await hash(await file.arrayBuffer())) !== b.digest)
      notFound();
    result = await run(
      db,
      `INSERT OR IGNORE INTO photo_album_deliveries(id) SELECT id FROM photo_album_current WHERE id=? AND digest=? AND owner=? AND decision='approved'`,
      id,
      b.digest,
      actor,
    );
  } else if (action === "decide") {
    if (
      !["approved", "changes"].includes(b.decision) ||
      typeof b.feedback !== "string" ||
      b.feedback.length > 1000 ||
      (b.decision === "changes" && !b.feedback.trim())
    )
      reject(400, "Describe your corrections");
    const row = await allowed();
    if (!row) notFound();
    const file = await env.ALBUM_FILES.get(row.storage_key);
    if (!file || (await hash(await file.arrayBuffer())) !== b.digest)
      notFound();
    result = await run(
      db,
      `INSERT OR IGNORE INTO photo_album_answers(id,decision,feedback)
    SELECT id,?,? FROM photo_album_current WHERE id=? AND digest=? AND recipient=? AND decision IS NULL`,
      b.decision,
      b.feedback.trim(),
      id,
      b.digest,
      actor,
    );
  } else notFound();
  if (!result.meta.changes) {
    // An exact retry may acknowledge an existing receipt only while the same offer is current.
    const receipt =
      action === "decide"
        ? await first(
            db,
            `SELECT 1 FROM photo_album_current WHERE id=? AND digest=? AND recipient=? AND decision=? AND feedback=?`,
            id,
            b.digest,
            actor,
            b.decision,
            b.feedback.trim(),
          )
        : action === "deliver"
          ? await first(
              db,
              `SELECT 1 FROM photo_album_current WHERE id=? AND digest=? AND owner=? AND delivered IS NOT NULL`,
              id,
              b.digest,
              actor,
            )
          : null;
    if (receipt) return json({ saved: true, replayed: true });
    reject(409, "Access or decision changed. Refresh the proof.");
  }
  return json({ saved: true });
}
function page(path) {
  if (!["/albums/", "/albums/app.js"].includes(path)) return;
  const js = path.endsWith(".js");
  return new Response(
    js
      ? "(" + recipient.toString() + ")()"
      : `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Album review</title><link rel="stylesheet" href="/desk/style.css"><style>section{overflow-wrap:anywhere}textarea{width:100%;box-sizing:border-box}button{margin:5px;white-space:normal}</style><main><header><small>SHUBHAVELE · PRIVATE REVIEW</small><h1>Album review</h1></header><p role="status">Checking access…</p><div id="albums"></div><button id="reload">Refresh albums</button></main><script src="/albums/app.js"></script></html>`,
    {
      headers: {
        "content-type": js ? "text/javascript" : "text/html; charset=utf-8",
        "cache-control": "private, no-store",
        "referrer-policy": "no-referrer",
        "content-security-policy":
          "default-src 'none'; connect-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'",
      },
    },
  );
}
function recipient() {
  const root = document.querySelector("#albums"),
    status = document.querySelector("[role=status]");
  let actor,
    busy = false;
  async function fetchAlbum(path, body) {
    const r = await fetch("/api/albums" + path, {
      method: body ? "POST" : "GET",
      headers: {
        "x-studio-context": actor,
        "content-type": "application/json",
      },
      body: JSON.stringify(body),
    });
    if (!r.ok)
      throw Object.assign(
        Error("Access or decision changed. Refresh albums."),
        { status: r.status },
      );
    return r;
  }
  async function run(fn) {
    if (busy) return;
    busy = true;
    root.inert = true;
    try {
      await fn();
    } catch (e) {
      root.replaceChildren();
      status.textContent = e.message;
    } finally {
      root.inert = false;
      busy = false;
    }
  }
  async function list() {
    root.replaceChildren();
    const session = await fetch("/api/session");
    if (!session.ok)
      throw Error("Sign in with your verified account to review albums.");
    actor = encodeURIComponent((await session.json()).subject);
    const rows = await (await fetchAlbum("")).json();
    status.textContent = rows.length
      ? "Review the exact PDF before deciding. Saved files cannot be recalled."
      : "No active proofs.";
    for (const row of rows) {
      const box = document.createElement("section");
      root.append(box);
      function add(tag, text) {
        const n = document.createElement(tag);
        n.textContent = text;
        box.append(n);
        return n;
      }
      function button(text, fn) {
        const b = add("button", text);
        b.onclick = () => run(fn);
        return b;
      }
      add("h2", "Album proof " + row.edition);
      add(
        "p",
        "Gallery v" +
          row.version +
          " · " +
          new Date(row.created * 1000).toLocaleString(),
      );
      add("p", "SHA-256 · " + row.digest);
      add("p", "Access ends " + new Date(row.until * 1000).toLocaleString());
      const decisions = [];
      function download(action) {
        return async () => {
          const bytes = await (
            await fetchAlbum("/" + row.id + "/" + action)
          ).arrayBuffer();
          const hash = Array.from(
            new Uint8Array(await crypto.subtle.digest("SHA-256", bytes)),
            (x) => x.toString(16).padStart(2, "0"),
          ).join("");
          if (hash !== row.digest) throw Error("Proof content changed.");
          const a = document.createElement("a");
          a.download = "album-" + action + "-" + row.edition + ".pdf";
          a.href = URL.createObjectURL(
            new Blob([bytes], { type: "application/pdf" }),
          );
          a.click();
          setTimeout(() => URL.revokeObjectURL(a.href), 5000);
          decisions.forEach((b) => (b.disabled = false));
        };
      }
      button("Download review PDF", download("proof"));
      if (row.delivered)
        button("Download approved album", download("delivery"));
      if (row.decision) {
        add(
          "p",
          row.decision === "approved" ? "Approved" : "Changes requested",
        );
        add("p", row.feedback);
        continue;
      }
      const label = add("label", "Page numbers and corrections"),
        input = document.createElement("textarea");
      input.maxLength = 1000;
      label.append(input);
      for (const [decision, text] of [
        ["approved", "Approve this proof"],
        ["changes", "Request changes"],
      ]) {
        const b = button(text, async () => {
          if (decision === "changes" && !input.value.trim()) {
            status.textContent = "Describe the corrections first.";
            return;
          }
          if (
            !confirm(
              text +
                " for proof " +
                row.edition +
                "? This decision is final for this PDF.",
            )
          )
            return;
          const submitted = {
            digest: row.digest,
            decision,
            feedback: input.value.trim(),
          };
          const reviewer = actor;
          try {
            await fetchAlbum("/" + row.id + "/decide", submitted);
          } catch (error) {
            if (!(error instanceof TypeError) && !(error.status >= 500))
              throw error;
            const receipts = await (await fetchAlbum("")).json();
            const saved = receipts.find(
              (r) =>
                r.id === row.id &&
                r.digest === submitted.digest &&
                r.decision === decision &&
                r.feedback === submitted.feedback,
            );
            if (!saved) {
              status.textContent =
                "Could not confirm the decision. Your note is still here. Check access before retrying.";
              return;
            }
            await list();
            if (actor === reviewer)
              status.textContent = "Decision confirmed after reconnecting.";
            return;
          }
          await list();
        });
        b.disabled = true;
        decisions.push(b);
      }
    }
  }
  document.querySelector("#reload").onclick = () => run(list);
  window.onpagehide = () => root.replaceChildren();
  window.onpageshow = () => run(list);
}
export const albumPilot = { page, api };
