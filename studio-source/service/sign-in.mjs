// The browser calls the shared auth routes on this origin. This Worker never handles credentials.
export function signInPage(request, path, enabled, sections = {}) {
  if (!enabled || request.method !== "GET") return null;
  const script = path === "/desk/sign-in/client.js";
  const home = path === "/desk/home/";
  if (!script && !home && path !== "/desk/sign-in/") return null;
  const navigation = [
    ["/desk/home/", "Projects", true, "overview"],
    ["/desk/", "Galleries", true, "gallery"],
    ["/desk/operations/", sections.bookingsOnly?"Bookings":"Enquiries, bookings and staff", sections.operations, "operations", sections.bookingsOnly?"Bookings &amp; calendar":null],
    ["/desk/directory/", sections.directoryOnly?"Directory":"Studio profile, clients and projects", sections.directory, "directory",sections.directoryOnly?"Studio profile, clients and projects":null],
    ["/desk/events/", sections.eventRecords?"Events":"Event QR and guest photo delivery", sections.events, "events",sections.eventRecords?"Event workspace":null],
    ["/desk/costing/", "Event costing", sections.costing, "costing"],
  ].filter(([, , shown]) => shown).map(([href, title,, module,aria]) =>
    `<li data-module="${module}"><a href="${href}"${aria?' aria-label="'+aria+'"':''}${home&&module==="overview"?' aria-current="page"':''}>${title}</a></li>`).join("");
  const title = home ? "Studio dashboard" : "Studio sign-in";
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <title>${title} | Shubhavele</title><link rel="stylesheet" href="/desk/style.css"></head>
  <body class="studio-product"><a class="studio-skip" href="#studio-main">Skip to workspace</a>
  <div class="studio-shell"><aside class="studio-rail">
  <a class="studio-brand" href="/desk/home/"><span class="studio-brand-mark"><img src="/brand/brand-symbol.webp" width="36" height="36" alt=""></span><span>Shubhavele<small>Photo Studio</small></span></a>
  <nav id="studio-nav" aria-label="Studio modules" hidden><ul>${navigation}</ul></nav>
  <a class="studio-rail-account" href="/app/">My Shubhavele account</a>
  </aside><main id="studio-main" class="studio-main" tabindex="-1">
  <header class="studio-top"><div><h1>${title}</h1><p>${home?'Manage your clients, projects and gallery deliveries.':'Use your existing Shubhavele account to open your workspace.'}</p></div></header>
  <p role="status" id="notice" class="studio-notice" aria-live="polite">Studio access has not been checked.</p>
  <p id="access-help"><a class="studio-primary" href="/app/?entry=studio">Open shared account sign-in</a></p>
  <section id="account" hidden>
    <div id="workspaces" hidden>
      <div class="studio-workspace-bar"><div><h2>Your Studio workspaces</h2><ul id="workspace-names" class="studio-plain-list"></ul></div>
      <label id="workspace-choice" hidden for="workspace-select">Switch workspace<select id="workspace-select"></select></label></div>
      <div id="workspace-actions" class="studio-account-actions" hidden><a class="studio-primary" id="new-project">Create a project</a><a id="workspace-open" class="studio-secondary studio-primary">Open gallery desk</a></div>
      <p id="evaluation-info" class="studio-evaluation" hidden></p>
      <section id="workspace-details" aria-labelledby="projects-heading" hidden>
        <dl class="studio-counts"><div><dt>Clients</dt><dd id="count-clients"></dd></div><div><dt>Projects</dt><dd id="count-projects"></dd></div><div><dt>Galleries</dt><dd id="count-galleries"></dd></div></dl>
        <p id="workspace-usage" class="studio-usage" hidden></p>
        <div class="studio-section-head"><h2 id="projects-heading">Projects</h2></div>
        <label class="studio-project-search" id="search-label" hidden>Find a project or client<input id="project-search" type="search" placeholder="Search projects" autocomplete="off"></label><p id="project-search-status" role="status" hidden></p><div id="workspace-projects" role="list" class="studio-projects"></div>
      </section>
    </div>
    <div class="studio-account-actions">
      <a id="desk" class="studio-primary" href="/desk/" hidden>Open photographer desk</a>
      <a id="overview" class="studio-primary" href="/desk/home/" hidden>Open Studio dashboard</a>
      ${sections.operations && !sections.bookingsOnly ? '<a id="apply" href="/desk/operations/" hidden>Request Studio access</a>' : ""}
      <a id="operator" href="/activate/team/" hidden>Manage Studio activation</a>
      <button id="logout" class="studio-secondary">Sign out</button>
    </div>
  </section>
  <section class="studio-signin-panel" id="signin-actions" hidden>
    <a class="studio-primary" href="/app/?entry=studio">Sign in and return to Studio</a>
    <form id="password" hidden><label>Email<input type="email" name="email" autocomplete="username" required></label>
      <label>Password<input type="password" name="password" autocomplete="current-password" required></label>
      <button>Sign in</button></form>
    <button id="google" class="studio-secondary" hidden>Continue with Google</button>
    <p><a href="/app/?entry=studio">Shared account setup, email verification and password recovery</a></p>
  </section>
  <div class="studio-account-actions"><button id="retry" class="studio-secondary">Check Studio access</button><a href="/app/">Account settings</a></div>
  <noscript><p>Open the <a href="/app/?entry=studio">shared Shubhavele sign-in</a> to continue.</p></noscript>
  </main></div><script src="/desk/sign-in/client.js" defer></script></body></html>`;
  return new Response(script ? "(" + client.toString() + ")()" : html, {
    headers: {
      "content-type":
        (script ? "text/javascript" : "text/html") + "; charset=utf-8",
      "cache-control": "private, no-store",
      "referrer-policy": "no-referrer",
      "x-content-type-options": "nosniff",
      "x-robots-tag": "noindex, nofollow",
      "content-security-policy":
        "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self'; connect-src 'self'; frame-ancestors 'none'; form-action 'none'; base-uri 'none'",
    },
  });
}

function client() {
  const $ = (id) => document.getElementById(id);
  const home = location.pathname === "/desk/home/";
  const form = $("password"),
    google = $("google"),
    account = $("account");
  const notice = (text) => {
    $("notice").textContent = text;
    $("notice").classList.toggle("studio-notice-ready",text==="Your verified account is ready."||text==="Workspace ready.");
  };
  let epoch = 0, busy = false, currentSession = null, previousWorkspace = null;
  const option = (name,id) => new Option(name,id);
  const node = (tag,text) => {const el=document.createElement(tag);if(text!==undefined)el.textContent=String(text);return el;};
  const deskHref = (studio,project,start) => '/desk/?'+new URLSearchParams({studio,...(project?{client:project.clientId,project:project.id}:{}),...(start?{start}: {})});
  const clearDetails = () => {
    $("workspace-actions").hidden=true;
    for(const id of ["workspace-open","new-project"])$(id).removeAttribute("href");
    $("workspace-details").hidden=true;$("workspace-projects").replaceChildren();
    $("project-search").value="";$("search-label").hidden=true;$("project-search-status").hidden=true;
    $("workspace-usage").hidden=true;$("workspace-usage").textContent="";
    for(const id of ["clients","projects","galleries"])$("count-"+id).textContent="";
  };
  async function loadWorkspace(ticket,studioId,session) {
    clearDetails();
    const stillCurrent=()=>ticket===epoch&&currentSession===session&&$("workspace-select").value===studioId;
    if (!studioId || !stillCurrent() || !session.studios.some(item=>item.id===studioId)) return;
    // These existing scoped destinations need only the freshly verified selected workspace;
    // the destination retains its own checks. Counts are not guessed while data loads.
    $("workspace-open").href=deskHref(studioId);$("new-project").href=deskHref(studioId,null,"project");
    $("workspace-actions").hidden=false;
    const base="/api/studios/"+encodeURIComponent(studioId);
    try {
    const [clients,projects,galleries,usage] = await Promise.all([
      ...["clients","projects","galleries"].map(kind=>fetchJson(base+"/"+kind,undefined,session.subject)),
      fetchJson(base+"/galleries?usage",undefined,session.subject).catch(()=>null)
    ]);
    if(!stillCurrent())return;
    if(!Array.isArray(clients.clients)||!Array.isArray(projects.projects)||!Array.isArray(galleries.galleries))throw Error("Workspace response unavailable");
    const names=new Map(clients.clients.map(client=>[client.id,client.name]));
    const galleryCounts=new Map();
    for(const gallery of galleries.galleries)galleryCounts.set(gallery.projectId,(galleryCounts.get(gallery.projectId)||0)+1);
    $("count-clients").textContent=clients.clients.length;$("count-projects").textContent=projects.projects.length;$("count-galleries").textContent=galleries.galleries.length;
    const list=$("workspace-projects");
    if(!projects.projects.length){
      const empty=node("div");empty.className="studio-empty";empty.append(node("h3","Start your first project"),node("p","Add a client and create a project and gallery in the gallery desk."));
      const a=node("a","Create your first project");a.className="studio-primary";a.href=deskHref(studioId,null,"project");empty.append(a);list.append(empty);
    }else{
      const projectNameCounts=new Map();
      for(const project of projects.projects)projectNameCounts.set(project.name,(projectNameCounts.get(project.name)||0)+1);
      for(const project of projects.projects){
        const row=node("article");row.className="studio-project-row";row.setAttribute("role","listitem");row.dataset.search=(project.name+" "+(names.get(project.clientId)||"")).toLocaleLowerCase();
        const clientLabel=names.get(project.clientId)||"Client unavailable";
        const title=node("div");title.append(node("h3",project.name),node("p",clientLabel));
        const n=galleryCounts.get(project.id)||0,more=node("span",n+" "+(n===1?"gallery":"galleries"));more.className="studio-project-count";
        const a=node("a","Open project");a.href=deskHref(studioId,project);a.className="studio-text-action";a.setAttribute("aria-label","Open project "+project.name+(projectNameCounts.get(project.name)>1?" for "+clientLabel:""));
        row.append(title,more,a);list.append(row);
      }
      $("search-label").hidden=false;
    }
    const allowance=usage?.allowance;
    if(allowance && Number.isFinite(allowance.storedBytes)&&Number.isFinite(allowance.limitBytes)){
      const mb=n=>n>=1000000000?Math.round(n/1000000000*100)/100+" GB":Math.round(n/1000000*10)/10+" MB";
      $("workspace-usage").textContent="Proof storage: "+mb(allowance.storedBytes)+" of "+mb(allowance.limitBytes)
        +(Number.isFinite(allowance.reservedBytes)&&allowance.reservedBytes>0?" · "+mb(allowance.reservedBytes)+" reserved":"")
        +(Number.isFinite(allowance.storedPhotos)&&Number.isFinite(allowance.limitPhotos)?". "+allowance.storedPhotos+" of "+allowance.limitPhotos+" photos"+(Number.isFinite(allowance.reservedPhotos)&&allowance.reservedPhotos>0?" ("+allowance.reservedPhotos+" reserved)":"")+".":".");
      $("workspace-usage").hidden=false;
    }
    $("workspace-details").hidden=false;
    } catch(error) {
      if(stillCurrent())clearDetails();
      throw error;
    }
  }
  const fetchJson = async (path, body, subject) => {
    // Only read requests are bounded here. Existing sign-in/out POST semantics stay unchanged.
    const deadline=body?null:new AbortController();
    const timer=deadline?setTimeout(()=>deadline.abort(),10000):null;
    try {
      const response = await fetch(path, {
        method: body ? "POST" : "GET",
        credentials: "same-origin",
        cache: "no-store",
        redirect: "error",
        headers: {...(body ? { "content-type": "application/json" } : {}),...(subject?{"x-studio-context":encodeURIComponent(subject)}:{})},
        body: body ? JSON.stringify(body) : undefined,
        ...(deadline?{signal:deadline.signal}:{}),
      });
      if (!response.ok)
        throw Object.assign(Error("Request failed"), { status: response.status });
      return await response.json();
    } finally {
      if(timer!==null)clearTimeout(timer);
    }
  };
  const hide = () => {
    $("workspaces").hidden = $("overview").hidden = true;
    if ($("apply")) $("apply").hidden = true;
    $("workspace-names").replaceChildren();$("workspace-select").replaceChildren();$("workspace-choice").hidden=true;
    $("studio-nav").hidden=true;$("evaluation-info").hidden=true;$("evaluation-info").textContent="";
    $("signin-actions").hidden=true;$("access-help").hidden=false;clearDetails();currentSession=null;
    account.hidden =
      form.hidden =
      google.hidden =
      $("desk").hidden =
      $("operator").hidden =
        true;
    form.reset();
  };
  async function refresh(ticket) {
    hide();
    const session = await fetchJson("/api/session").catch((error) => {
      if (error.status === 401) return null;
      throw error;
    });
    if (ticket !== epoch) return;
    if (session) {
      // A successful scope refresh invalidates a remembered choice that is no longer current.
      if(previousWorkspace&&(previousWorkspace.subject!==session.subject||!session.studios.some(s=>s.id===previousWorkspace.id)))previousWorkspace=null;
      currentSession=session;account.hidden = false;
      $("studio-nav").hidden=!session.studios.length;
      for(const item of $("studio-nav").querySelectorAll("[data-module]")){
        item.hidden=!!session.evaluation&&({operations:session.evaluation.bookings!==true,directory:session.evaluation.directory!==true,events:session.evaluation.eventRecords!==true,costing:true}[item.dataset.module]===true);
      }
      $("desk").hidden = !session.studios.length || home;
      $("overview").hidden = !session.studios.length || home;
      if (home && session.studios.length) {
        $("workspaces").hidden = false;
        const select=$("workspace-select");
        if(session.studios.length>1){select.append(option("Choose a workspace",""));$("workspace-choice").hidden=false;}
        for(const studio of session.studios)select.append(option(studio.name,studio.id));
        const restored=previousWorkspace?.subject===session.subject&&session.studios.some(s=>s.id===previousWorkspace.id)?previousWorkspace.id:null;
        select.value=restored||(session.studios.length===1?session.studios[0].id:"");
        const chosen=session.studios.find(item=>item.id===select.value);
        if(chosen)$("workspace-names").append(node("li",chosen.name));
        else $("workspace-names").append(node("li","Choose a workspace to see its projects."));
        const evaluation=session.evaluation;
        if(evaluation?.offerVersion==="owner-evaluation-v1"&&Number.isFinite(evaluation.expiresAt)&&Number.isFinite(evaluation.maxBytes)&&Number.isFinite(evaluation.maxPhotos)){
          $("evaluation-info").textContent="Evaluation access until "+new Date(evaluation.expiresAt*1000).toLocaleString()+". "+evaluation.maxPhotos+" proof photos, "+(evaluation.maxBytes/1e9)+" GB. Reviews are private to your signed-in account.";
          $("evaluation-info").hidden=false;
        }
        if(chosen){previousWorkspace={subject:session.subject,id:chosen.id};await loadWorkspace(ticket,chosen.id,session);}
      }
      $("operator").hidden = session.teamAdmin !== true;
      if ($("apply"))
        $("apply").hidden =
          !!session.studios.length || session.teamAdmin === true;
      notice(
        session.studios.length || session.teamAdmin
          ? "Your verified account is ready."
          : "Your account has no active Studio workspace. Open your team-issued activation link or contact the Shubhavele team.",
      );
      $("access-help").hidden=true;
      return session;
    }
    previousWorkspace=null;
    $("signin-actions").hidden=false;$("access-help").hidden=true;
    if (home) {
      notice("Sign in to check your Studio workspace access.");
      const link = document.createElement("a");
      link.href = "/desk/sign-in/";
      link.textContent = " Open Studio sign-in";
      $("notice").append(link);
      return;
    }
    const available = await fetchJson("/api/auth/capabilities");
    if (ticket !== epoch) return;
    form.hidden = available.password !== true;
    google.hidden = available.google !== true;
    notice(
      form.hidden && google.hidden
        ? "Sign-in is unavailable on this origin. Try again from your shared Shubhavele account."
        : "Use the verified Shubhavele account the team approved for Studio access.",
    );
  }
  function run(action, fallback) {
    if (busy) return;
    const ticket = ++epoch;
    busy = true;
    for (const control of document.querySelectorAll("button,input,select"))
      control.disabled = true;
    notice("Checking access…");
    (async () => {
      try {
        await action(ticket);
      } catch {
        if (ticket === epoch) {
          notice(fallback);
          $("access-help").hidden=!$("signin-actions").hidden;
        }
      } finally {
        if (ticket === epoch) {
          busy = false;
          for (const control of document.querySelectorAll("button,input,select"))
            control.disabled = false;
        }
      }
    })();
  }
  $("project-search").oninput=()=>{
    const query=$("project-search").value.trim().toLocaleLowerCase();
    let shown=0;for(const row of $("workspace-projects").querySelectorAll("[data-search]")){row.hidden=!row.dataset.search.includes(query);if(!row.hidden)shown++;}
    const status=$("project-search-status");status.hidden=!query;
    if(query)status.textContent=shown===0?"No projects match this search.":shown+" matching "+(shown===1?"project":"projects")+".";
  };
  $("workspace-select").onchange=()=>{
    const session=currentSession,id=$("workspace-select").value;
    if(!session)return;
    $("workspace-names").replaceChildren();
    const chosen=session.studios.find(item=>item.id===id);
    $("workspace-names").append(node("li",chosen?.name||"Choose a workspace to see its projects."));
    previousWorkspace=chosen?{subject:session.subject,id}:null;
    run(async ticket=>{await loadWorkspace(ticket,id,session);notice(chosen?"Workspace ready.":"Choose a workspace.");},"Could not load projects. Check Studio access and retry.");
  };
  window.addEventListener("pagehide",()=>hide());
  window.addEventListener("pageshow",event=>{if(event.persisted)run(refresh,"Could not check access. Try again.");});
  $("retry").onclick = () =>
    run(
      refresh,
      "Could not check access. Check your connection and try again.",
    );
  form.onsubmit = (event) => {
    event.preventDefault();
    const { email, password } = Object.fromEntries(new FormData(form));
    run(async (ticket) => {
      try {
        const result=await fetchJson("/api/auth/sign-in/email", {
          email,
          password,
          callbackURL: "/app/?entry=studio",
        });
        if(result?.twoFactorRedirect===true){location.assign("/app/?entry=studio");return;}
      } finally {
        form.elements.password.value = "";
      }
      const s=await refresh(ticket);
      if(s?.studios?.length&&ticket===epoch)location.replace("/desk/home/");
    }, "Sign-in failed. Check your email and password, or use shared account recovery.");
  };
  google.onclick = () =>
    run(async (ticket) => {
      const { url } = await fetchJson("/api/auth/sign-in/social", {
        provider: "google",
        callbackURL: "/app/?entry=studio",
      });
      if (ticket !== epoch) return;
      const destination = new URL(url);
      if (
        destination.origin !== "https://accounts.google.com" ||
        destination.username ||
        destination.password
      )
        throw Error("Unexpected provider");
      location.assign(destination.href);
    }, "Google sign-in could not start. Use the shared account page or try again.");
  $("logout").onclick = () =>
    run(async (ticket) => {
      hide();
      await fetchJson("/api/auth/sign-out", {});
      if (home && ticket === epoch) {
        location.replace("/desk/sign-in/");
        return;
      }
      await refresh(ticket);
    }, "Sign-out could not be confirmed. Check your connection and refresh before leaving this device.");
  document.addEventListener("visibilitychange", () => {
    if (!home) return;
    if (document.hidden) {
      epoch++;
      busy = false;
      hide();
      notice("Access will be checked when you return.");
    } else window.dispatchEvent(new Event("pageshow"));
  });
  window.addEventListener("pagehide", () => {
    epoch++;
    busy = false;
    hide();
  });
  window.addEventListener("pageshow", () => {
    busy = false;
    for (const control of document.querySelectorAll("button,input,select"))
      control.disabled = false;
    $("retry").click();
  });
}
