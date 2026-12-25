// The existing optional owner manual-event surface only. No guest page changes,
// device telemetry, direct capture or AI inference. Everything visible is the
// ordinary authenticated event/guest/proof ledger; this is not release approval.
const css=`
.studio-events .event-status[data-tone=error]{color:#862f32;background:#fff1ed;border-color:#d7a5a1}.studio-events .event-status[data-tone=success]{background:#e7eee3}
.studio-events .event-layout{display:grid;grid-template-columns:minmax(0,1.7fr) minmax(245px,1fr);gap:16px;align-items:start}
.studio-events .event-panel{min-width:0;background:var(--sp-surface);padding:clamp(16px,2vw,23px);border:1px solid var(--sp-line);border-radius:9px;overflow-wrap:anywhere}
.studio-events .event-panel h2,.studio-events .event-panel h3{margin:0 0 9px}.studio-events .event-panel p{margin:6px 0}.studio-events .event-panel .studio-section-head{margin:0 0 14px}
.studio-events .event-filter{display:grid;grid-template-columns:minmax(100px,200px) 1fr;gap:12px;align-items:end;margin:0 0 16px}
.studio-events .event-filter label{margin:0}.studio-events .event-text{font-size:13px;color:var(--sp-muted);overflow-wrap:anywhere}
.studio-events .event-history{display:grid;gap:12px}.studio-events .event-card{display:grid;gap:10px;border:1px solid var(--sp-line);background:var(--sp-surface);border-radius:8px;padding:15px;min-width:0}
.studio-events .event-card-head,.studio-events .event-actions{display:flex;justify-content:space-between;align-items:start;flex-wrap:wrap;gap:9px}.studio-events .event-actions{align-items:center;justify-content:flex-start}
.studio-events .event-card-head{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:8px}.studio-events .event-card h3,.studio-events .event-card-head>div{min-width:0;margin:0}.studio-events .event-card-head p{margin:4px 0;font-size:12px;color:var(--sp-muted)}
.studio-events .event-state{display:inline-flex;align-items:center;padding:4px 9px;border-radius:5px;border:1px solid var(--sp-control-line);color:var(--sp-accent);background:#e6eee5;font-size:12px;font-weight:650;white-space:nowrap}
.studio-events .event-state[data-state=expired]{background:#f4ead8;color:#75490d}.studio-events .event-state[data-state=closed],.studio-events .event-state[data-state=pending]{background:#f0eee8;color:var(--sp-muted)}
.studio-events .event-metrics{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));margin:0;gap:8px}
.studio-events[data-event-mode="evaluation-records"] .event-metrics{grid-template-columns:repeat(2,minmax(0,1fr));margin-bottom:10px}
.studio-events[data-event-mode="evaluation-records"] #event-create + .event-actions{margin-top:10px}.studio-events .event-proof-identity{font-size:12px;color:var(--sp-muted);overflow-wrap:anywhere}.studio-events .event-proof-identity summary{cursor:pointer;display:flex;align-items:center;min-height:44px;font-weight:600;outline-offset:3px}.studio-events .event-proof-identity summary::before{content:"+";margin-inline-end:7px}.studio-events .event-proof-identity[open] summary::before{content:"−"}
.studio-events .event-metrics>div{display:flex;flex-direction:column;padding:9px 10px;border-radius:6px;background:#edf1e9;min-width:0}.studio-events .event-metrics dt{font-size:12px;color:var(--sp-muted);line-height:1.3}
.studio-events .event-metrics dd{order:-1;margin:0 0 2px;font-size:20px;font-weight:680;font-variant-numeric:tabular-nums;word-break:break-word}
.studio-events .event-warning{padding:11px;border-radius:7px;background:#f7edd7;border:1px solid #c9b788;color:#4e391d;font-size:13px}
.studio-events .event-panel form{display:grid;gap:8px}.studio-events .event-panel form label{margin:4px 0}.studio-events .event-field-error{color:#862f32;font-size:13px;margin:0!important}.studio-events [aria-invalid=true]{border-color:#862f32!important}.studio-events .event-setup-actions{display:flex;flex-wrap:wrap;gap:8px;align-items:center}.studio-events .event-recovery{display:grid;gap:8px;margin:10px 0}.studio-events .event-recovery button{justify-self:start}
.studio-events .event-panel button,.studio-events .event-panel .studio-primary{min-height:44px;max-width:100%;width:auto;white-space:normal;overflow-wrap:anywhere;text-align:center}
.studio-events .event-panel input,.studio-events .event-panel select{border-color:var(--sp-control-line);min-width:0;max-width:100%;font-size:16px}
.studio-events .event-toggle{display:flex;align-items:center;gap:10px;min-height:44px;margin:4px 0!important}
.studio-events .event-toggle input[type=checkbox]{width:21px;height:21px;min-height:21px;margin:0;flex:none;accent-color:var(--sp-accent)}
.studio-events .event-link-field{display:block;min-width:0}.studio-events .event-link-field input{font-size:12px}
.studio-events .event-manage{display:grid;gap:16px;min-width:0}.studio-events .event-manage-head{display:grid;grid-template-columns:minmax(0,1.7fr) minmax(245px,1fr);gap:16px;align-items:start}
.studio-events .event-access-card{display:grid;gap:10px}.studio-events .event-access-card img{width:148px;height:148px;object-fit:contain;padding:6px;background:#fff;border:1px solid var(--sp-line);border-radius:6px}
.studio-events .event-link-actions{display:flex;gap:8px;flex-wrap:wrap;align-items:center}.studio-events .event-access-card .event-link-field{margin:0}
.studio-events .event-close{color:#862f32!important;background:#fff!important;border-color:#ad6868!important}
.studio-events .event-request-area{display:grid;gap:12px}
.studio-events .event-request-form{display:grid!important;grid-template-columns:minmax(0,1fr) auto;gap:10px!important;align-items:end}
.studio-events .event-request-form label{margin:0!important}.studio-events .event-request-form button{justify-self:start}
.studio-events .event-proof-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:13px;min-width:0}
.studio-events .event-proof{display:grid;gap:9px;align-content:start;padding:11px;border:1px solid var(--sp-line);border-radius:8px;min-width:0}
.studio-events .event-proof-frame{aspect-ratio:4/3;background:#edf1e9;border-radius:5px;display:grid;place-items:center;overflow:hidden;min-width:0;text-align:center;color:var(--sp-muted);font-size:12px}
.studio-events .event-proof-frame img{width:100%;height:100%;object-fit:contain;max-height:255px}
.studio-events .event-proof h3{margin:0;font-size:14px;overflow-wrap:anywhere}.studio-events .event-proof .event-actions{display:grid;grid-template-columns:1fr;gap:7px;min-width:0}
.studio-events .event-proof .event-actions button{width:100%;justify-content:center}.studio-events .event-proof .event-toggle{font-size:13px}
.studio-events .event-proof .event-state{justify-self:start}
.studio-events .event-top-actions{display:flex;align-items:center;gap:8px;flex-wrap:wrap}.studio-events #create-title{scroll-margin-top:18px}.studio-events .event-footnote{color:var(--sp-muted);font-size:12px;margin-top:18px}
@media(max-width:1080px){.studio-events .event-proof-grid{grid-template-columns:repeat(2,minmax(0,1fr))}}
@media(max-width:800px){.studio-events .event-layout,.studio-events .event-manage-head{grid-template-columns:1fr}.studio-events .event-panel{padding:15px}.studio-events .event-proof-grid{grid-template-columns:repeat(2,minmax(0,1fr))}}
@media(max-width:480px){.studio-events .studio-rail{padding:9px 14px;gap:5px}.studio-events .studio-brand{flex:1 1 auto;min-width:135px}.studio-events .studio-rail nav a{font-size:13px;padding:6px 10px}.studio-events .event-filter{grid-template-columns:1fr;gap:5px;margin-bottom:11px}.studio-events .event-panel{padding:14px}.studio-events .event-card{gap:7px;padding:12px}.studio-events .event-card-head p{margin:2px 0}.studio-events .event-card .event-text{margin:2px 0}.studio-events .event-top-actions{gap:7px}.studio-events .event-top-actions button{padding:9px 12px}.studio-events .studio-notice{margin:11px 0;padding:10px 13px}.studio-events .event-panel .studio-section-head{margin-bottom:10px}.studio-events .event-metrics{gap:6px}.studio-events .event-metrics>div{padding:8px 7px}.studio-events .event-metrics dd{font-size:18px}.studio-events .event-request-form{grid-template-columns:1fr}.studio-events .event-proof-grid{grid-template-columns:1fr}.studio-events .event-proof-frame img{max-height:220px}.studio-events .event-actions{gap:7px}}
@media(max-width:350px){.studio-events .event-metrics dt{font-size:11px}.studio-events .event-card{padding:12px}.studio-events .studio-rail nav a{font-size:12px;padding-inline:8px}}
@media(prefers-reduced-motion:reduce){.studio-events *{scroll-behavior:auto!important;animation:none!important;transition:none!important}}
`;

export function eventOwnerPage(path,internalOnly=false){
 const types={"/desk/events/":"text/html","/desk/events/app.js":"text/javascript","/desk/events/style.css":"text/css"};
 if(!Object.hasOwn(types,path))return null;
 const html=`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${internalOnly?"Event workspace":"Event photo releases"} · Shubhavele</title><link rel="stylesheet" href="/desk/style.css"><link rel="stylesheet" href="/desk/events/style.css"></head>
 <body class="studio-product studio-events" data-event-mode="${internalOnly?"evaluation-records":"manual"}"><a class="studio-skip" href="#studio-main">Skip to event workspace</a><div class="studio-shell"><aside class="studio-rail"><a class="studio-brand" href="/desk/"><span class="studio-brand-mark"><img src="/brand/brand-symbol.webp" width="36" height="36" alt=""></span><span>Shubhavele<small>Photo Studio</small></span></a><nav aria-label="Studio modules"><ul>${internalOnly?'<li><a href="/desk/home/">Overview</a></li>':""}<li><a href="/desk/">Galleries</a></li><li><a href="/desk/events/" aria-current="page">${internalOnly?"Events":"Event releases"}</a></li></ul></nav><a class="studio-rail-account" href="/app/">My Shubhavele account</a></aside>
 <main class="studio-main" id="studio-main" tabindex="-1"><header class="studio-top"><div><h1>${internalOnly?"Event workspace":"Event photo releases"}</h1><p>${internalOnly?"Private evaluation event records · no guest links, camera connection or AI matching.":"Manual proof release · camera connection and AI matching not enabled here."}</p></div><div class="event-top-actions"><button id="event-new-jump" type="button" hidden>New event</button><button class="studio-secondary" id="refresh" type="button">Refresh access</button></div></header>
 <p id="event-status" class="studio-notice event-status" role="status" aria-live="polite">Checking Studio owner access…</p><p id="event-signin" hidden><a href="/app/?entry=studio" class="studio-primary">Sign in to your account</a></p>
 <section id="event-content" hidden>
 <div id="event-list" class="event-layout"><section class="event-panel" aria-labelledby="event-list-heading"><div class="studio-section-head"><h2 id="event-list-heading" tabindex="-1">Your events</h2></div><div class="event-filter"><label for="event-filter">Status<select id="event-filter"><option value="">All events</option><option value="open">Open</option><option value="closed">Closed</option><option value="expired">Expired</option></select></label><p id="event-count" class="event-text" aria-live="polite"></p></div><div id="event-history" class="event-history"></div><div class="event-actions"><button type="button" class="studio-secondary" id="event-more" hidden>Load earlier events</button></div></section>
 <section class="event-panel" aria-labelledby="create-title"><h2 id="create-title" tabindex="-1">${internalOnly?"Create an event record":"Create an event link"}</h2><p class="event-text">Choose the latest saved gallery revision. An event stays pinned to its revision and review window; these cannot be edited here.</p><form id="event-create" novalidate><label for="event-gallery">Gallery revision<select id="event-gallery" required aria-describedby="event-gallery-info event-gallery-error"></select></label><p id="event-gallery-error" class="event-field-error" role="alert" hidden></p><p id="event-gallery-info" class="event-text"></p><label for="event-minutes">${internalOnly?"Review window in minutes":"Link lifetime in minutes (1–1440)"}<input id="event-minutes" type="number" min="1" max="1440" step="1" required inputmode="numeric" aria-describedby="record-window-note event-minutes-error"></label><p id="event-minutes-error" class="event-field-error" role="alert" hidden></p><p id="record-window-note" class="event-text">${internalOnly?"The window must end within your evaluation access. This creates a private event record, not a guest link.":"Guests must sign in and submit a manual request. A QR code does not grant access to any proof."}</p><p id="event-draft-state" class="event-text" role="status" hidden></p><div class="event-setup-actions"><button id="event-create-button" type="submit">${internalOnly?"Create record":"Create event"}</button><button id="event-clear-setup" class="studio-secondary" type="button" hidden>Clear setup</button></div></form><div id="event-create-recovery" class="event-warning event-recovery" hidden><p id="event-create-recovery-text" role="status"></p><button id="event-review-history" type="button" class="studio-secondary">Review event history</button></div><div class="event-actions"><a id="event-open-gallery" class="studio-primary studio-secondary" href="/desk/">Import proofs in gallery</a></div><p id="event-create-empty" class="event-text" hidden>Save a gallery revision in the gallery desk before creating an event.</p></section></div>
 <div id="event-manage" class="event-manage" hidden></div>
 <p class="event-warning" id="event-capture-boundary">${internalOnly?"Internal planning and proof status only. Camera connection, upload queues, AI matching and guest delivery are not connected here. Proof records are saved metadata for the pinned gallery revision, not a guarantee of object availability. Verify sample previews or import proofs through the gallery desk.":"Manual photo release only. Camera connection, upload-queue progress and AI matching are not connected to this desk. Proof records count saved metadata for the chosen revision. Visible grants count access permissions, not successful downloads or verified object availability. Import proofs in the gallery desk and verify each preview before release."}</p>
 <p class="event-footnote">${internalOnly?"Evaluation event records are retained after closure and expiry. The evaluation lease controls account access. No guest tokens, links, release or biometric processing are created here. Use sample photos and project details only.":"Closing an event, withdrawing a request or suppressing a proof stops future access; copies a guest already downloaded cannot be recalled. No original files or biometric data are processed here."}</p></section><noscript><p>Enable JavaScript to manage your private event records.</p></noscript></main></div><script src="/desk/events/app.js" defer></script></body></html>`;
 const body=path.endsWith(".css")?css:path.endsWith(".js")?"("+ownerClient.toString()+")()":html;
 return new Response(body,{headers:{
  "content-type":types[path]+"; charset=utf-8","cache-control":"private, no-store","referrer-policy":"no-referrer",
  "x-content-type-options":"nosniff","x-robots-tag":"noindex, nofollow",
  "content-security-policy":"default-src 'none';script-src 'self';connect-src 'self';img-src 'self' blob: data:;style-src 'self';frame-ancestors 'none';base-uri 'none';form-action 'none'"
 }});
}

function ownerClient(){
 const $=id=>document.getElementById(id),content=$("event-content"),list=$("event-list"),manage=$("event-manage"),status=$("event-status"),refresh=$("refresh");
 const filter=$("event-filter"),history=$("event-history"),gallerySelect=$("event-gallery"),minutes=$("event-minutes"),form=$("event-create"),createButton=$("event-create-button");
 const UUID=/^[a-f0-9-]{36}$/;
 const internal=document.body.dataset.eventMode==="evaluation-records",rootApi=internal?"events/":"events";let maxMinutes=1440;
 let actor=null,epoch=0,busy=false,galleries=[],rows=[],next=null,code="",ticket="",verified="",cursor="",urls=[],expiryTimer,listTimer,lastFilter="",focusAfter=null,selection=null,selectionInitialized=false,draftTouched=false,selectionNotice="",pendingCreate=null,needsRefresh=false,refreshWhenIdle=false;
 function node(parent,tag,text,cls){const el=document.createElement(tag);if(text!==undefined)el.textContent=String(text);if(cls)el.className=cls;parent.append(el);return el;}
 function button(parent,label,run,cls="studio-secondary"){const b=node(parent,"button",label,cls);b.type="button";b.onclick=run;return b;}
 function say(message,tone="ready"){if(status.textContent!==message)status.textContent=message;status.dataset.tone=tone;}
 function leaveGuard(e){e.preventDefault();e.returnValue=true;}
 function updateLeaveGuard(){window.removeEventListener("beforeunload",leaveGuard);if(draftTouched||pendingCreate)window.addEventListener("beforeunload",leaveGuard);}
 function fieldError(input,id,message=""){
  const note=$(id);if(note.textContent!==message)note.textContent=message;note.hidden=!message;
  if(message)input.setAttribute("aria-invalid","true");else input.removeAttribute("aria-invalid");
 }
 function clearDraftScope(){selection=null;selectionInitialized=false;draftTouched=false;selectionNotice="";pendingCreate=null;needsRefresh=false;refreshWhenIdle=false;
  minutes.value="";fieldError(gallerySelect,"event-gallery-error");fieldError(minutes,"event-minutes-error");
  $("event-draft-state").textContent="";$("event-draft-state").hidden=true;$("event-create-recovery-text").textContent="";$("event-create-recovery").hidden=true;$("event-clear-setup").hidden=true;updateLeaveGuard();}
 function cleanMedia(){clearTimeout(expiryTimer);for(const u of urls)URL.revokeObjectURL(u);urls=[];manage.replaceChildren();}
 function clearSensitive(){clearDraftScope();focusAfter=null;clearTimeout(listTimer);epoch++;actor=null;busy=false;galleries=[];rows=[];next=null;code=ticket=verified=cursor="";cleanMedia();history.replaceChildren();gallerySelect.replaceChildren();minutes.value="";filter.value="";content.hidden=true;content.inert=false;refresh.disabled=false;lastFilter="";$("event-new-jump").hidden=true;}
 function denied(e){return [401,403].includes(e?.status);}
 function lock(e){clearSensitive();$("event-signin").hidden=e?.status!==401;say(e?.status===401?"Sign in with your verified Studio owner account.":"Studio owner access could not be verified. Refresh to check access.","error");}
 async function api(path,body,blob=false,subject=actor){
  const headers={Accept:blob?"image/png":"application/json"};if(subject)headers["x-studio-context"]=subject;if(body)headers["content-type"]="application/json";
  const r=await fetch("/api/"+path,{method:body?"POST":"GET",headers,credentials:"same-origin",cache:"no-store",redirect:"error",...(body?{body:JSON.stringify(body)}:{})});
  if(!r.ok){const e=Error("Access or request unavailable.");e.status=r.status;throw e;}
  if(blob){const file=await r.blob();if(file.type.split(";")[0]!=="image/png"||!file.size||file.size>4*1024*1024){const e=Error("Proof unavailable.");e.status=503;throw e;}return file;}
  const data=await r.json().catch(()=>null);if(!data||typeof data!=="object")throw Error("Response could not be confirmed.");return data;
 }
 function same(id,subject){return id===epoch&&subject===actor;}
 // The workspace is inert while fresh access or the current record is loading.
 // Focusing within it before the operation settles silently loses keyboard focus.
 function deferFocus(target){focusAfter=target;}
 function focusHistory(selected=""){
  const card=Array.from(history.querySelectorAll(".event-card")).find(el=>el.dataset.code===selected);
  deferFocus(card?.querySelector("button")||$("event-list-heading"));
 }
 async function run(action,message="Checking access…",moveFocus=true){
  if(busy)return;
  const priorFocus=document.activeElement;focusAfter=null;busy=true;content.inert=true;refresh.disabled=true;say(message);
  const id=epoch;
  try{await action(id);}
  catch(e){if(id!==epoch)return;if(denied(e)){lock(e);return;}say(e.status===404?"This event or request is no longer available. Refresh access.":"Connection or response unavailable. Refresh access before retrying.","error");}
  finally{if(id===epoch){
    busy=false;content.inert=false;refresh.disabled=false;
    if(refreshWhenIdle&&actor&&document.visibilityState==="visible"){refreshWhenIdle=false;focusAfter=null;void openAccess();return;}
    // Failed reads may leave the prior retry action available with no new target.
    const target=focusAfter??priorFocus;focusAfter=null;
    const active=document.activeElement;
    // Do not pull focus back if the person used another visible control while waiting.
    if(moveFocus&&(active===priorFocus||active===document.body||active===document.documentElement)&&document.visibilityState==="visible"&&target?.isConnected&&!target.closest("[hidden],[inert]")&&!target.matches(":disabled")&&target.getClientRects().length)target.focus();
   }}
 }
 function validEvent(row){return row&&UUID.test(row.code)&&["open","closed","expired"].includes(row.state)&&Number.isSafeInteger(row.until)&&row.until>0&&
  ["studio","gallery","project","studioId","projectId","gallery_id"].every(k=>typeof row[k]==="string")&&["version","revisionItems","proofRecords",...(internal?["createdAt"]:["activeRequests","visibleGrants","downloadGrants"])].every(k=>Number.isSafeInteger(row[k])&&row[k]>=0)&&row.proofRecords<=row.revisionItems&&(internal?((row.closedAt===null||Number.isSafeInteger(row.closedAt))&&(row.state==="closed")===(row.closedAt!==null)&&row.until>row.createdAt):row.downloadGrants<=row.visibleGrants);}
 function scopeHref(g){return "/desk/?"+new URLSearchParams({studio:g.studioId,project:g.projectId,gallery:g.gallery_id||g.id});}
 function time(n){return new Date(n*1000).toLocaleString();}
 const deviceZone=Intl.DateTimeFormat().resolvedOptions().timeZone;
 function localTime(n){return time(n)+" ("+(deviceZone||"device local time")+")";}
 function badge(parent,state){const el=node(parent,"span",state==="open"?(internal?"Open record":"Open"):state==="closed"?"Closed":"Expired","event-state");el.dataset.state=state;return el;}
 function metrics(parent,row){
  const dl=node(parent,"dl",undefined,"event-metrics");
  for(const [value,label] of (internal?[[row.proofRecords+" / "+row.revisionItems,"Proof records"],[row.revisionItems-row.proofRecords,"Items without proof"]]:[[row.proofRecords+" / "+row.revisionItems,"Proof records"],[row.activeRequests,"Active requests"],[row.visibleGrants,"Visible grants"]])){
   const cell=node(dl,"div");node(cell,"dt",label);node(cell,"dd",value);
  }
  return dl;
 }
 function showList(){cleanMedia();code=ticket=verified=cursor="";list.hidden=false;manage.hidden=true;$("event-new-jump").hidden=content.hidden;}
 function galleryKey(g){return g?{galleryId:g.id,studioId:g.studioId,projectId:g.projectId,version:g.version}:null;}
 function sameGallery(g,key){return !!g&&!!key&&(g.id??g.gallery_id)===key.galleryId&&g.studioId===key.studioId&&g.projectId===key.projectId&&g.version===key.version;}
 function pendingMatches(row){return pendingCreate&&sameGallery(row,pendingCreate.key);}
 function updateDraftStatus(){
  const notice=draftTouched?(pendingCreate?"Setup retained until the previous creation is resolved.":"Not created yet. Unsaved setup is kept in this tab while the same account is verified."):"";
  const draftNote=$("event-draft-state");if(draftNote.textContent!==notice)draftNote.textContent=notice;draftNote.hidden=!notice;
  $("event-clear-setup").hidden=!draftTouched||!!pendingCreate;
  const recovery=$("event-create-recovery"),message=$("event-create-recovery-text");
  recovery.hidden=!pendingCreate&&!needsRefresh;
  const recoveryMessage=pendingCreate?(pendingCreate.kind==="confirmed"?"Creation confirmed for event "+pendingCreate.code.slice(0,8)+". Refresh access to read that exact record; do not submit another creation.":
    "An earlier creation could not be confirmed. Review event history for the selected gallery and revision. Matching records may be on another page; a missing record does not prove the request did not succeed. Do not repeat it."):
    needsRefresh?"The request was not accepted. Refresh access and confirm the current gallery revision before starting again.":"";
  if(message.textContent!==recoveryMessage)message.textContent=recoveryMessage;
  gallerySelect.disabled=!!pendingCreate;minutes.disabled=!!pendingCreate;
  createButton.disabled=!!pendingCreate||needsRefresh||(internal&&!maxMinutes);
  updateLeaveGuard();
 }
 function showGalleryInfo(){
  const selected=galleries.find(g=>sameGallery(g,selection));
  const project=selected&&rows.find(row=>row.studioId===selected.studioId&&row.projectId===selected.projectId)?.project;
  $("event-gallery-info").textContent=selected?(selected.proofRecords+" of "+selected.revisionItems+" proof records in revision "+selected.version+". Only that revision is used. "+(project?"Project: "+project+". ":"")+"Confirm the project in the gallery desk."):"Select an owned gallery with a saved revision.";
  $("event-open-gallery").href=selected?scopeHref(selected):"/desk/";
  if(internal){
    minutes.max=String(Math.max(1,maxMinutes));
    $("record-window-note").textContent=maxMinutes>0?"Up to "+maxMinutes+" minutes remain for a review window. This creates an internal record only, without guest links.":"Less than one minute of evaluation access remains. A new review window cannot be created.";
  }
  updateDraftStatus();
 }
 function renderGalleries(){
  if(!selectionInitialized){selectionInitialized=true;selection=galleries.length===1?galleryKey(galleries[0]):null;}
  let selected=galleries.find(g=>sameGallery(g,selection));
  if(selection&&!selected){selection=null;selectionNotice="The selected gallery revision changed or is no longer available. Choose a current revision before creating an event.";fieldError(gallerySelect,"event-gallery-error",selectionNotice);}
  gallerySelect.replaceChildren(new Option("Choose a gallery revision",""));
  for(const g of galleries){
   const project=rows.find(row=>row.studioId===g.studioId&&row.projectId===g.projectId)?.project;
   const repeated=galleries.some(other=>other.id!==g.id&&other.studioId===g.studioId&&other.name===g.name);
   gallerySelect.add(new Option((internal?"":g.studio+" · ")+(project?project+" · ":"")+(repeated?"Project ref "+g.projectId.slice(0,8)+" · ":"")+g.name+" · v"+g.version,g.id));
  }
  gallerySelect.value=selected?.id||"";
  form.hidden=galleries.length===0;$("event-create-empty").hidden=galleries.length!==0;
  showGalleryInfo();
 }
 function renderRecoveryChoice(parent,summary){
  if(pendingCreate?.kind!=="unknown"||!pendingMatches(summary))return;
  const panel=node(parent,"div",undefined,"event-warning event-recovery");
  node(panel,"p","This existing event matches the earlier selected gallery and revision. It does not identify the earlier request. You can use this record instead of repeating creation.");
  button(panel,"Use this existing event",()=>{
   if(busy||pendingCreate?.kind!=="unknown"||!pendingMatches(summary)||code!==summary.code)return;
   if(!confirm("Use this existing event instead? This does not confirm the previous request. No new event is created and no other records are changed."))return;
   pendingCreate=null;draftTouched=false;minutes.value="";renderGalleries();panel.remove();parent.querySelector("h2")?.focus();say("Using this existing event. The earlier creation was not confirmed; no request was repeated.");
  });
 }
 function verifyReceipt(summary){
  if(pendingCreate?.kind!=="confirmed"||pendingCreate.code!==summary.code)return;
  if(!pendingMatches(summary))throw Error("Event creation receipt did not match the selected revision.");
  pendingCreate=null;draftTouched=false;minutes.value="";renderGalleries();
 }
 function renderHistory(serverNow){
  clearTimeout(listTimer);history.replaceChildren();
  $("event-count").textContent=rows.length+" shown"+(next?" · more available":"")+" · checked "+time(serverNow);
  $("event-more").hidden=!next;
  if(!rows.length)node(history,"p",internal?"No matching event records. Create a private record or choose another status.":"No matching event records. Create an event link or choose another status.","event-text");
  for(const r of rows){
   // For a long-open list never imply a stale timer is proof of access.
   const state=r.state==="open"&&r.until<=serverNow?"expired":r.state,card=node(history,"article",undefined,"event-card");
   card.dataset.code=r.code;const header=node(card,"div",undefined,"event-card-head"),text=node(header,"div");
   const heading=node(text,"h3",r.gallery);heading.tabIndex=-1;node(text,"p",r.studio+" · "+r.project);badge(header,state);
   node(card,"p","Pinned revision "+r.version+" · Event "+r.code.slice(0,8),"event-text");
   node(card,"p",(state==="open"?(internal?"Review until ":"Ends "):state==="closed"?(internal?"Closed ":"Scheduled expiry "):"Expired ")+localTime(internal&&state==="closed"?r.closedAt:r.until),"event-text");
   if(state==="open"){const action=button(card,internal?"Open record":"Manage event",()=>openEvent(r),"studio-primary");action.setAttribute("aria-label",(internal?"Open record ":"Manage event ")+r.gallery+" · "+r.code.slice(0,8));}
   metrics(card,r);if(!internal)node(card,"p",r.downloadGrants+" download-enabled grants","event-text");
   const latest=galleries.find(g=>g.id===r.gallery_id);
   if(state==="open"&&latest&&latest.version!==r.version)node(card,"p","Latest gallery revision "+latest.version+" is separate; this event stays pinned to "+r.version+".","event-text");
   if(pendingCreate?.kind==="unknown"&&pendingMatches(r))node(card,"p","Matches the earlier selected gallery and revision; not proof of which request created it.","event-text");
   if(state!=="open")node(card,"p",internal?"Historical event record retained. No guest access is available.":"No future guest access. Historical event record retained.","event-text");
  }
  const upcoming=rows.filter(r=>r.state==="open"&&r.until>serverNow).map(r=>r.until);
  if(upcoming.length){const delay=(Math.min(...upcoming)-serverNow)*1000;listTimer=setTimeout(()=>{if(!busy&&!code&&actor)openAccess();},Math.max(0,delay));}
 }
 async function readList(id,{append=false}={}){
  const subject=actor,params=new URLSearchParams();
  if(filter.value)params.set("historyState",filter.value);
  if(append&&next){params.set("beforeUntil",String(next.until));params.set("beforeCode",next.code);}
  const data=await api(rootApi+(params.size?"?"+params:""));
  if(!same(id,subject))return false;
  if((internal&&(data.internalOnly!==true||!Number.isSafeInteger(data.maxMinutes)||data.maxMinutes<0||data.maxMinutes>1440))||!Number.isSafeInteger(data.ownedStudioCount)||data.ownedStudioCount<0||!Array.isArray(data.galleries)||!Array.isArray(data.history)||!Number.isSafeInteger(data.serverNow)||
    data.history.some(row=>!validEvent(row))||data.galleries.some(g=>!g||![g.id,g.name,g.studio,g.studioId,g.projectId].every(x=>typeof x==="string"&&x.length>0)||!Number.isSafeInteger(g.version)||g.version<1||!Number.isSafeInteger(g.revisionItems)||g.revisionItems<0||!Number.isSafeInteger(g.proofRecords)||g.proofRecords<0||g.proofRecords>g.revisionItems)||
    (data.historyNext!==null&&(!UUID.test(data.historyNext?.code)||!Number.isSafeInteger(data.historyNext?.until))))throw Error("Event list could not be verified.");
  if(!data.ownedStudioCount){clearSensitive();say(internal?"Internal event records require an active owner evaluation.":"Event releases require an active Studio owner account. Open your gallery desk for other permitted work.","error");return false;}
  if(internal)maxMinutes=data.maxMinutes;
  galleries=data.galleries;needsRefresh=false;
  if(append)rows.push(...data.history.filter(row=>!rows.some(old=>old.code===row.code)));else rows=data.history;
  next=data.historyNext;lastFilter=filter.value;
  if(pendingCreate?.kind==="confirmed"){const historical=rows.find(row=>row.code===pendingCreate.code&&row.state!=="open");if(historical)verifyReceipt(historical);}
  renderGalleries();renderHistory(data.serverNow);content.hidden=false;return true;
 }
 function resetManage(){code=ticket=verified=cursor="";showList();}
 function backToEvents(){
  const selected=code;
  return run(async id=>{resetManage();if(await readList(id)&&id===epoch){focusHistory(selected);say("Event records refreshed.");}});
 }
 async function openAccess({focus=false}={}){
  if(busy)return;
  const was=actor,oldCode=code,oldTicket=ticket;verified="";cleanMedia();content.hidden=true;$("event-new-jump").hidden=true;
  await run(async id=>{
   $("event-signin").hidden=true;
   const session=await api("session",undefined,false,null);if(id!==epoch)return;
   if(typeof session.subject!=="string"||!Array.isArray(session.studios)||(internal?session.evaluation?.eventRecords!==true||session.evaluation.publicEvents!==false||session.teamAdmin!==false||session.studios.length!==1:!!session.evaluation))throw Object.assign(Error("Owner access unavailable."),{status:403});
   const subject=encodeURIComponent(session.subject);
   if(was&&was!==subject){clearDraftScope();galleries=[];rows=[];next=null;resetManage();gallerySelect.replaceChildren();filter.value="";}
   actor=subject;
   if(!await readList(id))return;
   if(was===subject&&(oldCode||pendingCreate?.kind==="confirmed")){code=pendingCreate?.kind==="confirmed"?pendingCreate.code:oldCode;ticket=code===oldCode?oldTicket:"";cursor="";try{await readManage(id);if(id!==epoch)return;say(internal?"Internal event record refreshed.":"Event access refreshed. Verify the request code before releasing a proof.");return;}catch(e){if(denied(e))throw e;if(e.status!==404)throw e;resetManage();}}
   showList();focusHistory();say(internal?"Owner evaluation verified. Open an event record or create a private review window.":"Owner workspace verified. Manage an open event or create a private event link.");
  },"Checking access…",focus);
 }
 async function openEvent(row){
  if(!UUID.test(row.code))return;
  await run(async id=>{code=row.code;ticket=verified=cursor="";try{await readManage(id);if(id===epoch)say(internal?"Private event record opened. Review the pinned gallery proof status.":"Verify a guest request code before selecting any proofs.");}catch(e){if(e.status!==404)throw e;resetManage();if(await readList(id)&&id===epoch){focusHistory();say("Event access ended. Event records refreshed.","error");}}});
 }
 function expired(id){
  if(id!==epoch)return;cleanMedia();resetManage();content.hidden=true;say(internal?"Event review window expired. Refresh to see the retained record.":"Event access expired. Refresh to see the retained event record.","error");
  epoch++;busy=false;content.inert=false;refresh.disabled=false;openAccess();
 }
 function linkIsValid(link){try{const u=new URL(link);return u.origin===location.origin&&u.pathname==="/photos/"&&u.hash==="#"+code&&!u.search;}catch{return false;}}
 async function readManage(id){
  if(internal)return readInternal(id);
  const selected=code,subject=actor,params=new URLSearchParams({explicit:"1"});
  if(ticket)params.set("ticket",ticket);if(ticket&&cursor)params.set("after",cursor);
  const info=await api("events/"+selected+"/manage?"+params);
  if(!same(id,subject)||selected!==code)return;
  if(!validEvent(info.summary)||info.summary.code!==selected||info.summary.state!=="open"||!Number.isSafeInteger(info.serverNow)||
     info.until!==info.summary.until||!linkIsValid(info.link)||typeof info.qr!=="string"||!/^data:image\/svg\+xml;base64,[A-Za-z0-9+/=]+$/.test(info.qr)||info.qr.length>200000||
     !Array.isArray(info.assets)||info.assets.some(r=>typeof r?.asset!=="string"||!r.asset||r.asset.length>128||typeof r.fileName!=="string"||![null,0,1].includes(r.download)||![null,0,1].includes(r.suppressed))||
     (info.ticket!==null&&info.ticket!==ticket)||(info.next!==null&&typeof info.next!=="string"))throw Error("Event response could not be verified.");
  if(info.until<=info.serverNow){expired(id);return;}
  if(info.ticket!==ticket)verified="";
  verifyReceipt(info.summary);
  cleanMedia();list.hidden=true;manage.hidden=false;$("event-new-jump").hidden=true;
  expiryTimer=setTimeout(()=>expired(id),Math.max(0,(info.until-info.serverNow)*1000));
  const back=node(manage,"div",undefined,"event-actions");button(back,"All events",backToEvents);
  const head=node(manage,"div",undefined,"event-manage-head");
  const overview=node(head,"section",undefined,"event-panel");
  const cardHead=node(overview,"div",undefined,"event-card-head"),context=node(cardHead,"div");
  const title=node(context,"h2",info.summary.gallery);title.tabIndex=-1;
  node(context,"p",info.summary.studio+" · "+info.summary.project);badge(cardHead,"open");
  node(overview,"p","Pinned revision "+info.summary.version+" · Event "+selected.slice(0,8),"event-text");
  node(overview,"p","Available until "+localTime(info.until),"event-text");
  metrics(overview,info.summary);node(overview,"p",info.summary.downloadGrants+" download-enabled grants","event-text");
  const latest=galleries.find(g=>g.id===info.summary.gallery_id);if(latest&&latest.version!==info.summary.version)node(overview,"p","Newer gallery revision "+latest.version+" is separate. This event remains pinned to revision "+info.summary.version+".","event-warning");
  renderRecoveryChoice(overview,info.summary);
  const quick=node(overview,"div",undefined,"event-actions");
  const requestLink=node(quick,"a","Find a guest request","studio-primary");requestLink.href="#event-guest-request";
  const galleryLink=node(quick,"a","Open gallery desk (current revision)","studio-text-action");galleryLink.href=scopeHref(info.summary);
  const access=node(head,"section",undefined,"event-panel event-access-card");
  node(access,"h2","Private event QR");node(access,"p","The QR identifies this event only. A verified request and an explicit release are required before any proof is visible.","event-text");
  const qr=node(access,"img");qr.src=info.qr;qr.alt="Event QR";
  const linkLabel=node(access,"label","Event access link","event-link-field");const link=node(linkLabel,"input");link.readOnly=true;link.value=info.link;
  const actions=node(access,"div",undefined,"event-link-actions");
  button(actions,"Copy event link",async()=>{try{await navigator.clipboard.writeText(info.link);if(same(id,subject)&&code===selected)say("Event link copied. Share it only with the intended event guests.");}catch{if(same(id,subject)&&code===selected){link.focus();link.select();say("Select and copy the event link.");}}});
  const close=button(actions,"Close event",()=>{if(confirm("Close this event for "+info.summary.gallery+" (revision "+info.summary.version+")? All future guest access will stop. Existing downloaded copies cannot be recalled."))mutate("close",{},"Event closed.",true);},"studio-secondary event-close");
  close.dataset.action="close";
  const requests=node(manage,"section",undefined,"event-panel event-request-area");const requestTitle=node(requests,"h2","Manual guest request");requestTitle.id="event-guest-request";requestTitle.tabIndex=-1;
  node(requests,"p","Ask the guest for their request code directly. Do not release photos by guessing an identity. This desk does not use face matching.","event-text");
  const finder=node(requests,"form",undefined,"event-request-form"),label=node(finder,"label","Guest request code"),input=node(label,"input");
  input.name="ticket";input.value=ticket;input.pattern="[a-f0-9-]{36}";input.required=true;input.autocomplete="off";input.spellcheck=false;
  const search=node(finder,"button","Find request");search.type="submit";
  finder.onsubmit=e=>{e.preventDefault();if(!UUID.test(input.value.trim())){input.reportValidity();return;}run(async id=>{ticket=input.value.trim();verified=cursor="";await readManage(id);if(id===epoch)say("Request lookup refreshed.");});};
  if(!info.ticket){node(requests,"p",ticket?"No active request matches that code. Check it with the guest and try again.":"No request selected. Enter a code directly from the guest.","event-text");deferFocus(title);return;}
  const result=node(requests,"div");node(result,"h3","Verified-account request");
  node(result,"p","Request "+info.ticket,"event-text");
  const verification=node(result,"label",undefined,"event-toggle"),checked=node(verification,"input");checked.type="checkbox";checked.checked=verified===info.ticket;
  verification.append(document.createTextNode("I verified this request code directly with the guest."));
  const proofHeading=node(requests,"h3","Proofs from revision "+info.summary.version);proofHeading.tabIndex=-1;
  const proofGrid=node(requests,"div",undefined,"event-proof-grid");
  if(!info.assets.length)node(proofGrid,"p","No committed proof records on this page. Import proofs in the gallery desk.","event-text");
  const releasable=[];
  for(const row of info.assets){
   const tile=node(proofGrid,"article",undefined,"event-proof");tile.dataset.asset=row.asset;
   const media=node(tile,"div","Checking preview…","event-proof-frame");node(tile,"h3",row.fileName);node(tile,"p",(row.ceremony?row.ceremony+" · ":"")+"Asset "+row.asset,"event-text");
   const state=row.suppressed?"Suppressed":row.download===1?"View and download":row.download===0?"View only":"Not released";
   const grant=node(tile,"span",state,"event-state");if(row.suppressed)grant.dataset.state="closed";else if(row.download===null)grant.dataset.state="pending";
   const buttons=node(tile,"div",undefined,"event-actions");
   if(!row.suppressed&&row.download!==null){
    if(row.download===1){const disable=button(buttons,"Disable download",()=>mutate("disable-download",{ticket:info.ticket,asset:row.asset},"Download permission disabled."));disable.setAttribute("aria-label","Disable download "+row.asset);}
    const suppress=button(buttons,"Suppress proof",()=>{if(confirm("Suppress this proof? Future access will stop."))mutate("suppress",{ticket:info.ticket,asset:row.asset},"Proof access suppressed.");},"studio-secondary event-close");suppress.setAttribute("aria-label","Suppress "+row.asset);
   }else if(!row.suppressed){
    const allowLabel=node(buttons,"label",undefined,"event-toggle"),allow=node(allowLabel,"input");allow.type="checkbox";allowLabel.append(document.createTextNode("Allow download"));allow.setAttribute("aria-label","Allow download of "+row.asset);allow.disabled=true;
    const release=button(buttons,"Release proof",()=>{if(verified===info.ticket&&release.dataset.preview==="ready")mutate("release",{ticket:info.ticket,asset:row.asset,download:allow.checked},"Proof release saved.");},"studio-primary");
    release.setAttribute("aria-label","Release "+row.asset);release.disabled=true;releasable.push({allow,release});
   }
   try{
    const file=await api("events/"+selected+"/preview/"+encodeURIComponent(row.asset),undefined,true);
    if(!same(id,subject)||code!==selected||ticket!==info.ticket)return;
    const url=URL.createObjectURL(file);urls.push(url);media.replaceChildren();const img=node(media,"img");img.alt="Proof "+row.asset;img.src=url;
    await img.decode();
    if(!same(id,subject)||code!==selected||ticket!==info.ticket)return;
    const r=releasable.find(x=>x.release.closest(".event-proof")===tile);if(r)r.release.dataset.preview="ready";
   }catch(e){
    if(!same(id,subject)||code!==selected||ticket!==info.ticket)return;
    if(denied(e))throw e;
    media.replaceChildren();node(media,"span","Proof unavailable. Check the gallery and refresh.","event-text");
   }
  }
  function update(){const match=checked.checked&&ticket===info.ticket;verified=match?info.ticket:"";for(const r of releasable){const ready=r.release.dataset.preview==="ready";r.release.disabled=!match||!ready;r.allow.disabled=!match||!ready;}}
  checked.onchange=update;update();
  const pagination=node(requests,"div",undefined,"event-actions");
  // Changing the typed request must immediately invalidate the old selection.
  // Never let an operator believe proof actions target the newly typed code.
  input.addEventListener("input",()=>{
    const changed=input.value.trim()!==ticket;
    checked.checked=false;update();
    result.hidden=changed;proofHeading.hidden=changed;proofGrid.hidden=changed;pagination.hidden=changed;
    if(changed)say("Request code changed. Find the new request before releasing or changing proof access.");
  });
  if(cursor)button(pagination,"First proofs",()=>run(async id=>{cursor="";await readManage(id);if(id===epoch)say("First proof records loaded.");}));
  if(info.next)button(pagination,"More proofs",()=>run(async id=>{cursor=info.next;await readManage(id);if(id===epoch)say("More proof records loaded.");}));
  deferFocus(proofHeading);
 }
 async function readInternal(id,proofFocus=false){
  const selected=code,subject=actor,params=new URLSearchParams();
  if(cursor!=="")params.set("after",String(cursor));
  const info=await api("events/"+selected+"/manage"+(params.size?"?"+params:""));
  if(!same(id,subject)||code!==selected)return;
  if(info.internalOnly!==true||!validEvent(info.summary)||info.summary.code!==selected||info.summary.state!=="open"||info.until!==info.summary.until||!Number.isSafeInteger(info.serverNow)||
     !Array.isArray(info.items)||info.items.some(r=>!Number.isSafeInteger(r.position)||r.position<0||typeof r.asset!=="string"||typeof r.fileName!=="string"||![0,1].includes(r.proofRecord))||
     (info.next!==null&&(!Number.isSafeInteger(info.next)||info.next<0)))throw Error("Event record could not be verified.");
  if(info.until<=info.serverNow){expired(id);return;}
  verifyReceipt(info.summary);
  cleanMedia();list.hidden=true;manage.hidden=false;$("event-new-jump").hidden=true;
  expiryTimer=setTimeout(()=>expired(id),Math.max(0,(info.until-info.serverNow)*1000));
  const back=node(manage,"div",undefined,"event-actions");
  button(back,"All events",backToEvents);
  const overview=node(manage,"section",undefined,"event-panel");
  const header=node(overview,"div",undefined,"event-card-head"),context=node(header,"div"),title=node(context,"h2",info.summary.gallery);title.tabIndex=-1;
  node(context,"p",info.summary.studio+" · "+info.summary.project);badge(header,"open");
  node(overview,"p","Pinned revision "+info.summary.version+" · Record "+selected.slice(0,8),"event-text");
  node(overview,"p","Review until "+localTime(info.until)+". No guest access.","event-text");
  metrics(overview,info.summary);
  node(overview,"p","Record created "+localTime(info.summary.createdAt)+".","event-text");
  renderRecoveryChoice(overview,info.summary);
  const latest=galleries.find(g=>g.id===info.summary.gallery_id);
  if(latest&&latest.version!==info.summary.version)node(overview,"p","Current gallery revision "+latest.version+" is separate. This record stays pinned to revision "+info.summary.version+".","event-warning");
  const actions=node(overview,"div",undefined,"event-actions");
  const jump=node(actions,"a","Review proof status","studio-primary");jump.href="#event-record-proofs";
  const desk=node(actions,"a","Open gallery desk (current revision)","studio-text-action");desk.href=scopeHref(info.summary);
  button(actions,"Close record",()=>{if(confirm("Close this private event review window for "+info.summary.gallery+" (revision "+info.summary.version+")? The event record will remain available in history."))mutate("close",{},"Event record closed.",true);},"studio-secondary event-close");
  const proofPanel=node(manage,"section",undefined,"event-panel");
  const heading=node(proofPanel,"h2","Pinned revision proof status");heading.id="event-record-proofs";heading.tabIndex=-1;
  node(proofPanel,"p","These records are part of the exact frozen gallery revision. A stored proof record is not proof of object availability. Previews are private to the owner account.","event-text");
  const grid=node(proofPanel,"div",undefined,"event-proof-grid");
  if(!info.items.length)node(grid,"p","No items on this page.","event-text");
  for(const row of info.items){
   const tile=node(grid,"article",undefined,"event-proof");tile.dataset.asset=row.asset;
   const frame=node(tile,"div",row.proofRecord?"Checking preview…":"No saved proof record","event-proof-frame");
   node(tile,"h3",row.fileName);node(tile,"p",(row.ceremony?row.ceremony+" · ":"")+"Item "+(row.position+1),"event-text");
   const tag=node(tile,"span",row.proofRecord?"Stored proof record":"Missing proof record","event-state");if(!row.proofRecord)tag.dataset.state="pending";
   const identity=node(tile,"details",undefined,"event-proof-identity");node(identity,"summary","Asset identifier");node(identity,"p",row.asset);
   if(!row.proofRecord)continue;
   try{
    const file=await api("studios/"+encodeURIComponent(info.summary.studioId)+"/galleries/"+encodeURIComponent(info.summary.gallery_id)+"/proofs/"+encodeURIComponent(row.asset),undefined,true);
    if(!same(id,subject)||code!==selected)return;
    const url=URL.createObjectURL(file);urls.push(url);frame.replaceChildren();const img=node(frame,"img");img.alt="Private proof "+row.asset;img.src=url;await img.decode();
    if(!same(id,subject)||code!==selected)return;
   }catch(e){
    if(!same(id,subject)||code!==selected)return;
    if(denied(e))throw e;frame.replaceChildren();node(frame,"span","Stored record; preview unavailable. Check the gallery desk.","event-text");
   }
  }
  const pager=node(proofPanel,"div",undefined,"event-actions");
  if(cursor!=="")button(pager,"First proof records",()=>run(async current=>{cursor="";await readInternal(current,true);if(current===epoch)say("First proof records loaded.");}));
  if(info.next!==null)button(pager,"More proof records",()=>run(async current=>{cursor=info.next;await readInternal(current,true);if(current===epoch)say("More proof records loaded.");}));
  deferFocus(proofFocus?heading:title);
 }
 function mutate(action,body,success,close=false){
  const selected=code;
  run(async id=>{
   let confirmed=false;
   try{
    const r=await api("events/"+selected+"/"+action,body);if(r.saved!==true)throw Error("Change receipt unavailable.");confirmed=true;
    if(id!==epoch)return;
    if(close){resetManage();filter.value="";if(await readList(id)&&id===epoch)focusHistory(selected);}else await readManage(id);
    if(id===epoch)say(success,"success");
   }catch(e){
    if(id!==epoch)return;
    if(denied(e))throw e;
    // Do not show stale rights or replay a write. A confirmed mutation is
    // distinguishable from a lost acknowledgement before readback.
    cleanMedia();manage.hidden=true;list.hidden=true;$("event-new-jump").hidden=true;
    say(confirmed?"Change saved. Refresh access to read back the event; do not repeat the action.":[400,404,409].includes(e.status)?"Change not accepted. Refresh access and check the saved permissions before retrying.":"Could not confirm this change. Refresh access and check the saved permissions before retrying.","error");
   }
  },"Saving event change…");
 }
 form.onsubmit=e=>{
  e.preventDefault();if(busy||pendingCreate||needsRefresh)return;
  const g=galleries.find(r=>sameGallery(r,selection)),life=minutes.valueAsNumber,limit=internal?maxMinutes:1440;
  const galleryMessage=!g?(selectionNotice||"Choose a current gallery revision."):"";
  const lifeMessage=!Number.isInteger(life)||life<1||life>limit?"Enter a whole number from 1 to "+limit+" minutes.":"";
  fieldError(gallerySelect,"event-gallery-error",galleryMessage);fieldError(minutes,"event-minutes-error",lifeMessage);
  if(galleryMessage||lifeMessage){(galleryMessage?gallerySelect:minutes).focus();return;}
  if(!confirm((internal?"Create this private event record":"Create this private event link")+" for "+g.name+" (revision "+g.version+") for "+life+" minutes? "+(internal?"No guest links or sharing are created.":"Guests still need a verified account and manual proof release.")))return;
  run(async id=>{
   const attempt={kind:"unknown",key:galleryKey(g),minutes:life,code:null};
   pendingCreate=attempt;updateDraftStatus();
   let created=false,postError=null;
   try{
    let dto;try{dto=await api(rootApi,{gallery:g.id,version:g.version,minutes:life});}catch(e){postError=e;throw e;}
    if(!UUID.test(dto.code))throw Error("Event receipt unavailable.");created=true;if(id!==epoch)return;
    pendingCreate={...attempt,kind:"confirmed",code:dto.code};code=dto.code;ticket=verified=cursor="";draftTouched=false;minutes.value="";updateDraftStatus();
    if(!await readList(id))return;await readManage(id);
    if(id===epoch&&!pendingCreate)say(internal?"Event record created. No guest links or releases.":"Event created. No proofs released.","success");
   }catch(e){
    if(id!==epoch)return;if(denied(e))throw e;
    if(created){cleanMedia();manage.hidden=true;list.hidden=true;$("event-new-jump").hidden=true;say("Event created. Refresh access to read it back; do not create another event.","error");}
    else if(e===postError&&[400,404,409].includes(e.status)){pendingCreate=null;needsRefresh=true;say("Event creation was not accepted. Refresh the gallery revision before trying again.","error");}
    else say(internal?"Could not confirm record creation. Refresh and check existing records before retrying.":"Could not confirm event creation. Refresh access and check existing events before retrying.","error");
    updateDraftStatus();deferFocus(created?refresh:$("event-review-history"));
   }
  },"Creating event…");
 };
 gallerySelect.onchange=()=>{
  if(busy||pendingCreate)return;
  selectionInitialized=true;selection=galleryKey(galleries.find(g=>g.id===gallerySelect.value));selectionNotice="";draftTouched=true;
  fieldError(gallerySelect,"event-gallery-error");showGalleryInfo();
 };
 minutes.oninput=()=>{if(busy||pendingCreate)return;draftTouched=true;fieldError(minutes,"event-minutes-error");updateDraftStatus();};
 $("event-clear-setup").onclick=()=>{
  if(busy||pendingCreate||!draftTouched||!confirm("Clear this unsaved event setup? No new event will be created."))return;
  selectionInitialized=true;selection=null;selectionNotice="";draftTouched=false;minutes.value="";
  fieldError(gallerySelect,"event-gallery-error");fieldError(minutes,"event-minutes-error");renderGalleries();gallerySelect.focus();
 };
 $("event-review-history").onclick=()=>{if(!busy){filter.value="";void openAccess({focus:true});}};
 filter.onchange=()=>run(async id=>{try{if(await readList(id)&&id===epoch){deferFocus(filter);say("Event records refreshed.");}}catch(e){filter.value=lastFilter;deferFocus(filter);throw e;}});
 $("event-more").onclick=()=>run(async id=>{
  const priorCodes=new Set(rows.map(r=>r.code));
  if(await readList(id,{append:true})&&id===epoch){
   const first=Array.from(history.querySelectorAll(".event-card")).find(card=>!priorCodes.has(card.dataset.code));
   deferFocus(first?.querySelector("h3")||(next?$("event-more"):$("event-list-heading")));
   say("Earlier event records loaded.");
  }
 });
 $("event-new-jump").onclick=()=>{$("create-title").focus();$("create-title").scrollIntoView({block:"start"});};
 refresh.onclick=()=>openAccess({focus:true});
 window.addEventListener("pagehide",clearSensitive);
 window.addEventListener("pageshow",()=>openAccess());
 document.addEventListener("visibilitychange",()=>{if(document.visibilityState!=="visible"||!actor)return;if(busy){refreshWhenIdle=true;content.hidden=true;$("event-new-jump").hidden=true;}else void openAccess();});
}
