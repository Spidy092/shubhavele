// Only injected in local rehearsals. Printed codes identify an event, never a person.
import qrcode from "qrcode-generator";
import {eventOwnerPage} from "./event-owner-page.mjs";
const ownerScope = `JOIN photo_studios s ON s.id=g.studio_id JOIN photo_studio_memberships m ON m.studio_id=s.id AND m.subject=s.owner_subject WHERE m.active=1 AND s.owner_subject=?`;
// Owner-only event history is a record ledger, not a camera/AI/device heartbeat.
// Counts describe the pinned gallery revision's committed proof metadata and
// current event-scoped requests/grants, not the existence of every R2 object.
const stateSql=`CASE WHEN e.closed=1 THEN 'closed' WHEN e.until<=unixepoch() THEN 'expired' ELSE 'open' END`;
const proofCount=`(SELECT count(*) FROM json_each(r.items_json) item JOIN photo_proofs proof
 ON proof.studio_id=r.studio_id AND proof.gallery_id=r.gallery_id AND proof.asset_id=json_extract(item.value,'$.assetId'))`;
const historyProjection=`SELECT e.code,e.until,e.gallery_id,e.version,e.studio_id AS studioId,
 s.name AS studio,g.name AS gallery,g.project_id AS projectId,p.name AS project,
 ${stateSql} AS state,json_array_length(r.items_json) AS revisionItems,${proofCount} AS proofRecords,
 CASE WHEN e.closed=0 AND e.until>unixepoch() THEN (SELECT count(*) FROM photo_guest_requests q WHERE q.code=e.code AND q.withdrawn=0) ELSE 0 END AS activeRequests,
 (SELECT count(*) FROM photo_guest_visible v WHERE v.code=e.code) AS visibleGrants,
 (SELECT count(*) FROM photo_guest_visible v WHERE v.code=e.code AND v.download=1) AS downloadGrants
 FROM photo_events e JOIN photo_studios s ON s.id=e.studio_id AND s.owner_subject=e.owner
 JOIN photo_studio_memberships m ON m.studio_id=e.studio_id AND m.subject=e.owner AND m.active=1
 JOIN photo_galleries g ON g.studio_id=e.studio_id AND g.id=e.gallery_id
 JOIN photo_projects p ON p.studio_id=g.studio_id AND p.id=g.project_id
 JOIN photo_gallery_revisions r ON r.studio_id=e.studio_id AND r.gallery_id=e.gallery_id AND r.version=e.version
 WHERE e.owner=?`;
const codePattern=/^[a-f0-9-]{36}$/;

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
}) {
  const [, , code, action, asset] = parts;
  const post = request.method === "POST";
  if (!post && request.method !== "GET") notFound();
  if (request.headers.get("x-studio-context") !== encodeURIComponent(actor))
    reject(403, "Refresh account");
  const body = post ? await jsonBody(request) : {};
  if (parts.length === 2) {
    if (!post) {
      const state=url.searchParams.get("historyState")||"",beforeUntil=url.searchParams.get("beforeUntil"),beforeCode=url.searchParams.get("beforeCode");
      if(!["","open","closed","expired"].includes(state)||
         ["historyState","beforeUntil","beforeCode"].some(k=>url.searchParams.getAll(k).length>1)||
         (beforeUntil===null)!==(beforeCode===null)||
         (beforeUntil!==null&&(!/^\d{1,16}$/.test(beforeUntil)||!Number.isSafeInteger(Number(beforeUntil))||Number(beforeUntil)<1||!codePattern.test(beforeCode))))
        reject(400,"Check event history filters");
      const galleries=await all(db,`SELECT s.name studio,s.id studioId,g.name,g.id,g.project_id projectId,r.version,
        json_array_length(r.items_json) revisionItems,${proofCount} proofRecords
        FROM photo_galleries g JOIN photo_gallery_revisions r ON r.gallery_id=g.id AND r.studio_id=g.studio_id
        AND r.version=(SELECT max(l.version) FROM photo_gallery_revisions l WHERE l.gallery_id=g.id AND l.studio_id=g.studio_id)
        ${ownerScope} ORDER BY s.name,g.name,g.id`,actor);
      const events=await all(db,"SELECT code,until,gallery_id,version,studio_id AS studioId FROM photo_open_events WHERE owner=?",actor);
      const history=await all(db,historyProjection+
        ` AND (?='' OR ${stateSql}=?)
        AND (? IS NULL OR e.until<? OR (e.until=? AND e.code<?))
        ORDER BY e.until DESC,e.code DESC LIMIT 26`,actor,state,state,beforeUntil,
        beforeUntil===null?null:Number(beforeUntil),beforeUntil===null?null:Number(beforeUntil),beforeCode);
      // Fence permission changes between separate read snapshots. No operator
      // or staff account may see historical rows for a studio they do not own.
      const eligible=new Set((await all(db,`SELECT s.id FROM photo_studios s JOIN photo_studio_memberships m
        ON m.studio_id=s.id AND m.subject=s.owner_subject AND m.active=1 WHERE s.owner_subject=?`,actor)).map(row=>row.id));
      const eligibleHistory=history.filter(row=>eligible.has(row.studioId)),page=eligibleHistory.slice(0,25);
      const last=page.at(-1),next=eligibleHistory.length>25&&last?{until:last.until,code:last.code}:null;
      return json({ownedStudioCount:eligible.size,galleries:galleries.filter(row=>eligible.has(row.studioId)),
        events:events.filter(row=>eligible.has(row.studioId)).map(({studioId,...row})=>row),
        history:page,historyNext:next,serverNow:(await first(db,"SELECT unixepoch() now")).now});
    }
    if (
      !Number.isInteger(body.minutes) ||
      body.minutes < 1 ||
      body.minutes > 1440
    )
      reject(400, "Choose 1–1440 minutes");
    const key = crypto.randomUUID();
    const result = await run(
      db,
      `INSERT INTO photo_events(code,studio_id,gallery_id,version,owner,until)
 SELECT ?,g.studio_id,g.id,r.version,s.owner_subject,unixepoch()+? FROM photo_galleries g JOIN photo_gallery_revisions r ON r.gallery_id=g.id ${ownerScope} AND g.id=? AND r.version=? AND r.version=(SELECT max(version) FROM photo_gallery_revisions WHERE gallery_id=g.id)`,
      key,
      body.minutes * 60,
      actor,
      body.gallery,
      body.version,
    );
    if (!result.meta.changes) notFound();
    return json({ code: key }, 201);
  }
  if (!/^[a-f0-9-]{36}$/.test(code)) notFound();
  if (
    parts.length === 5 &&
    !post &&
    ["view", "download", "preview"].includes(action)
  ) {
    const check = () =>
      first(
        db,
        action === "preview"
          ? "SELECT storage_key FROM photo_event_proofs WHERE code=? AND owner=? AND asset=?"
          : `SELECT storage_key FROM photo_guest_visible WHERE code=? AND guest=? AND asset=? ${action === "download" ? "AND download=1" : ""}`,
        code,
        actor,
        asset,
      );
    const proof = await check();
    if (!proof) notFound();
    const file = await env.PROOFS.get(proof.storage_key);
    if (!file) notFound();
    if ((await check())?.storage_key !== proof.storage_key) {
      await file.body.cancel().catch(() => {});
      notFound();
    }
    return new Response(file.body, {
      headers: {
        "cache-control": "private, no-store",
        "content-type": "image/png",
        "content-disposition":
          action === "download" ? 'attachment; filename="proof.png"' : "inline",
        "x-content-type-options": "nosniff",
      },
    });
  }
  if (parts.length !== 4) notFound();
  if (!post && action === "mine") {
    const after = url.searchParams.get("after") || "";
    if (after.length > 128) reject(400, "Check the proof cursor");
    // One read snapshot prevents mixing a request with metadata from a different grant state.
    const rows = await all(
      db,
      `SELECT q.ticket,e.until,v.asset,v.download
      FROM photo_guest_requests q JOIN photo_open_events e USING(code)
      LEFT JOIN photo_guest_visible v ON v.code=q.code AND v.guest=q.guest AND v.asset>?
      WHERE q.code=? AND q.guest=? AND q.withdrawn=0
      ORDER BY v.asset LIMIT 13`,
      after,
      code,
      actor,
    );
    return json({
      photos: rows
        .slice(0, 12)
        .filter((row) => row.asset !== null)
        .map(({ asset, download, until }) => ({ asset, download, until })),
      request: rows.length ? { ticket: rows[0].ticket } : null,
      until: rows[0]?.until ?? null,
      next: rows.length > 12 ? rows[11].asset : null,
    });
  }
  if (post && action === "request") {
    if (body.notice !== "manual-photo-request-v1")
      reject(400, "Read and confirm the manual photo request notice.");
    await run(
      db,
      "INSERT OR IGNORE INTO photo_guest_requests(code,guest,ticket) SELECT code,?,? FROM photo_open_events WHERE code=?",
      actor,
      crypto.randomUUID(),
      code,
    );
    return json({ received: true });
  }
  if (post && action === "withdraw") {
    await run(
      db,
      "UPDATE photo_guest_requests SET withdrawn=1 WHERE code=? AND guest=?",
      code,
      actor,
    );
    return json({ received: true });
  }
  const event = await first(
    db,
    "SELECT until FROM photo_open_events WHERE code=? AND owner=?",
    code,
    actor,
  );
  if (!event) notFound();
  if (!post && action === "manage") {
    const link = url.origin + "/photos/#" + code;
    const qr = qrcode(0, "M");
    qr.addData(link);
    qr.make();
    const requested = url.searchParams.get("ticket");
    const after = url.searchParams.get("after") || "";
    const explicit=url.searchParams.get("explicit");
    if ((requested && !codePattern.test(requested)) || after.length > 128 ||
        (explicit!==null&&explicit!=="1") || ["ticket","after","explicit"].some(k=>url.searchParams.getAll(k).length>1) ||
        (explicit==="1"&&after&&!requested))
      reject(400, "Check the request code");
    const ticket = explicit==="1"&&!requested?null:await first(
      db,
      `SELECT q.ticket FROM photo_guest_requests q
      JOIN photo_open_events e USING(code)
      WHERE q.code=? AND e.owner=? AND q.withdrawn=0 AND (? IS NULL OR q.ticket=?)
      ORDER BY q.ticket LIMIT 1`,
      code,
      actor,
      requested,
      requested,
    );
    const assets = ticket
      ? await all(
          db,
          `SELECT p.asset, r.download, r.suppressed,json_extract(item.value,'$.fileName') AS fileName,
       json_extract(item.value,'$.ceremony') AS ceremony
      FROM photo_event_proofs p JOIN photo_guest_requests q USING(code)
      JOIN photo_open_events e USING(code)
      JOIN photo_gallery_revisions rev ON rev.studio_id=e.studio_id AND rev.gallery_id=e.gallery_id AND rev.version=e.version
      JOIN json_each(rev.items_json) item ON json_extract(item.value,'$.assetId')=p.asset
      LEFT JOIN photo_guest_releases r ON r.ticket=q.ticket AND r.asset=p.asset
      WHERE p.code=? AND p.owner=? AND q.ticket=? AND q.withdrawn=0 AND p.asset>?
      ORDER BY p.asset LIMIT 13`,
          code,
          actor,
          ticket.ticket,
          after,
        )
      : [];
    const summary=await first(db,historyProjection+" AND e.code=? AND "+stateSql+"='open'",actor,code);
    if(!summary||!(await first(db,"SELECT 1 FROM photo_open_events WHERE code=? AND owner=?",code,actor)))notFound();
    return json({
      link,
      until: event.until,summary,serverNow:(await first(db,"SELECT unixepoch() now")).now,
      qr: "data:image/svg+xml;base64," + btoa(qr.createSvgTag(4)),
      ticket: ticket?.ticket || null,
      assets: assets.slice(0, 12),
      next: assets.length > 12 ? assets[11].asset : null,
    });
  }
  if (!post) notFound();
  if (action === "close")
    await run(
      db,
      "UPDATE photo_events SET closed=1 WHERE code=? AND owner=?",
      code,
      actor,
    );
  else {
    const scope = `SELECT ticket,asset FROM photo_guest_requests JOIN photo_event_proofs USING(code) WHERE code=? AND owner=? AND withdrawn=0 AND ticket=? AND asset=?`;
    const args = [code, actor, body.ticket, body.asset];
    if (
      typeof body.ticket !== "string" ||
      !/^[a-f0-9-]{36}$/.test(body.ticket) ||
      typeof body.asset !== "string" ||
      !body.asset ||
      body.asset.length > 128
    )
      reject(400, "Check the request and proof");
    let result;
    if (action === "release") {
      if (body.download !== undefined && typeof body.download !== "boolean")
        reject(400, "Choose a download permission");
      result = await run(
        db,
        `INSERT OR IGNORE INTO photo_guest_releases(ticket,asset,download)
        SELECT ticket,asset,? FROM (${scope})`,
        Number(body.download),
        ...args,
      );
    } else if (action === "suppress") {
      result = await run(
        db,
        `UPDATE photo_guest_releases SET suppressed=1
        WHERE (ticket,asset) IN (${scope}) AND suppressed=0`,
        ...args,
      );
    } else if (action === "disable-download") {
      result = await run(
        db,
        `UPDATE photo_guest_releases SET download=0
        WHERE (ticket,asset) IN (${scope}) AND suppressed=0 AND download=1`,
        ...args,
      );
    } else notFound();
    if (!result.meta.changes) reject(409, "Access changed. Refresh the event.");
  }
  return json({ saved: true });
}
function page(path) {
  const ownerPage=eventOwnerPage(path);if(ownerPage)return ownerPage;
  const script = path === "/photos/app.js",
    owner = path === "/desk/events/";
  if (!owner && !script && path !== "/photos/") return;
  const title = owner ? "Guest releases" : "Your event photos";
  return new Response(
    script
      ? "(" + client.toString() + ")()"
      : `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title}</title><link rel="stylesheet" href="/desk/style.css"><style>main{overflow-wrap:anywhere} img,select,input{max-width:100%} img{display:block;height:auto;margin:1rem 0}section{min-width:0}button{white-space:normal;margin:.4rem}</style><main><header><small>SHUBHAVELE · PRIVATE PROOFS</small><h1>${title}</h1>${owner ? '<a href="/desk/">Photographer desk</a>' : ""}</header><p role="status">Checking access…</p><div id="panel"></div><p>For help, contact the photographer directly. Never share account credentials. Withdrawal stops future access. Copies already saved cannot be recalled.</p><button id="refresh">Refresh access</button></main><script src="/photos/app.js"></script></html>`,
    {
      headers: {
        "content-type": script ? "text/javascript" : "text/html; charset=utf-8",
        "cache-control": "private, no-store",
        "referrer-policy": "no-referrer",
        "content-security-policy":
          "default-src 'none'; script-src 'self'; connect-src 'self'; img-src blob: data:; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'",
      },
    },
  );
}
export const guestPilot = { api, page };
function client() {
  const owner = location.pathname === "/desk/events/",
    panel = document.querySelector("#panel"),
    status = document.querySelector("[role=status]");
  let actor,
    code = location.hash.slice(1),
    urls = [],
    timer,
    epoch = 0,
    ticketCode = "",
    assetCursor = "";
  function clear() {
    epoch++;
    clearTimeout(timer);
    panel.replaceChildren();
    urls.forEach((u) => URL.revokeObjectURL(u));
    urls = [];
  }
  function el(tag, text, parent = panel) {
    const n = document.createElement(tag);
    n.textContent = text;
    parent.append(n);
    return n;
  }
  async function api(path = "", data, file = false) {
    const r = await fetch("/api/" + path, {
      method: data ? "POST" : "GET",
      headers: {
        ...(actor ? { "x-studio-context": actor } : {}),
        "content-type": "application/json",
      },
      body: data ? JSON.stringify(data) : undefined,
    });
    if (!r.ok)
      throw Object.assign(
        Error(
          r.status === 401
            ? "Sign in with your verified account in a new tab, then refresh access here."
            : "Access changed or unavailable. Refresh and check your event link.",
        ),
        { status: r.status },
      );
    return file ? r.blob() : r.json();
  }
  function btn(text, action, parent) {
    const b = el("button", text, parent);
    b.onclick = () => load(action);
  }
  function fail(e) {
    clear();
    status.textContent = e.message;
    if (e.status === 401) {
      actor = undefined;
      const link = el("a", "Open shared account sign-in");
      link.href = "/app/";
      link.target = "_blank";
      link.rel = "noopener";
    }
  }
  async function load(action) {
    clear();
    const id = epoch;
    status.textContent = "Checking access…";
    try {
      if (!actor) actor = encodeURIComponent((await api("session")).subject);
      if (id !== epoch) return;
      if (action) await action();
      if (id !== epoch) return;
      const path = "events/" + code + "/";
      if (owner && !code) {
        const { events, galleries } = await api("events");
        if (id !== epoch) return;
        status.textContent =
          "Choose a saved gallery revision. Only uploaded proofs can be released.";
        if (galleries.length) {
          const label = el("label", "Gallery"),
            select = el("select", "", label);
          for (const g of galleries)
            el(
              "option",
              g.studio + " · " + g.name + " · v" + g.version,
              select,
            );
          const minutes = el(
            "input",
            "",
            el("label", "Link lifetime in minutes (1–1440)"),
          );
          minutes.type = "number";
          minutes.min = 1;
          minutes.max = 1440;
          minutes.required = true;
          btn("Create event", async () => {
            if (!minutes.reportValidity())
              throw Error("Choose a lifetime between 1 and 1440 minutes.");
            const g = galleries[select.selectedIndex];
            code = (
              await api("events", {
                gallery: g.id,
                version: g.version,
                minutes: Number(minutes.value),
              })
            ).code;
          });
        }
        for (const e of events)
          btn(
            "Manage " +
              galleries.find((g) => g.id === e.gallery_id)?.name +
              " v" +
              e.version +
              " · " +
              e.code.slice(0, 8),
            () => {
              code = e.code;
            },
          );
        return;
      }
      if (!/^[a-f0-9-]{36}$/.test(code))
        throw Error("Open the event QR link from your photographer.");
      const filters = new URLSearchParams();
      if (ticketCode) filters.set("ticket", ticketCode);
      if (assetCursor) filters.set("after", assetCursor);
      const info = await api(
        path + (owner ? "manage?" + filters : "mine?" + filters),
      );
      if (id !== epoch) return;
      const until = info.until || info.photos?.[0]?.until;
      if (until) {
        timer = setTimeout(
          () => {
            clear();
            status.textContent = "Access expired.";
          },
          Math.max(0, until * 1000 - Date.now()),
        );
        el("p", "Available until " + new Date(until * 1000).toLocaleString());
      }
      async function image(asset, parent) {
        let file;
        try {
          file = await api(
            path + (owner ? "preview/" : "view/") + encodeURIComponent(asset),
            null,
            true,
          );
        } catch (error) {
          if (error.status !== 404 && error.status !== 503) throw error;
          if (id === epoch)
            el("p", "Proof unavailable. Refresh access to try again.", parent);
          return false;
        }
        if (id !== epoch) return;
        const u = URL.createObjectURL(file);
        urls.push(u);
        const img = el("img", "", parent);
        img.alt = "Proof " + asset;
        img.src = u;
        return true;
      }
      if (owner) {
        status.textContent =
          "Verify each request code directly with the guest before releasing a proof.";
        btn("All events", () => {
          code = "";
          ticketCode = "";
          assetCursor = "";
        });
        const qr = el("img", "");
        qr.alt = "Event QR";
        qr.src = info.qr;
        el("a", info.link).href = info.link;
        btn("Close event", async () => {
          if (confirm("End access for all guests?")) {
            await api(path + "close", {});
            code = "";
            ticketCode = "";
            assetCursor = "";
          }
        });
        const finder = el("form", "");
        const search = el(
          "input",
          "",
          el("label", "Guest request code", finder),
        );
        search.value = ticketCode || info.ticket || "";
        search.pattern = "[a-f0-9-]{36}";
        search.required = true;
        el("button", "Find request", finder);
        finder.onsubmit = (e) => {
          e.preventDefault();
          load(() => {
            ticketCode = search.value.trim();
            assetCursor = "";
          });
        };
        if (!info.ticket)
          el(
            "p",
            ticketCode
              ? "No active request matches that code."
              : "No active requests.",
          );
        else {
          const box = el("section", "");
          el("h2", "Request " + info.ticket, box);
          if (assetCursor)
            btn(
              "First proofs",
              () => {
                assetCursor = "";
              },
              box,
            );
          if (info.next)
            btn(
              "More proofs",
              () => {
                ticketCode = info.ticket;
                assetCursor = info.next;
              },
              box,
            );
          if (!info.assets.length)
            el("p", "No uploaded proofs on this page.", box);
          for (const row of info.assets) {
            const asset = row.asset;
            const ready = await image(asset, box);
            if (id !== epoch) return;
            if (!ready) continue;
            const args = { ticket: info.ticket, asset };
            if (row.suppressed) el("p", "Suppressed", box);
            else if (row.download !== null) {
              if (row.download === 1)
                btn(
                  "Disable download " + asset,
                  () => api(path + "disable-download", args),
                  box,
                );
              else el("p", "View only · " + asset, box);
              btn("Suppress " + asset, () => api(path + "suppress", args), box);
            } else {
              const allow = el(
                "input",
                "",
                el("label", "Allow download of " + asset, box),
              );
              allow.type = "checkbox";
              btn(
                "Release " + asset,
                () =>
                  api(path + "release", { ...args, download: allow.checked }),
                box,
              );
            }
          }
        }
      } else {
        status.textContent = info.request
          ? "Share this request code directly with the photographer. Refresh to see new releases."
          : "Request a private review without uploading a selfie. Closed or withdrawn requests cannot be reopened.";
        if (!info.request) {
          el(
            "p",
            "This sends a request linked to your verified account. Share the request code with the photographer so they can choose which photos to send.",
          );
          const label = el("label", ""),
            box = el("input", "", label);
          box.type = "checkbox";
          label.append(" I understand how my manual photo request is used.");
          const send = el("button", "Request photos");
          send.disabled = true;
          box.onchange = () => {
            send.disabled = !box.checked;
          };
          send.onclick = () => {
            if (box.checked)
              load(() =>
                api(path + "request", { notice: "manual-photo-request-v1" }),
              );
          };
          return;
        }
        el("p", info.request.ticket);
        btn(
          "Withdraw access",
          () =>
            confirm("Stop access to all photos for this event?") &&
            api(path + "withdraw", {}),
        );
        if (assetCursor)
          btn("First released photos", () => {
            assetCursor = "";
          });
        if (info.next)
          btn("More released photos", () => {
            assetCursor = info.next;
          });
        if (!info.photos.length)
          el(
            "p",
            assetCursor
              ? "No released photos on this page."
              : "No photos have been released yet.",
          );
        for (const { asset, download } of info.photos) {
          const box = el("section", "");
          const ready = await image(asset, box);
          if (id !== epoch) return;
          if (ready && download)
            btn(
              "Download " + asset,
              async () => {
                const file = await api(
                  path + "download/" + encodeURIComponent(asset),
                  null,
                  true,
                );
                const a = document.createElement("a");
                a.href = URL.createObjectURL(file);
                a.download = "proof.png";
                a.click();
                setTimeout(() => URL.revokeObjectURL(a.href), 5000);
              },
              box,
            );
        }
      }
    } catch (e) {
      if (id === epoch) fail(e);
    }
  }
  document.querySelector("#refresh").onclick = () =>
    load(() => {
      if (!owner) assetCursor = "";
    });
  window.onhashchange = () => location.reload();
  window.onpagehide = clear;
  window.onpageshow = () => load();
}
