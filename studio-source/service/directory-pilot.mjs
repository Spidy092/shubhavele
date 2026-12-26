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
  includeAssociationClient=false,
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
  // Only the explicit engineering adapter adds the existing project client
  // identifier, under the same owner predicate and same-Studio client tuple.
  const associationProjection=includeAssociationClient&&get&&kind==="project";
  const read = () =>
    first(
      db,
      `SELECT p.name,d.details,coalesce(d.revision,0) revision ${associationProjection?",p.client_id AS clientId":""} ${from} ${associationProjection?"JOIN photo_clients c ON c.id=p.client_id AND c.studio_id=p.studio_id":""} WHERE ${scope} AND p.id=? AND ${owner}`,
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

function page(path,evaluation=false,associationEngineering=false) {
  const script=path==="/desk/directory/app.js",stylesheet=path==="/desk/directory/style.css";
  if(!script&&!stylesheet&&path!=="/desk/directory/")return;
  const markup = `<!doctype html><html lang="en"><head><meta charset="utf-8">
    <meta name="viewport" content="width=device-width,initial-scale=1">
    <title>Studio directory · Shubhavele</title><link rel="stylesheet" href="/desk/style.css"><link rel="stylesheet" href="/desk/directory/style.css"></head>
    <body class="studio-product studio-directory" data-evaluation-directory="${evaluation?"true":"false"}"${associationEngineering?' data-association-engineering="true"':""}><a class="studio-skip" href="#studio-main">Skip to directory</a><div class="studio-shell">
    <aside class="studio-rail"><a class="studio-brand" href="${associationEngineering?"/desk/directory/":"/desk/home/"}">${associationEngineering?"":'<span class="studio-brand-mark"><img src="/brand/brand-symbol.webp" width="36" height="36" alt=""></span>'}<span>Shubhavele<small>Photo Studio</small></span></a><nav aria-label="Studio navigation"><ul>${associationEngineering?"":'<li><a href="/desk/home/">Projects</a></li><li><a href="/desk/">Galleries</a></li>'}<li><a href="/desk/directory/" aria-current="page" ${evaluation?'aria-label="Studio directory"':""}>${evaluation?"Directory":"Studio directory"}</a></li></ul></nav>${associationEngineering?"":'<a class="studio-rail-account studio-compact-account" href="/app/" aria-label="My Shubhavele account"><span class="studio-account-long">My Shubhavele account</span><span class="studio-account-short">Account</span></a>'}</aside>
    <main class="studio-main" id="studio-main" tabindex="-1"><header class="studio-top"><div><h1>Studio directory</h1><p>${associationEngineering?"Read saved records and request an invitation connection. Directory editing is unavailable in this engineering workspace.":"Manage your projects, client details and Studio business profile."}</p></div><button id="directory-retry" class="studio-secondary" type="button">Refresh access</button></header>
    <p id="directory-status" role="status" class="studio-notice" aria-live="polite">Checking access…</p><p id="directory-sign-in" hidden>${associationEngineering?"A verified Studio account is required. Refresh access after signing in.":'<a class="studio-primary" href="/app/?entry=studio">Sign in and return to Studio</a>'}</p>
    <div id="directory"></div></main></div>
    <script src="/desk/directory/app.js" defer></script></body></html>`;
  // Keep the verified evaluation module navigation compact on phones. At
  // narrower widths only the navigation strip may scroll, never the page.
  const css='@media(max-width:480px){.studio-directory[data-evaluation-directory="true"] .studio-rail nav ul{flex-wrap:nowrap;gap:2px;overflow-x:auto;scrollbar-width:thin;padding-block-end:1px}.studio-directory[data-evaluation-directory="true"] .studio-rail nav li{flex:none}.studio-product.studio-directory[data-evaluation-directory="true"] .studio-rail nav a{font-size:12px;padding:6px 7px;white-space:nowrap;min-height:44px;min-width:44px;justify-content:center}}@media(max-width:350px){.studio-product.studio-directory[data-evaluation-directory="true"] .studio-rail nav a{font-size:11px;padding-inline:5px}}';
  return new Response(stylesheet?css:script?"("+client.toString()+")()":markup,{
    headers:{
      "content-type":(stylesheet?"text/css":script?"text/javascript":"text/html")+"; charset=utf-8",
      "cache-control": "private, no-store",
      "referrer-policy": "no-referrer",
      "x-content-type-options": "nosniff",
      "content-security-policy":
        "default-src 'none'; style-src 'self'; script-src 'self'; img-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
    },
  });
}
export const directoryPilot = { page, api };

function client() {
  const root = document.querySelector("#directory"),
    status = document.querySelector("#directory-status"),
    retry=document.querySelector("#directory-retry"),
    signin=document.querySelector("#directory-sign-in"),evaluation=document.body.dataset.evaluationDirectory==="true",
    associationEngineering=document.body.dataset.associationEngineering==="true";
  const stages = ["Planning", "In progress", "Awaiting approval", "Delivered"];
  let actor, epoch=0, busy=false, lastContext=null, dirtyCheck=()=>false;
  // Only this engineering document holds request intent. No browser storage;
  // preserve across Refresh access only after fresh same-account authority.
  const associationIntents=associationEngineering?new Map():null;
  let associationOwner=null;
  function clearAssociationIntents(){associationIntents?.clear();associationOwner=null;}
  function element(parent, tag, value) {
    const n = document.createElement(tag);
    if (value) n.textContent = value;
    parent.append(n);
    return n;
  }
  async function request(path, body) {
    // Bound only ordinary reads, including JSON body consumption. Mutation
    // receipts must keep their existing acknowledgement/recovery semantics.
    const controller=body?null:new AbortController();
    let timedOut=false;
    const deadline=controller?setTimeout(()=>{timedOut=true;controller.abort();},10000):null;
    try{
      const response = await fetch(path, {
        method: body ? "PUT" : "GET",
        credentials:"same-origin",
        redirect: "error",
        cache: "no-store",
        headers: {
          ...(actor ? { "x-studio-context": actor } : {}),
          ...(body ? { "content-type": "application/json" } : {}),
        },
        body: body ? JSON.stringify(body) : undefined,
        ...(controller?{signal:controller.signal}:{}),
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
      return controller?await response.json():response.json();
    }catch(error){
      if(timedOut)throw Error("Directory read timed out. Retry the action or refresh access.");
      throw error;
    }finally{
      if(deadline!==null)clearTimeout(deadline);
    }
  }
  function clearNavigation(){for(const id of ['directory-bookings-link','directory-events-link'])document.getElementById(id)?.parentElement.remove();}
  async function act(fn) {
    if(busy)return;
    const ticket = epoch;
    busy=true;root.inert = true;retry.disabled=true;
    status.textContent = "Checking…";
    try {
      const msg = await fn(ticket);
      if (ticket === epoch) status.textContent = msg || "";
    } catch (e) {
      if (ticket === epoch) {
        if ([401, 403, 404].includes(e.status)){root.replaceChildren();dirtyCheck=()=>false;clearNavigation();if(associationEngineering)clearAssociationIntents();}
        signin.hidden=e.status!==401;
        status.textContent=e instanceof TypeError?"Connection lost. Keep your entered fields; reopen or refresh to verify before repeating a change.":e.message;
      }
    } finally {
      if (ticket === epoch){root.inert = false;retry.disabled=false;busy=false;}
    }
  }
  function button(parent, title, fn) {
    const b = element(parent, "button", title);
    b.type = "button";b.className="studio-secondary";
    b.onclick = () => act(fn);
    return b;
  }
  function input(parent, title, tag = "input", type = "text") {
    const label=element(parent,"label",title);
    const n=element(label,tag);
    if(tag==="textarea")n.rows=4;
    if (tag === "input") n.type = type;
    if(type==="checkbox")label.className="directory-check";
    return n;
  }
  function keepWork(){return !dirtyCheck()||confirm("You have unsaved directory changes. Discard them and switch records?");}
  async function start() {
    if(!keepWork())return;
    const prior=lastContext,ticket=++epoch;
    // Do not show any private old-account records while checking the fresh session.
    root.replaceChildren();signin.hidden=true;dirtyCheck=()=>false;clearNavigation();
    busy=false;actor = null;
    await act(async () => {
      const session = await request("/api/session");
      if (ticket !== epoch) return;
      if(typeof session.subject!=="string"||!session.subject)throw Object.assign(Error("Studio access could not be verified."),{status:403});
      actor = encodeURIComponent(session.subject);
      if(associationEngineering&&associationOwner!==actor){
        clearAssociationIntents();associationOwner=actor;
      }
      const sameOwner=prior?.actor===actor;
      if(!sameOwner)lastContext=null;
      if(evaluation&&(session.evaluation?.directory!==true||session.teamAdmin!==false||session.studios?.length!==1))return "Evaluation directory access is unavailable. Return to your Studio account or refresh access.";
      const studios = await request(evaluation?"/api/directory/":"/api/directory");
      if (ticket !== epoch) return;
      if(associationEngineering){
        if(!Array.isArray(studios))throw Error("Studio access could not be verified.");
        const ownerStudios=new Set(studios.map(s=>s.id));
        for(const [key,intent] of associationIntents)
          if(!ownerStudios.has(intent.studioId))associationIntents.delete(key);
      }
      if (!studios.length) return "An active Studio owner account is required.";
      if(evaluation){
        const nav=document.querySelector(".studio-rail nav ul");
        const addLink=(id,title,label,path)=>{const link=element(element(nav,"li"),"a",title);link.id=id;link.href=path;link.setAttribute("aria-label",label);};
        if(session.evaluation.bookings===true)addLink("directory-bookings-link","Bookings","Bookings & calendar","/desk/operations/");
        if(session.evaluation.eventRecords===true&&session.evaluation.guestAccess===false&&session.evaluation.publicEvents===false)addLink("directory-events-link","Events","Event workspace","/desk/events/");
        element(root,"p","Private evaluation workspace. Use sample business and client details.").className="studio-hint";
      }
      const eligible=sameOwner&&studios.some(s=>s.id===prior.studio);
      const previous=eligible?prior:null;
      const controls=element(root,"div");controls.className="studio-workspace-bar directory-filters";
      const studio = input(controls, "Workspace", "select");studio.parentElement.className="directory-workspace";
      if(studios.length>1||(sameOwner&&!eligible))studio.add(new Option("Choose a workspace",""));
      studios.forEach((s) => studio.add(new Option(s.name, s.id)));
      // A previously withdrawn scope or explicit empty choice must never
      // silently become the sole remaining workspace on Refresh access.
      studio.value=previous?previous.studio:!sameOwner&&studios.length===1?studios[0].id:"";
      const kind = input(controls, "Record type", "select");
      for (const [value, label] of [
        ["project", "Projects"],
        ["client", "Clients"],
        ["studio", "Business profile"],
      ])
        kind.add(new Option(label, value));
      const search = input(controls, "Search names", "input", "search");
      search.maxLength = 160;
      const filter = input(controls, "Project status", "select");
      for (const s of ["", "Archived", ...stages])
        filter.add(new Option(s || "Active projects", s));
      if(previous){
        kind.value=previous.kind;
        search.value=previous.search;
        filter.value=previous.filter;
      }
      const grid=element(root,"div");grid.className="directory-grid";
      const resultPanel=element(grid,"article");resultPanel.className="directory-results";
      const title=element(resultPanel,"div");title.className="studio-section-head";
      element(title,"h2","Records");
      const create=associationEngineering?null:element(title,"a","Open gallery desk");
      if(create){create.className="studio-text-action";create.href="/desk/";}
      const count=element(resultPanel,"p");count.className="studio-hint";count.setAttribute("aria-live","polite");
      const results=element(resultPanel,"div");results.className="directory-record-list";
      const editor=element(grid,"article");editor.className="directory-editor";editor.setAttribute("aria-label","Selected record editor");
      let editing=null,scope=null;

      function clearEditor(){editing=null;dirtyCheck=()=>false;editor.replaceChildren();element(editor,"h2","Select a record");element(editor,"p","Open a project or client to review and edit its saved details.").className="studio-hint";}
      function rememberSelection(id=null){lastContext={actor,...scope,selectedId:id};}
      function saveScope(){scope={studio:studio.value,kind:kind.value,search:search.value,filter:filter.value};rememberSelection();}
      function appliedScope(){return !!scope&&scope.studio===studio.value&&scope.kind===kind.value&&
        scope.search===search.value&&scope.filter===filter.value;}
      function clearPaginationHint(){results.querySelector("#pagination-scope-hint")?.remove();}
      function restoreScope(){if(!scope)return;studio.value=scope.studio;kind.value=scope.kind;search.value=scope.search;filter.value=scope.filter;clearPaginationHint();}
      function clearSelection(){for(const button of results.querySelectorAll("[aria-current]"))button.removeAttribute("aria-current");}

      const base = () =>
        "/api/directory/" + encodeURIComponent(studio.value) + "/" + kind.value;
      let cursor = null;
      async function edit(id,force=false) {
        if(!force&&!keepWork())return "Unsaved edits kept.";
        const selectedStudio=studio.value,selectedKind=kind.value;
        const path = base() + "/" + encodeURIComponent(id),
          row = await request(path);
        if (ticket !== epoch) return;
        editor.replaceChildren();
        clearSelection();
        const selected=Array.from(results.querySelectorAll("[data-record-id]")).find(b=>b.dataset.recordId===id);
        if(selected)selected.setAttribute("aria-current","true");
        const heading=element(editor,"h2",row.name);heading.tabIndex=-1;
        const revisionNote=element(editor,"p",row.revision>0?"Saved record · revision "+row.revision:"Record details not yet saved.");revisionNote.className="studio-hint";
        const associationPanel=associationEngineering&&selectedKind==="project"?element(editor,"section"):null;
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
        const state=element(form,"p","No unsaved changes.");state.className="studio-hint";state.setAttribute("aria-live","polite");
        const values=()=>JSON.stringify(Object.entries(controls).map(([k,n])=>[k,n.type==="checkbox"?n.checked:n.value]));
        editing={id,path,initial:values(),values};
        rememberSelection(id);
        dirtyCheck=()=>!!editing&&editing.initial!==editing.values();
        const change=()=>{state.textContent=dirtyCheck()?"Unsaved changes. Save this record before leaving.":"No unsaved changes."};
        form.addEventListener("input",change);form.addEventListener("change",change);
        if(associationEngineering){
          for(const n of Object.values(controls))n.disabled=true;
          form.onsubmit=e=>e.preventDefault();
          if(associationPanel)await offerAssociation(associationPanel,row,id,selectedStudio,selectedKind);
          if(matchMedia("(max-width:700px)").matches)heading.focus({preventScroll:false});
          return;
        }
        const actions=element(form,"div");actions.className="studio-account-actions";
        element(actions, "button", "Save record");
        button(actions,"Reload saved record",()=>edit(id));
        if(selectedKind==="client"){
          const links=element(editor,"div");links.className="studio-account-actions";
          for(const [label,startProject] of [["View this client's projects",false],["Create a project for this client",true]]){
            const link=element(links,"a",label);link.className="studio-text-action";
            link.href="/desk/?"+new URLSearchParams({studio:selectedStudio,client:id,...(startProject?{start:"project"}:{})});
            link.onclick=e=>{
              if(ticket!==epoch||root.inert||!editor.isConnected||!editor.contains(link)||editing?.id!==id||
                studio.value!==selectedStudio||kind.value!==selectedKind||!keepWork())e.preventDefault();
            };
          }
        }
        if(matchMedia("(max-width:700px)").matches)heading.focus({preventScroll:false});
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
            const receipt=await request(path, { revision: row.revision, details });
            if (ticket !== epoch) return;
            if(!Number.isSafeInteger(receipt?.revision)||receipt.revision!==row.revision+1)
              throw Error("Save receipt could not be confirmed. Keep your entered fields and reload the saved record before retrying.");
            // PUT acknowledgement is independent from the subsequent list/record read.
            // Preserve entered fields until actual readback succeeds; never represent
            // an acknowledged mutation as unsaved or repeat the old revision.
            row.revision=receipt.revision;editing.initial=values();change();
            revisionNote.textContent="Saved record · revision "+row.revision;
            try{
              if(kind.value!=="studio")await load(false);
              await edit(id,true);
            }catch(error){
              if(ticket!==epoch)return;
              if([401,403,404].includes(error.status)){
                root.replaceChildren();dirtyCheck=()=>false;signin.hidden=error.status!==401;clearNavigation();
                return "Record saved. Access changed before refresh. Refresh access; private records are no longer shown.";
              }
              state.textContent="Saved revision "+row.revision+". Readback unavailable; your saved fields are still here.";
              return "Record saved. Directory refresh failed. Reload the saved record or repeat the directory search; do not repeat the save.";
            }
            return "Record saved.";
          });
        };
      }
      // Engineering-only action; ordinary directory markup never opts in.
      async function offerAssociation(panel,row,projectId,studioId,selectedKind){
        const id=value=>typeof value==="string"&&/^[A-Za-z0-9_-]{1,128}$/.test(value);
        const exact=(value,keys)=>!!value&&typeof value==="object"&&!Array.isArray(value)&&
          Object.keys(value).length===keys.length&&keys.every(key=>Object.hasOwn(value,key));
        const clientId=row.clientId,owner=actor,opened=editing,
          tuple={studioId,clientId,projectId},tupleKey=JSON.stringify([owner,studioId,clientId,projectId]);
        const current=()=>ticket===epoch&&actor===owner&&panel.isConnected&&editing===opened&&
          studio.value===studioId&&kind.value===selectedKind;
        const message=element(panel,"p","Checking invitation request availability…");message.className="studio-hint";
        const capability="/api/project-association-requests/capability?"+new URLSearchParams(tuple);
        async function available(){
          if(!Object.values(tuple).every(id))return false;
          try{
            const reply=await request(capability);
            return exact(reply,["requestAvailable"])&&reply.requestAvailable===true;
          }catch(error){
            if([401,403].includes(error.status))throw error;
            return false;
          }
        }
        if(!await available()||!current()){
          if(current())message.textContent="Invitation connection request unavailable for this project.";
          return;
        }
        const title=element(panel,"h3","Invitation connection request");panel.prepend(title);
        const previous=associationIntents.get(tupleKey);
        function focusAfter(target){
          requestAnimationFrame(()=>{
            if(current()&&!root.inert&&target.isConnected&&panel.contains(target)&&
              (document.activeElement===document.body||document.activeElement===document.documentElement))target.focus();
          });
        }
        function showReceipt(receipt,explicit=false){
          panel.replaceChildren();
          const heading=element(panel,"h3","Invitation connection request");heading.tabIndex=-1;
          element(panel,"p","Request recorded as unlinked. This request did not send an invitation.");
          element(panel,"p","Request reference: "+receipt.requestId).className="studio-hint";
          if(explicit)focusAfter(heading);
        }
        if(previous?.receipt){showReceipt(previous.receipt);return;}
        message.textContent=previous?"Earlier request could not be confirmed. Retry uses the same request.":"Record a connection request for this project. It does not link or send an invitation.";
        const action=button(panel,previous?"Retry same request":"Request invitation connection",async()=>{
          if(!current())return "Request unavailable. Reopen the project.";
          let intent=associationIntents.get(tupleKey);
          if(intent?.receipt){showReceipt(intent.receipt);return "Request already recorded.";}
          if(!confirm(intent?"Retry the same invitation connection request? No invitation will be sent.":"Record an invitation connection request for "+row.name+"? This will not link or send an invitation."))
            return intent?"Retry cancelled. Earlier request remains unconfirmed.":"Request cancelled.";
          if(!await available()||!current()){
            if(current()){action.remove();recovery.remove();message.textContent="Invitation connection request unavailable for this project.";}
            return "Request unavailable. Refresh access.";
          }
          if(!intent){intent={key:crypto.randomUUID(),studioId};associationIntents.set(tupleKey,intent);}
          try{
            const response=await fetch("/api/project-association-requests",{
              method:"POST",credentials:"same-origin",redirect:"error",cache:"no-store",
              headers:{"content-type":"application/json","x-studio-context":owner},
              body:JSON.stringify({...tuple,intentKey:intent.key})
            });
            if([401,403,404].includes(response.status))throw Object.assign(Error("Access unavailable. Refresh the page."),{status:response.status});
            if(!response.ok)throw Error("Request could not be confirmed.");
            const receipt=await response.json();
            if(!exact(receipt,["requestId","state","replayed","createdAt"])||!id(receipt.requestId)||
              receipt.state!=="unlinked"||typeof receipt.replayed!=="boolean"||
              !Number.isSafeInteger(receipt.createdAt)||receipt.createdAt<0||receipt.createdAt>8640000000000000||
              response.status!==(receipt.replayed?200:201))throw Error("Request could not be confirmed.");
            if(!current())return;
            intent.receipt=receipt;showReceipt(receipt,true);
            return "Request recorded as unlinked. This request did not send an invitation.";
          }catch(error){
            if([401,403,404].includes(error.status))throw error;
            if(current()){
              action.textContent="Retry same request";
              message.textContent="Request could not be confirmed. Retry uses the same request.";
              focusAfter(action);
            }
            return "Request could not be confirmed. Retry the same request.";
          }
        });
        // A typed original reference can only recover its creation receipt.
        // It never confirms, changes or replaces this page's pending intent.
        const recovery=element(panel,"details");
        element(recovery,"summary","Recover original request receipt");
        const privacy=element(recovery,"p","Enter the reference from an earlier request. Your verified account and this project are still required.");
        privacy.className="studio-hint";privacy.id="association-known-receipt-privacy";
        const reference=input(recovery,"Original request reference");
        reference.maxLength=128;reference.autocomplete="off";reference.spellcheck=false;
        reference.setAttribute("aria-describedby","association-known-receipt-privacy association-known-receipt-note");
        const note=element(recovery,"p","");note.id="association-known-receipt-note";note.className="studio-hint";
        const result=element(recovery,"div");result.id="association-known-receipt-result";
        const unavailable="Original receipt unavailable. Check the reference and your access.";
        const lookup=button(recovery,"Recover receipt",async()=>{
          if(!current())return "Receipt unavailable. Reopen the project.";
          result.replaceChildren();note.textContent="";
          const requestId=reference.value;
          if(!id(requestId)){
            reference.setAttribute("aria-invalid","true");note.textContent="Enter a valid original request reference.";focusAfter(reference);
            return "Enter a valid original request reference.";
          }
          reference.value=requestId;reference.removeAttribute("aria-invalid");
          if(!await available()||!current()){
            if(current()){action.remove();recovery.remove();message.textContent="Invitation connection request unavailable for this project.";}
            return "Receipt unavailable. Refresh access.";
          }
          try{
            const reply=await request("/api/project-association-requests/receipt?"+new URLSearchParams({...tuple,requestId}));
            if(!current())return;
            const receipt=reply?.receipt;
            if(!exact(reply,["receipt"])||!exact(receipt,["requestId","initialState","createdAt"])||
               receipt.requestId!==requestId||receipt.initialState!=="unlinked"||
               !Number.isSafeInteger(receipt.createdAt)||receipt.createdAt<0||receipt.createdAt>8640000000000000)
              throw Error(unavailable);
            const heading=element(result,"h4","Original request receipt");heading.tabIndex=-1;
            element(result,"p","Original request recorded as unlinked.");
            element(result,"p","Request reference: "+receipt.requestId).className="studio-hint";
            element(result,"p","Recorded (UTC): "+new Date(receipt.createdAt).toISOString()).className="studio-hint";
            element(result,"p","This historical receipt does not confirm a current connection or invitation delivery.").className="studio-hint";
            focusAfter(heading);
            return "Original historical receipt recovered.";
          }catch(error){
            if([401,403].includes(error.status))throw error;
            if(current()){result.replaceChildren();note.textContent=unavailable;focusAfter(reference);}
            return unavailable;
          }
        });
        reference.addEventListener("input",()=>{
          result.replaceChildren();note.textContent="";reference.removeAttribute("aria-invalid");
        });
        reference.addEventListener("keydown",event=>{
          if(event.key==="Enter"){event.preventDefault();lookup.click();}
        });
      }
      async function load(more) {
        // A page cursor belongs to the applied search, not text being entered.
        if(more&&!appliedScope()){
          const pager=results.querySelector("#next-records");
          if(pager&&!results.querySelector("#pagination-scope-hint")){
            const hint=document.createElement("p");
            hint.id="pagination-scope-hint";hint.className="studio-hint";
            hint.textContent="Apply your search first.";
            pager.before(hint);
          }
          return "Search or filters changed. Select Search directory to apply them before loading more records.";
        }
        clearPaginationHint();
        // Readback after a save can call load(false) without applying a search.
        // The applied tuple, not current unsubmitted controls, owns this list.
        if(!scope?.studio)throw Error("Choose a workspace to load directory records.");
        const listPath="/api/directory/"+encodeURIComponent(scope.studio)+"/"+scope.kind;
        const params = new URLSearchParams({
          q: scope.search,
          filter: scope.kind === "project" ? scope.filter : "",
        });
        if (more && cursor) params.set("after", cursor);
        if(!more){results.replaceChildren(element(document.createDocumentFragment(),"p","Loading directory records…"));count.textContent="";}
        let page;
        try{page=await request(listPath + "?" + params)}catch(e){if(!more){results.replaceChildren();element(results,"p","Could not load records. Refresh access or retry the search.");}throw e;}
        const {items,next}=page;
        if (ticket !== epoch) return;
        if (!more) results.replaceChildren();
        results.querySelector("#next-records")?.remove();
        for (const row of items) {
          const entry=element(results,"div");entry.className="directory-record";
          const open=button(entry,row.name,async()=>{
            const focusEpoch=epoch;
            let target=open;
            try{
              const result=await edit(row.id);
              if(!result&&editor.isConnected&&editing?.id===row.id)target=editor.querySelector("h2")||open;
              return result;
            }finally{
              // The explicit selection runs while the directory is inert. Focus
              // the exact current editor only after act has released it.
              requestAnimationFrame(()=>{
                if(focusEpoch===epoch&&!root.inert&&target.isConnected&&
                  (target===open||(editing?.id===row.id&&target===editor.querySelector("h2")))&&
                  (document.activeElement===document.body||document.activeElement===document.documentElement))target.focus();
              });
            }
          });open.classList.add("directory-record-button");open.dataset.recordId=row.id;
          if(editing?.id===row.id)open.setAttribute("aria-current","true");
          const meta=element(entry,"div");meta.className="directory-record-meta";
          if(row.client)element(meta,"span",row.client);
          if(row.stage){const stage=element(meta,"span",row.stage);stage.className="directory-stage";stage.dataset.stage=row.stage;}
          if(row.deadline)element(meta,"span","Deadline "+row.deadline);
        }
        if (!items.length && !more){element(results,"p","No matching records.");element(results,"p",associationEngineering?"Try another search.":"Try another search or open the gallery desk to create a client or project.").className="studio-hint";}
        const loaded=results.querySelectorAll("[data-record-id]").length;
        count.textContent=loaded?loaded+" "+(loaded===1?"record":"records")+" loaded"+(next?" · more available":""):"";
        cursor = next;
        if (next)
          button(results, "More records", () => load(true)).id = "next-records";
      }
      async function refresh(force=false) {
        if(force!==true&&!keepWork()){restoreScope();return "Unsaved edits kept.";}
        results.replaceChildren();count.textContent="";clearEditor();
        filter.parentElement.hidden = kind.value !== "project";
        search.parentElement.hidden = kind.value === "studio";
        searchButton.hidden = kind.value === "studio";
        resultPanel.hidden=kind.value==="studio";grid.dataset.profile=String(resultPanel.hidden);
        searchButton.disabled=!studio.value;
        if(create){
          create.href="/desk/?"+new URLSearchParams({studio:studio.value,...(kind.value==="project"?{start:"project"}:{})});
          create.textContent=kind.value==="project"?"Create a project":"Open gallery desk";
          create.hidden=!studio.value;
        }
        saveScope();
        if(!studio.value){resultPanel.hidden=false;grid.dataset.profile="false";element(results,"p","Choose a workspace to see your directory.");return;}
        if (kind.value === "studio") await edit(studio.value,true);
        else await load(false);
      }
      const searchButton = button(controls, "Search directory", ()=>refresh());
      studio.onchange=()=>act(async ()=>{
        if(!keepWork()){restoreScope();return "Unsaved edits kept.";}
        if(scope?.studio!==studio.value){kind.value="project";search.value="";filter.value="";}
        return refresh(true);
      });
      kind.onchange=filter.onchange=()=>act(()=>refresh());
      search.oninput=()=>{if(appliedScope())clearPaginationHint();};
      search.onkeydown = (e) => {
        if (e.key === "Enter") {
          e.preventDefault();
          act(()=>refresh());
        }
      };
      await refresh(true);
      if(ticket!==epoch)return;
      if(sameOwner&&prior.studio&&!eligible)return "The previous workspace is no longer available. Choose where to work.";
      if(previous?.selectedId&&kind.value!=="studio"){
        // Only reopen the exact previously selected record if it is present
        // in the freshly authorized current result page. Never choose a
        // different record by position or silently read outside the filter.
        const available=Array.from(results.querySelectorAll("[data-record-id]")).some(b=>b.dataset.recordId===previous.selectedId);
        if(!available)return "The previously selected record is not in the current results. Adjust the search or load more records to reopen it.";
        await edit(previous.selectedId,true);
        return "Directory access refreshed. Selected record reopened.";
      }
      if(previous?.selectedId)return "Directory access refreshed. Selected record reopened.";
    });
  }
  retry.onclick=start;
  window.addEventListener("beforeunload",event=>{if(dirtyCheck()){event.preventDefault();event.returnValue="";}});
  window.addEventListener("pagehide", () => {
    epoch++;
    actor = null;busy=false;dirtyCheck=()=>false;retry.disabled=false;
    if(associationEngineering)clearAssociationIntents();
    root.replaceChildren();clearNavigation();
  });
  window.addEventListener("pageshow", start);
}
