// Private organization metadata. No access grants or public changes.
const owner = `EXISTS(SELECT 1 FROM photo_studios s JOIN photo_studio_memberships m ON m.studio_id=s.id
 WHERE s.id=? AND m.active=1 AND s.owner_subject=m.subject AND m.subject=?)`;
const tables = {
  studio: "photo_studios",
  client: "photo_clients",
  project: "photo_projects",
};
const fields = {
  studio: ["business", "contact", "address"],
  client: ["contact", "notes"],
  project: ["stage", "deadline", "notes", "deliverables", "archived"],
};
const stages = ["Planning", "In progress", "Awaiting approval", "Delivered"];
function validate(kind, data, reject) {
  const invalid = () => reject(400, "Check the directory fields");
  if (
    !data ||
    typeof data !== "object" ||
    Array.isArray(data) ||
    Object.keys(data).length !== fields[kind].length
  )
    invalid();
  const result = {};
  for (const key of fields[kind]) {
    const value = data[key];
    if (key === "archived") {
      if (typeof value !== "boolean") invalid();
    } else if (key === "deliverables") {
      if (
        !Array.isArray(value) ||
        value.length > 30 ||
        value.some(
          (v) =>
            !v ||
            Object.keys(v).length !== 2 ||
            typeof v.done !== "boolean" ||
            typeof v.label !== "string" ||
            !v.label.trim() ||
            v.label.length > 160 ||
            /[\u0000-\u001f]/.test(v.label),
        )
      )
        invalid();
    } else {
      if (
        typeof value !== "string" ||
        value.length > (key === "notes" ? 2000 : 300) ||
        /[\u0000-\u0008\u000b-\u001f]/.test(value)
      )
        invalid();
      if (key === "stage" && !stages.includes(value)) invalid();
      if (
        key === "deadline" &&
        value &&
        (!/^\d{4}-\d\d-\d\d$/.test(value) ||
          !Number.isFinite(Date.parse(value)) ||
          new Date(value).toISOString().slice(0, 10) !== value)
      )
        invalid();
    }
    result[key] = value;
  }
  return JSON.stringify(result);
}
async function api({
  request,
  db,
  actor,
  parts,
  url,
  all,
  first,
  json,
  reject,
  jsonBody,
  notFound,
  version,
}) {
  if (request.headers.get("x-studio-context") !== encodeURIComponent(actor))
    reject(403, "Refresh account");
  const [, , studio, kind, id] = parts,
    get = request.method === "GET";
  if (get && parts.length === 2)
    return json(
      await all(
        db,
        `SELECT s.id,s.name FROM photo_studios s JOIN photo_studio_memberships m ON m.studio_id=s.id AND m.subject=s.owner_subject WHERE m.subject=? AND m.active=1 ORDER BY s.name,s.id`,
        actor,
      ),
    );
  if (!studio || !Object.hasOwn(tables, kind) || parts.length > 5) notFound();
  const auth = [studio, actor];
  if (!(await first(db, "SELECT 1 WHERE " + owner, ...auth))) notFound();
  const scope = kind === "studio" ? "p.id=?" : "p.studio_id=?";
  const target = tables[kind];
  const from = `FROM ${target} p LEFT JOIN photo_directory_cards d ON d.studio_id=? AND d.kind=? AND d.target=p.id`;
  const args = [studio, kind, studio];
  if (get && parts.length === 4 && kind !== "studio") {
    const q = (url.searchParams.get("q") || "").trim(),
      cursor = url.searchParams.get("after") || "",
      filter = url.searchParams.get("filter") || "";
    if (
      q.length > 160 ||
      cursor.length > 128 ||
      !["", "Archived", ...stages].includes(filter)
    )
      reject(400, "Check filters");
    const project = kind === "project";
    const rows = await all(
      db,
      `SELECT p.id,p.name ${project ? ",c.name AS client,coalesce(json_extract(d.details,'$.stage'),'Planning') AS stage,json_extract(d.details,'$.deadline') AS deadline" : ""}
    ${from} ${project ? "JOIN photo_clients c ON c.id=p.client_id AND c.studio_id=p.studio_id" : ""}
    WHERE ${scope} AND p.id>? AND instr(lower(p.name${project ? "||' '||c.name" : ""}),lower(?))>0
    ${project ? "AND coalesce(json_extract(d.details,'$.archived'),0)=? AND (?='' OR coalesce(json_extract(d.details,'$.stage'),'Planning')=?)" : ""}
    AND ${owner} ORDER BY p.id LIMIT 21`,
      ...args,
      cursor,
      q,
      ...(project
        ? [
            Number(filter === "Archived"),
            filter === "Archived" ? "" : filter,
            filter,
          ]
        : []),
      ...auth,
    );
    return json({
      items: rows.slice(0, 20),
      next: rows.length > 20 ? rows[19].id : null,
    });
  }
  if (!id) notFound();
  const read = () =>
    first(
      db,
      `SELECT p.name,d.details,coalesce(d.revision,0) revision ${from} WHERE ${scope} AND p.id=? AND ${owner}`,
      ...args,
      id,
      ...auth,
    );
  const current = await read();
  if (!current) notFound();
  if (get)
    return json({ ...current, details: JSON.parse(current.details || "{}") });
  if (request.method !== "PUT") notFound();
  const body = await jsonBody(request),
    expected = version(body.revision, true);
  if (current.revision !== expected)
    reject(409, "A newer edit exists. Reopen this record.");
  const details = validate(kind, body.details, reject);
  const saved = await first(
    db,
    `INSERT INTO photo_directory_cards(studio_id,kind,target,revision,details)
 SELECT ?,?,p.id,?,? FROM ${target} p WHERE ${scope} AND p.id=? AND ${owner}
 AND coalesce((SELECT revision FROM photo_directory_cards WHERE studio_id=? AND kind=? AND target=p.id),0)=?
 ON CONFLICT(studio_id,kind,target) DO UPDATE SET revision=excluded.revision,details=excluded.details,updated=unixepoch()
 RETURNING revision`,
    studio,
    kind,
    expected + 1,
    details,
    studio,
    id,
    ...auth,
    studio,
    kind,
    expected,
  );
  if (!saved) reject(409, "Access or revision changed. Reopen this record.");
  return json(saved);
}

function page(path) {
  const script = path === "/desk/directory/app.js";
  if (!script && path !== "/desk/directory/") return;
  const markup = `<!doctype html><html lang="en"><meta charset="utf-8">
    <meta name="viewport" content="width=device-width,initial-scale=1">
    <title>Studio directory · Shubhavele</title><link rel="stylesheet" href="/desk/style.css">
    <main><header><a href="/desk/">Photographer desk</a><h1>Studio directory</h1></header>
    <p role="status">Checking access…</p><div id="directory"></div></main>
    <script src="/desk/directory/app.js"></script></html>`;
  return new Response(script ? "(" + client.toString() + ")()" : markup, {
    headers: {
      "content-type":
        (script ? "text/javascript" : "text/html") + "; charset=utf-8",
      "cache-control": "private, no-store",
      "referrer-policy": "no-referrer",
      "x-content-type-options": "nosniff",
      "content-security-policy":
        "default-src 'none'; style-src 'self'; script-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
    },
  });
}
export const directoryPilot = { page, api };

function client() {
  const root = document.querySelector("#directory"),
    status = document.querySelector("[role=status]");
  const stages = ["Planning", "In progress", "Awaiting approval", "Delivered"];
  let actor,
    epoch = 0;
  function element(parent, tag, value) {
    const n = document.createElement(tag);
    if (value) n.textContent = value;
    parent.append(n);
    return n;
  }
  async function request(path, body) {
    const response = await fetch(path, {
      method: body ? "PUT" : "GET",
      redirect: "error",
      cache: "no-store",
      headers: {
        ...(actor ? { "x-studio-context": actor } : {}),
        ...(body ? { "content-type": "application/json" } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    });
    if (!response.ok) {
      const error = Error(
        response.status === 409
          ? "A newer edit exists. Reopen this record."
          : response.status === 400
            ? "Check the directory fields."
            : "Access unavailable. Refresh the page.",
      );
      error.status = response.status;
      throw error;
    }
    return response.json();
  }
  async function act(fn) {
    const ticket = epoch;
    root.inert = true;
    status.textContent = "Checking…";
    try {
      const msg = await fn(ticket);
      if (ticket === epoch) status.textContent = msg || "";
    } catch (e) {
      if (ticket === epoch) {
        if ([401, 403, 404].includes(e.status)) root.replaceChildren();
        status.textContent = e.message;
      }
    } finally {
      if (ticket === epoch) root.inert = false;
    }
  }
  function button(parent, title, fn) {
    const b = element(parent, "button", title);
    b.type = "button";
    b.onclick = () => act(fn);
    return b;
  }
  function input(parent, title, tag = "input", type = "text") {
    const n = element(element(parent, "label", title), tag);
    if (tag === "input") n.type = type;
    return n;
  }
  async function start() {
    const ticket = ++epoch;
    root.replaceChildren();
    actor = null;
    await act(async () => {
      const session = await request("/api/session");
      if (ticket !== epoch) return;
      actor = encodeURIComponent(session.subject);
      const studios = await request("/api/directory");
      if (ticket !== epoch) return;
      if (!studios.length) return "An active Studio owner account is required.";
      const studio = input(root, "Workspace", "select");
      studios.forEach((s) => studio.add(new Option(s.name, s.id)));
      const kind = input(root, "Record type", "select");
      for (const [value, label] of [
        ["project", "Projects"],
        ["client", "Clients"],
        ["studio", "Business profile"],
      ])
        kind.add(new Option(label, value));
      const search = input(root, "Search names", "input", "search");
      search.maxLength = 160;
      const filter = input(root, "Project status", "select");
      for (const s of ["", "Archived", ...stages])
        filter.add(new Option(s || "Active projects", s));
      const results = element(root, "section"),
        editor = element(root, "section");
      const base = () =>
        "/api/directory/" + encodeURIComponent(studio.value) + "/" + kind.value;
      let cursor = null;
      async function edit(id) {
        const path = base() + "/" + encodeURIComponent(id),
          row = await request(path);
        if (ticket !== epoch) return;
        editor.replaceChildren();
        element(editor, "h2", row.name);
        const form = element(editor, "form"),
          controls = {};
        function field(key, label, tag, type, max = 300) {
          const n = input(form, label, tag, type);
          n.maxLength = max;
          n.value = row.details[key] || "";
          controls[key] = n;
          return n;
        }
        if (kind.value === "studio") {
          field("business", "Business name");
          field("contact", "Business contact");
          field("address", "Address", "textarea");
        } else if (kind.value === "client") {
          field("contact", "Client contact");
          field("notes", "Private notes", "textarea", undefined, 2000);
        } else {
          const stage = field("stage", "Project stage", "select");
          stages.forEach((s) => stage.add(new Option(s, s)));
          stage.value = row.details.stage || stages[0];
          field("deadline", "Deadline", "input", "date");
          field("notes", "Internal notes", "textarea", undefined, 2000);
          const list = field(
            "deliverables",
            "Deliverables, one per line",
            "textarea",
            undefined,
            5000,
          );
          list.value = (row.details.deliverables || [])
            .map((d) => (d.done ? "[x] " : "[ ] ") + d.label)
            .join("\n");
          element(
            form,
            "p",
            "Use [x] before a finished item. Archived projects retain existing access and bookings.",
          );
          const archived = field(
            "archived",
            "Archive project",
            "input",
            "checkbox",
          );
          archived.checked = !!row.details.archived;
        }
        element(form, "button", "Save record");
        form.onsubmit = (e) => {
          e.preventDefault();
          act(async () => {
            const details = {};
            for (const [key, n] of Object.entries(controls)) {
              if (key === "archived") details[key] = n.checked;
              else if (key === "deliverables")
                details[key] = n.value
                  .split("\n")
                  .map((s) => s.trim())
                  .filter(Boolean)
                  .map((s) => ({
                    label: s.replace(/^\[[ x]\]\s*/i, ""),
                    done: /^\[x\]/i.test(s),
                  }));
              else details[key] = n.value.trim();
            }
            await request(path, { revision: row.revision, details });
            if (ticket !== epoch) return;
            await refresh();
            if (kind.value !== "studio") await edit(id);
            return "Record saved.";
          });
        };
      }
      async function load(more) {
        const params = new URLSearchParams({
          q: search.value,
          filter: kind.value === "project" ? filter.value : "",
        });
        if (more && cursor) params.set("after", cursor);
        const { items, next } = await request(base() + "?" + params);
        if (ticket !== epoch) return;
        if (!more) results.replaceChildren();
        results.querySelector("#next-records")?.remove();
        for (const row of items) {
          const entry = element(results, "p");
          button(entry, row.name, () => edit(row.id));
          if (row.stage)
            element(
              entry,
              "span",
              [row.client, row.stage, row.deadline].filter(Boolean).join(" · "),
            );
        }
        if (!items.length && !more)
          element(results, "p", "No matching records.");
        cursor = next;
        if (next)
          button(results, "More records", () => load(true)).id = "next-records";
      }
      async function refresh() {
        results.replaceChildren();
        editor.replaceChildren();
        filter.parentElement.hidden = kind.value !== "project";
        search.parentElement.hidden = kind.value === "studio";
        searchButton.hidden = kind.value === "studio";
        if (kind.value === "studio") await edit(studio.value);
        else await load(false);
      }
      const searchButton = button(root, "Search directory", refresh);
      studio.onchange = kind.onchange = filter.onchange = () => act(refresh);
      search.onkeydown = (e) => {
        if (e.key === "Enter") {
          e.preventDefault();
          act(refresh);
        }
      };
      await refresh();
    });
  }
  window.addEventListener("pagehide", () => {
    epoch++;
    actor = null;
    root.replaceChildren();
  });
  window.addEventListener("pageshow", start);
}
