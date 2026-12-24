const html=`<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Photographer desk · Shubhavele</title><link rel="stylesheet" href="/desk/style.css"><main><header><small>SHUBHAVELE &nbsp;/&nbsp; PHOTOGRAPHER DESK</small><h1>Gallery delivery</h1><p>Create a client gallery, send private passes and retrieve the couple’s approved files.</p></header><p id="status" role="status" aria-live="polite">Checking studio access…</p><button id="reload-access" type="button">Refresh studio access</button><p id="team-entry" hidden><a href="/activate/team/">Manage studio owner activation</a></p><section id="workspace" hidden><label>Your studio <select id="studio"></select></label><div class="row" id="studio-tools" hidden><article><h2>1. Client & project</h2><label>Client <select id="client"></select></label><label>New client name <input id="new-client" maxlength="160"></label><button id="add-client">Add client</button><label>Project <select id="project"></select></label><label>New project name <input id="new-project" maxlength="160"></label><button id="add-project">Add project</button></article><article><h2>2. Private gallery</h2><label>Gallery <select id="gallery"></select></label><label>New gallery name <input id="new-gallery" maxlength="160"></label><button id="add-gallery">Add gallery</button><label>Ceremony for new photos (optional) <input id="ceremony" maxlength="120" placeholder="e.g. Mehendi"></label><label>Proof photographs <input type="file" id="files" accept="image/jpeg,image/png" multiple></label><label for="folder">Or choose a folder (up to 25 photographs)</label><input id="folder" type="file" webkitdirectory multiple><button id="upload">Import proofs</button><section id="import-feedback" aria-labelledby="import-feedback-title" hidden><h3 id="import-feedback-title">Files to check</h3><ul id="import-issues"></ul><p>Keep the originals. Follow the advice for each file. Existing previews are not replaced.</p></section><p>Only resized PNG proofs leave this browser. Original files stay with the studio. Re-select the same files to retry an interrupted upload.</p><output id="summary"></output></article><article><h2>3. Share & approve</h2><label>Pass type <select id="role"><option value="family">Family · suggestions</option><option value="couple">Couple · final approval</option></select></label><label>Expiry in hours <input id="hours" type="number" min="1" max="168" value="24"></label><button id="issue">Create review pass</button><label hidden id="outlabel">Private link · copy for the intended recipient<input id="out" readonly></label><button id="refresh">Refresh review status</button><div id="grants"></div><button id="export" disabled>Download approved file list</button><button id="csv" disabled>Download approved CSV</button></article></div></section></main><script src="/desk/client.js" defer></script></html>`;
const css=`*{box-sizing:border-box}body{font:16px/1.4 system-ui;background:#f4f0e8;color:#25251f;margin:0}main{max-width:1200px;margin:auto;padding:clamp(16px,4vw,48px);overflow-wrap:anywhere}fieldset,section,form,select,input{min-width:0;max-width:100%}fieldset{border:1px solid #c4bdaf;margin:1em 0;padding:.75rem}small{letter-spacing:.13em;font-weight:700}h1,h2{font-family:Georgia,serif;font-weight:500}h1{font-size:clamp(2.4rem,6vw,4.5rem);line-height:1.05;margin:16px 0}h2{margin-top:0}.row{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,280px),1fr));gap:14px;margin-top:20px}article{background:#fffdf7;border:1px solid #c4bdaf;border-radius:10px;padding:18px;min-width:0}label{display:block;margin:12px 0 6px;font-weight:600}button,input,select{min-height:42px;font:inherit;padding:8px;border-radius:4px;border:1px solid #bdb4a6;background:white;color:inherit}input,select{display:block;width:100%}button{background:#244b39;color:white;border-color:#244b39;cursor:pointer;margin:4px 4px 4px 0;max-width:100%;overflow-wrap:anywhere}legend{overflow-wrap:anywhere}button:disabled{opacity:.45;cursor:not-allowed}p,output,#import-issues li{overflow-wrap:anywhere}#import-feedback{margin:.65rem 0;padding:.7rem;border-left:3px solid #8d581e;background:#fbf3e5}#import-feedback h3{margin:0;font-size:1rem}#import-issues{padding-left:1.25rem;margin:.35rem 0}#status{font-weight:600;min-height:1.5em}[hidden]{display:none!important}button:focus-visible,input:focus-visible,select:focus-visible{outline:3px solid #336fa4;outline-offset:2px}`;
function browser(){
 const $=id=>document.getElementById(id),say=t=>{$('status').textContent=t};let session,clients=[],projects=[],galleries=[],detail=null,approved=null,busy=false;
 const path=()=>'/api/studios/'+encodeURIComponent($('studio').value),gal=()=>path()+'/galleries/'+encodeURIComponent($('gallery').value);
 const context=()=>session?.subject?{'x-studio-context':encodeURIComponent(session.subject)}:{};
 const api=async(url,{method='GET',body,raw}={})=>{
  const headers={...(url==='/api/session'?{}:context()),...(raw?{'Content-Type':'image/png'}:body?{'Content-Type':'application/json'}:{})};
  const r=await fetch(url,{method,credentials:'same-origin',cache:'no-store',headers,body:raw??(body?JSON.stringify(body):undefined)});
  let data;try{data=await r.json()}catch{}
  if(!r.ok){const e=Error(data?.error||'Studio unavailable');e.status=r.status;throw e}
  return data;
 };
 const options=(id,items,preferred,requireChoice=false)=>{
  const el=$(id),old=preferred??el.value;el.replaceChildren();
  if(!items.length){el.append(new Option('None yet',''));return}
  for(const o of items)el.append(new Option(o.name,o.id));
  if(items.some(o=>o.id===old))el.value=old;
  else if(requireChoice){const choose=new Option('Choose a '+id,'');choose.disabled=true;el.prepend(choose);el.value='';}
 };
 function hidePass(){$('out').value='';$('outlabel').hidden=true;}
 function clearImportIssues(){$('import-issues').replaceChildren();$('import-feedback').hidden=true;}
 function clearInputs(){for(const id of ['new-client','new-project','new-gallery','ceremony','files','folder'])$(id).value='';clearImportIssues();}
 function clearReview(){if($('album-entry'))$('album-entry').hidden=true;detail=null;approved=null;$('summary').textContent='';$('grants').replaceChildren();$('csv').disabled=$('export').disabled=true;$('upload').disabled=true;}
 function clearStudio(){
  if($('proof-usage-status'))$('proof-usage-status').textContent='';
  $('studio-tools').hidden=true;clients=[];projects=[];galleries=[];
  for(const id of ['client','project','gallery'])options(id,[]);
  clearInputs();clearReview();hidePass();
 }
 function clearSession(){session=null;$('team-entry').hidden=true;$('workspace').hidden=true;options('studio',[]);clearStudio();}
 const preferred=(scope,kind,which,id)=>scope?scope[kind]:which===kind?id:null;
 async function load(which,id,scope=null){
  const sid=$('studio').value;if(!sid)return;
  const base=path();$('studio-tools').hidden=true;
  try{
   const next=await Promise.all(['clients','projects','galleries'].map(async k=>(await api(base+'/'+k))[k]));
   if($('studio').value!==sid)throw Error('Studio selection changed. Refresh studio access.');
   [clients,projects,galleries]=next;
   options('client',clients,preferred(scope,'client',which,id),!!scope);
   await projectsFor(which,id,scope);$('studio-tools').hidden=false;
  }catch(e){clearStudio();throw e;}
 }
 async function projectsFor(which,id,scope=null){
  options('project',projects.filter(p=>p.clientId===$('client').value),preferred(scope,'project',which,id),!!scope);
  await galleriesFor(which,id,scope);
 }
 async function galleriesFor(which,id,scope=null){
  options('gallery',galleries.filter(g=>g.projectId===$('project').value),preferred(scope,'gallery',which,id),!!scope);
  await refresh();
 }
 async function refresh(){
  clearReview();if(!$('gallery').value){hidePass();return;}
  const url=gal();
  try{
   const [next,approval,grants]=await Promise.all([api(url),api(url+'/couple-approval'),api(url+'/grants')]);
   if(url!==gal())throw Error('Gallery selection changed. Refresh review status.');
   detail=next;approved=approval.approval;$('upload').disabled=false;
   $('summary').textContent=detail.currentVersion?'Revision '+detail.currentVersion+' · '+detail.latestRevision.items.length+' photos':'No photos yet';
   $('csv').disabled=$('export').disabled=!approved;
   const album=$('album-entry');
   if(album?.tagName==='A'&&approved?.version===next.currentVersion&&approved?.assetIds?.length){
     album.href='/desk/album/#'+new URLSearchParams({studio:$('studio').value,project:next.projectId,gallery:next.id,revision:String(approved.version)});
     album.hidden=false;
   }
   for(const note of approved?.notes||[]){
     const row=document.createElement('p');
     row.textContent='Retouching · '+note.assetId+' · '+note.text;
     $('grants').append(row);
   }
   for(const g of grants.grants){
    const row=document.createElement('p');
    row.textContent=g.role+' · v'+g.version+' · '+(g.revoked?'revoked':g.expiresAt<Date.now()/1000?'expired':new Date(g.expiresAt*1000).toLocaleString());
    if(!g.revoked){
     const button=document.createElement('button');button.textContent='Revoke';
     button.onclick=()=>act(async()=>{await api(url+'/grants/'+g.id,{method:'DELETE'});hidePass();await refresh();say('Pass revoked.');});
     row.append(' ',button);
    }
    $('grants').append(row);
   }
  }catch(e){clearReview();hidePass();throw e;}
 }
 async function act(f){
  if(busy)return;busy=true;
  const ws=$('workspace'),reload=$('reload-access');ws.inert=true;reload.disabled=true;
  try{return await f();}catch(e){if(e.status===401||e.status===403&&e.message==='Account changed. Refresh access.')clearSession();say(e.message);}
  finally{busy=false;ws.inert=false;reload.disabled=false;}
 }
 for(const [label,plural] of [['client','clients'],['project','projects'],['gallery','galleries']])$('add-'+label).onclick=()=>act(async()=>{const input=$('new-'+label),name=input.value.trim();if(!name)throw Error('Enter a '+label+' name.');const body={name};if(label==='project'){body.clientId=$('client').value;if(!body.clientId)throw Error('Create a client first.')}if(label==='gallery'){body.projectId=$('project').value;if(!body.projectId)throw Error('Create a project first.')}const row=await api(path()+'/'+plural,{method:'POST',body});input.value='';hidePass();await load(label,row.id);say('Created '+label+'.')});
 class LocalPhotoProblem extends Error {}
 async function prepare(f){
  if(!['image/jpeg','image/png'].includes(f.type)||f.size>30*1024*1024)throw new LocalPhotoProblem('Use JPEG or PNG files no larger than 30 MiB.');
  const raw=await f.arrayBuffer(),hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',raw)),v=>v.toString(16).padStart(2,'0')).join('');
  let im;try{im=await createImageBitmap(f)}catch{throw new LocalPhotoProblem('Choose a readable JPEG or PNG.')}
  try{if(im.width*im.height>50000000)throw new LocalPhotoProblem('This exceeds 50 MP. Resize a copy first.');const scale=Math.min(1,1200/Math.max(im.width,im.height)),cv=document.createElement('canvas');cv.width=Math.max(1,Math.round(im.width*scale));cv.height=Math.max(1,Math.round(im.height*scale));cv.getContext('2d',{alpha:false}).drawImage(im,0,0,cv.width,cv.height);const proof=await new Promise(resolve=>cv.toBlob(resolve,'image/png'));
   if(!proof)throw new LocalPhotoProblem('Could not create a PNG preview. Try importing the same file again.');
   if(proof.size>4*1024*1024)throw new LocalPhotoProblem('The PNG preview exceeds 4 MiB. Resize a copy before importing.');
   return {assetId:'sha256:'+hash,fileName:f.name,proof}}finally{im.close()}}
 async function storedProofReadable(url){
  try{
   const response=await fetch(url,{credentials:'same-origin',cache:'no-store',redirect:'error',headers:context()});
   if(!response.ok||response.headers.get('Content-Type')?.split(';',1)[0].trim().toLowerCase()!=='image/png'){
    await response.body?.cancel();return false;
   }
   const image=await createImageBitmap(await response.blob());image.close();return true;
  }catch{return false}
 }
 if($('proof-usage'))$('proof-usage').onclick=()=>act(async()=>{
  const status=$('proof-usage-status'),studio=$('studio').value;
  status.textContent='';
  if(!studio){status.textContent='Choose a workspace first.';return}
  try{
   const {allowance}=await api(path()+'/galleries?usage');
   if(studio!==$('studio').value)return;
   status.textContent=allowance
     ? allowance.storedBytes+' bytes used, '+allowance.reservedBytes+' reserved, '+allowance.limitBytes+' allowed · '+allowance.offerVersion+' · ends '+new Date(allowance.expiresAt*1000).toLocaleString()
     : 'Proof storage allowance unavailable.';
  }catch{status.textContent='Proof storage details are available to the active Studio owner.'}
 });
 $('files').onchange=()=>{$('folder').value='';clearImportIssues()};
 $('folder').onchange=()=>{$('files').value='';clearImportIssues()};
 $('upload').onclick=()=>act(async()=>{if(!detail)throw Error('Create or select a gallery first.');const fs=[...$('files').files,...($('folder').files||[])];if(!fs.length||fs.length>25)throw Error('Select between one and 25 photos per batch.');clearImportIssues();const url=gal(),items=[...(detail.latestRevision?.items||[])],seen=new Set(items.map(x=>x.assetId));let added=0,ok=0,kept=0,failed=0;
 for(const [i,file] of fs.entries()){say('Preparing '+(i+1)+' of '+fs.length+' · '+file.name);let p;
  try{p=await prepare(file)}catch(e){
   // Local preparation has not written a gallery revision or proof for this file.
   const issue=document.createElement('li');
   issue.textContent='File '+(i+1)+': '+file.name+' · '+(e instanceof LocalPhotoProblem?e.message:'Could not read or prepare this file. Reselect it.');
   $('import-issues').append(issue);$('import-feedback').hidden=false;failed++;continue;
  }
  if(!seen.has(p.assetId)){if(items.length>=2500)throw Error('This gallery already has 2,500 proofs.');const ceremony=$('ceremony').value.trim();items.push({assetId:p.assetId,fileName:p.fileName,...(file.webkitRelativePath?{sourcePath:file.webkitRelativePath}:{}),...(ceremony?{ceremony}:{})});try{await api(url+'/revisions',{method:'POST',body:{expectedVersion:detail.currentVersion,items}});detail.currentVersion++;detail.latestRevision={items:[...items]};seen.add(p.assetId);added++}catch(e){await refresh();throw e}}
 const proofUrl=url+'/proofs/'+encodeURIComponent(p.assetId);
 try{await api(proofUrl,{method:'PUT',raw:p.proof});ok++}catch(e){
  if(e.status!==409){await refresh();throw e}
  if(!await storedProofReadable(proofUrl)||gal()!==url){await refresh();throw Error('Could not confirm the existing proof. Keep the original and refresh the gallery before retrying.')}
  ok++;kept++;
 }}
 if(!failed)$('folder').value=$('files').value='';hidePass();await refresh();say(ok+(ok===1?' proof ready; ':' proofs ready; ')+added+' added to the gallery.'+
  (failed?' '+failed+(failed===1?' file not imported.':' files not imported.')+' See Files to check.':'')+
  (kept===1?' Existing proof kept; it was not replaced.':kept>1?' '+kept+' existing proofs kept; none were replaced.':'')+
  (added?' Earlier revision passes no longer open.':''))});
 $('issue').onclick=async()=>{
  const out=await act(async()=>{
   if(!detail?.currentVersion)throw Error('Import photos first.');
   const g=await api(gal()+'/grants',{method:'POST',body:{version:detail.currentVersion,role:$('role').value,expiresInHours:Number($('hours').value)}});
   await refresh();
   const field=$('out');field.value=new URL(g.reviewPath,location.origin).href;$('outlabel').hidden=false;
   say('Pass created. Send it privately to the intended recipient.');return field;
  });
  // act() makes the desk inert until the status refresh finishes. Focus only
  // after that lock clears, and do not take focus from an unrelated control.
  if(out&&(document.activeElement===document.body||document.activeElement===$('issue'))){out.focus();out.select();}
 };
 $('export').onclick=()=>downloadApproved(false);
 $('csv').onclick=()=>downloadApproved(true);
 function downloadApproved(csv){return act(async()=>{
 const studio=$('studio').value,gallery=$('gallery').value,project=$('project').value,url=gal();
 if(!studio||!gallery||!project)throw Error('Choose a project gallery first.');
 const current=()=>$('studio').value===studio&&$('gallery').value===gallery&&$('project').value===project;
 await refresh();
 if(!current()||detail?.id!==gallery||detail.projectId!==project)throw Error('Gallery changed. Refresh and try again.');
 const final=approved;
 if(!final||!Number.isSafeInteger(final.version)||final.version<1||!Array.isArray(final.assetIds)||!final.assetIds.length)
   throw Error('No couple approval for this revision.');
 const revision=await api(url+'/revisions/'+final.version);
 if(!current()||revision?.version!==final.version||!Array.isArray(revision.items))
   throw Error('Approved gallery revision unavailable. Refresh and try again.');
 const byId=new Map(revision.items.map(x=>[x.assetId,x]));
 if(byId.size!==revision.items.length||new Set(final.assetIds).size!==final.assetIds.length)
   throw Error('Approved gallery revision could not be matched. Refresh and try again.');
 const records=final.assetIds.map(assetId=>{
   const a=byId.get(assetId);
   if(!a)throw Error('Approved gallery revision could not be matched. Refresh and try again.');
   return {assetId,fileName:a.fileName,...(a.sourcePath?{sourcePath:a.sourcePath}:{}),...(a.ceremony?{ceremony:a.ceremony}:{}),...(/^sha256:[a-f0-9]{64}$/.test(assetId)?{sourceSHA256:assetId.slice(7)}:{})};
 });
 const doc={studio,gallery,project,revision:final.version,approvedAt:final.approvedAt,records};
 const cell=value=>{
   let text=String(value??'');
   if(/^[\s\uFEFF]*[=+@-]/u.test(text)||/^[\t\r\n]/.test(text))text="'"+text;
   return '"'+text.replaceAll('"','""')+'"';
 };
 const columns=['revision','approvedAt','assetId','fileName','sourcePath','sourceSHA256','ceremony'];
 const content=csv?[columns,...records.map(r=>[final.version,final.approvedAt,r.assetId,r.fileName,r.sourcePath,r.sourceSHA256,r.ceremony])].map(r=>r.map(cell).join(',')).join('\r\n')+'\r\n':JSON.stringify(doc,null,2);
 const objectUrl=URL.createObjectURL(new Blob([content],{type:csv?'text/csv;charset=utf-8':'application/json'}));
 const link=document.createElement('a');link.href=objectUrl;link.download='approved-gallery-v'+final.version+(csv?'.csv':'.json');link.click();
 setTimeout(()=>URL.revokeObjectURL(objectUrl),2000);say('Downloaded the approved file list (revision '+final.version+').');
 });}
 async function connect(){
  const previous=session?.subject?{subject:session.subject,studio:$('studio').value,client:$('client').value,project:$('project').value,gallery:$('gallery').value}:null;
  clearSession();say('Checking studio access…');session=await api('/api/session');
  $('team-entry').hidden=session?.teamAdmin!==true;
  if(session?.teamAdmin===true&&!session.studios?.length){say('Team access confirmed. Manage owner activation here; no photographer workspace is assigned.');return;}
  if(!session?.studios?.length)throw Error('Your account has no active studio access. Ask the Shubhavele team.');
  // Only restored IDs freshly returned to the same verified subject are eligible.
  // A missing member of the old hierarchy must not imply a different target.
  const scope=previous?.subject===session.subject?previous:null;
  options('studio',session.studios,scope?.studio,!!scope);
  $('workspace').hidden=false;
  if(!$('studio').value){say('Choose a studio you can access before continuing.');return;}
  await load(null,null,scope);
  const missing=scope&&['client','project','gallery'].some(id=>scope[id]&&$(id).value!==scope[id]);
  say(missing?'The previous client, project or gallery selection is no longer available. Choose where to work before importing.':'Private studio connected.');
 }
 $('reload-access').onclick=()=>act(connect);
 $('refresh').onclick=()=>act(async()=>{await refresh();say('Review status refreshed.');});
 $('studio').onchange=()=>act(async()=>{clearStudio();say('Loading selected studio…');await load();say('Private studio connected.');});
 const switchScope=fn=>()=>act(async()=>{clearInputs();clearReview();hidePass();await fn();});
 $('client').onchange=switchScope(projectsFor);
 $('project').onchange=switchScope(galleriesFor);
 $('gallery').onchange=switchScope(refresh);
 act(connect);
}
const js='('+browser.toString()+')();';
export function deskPage(request,path,enabled=false,albumEnabled=false,events=false,directory=false,quota=false,costing=false,studioAuth=false){
 const shell=studioAuth?html.replace("</header>",'<a href="/desk/home/">Studio dashboard</a> <a href="/desk/sign-in/">Studio sign-in and account access</a></header>'):html;
 const content=quota?shell.replace('</header>','<button id="proof-usage" type="button">Check proof storage</button><p id="proof-usage-status" role="status"></p></header>'):shell;
 const links=costing?content.replace("</header>",'<a href="/desk/costing/">Event costing</a></header>'):content;
 const initial=albumEnabled?links.replace('Download approved file list</button>','Download approved file list</button><p><a id="album-entry" hidden>Design album from approved originals</a></p>'):links;
 const base=directory?initial.replace("</header>",'<a href="/desk/directory/">Studio directory</a></header>'):initial;
 const page=events?base.replace('</header>','<a href="/desk/events/">Guest releases</a></header>'):base;
 if(request.method!=='GET')return null;const pair={...(enabled?officePages:{}),'/desk/':['text/html',enabled?page.replace('</header>','<a href="/desk/operations/">Studio access & calendar</a></header>'):page],'/desk/client.js':['application/javascript',js],'/desk/style.css':['text/css',css]}[path];if(!pair)return null;
return new Response(pair[1],{headers:{'content-type':pair[0]+'; charset=utf-8','cache-control':'no-store','referrer-policy':'no-referrer','x-content-type-options':'nosniff','content-security-policy':"default-src 'none'; script-src 'self'; style-src 'self'; img-src blob:; connect-src 'self'; frame-ancestors 'none'; form-action 'none'; base-uri 'none'"}})}

function studioOffice() {
  const $ = (id) => document.getElementById(id),
    root = $("office"),
    status = $("message");
  let studio = "",
    session,
    busy = false,
    epoch = 0;
  const say = (text) => (status.textContent = text);
  const node = (tag, text) => {
    const e = document.createElement(tag);
    e.textContent = text;
    return e;
  };
  function button(parent, label, run) {
    const el = node("button", label);
    el.type = "button";
    el.onclick = () => act(run);
    parent.append(el);
    return el;
  }
  async function api(url, body, method = body ? "POST" : "GET") {
    const generation = epoch;
    const res = await fetch("/api/" + url, {
      method,
      cache: "no-store",
      redirect: "error",
      headers: { ...(body ? { "Content-Type": "application/json" } : {}), ...(session && url!=="session"?{"x-studio-context":encodeURIComponent(session.subject)}:{}) },
      body: body ? JSON.stringify(body) : undefined,
    });
    const data = res.status === 204 ? {} : await res.json();
    if (generation !== epoch) throw Error("Access changed");
    if (!res.ok) {
      if (res.status === 401 || res.status === 403 || res.status === 404)
        root.replaceChildren();
      const conflicts = data.conflicts
        ?.map((x) => x.ceremony + " · " + new Date(x.starts).toLocaleString())
        .join(", ");
      throw Error(
        conflicts
          ? "Staff conflict with " + conflicts + ". Change the time or crew."
          : data.error || "Refresh access and retry.",
      );
    }
    return data;
  }
  async function act(fn) {
    if (busy) return;
    busy = true;
    root.inert = true;
    say("Checking…");
    const current = epoch;
    try {
      const msg = await fn();
      if (current === epoch) say(msg || "");
    } catch (e) {
      if (current === epoch)
        say(
          e instanceof TypeError
            ? "Connection lost. Refresh before repeating a change."
            : e.message,
        );
    } finally {
      if (current === epoch) {
        root.inert = false;
        busy = false;
      }
    }
  }
  function form(parent, markup, submit) {
    const f = document.createElement("form");
    f.innerHTML = markup;
    f.onsubmit = (e) => {
      e.preventDefault();
      act(() => submit(Object.fromEntries(new FormData(f))));
    };
    parent.append(f);
    return f;
  }
  const mine = "studio-requests",
    queue = "team/studio-requests";
  async function intake() {
    const list = await api(mine);
    const area = $("requests");
    area.replaceChildren(node("h2", "Studio access"));
    if (list.length) {
      const latest = list[0];
      area.append(node("p", latest.name + " · " + latest.state));
      if (list.length>1) {
        const previous=node("details",""); previous.append(node("summary","Application history"));
        for(const row of list.slice(1)) previous.append(node("p",row.name+" · "+row.state+" · "+new Date(row.submittedAt*1000).toLocaleDateString()));
        area.append(previous);
      }
      if (latest.state === "pending") {
        button(area, "Withdraw request", async () => {
          await api(mine + "/" + latest.id, { state: "withdrawn" });
          await intake();
          return "Request withdrawn.";
        });
        return latest;
      }
      if(latest.state==="declined") area.append(node("p","Check your business name and purchase with the team before submitting a new request."));
      if (latest.state === "approved" && !session.studios.some(x=>x.id===latest.studioId))
        area.append(
          node(
            "p",
            "Use the private link from the team to activate your Studio. If it expired, ask the team for a replacement.",
          ),
        );
    }
    let target=area;
    if(session.studios.length) {
      target=node("details","");target.append(node("summary","Request another Studio"));area.append(target);
    }
    form(
      target,
      '<label>Studio name<input name="name" required maxlength="160"></label><button>Request Studio access</button>',
      async (body) => {
        try {
          await api(mine, body);
        } catch (error) {
          if (!(error instanceof TypeError)) throw error;
          const result = await intake();
          if (result?.state === "pending" && result.name === body.name.trim())
            return "Request confirmed after connection loss. No need to submit again.";
          throw error;
        }
        await intake();
        return "Request received. The team will review your purchase.";
      },
    );
  }
  async function operator(after = 0) {
    const [rows, spaces] = await Promise.all([
      api(queue + "?after=" + after),
      api("team/workspaces"),
    ]);
    const team = $("team");
    team.replaceChildren(node("h2", "Purchase review"));
    const recovery = node("a", "Check or replace an activation link");
    recovery.href = "/activate/team/";
    team.append(recovery);
    if (!rows.length) team.append(node("p", "No requests waiting."));
    for (const row of rows) {
      const block = node("section", "");
      team.append(block);
      block.append(
        node("h3", row.name),
        node("p", "Verified account · " + row.applicant),
      );
      const f = form(
        block,
        '<label>Verified purchase reference<input name="reference" required maxlength="200"></label><button>Approve purchase</button>',
        async ({ reference }) => {
          const prepared = await api("team/studios", {
            purchaseReference: reference,
            name: row.name,
            ownerSubject: row.applicant,
          });
          await api(queue + "/" + row.id, {
            state: "approved",
            studioId: prepared.id,
          });
          await operator();
          const panel = $("issue");
          panel.replaceChildren(node("p", row.name + " · " + row.applicant));
          button(panel, "Issue 24-hour link", async () => {
            const result = await api(
              "team/studios/" + prepared.id + "/activation",
              { expectedGeneration: 0 },
            );
            const input = node("input", "");
            input.readOnly = true;
            input.setAttribute("aria-label", "Private activation link");
            input.value = new URL(result.activationPath, location.origin).href;
            panel.replaceChildren(input);
            button(panel, "Hide link", () => panel.replaceChildren());
            input.focus();
            input.select();
            return "Share privately with the verified owner. No message was sent.";
          });
          return "Purchase verified. Issue the link below.";
        },
      );
      button(f, "Decline request", async () => {
        await api(queue + "/" + row.id, { state: "declined" });
        await operator();
        return "Request declined.";
      });
    }
    if (rows.length === 50)
      button(team, "Next requests", () => operator(rows.at(-1).id));
    if (after) button(team, "First requests", () => operator());
    const controls = $("controls");
    controls.replaceChildren(node("h2", "Workspace access"));
    for (const s of spaces) {
      const paused = s.paused === 1;
      const workspace = node("section", "");
      controls.append(workspace);
      workspace.append(node("p", s.name + " · " + s.owner));
      button(
        workspace,
        paused ? "Restore workspace" : "Suspend workspace",
        async () => {
          if (
            !confirm(
              (paused
                ? "Restore eligible memberships for "
                : "Suspend access and revoke review links and project invitations for ") +
                s.name +
                "?",
            )
          )
            return;
          await api("team/workspaces", {
            studioId: s.id,
            revision: s.revision,
          });
          await operator();
          return "Workspace access updated.";
        },
      );
      const staffPath = "team/studios/" + encodeURIComponent(s.id) + "/members";
      const roster = node("section", "");
      workspace.append(roster);
      async function showStaff(cursor="") {
        const {staff,next}=await api(staffPath+"?after="+encodeURIComponent(cursor));
        roster.replaceChildren(node("h3", "Studio staff"));
        if(!staff.length)roster.append(node("p","No staff records."));
        if(!paused)form(roster,
          '<label>Staff account ID<input name="subject" maxlength="300" required></label><button>Add staff</button>',
          async({subject})=>{
            await api(staffPath,{subject:subject.trim()});
            await showStaff();
            return "Staff access added.";
          });
        for(const member of staff){
          const row=node("div","");
          roster.append(row);
          row.append(node("p",member.subject+" · "+member.state));
          if(member.state!=="revoked")button(row,"Revoke "+member.subject,async()=>{
            if(!confirm("Remove this person's Studio access?"))return;
            await api(staffPath+"/"+encodeURIComponent(member.subject),undefined,"DELETE");
            await showStaff(cursor);
            return "Staff access revoked.";
          });
        }
        if(next)button(roster,"More staff",()=>showStaff(next));
        if(cursor)button(roster,"First staff page",()=>showStaff());
      }
      button(workspace,"Manage staff",()=>showStaff());
    }
  }
  async function start() {
    root.replaceChildren();
    session = await api("session");
    root.innerHTML =
      '<div id="issue"></div><div class="row"><article id="team" hidden></article><article id="controls" hidden></article><article id="requests" hidden></article><article id="assigned" hidden></article></div><div id="workspace"></div>';
    if (session.teamAdmin) {
      $("team").hidden = $("controls").hidden = false;
      await operator();
    } else {
      $("requests").hidden = false;
      await intake();
    }
    const assigned = await api("assignments");
    if (assigned.length) {
      const box = $("assigned");
      box.hidden = false;
      box.append(node("h2", "My projects"));
      for (const a of assigned) {
        box.append(node("p", a.studio + " · " + (a.project||"Project invitation")));
        if (!a.accepted)
          button(box, "Accept project", async () => {
            await api("assignments", { id: a.id });
            await start();
            return "Project accepted.";
          });
        else box.append(node("strong", "Assigned · view only"));
      }
    }
    if (!session.studios.length) return;
    const workspace = $("workspace");
    workspace.innerHTML =
      '<label>Workspace<select id="choose"></select></label><div id="planning"></div>';
    for (const s of session.studios) $("choose").add(new Option(s.name, s.id));
    if (session.studios.some((s) => s.id === studio))
      $("choose").value = studio;
    $("choose").onchange = () => act(plan);
    await plan();
  }
  async function plan() {
    studio = $("choose").value;
    const area = $("planning");
    area.replaceChildren();
    const base = "studios/" + encodeURIComponent(studio) + "/",
      grants = "assignments/" + encodeURIComponent(studio);
    const [{ clients }, { projects }] = await Promise.all([
      api(base + "clients"),
      api(base + "projects"),
    ]);
    const staff = await api(grants).catch((e) => {
      if (e.message !== "Not found") throw e;
      return null;
    });
    if (!staff || staff.access==="staff") {
      area.append(node("p", "Open Gallery delivery for your Studio work."));
      return;
    }
    area.innerHTML = `<div class="row"><article><h2>Clients & projects</h2><form id="newclient"><label>New client<input name="name" required maxlength="160"></label><button>Add client</button></form>
   <label>Client<select id="client"></select></label><form id="rename"><label>Client display name<input name="name" required maxlength="160"></label><button>Rename client</button></form><form id="newproject"><label>New project<input name="name" required maxlength="160"></label><button>Add project</button></form>
   <label>Project<select id="project"></select></label></article>
   <article id="crew"><h2>Project team</h2><p>Invite a verified account to view this project. Invitations expire after 24 hours.</p>
   <form id="invite"><label>Account ID<input name="recipient" required maxlength="300"></label><button>Invite to project</button></form><div id="people"></div></article></div>
   <div class="row"><article><h2>Calendar</h2><label>View<select id="range"><option value="month">Monthly</option><option value="week">Week from date</option><option value="day">Daily</option><option value="upcoming">Next 90 days</option></select></label><label id="date-row" hidden>Start date<input id="date" type="date"></label><label id="month-row">Month<input id="month" type="month" required></label>
   <form id="calendar-search"><label>Search ceremonies, projects or clients<input type="search" id="search" maxlength="160"></label>
   <label>Booking status<select id="booking-state"><option value="">All statuses</option><option value="enquiry">Enquiry</option><option value="tentative">Tentative</option><option value="confirmed">Confirmed</option><option value="cancelled">Cancelled</option><option value="delivered">Delivered</option></select></label>
   <button>Search bookings</button></form><div id="agenda"></div>
   <button id="more" hidden type="button">More ceremonies</button><button id="new" type="button">New ceremony</button></article><article id="editor"></article></div>`;
    const select = (id, rows) =>
      $(id).replaceChildren(...rows.map((x) => new Option(x.name, x.id)));
    const client = $("client"),
      project = $("project");
    function people() {
      $("people").replaceChildren();
      for (const a of staff.assignments.filter(
        (x) => x.projectId === project.value,
      )) {
        $("people").append(
          node(
            "p",
            a.recipient +
              " · " +
              (a.accepted
                ? "Accepted"
                : a.created * 1000 + 86400000 <= Date.now()
                  ? "Expired"
                  : "Invited"),
          ),
        );
        button($("people"), "Remove access", async () => {
          await api(grants, { remove: a.id });
          staff.assignments = staff.assignments.filter((x) => x.id !== a.id);
          people();
          return "Project access removed.";
        });
      }
    }
    function pick() {
      select(
        "project",
        projects.filter((p) => p.clientId === client.value),
      );
      people();
      $("rename").hidden = !client.value;
      $("rename").elements.name.value = clients.find(x=>x.id===client.value)?.name||"";
      $("newproject").querySelector("button").disabled = !client.value;
      $("invite").querySelector("button").disabled = !project.value;
    }
    function submit(id, fn) {
      $(id).onsubmit = (e) => {
        e.preventDefault();
        act(() => fn(Object.fromEntries(new FormData($(id)))));
      };
    }
    submit("newclient", async (body) => {
      const row = await api(base + "clients", body);
      clients.push(row);
      select("client", clients);
      client.value = row.id;
      pick();
      $("newclient").reset();
      return "Client saved.";
    });
    submit("rename", async (body) => {
      const row=clients.find(x=>x.id===client.value);
      const result=await api(base+"clients/"+encodeURIComponent(row.id),{name:body.name,previous:row.name},"PUT");
      row.name=result.name;
      client.selectedOptions[0].textContent=row.name;
      $("rename").elements.name.value=row.name;
      return "Client name updated.";
    });
    submit("newproject", async (body) => {
      const p = await api(base + "projects", {
        ...body,
        clientId: client.value,
      });
      projects.push(p);
      pick();
      project.value = p.id;
      people();
      $("newproject").reset();
      edit();
      return "Project saved.";
    });
    submit("invite", async (body) => {
      await api(grants, { ...body, projectId: project.value });
      staff.assignments = (await api(grants)).assignments;
      people();
      $("invite").reset();
      return "Invitation available in the recipient’s Studio desk.";
    });
    select("client", clients);
    pick();
    client.onchange = pick;
    project.onchange = people;
    const month = $("month"),
      agenda = $("agenda"),
      editor = $("editor");
    const local = (ms) =>
      new Date(ms - new Date(ms).getTimezoneOffset() * 60000)
        .toISOString()
        .slice(0, 16);
    month.value = local(Date.now()).slice(0, 7);
    let rows = [], filters = {q:"",state:""};
    function render() {
      agenda.replaceChildren();
      for (const row of rows) {
        const label =
          row.details.ceremony +
          " · " +
          (projects.find((p) => p.id === row.projectId)?.name || "") +
          " · " +
          row.state;
        const day = node("section", "");
        agenda.append(day);
        day.append(
          node(
            "p",
            wall(row.starts,row.details.timeZone).replace('T',' ')+' – '+wall(row.ends,row.details.timeZone).replace('T',' ')+' '+(row.details.timeZone||'local'),
          ),
        );
        button(day, label, () => historyFor(row.id));
      }
      if (!agenda.children.length)
        agenda.append(node("p", "No matching ceremonies in this period."));
    }
    $('date').value=local(Date.now()).slice(0,10);
    async function calendar(more=false) {
      const range=$('range').value;
      $('date-row').hidden=!['week','day'].includes(range);
      $('month-row').hidden=range!=='month';
      const from=range==='upcoming'?new Date():new Date((range==='month'?month.value+'-01':$('date').value)+'T00:00');
      if(!Number.isFinite(from.getTime()))throw Error('Choose a date.');
      const to=new Date(from);
      if(range==='month')to.setMonth(from.getMonth()+1);
      else to.setDate(from.getDate()+({week:7,day:1,upcoming:90})[range]);
      if(!more){rows=[];agenda.replaceChildren();}
      if(!more)filters={q:$("search").value,state:$("booking-state").value};
      const params=new URLSearchParams({...filters,from:String(from.getTime()),to:String(to.getTime()),offset:String(rows.length)});
      const page=await api(base+'bookings?'+params);
      rows.push(...page);$('more').hidden=page.length<100;render();
    }
    $('range').onchange=$('date').onchange=()=>act(()=>calendar());
    $('more').onclick=()=>act(()=>calendar(true));
    month.onchange = () => act(calendar);
    $("calendar-search").onsubmit = event => {
      event.preventDefault();
      act(()=>calendar());
    };
    $("booking-state").onchange = () => act(()=>calendar());
    async function historyFor(id) {
      const history = await api(base + "bookings/" + id);
      edit(history[0]);
      const list = node("section", "");
      editor.append(list, node("p", ""));
      list.append(node("h3", "Booking history"));
      function append(items) {
        for (const r of items)
          list.append(
            node(
              "p",
              "#" +
                r.revision +
                " · " +
                r.state +
                " · " +
                new Date(r.starts).toLocaleString() +
                " · " +
                r.actor +
                (r.reason ? " · " + r.reason : ""),
            ),
          );
        if (items.length === 100) {
          const older = button(list, "Earlier changes", async () => {
            const next = await api(
              base + "bookings/" + id + "?before=" + items.at(-1).revision,
            );
            older.remove();
            append(next);
          });
        }
      }
      append(history);
    }
    function wall(ms,zone){
      let parts;
      try {parts=new Intl.DateTimeFormat('en-CA',{timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).formatToParts(ms);}
      catch {throw Error('Use a time zone such as Asia/Kolkata.');}
      const t=Object.fromEntries(parts.map(x=>[x.type,x.value]));
      return t.year+'-'+t.month+'-'+t.day+'T'+t.hour+':'+t.minute;
    }
    function instant(value,zone){
      const stamp=Date.parse(value+'Z'),candidates=new Set();
      for(const sample of [stamp-86400000,stamp,stamp+86400000]){
        const ms=stamp+sample-Date.parse(wall(sample,zone)+'Z');
        if(wall(ms,zone)===value)candidates.add(ms);
      }
      if(candidates.size!==1)throw Error('The time is skipped or repeated in this zone. Choose an unambiguous time.');
      return [...candidates][0];
    }
    function edit(row) {
      const key = row?.id || crypto.randomUUID(),
        path = base + "bookings/" + key;
      async function saveBooking(body) {
        try {
          return await api(path, body);
        } catch (error) {
          if (!(error instanceof TypeError)) throw error;
          // Read back the same booking, without replaying a mutation or allocating a new ID.
          const [current] = await api(path);
          const terminal = ["cancelled", "delivered"].includes(body.state);
          const details = ["ceremony","location","notes","deliverables","terms","timeZone"];
          const matches = current?.id === key &&
            current.revision === body.expectedRevision + 1 &&
            current.actor === session.subject &&
            current.projectId === (row?.projectId || body.projectId) &&
            current.state === body.state &&
            (current.reason || "") === (body.reason || "").trim() &&
            (terminal || (current.starts === body.starts && current.ends === body.ends &&
              JSON.stringify(current.crew) === JSON.stringify(body.crew) &&
              details.every(k => (current.details[k] || "") === (body[k] || "").trim())));
          if (!matches) throw Error("The booking could not be confirmed. Open its history before retrying.");
          return {...current, recovered:true};
        }
      }
      editor.replaceChildren(
        node("h2", row ? row.details.ceremony : "New ceremony"),
      );
      if (!projects.length) {
        editor.append(node("p", "Create a client and project first."));
        return;
      }
      if (row && ["cancelled", "delivered"].includes(row.state)) {
        editor.append(node("p", "Booking " + row.state));
        return;
      }
      const f = form(
        editor,
        `<label>Booking project<select name="projectId" required></select></label>
       <label>Ceremony<input name="ceremony" required maxlength="160"></label>
       <label>Event time zone<input name="timeZone" required></label><p></p><label>Starts<input name="starts" type="datetime-local" required></label>
       <label>Ends<input name="ends" type="datetime-local" required></label>
       <fieldset><legend>Photographers</legend></fieldset>
       <label>Status<select name="state"></select></label>
       <label>Location<input name="location"></label><label>Deliverables<input name="deliverables"></label>
       <label>Agreed terms<input name="terms"></label><label>Internal notes<input name="notes"></label>
       <button>Save ceremony</button>`,
        async (data) => {
          const starts=instant(data.starts,data.timeZone),ends=instant(data.ends,data.timeZone);
          if (
            ends <= starts ||
            wall(starts,data.timeZone) !== data.starts ||
            wall(ends,data.timeZone) !== data.ends
          )
            throw Error("Check the local start and end times.");
          const crew = new FormData(f).getAll("crew");
          if (data.state === "confirmed" && !crew.length)
            throw Error("Choose a photographer.");
          const body = {
            ...data,
            starts,
            ends,
            crew,
            expectedRevision: row?.revision || 0,
          };

          const saved = await saveBooking(body);
          $('range').value='month';
          month.value = local(saved.starts).slice(0, 7);
          $("search").value = "";
          $("booking-state").value = "";
          await calendar();
          await historyFor(key);
          return saved.recovered ? "Ceremony saved. Confirmed from history after connection loss." : "Ceremony saved.";
        },
      );
      f.querySelector("p").textContent = "Use the local time at the venue.";
      f.elements.timeZone.value=Intl.DateTimeFormat().resolvedOptions().timeZone;
      const fields = f.elements;
      for (const p of projects)
        fields.projectId.add(
          new Option(
            p.name + " · " + clients.find((c) => c.id === p.clientId)?.name,
            p.id,
          ),
        );
      fields.projectId.value = row?.projectId || project.value;
      fields.projectId.disabled = !!row;
      for (const state of ["enquiry", "tentative", "confirmed"].slice(
        row?.state === "confirmed" ? 2 : row?.state === "tentative" ? 1 : 0,
      ))
        fields.state.add(new Option(state, state));
      for (const m of staff.members) {
        const label = node(
          "label",
          m.subject === session.subject ? "Me" : m.subject,
        );
        const c = node("input", "");
        c.type = "checkbox";
        c.name = "crew";
        c.value = m.subject;
        c.checked = row
          ? row.crew.includes(m.subject)
          : m.subject === session.subject;
        label.prepend(c);
        f.querySelector("fieldset").append(label);
      }
      if (row) {
        for (const [k, v] of Object.entries(row.details))
          if (fields.namedItem(k)) fields.namedItem(k).value = v;
        fields.starts.value = wall(row.starts,fields.timeZone.value);
        fields.ends.value = wall(row.ends,fields.timeZone.value);
        form(
          editor,
          '<label>Cancellation reason<input name="reason" required maxlength="500"></label><button>Cancel booking</button>',
          async (data) => {
            if (!confirm("Cancel this booking and release the crew?")) return;
            await saveBooking({
              ...data,
              state: "cancelled",
              expectedRevision: row.revision,
            });
            await calendar();
            await historyFor(key);
            return "Booking cancelled.";
          },
        );
        if (row.state === "confirmed")
          button(editor, "Mark delivered", async () => {
            if (!confirm("Record delivery and close this booking?")) return;
            await saveBooking({
              state: "delivered",
              expectedRevision: row.revision,
            });
            await calendar();
            await historyFor(key);
            return "Delivery recorded.";
          });
      }
    }
    $("new").onclick = () => {
      edit();
      editor.querySelector("input")?.focus();
    };
    edit();
    await calendar();
  }
  function clear() {
    epoch++;
    busy = false;
    root.replaceChildren();
    session = null;
    say("Refresh to verify access.");
  }
  window.addEventListener("pagehide", clear);
  window.addEventListener("pageshow", (e) => {
    if (e.persisted) act(start);
  });
  $("refresh").onclick = () => act(start);
  act(start);
}

const officePages={
 '/desk/operations/':['text/html',`<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Studio access & calendar · Shubhavele</title><link rel="stylesheet" href="/desk/style.css"><link rel="stylesheet" href="/desk/operations.css"><main><small>SHUBHAVELE / STUDIO</small><h1>Studio desk</h1><nav><a href="/desk/">Gallery delivery</a> · <a href="/activate/team/">Team activation & recovery</a></nav><button id="refresh">Refresh access</button><p id="message" role="status"></p><div id="office"></div></main><script src="/desk/operations.js"></script></html>`],
 '/desk/operations.js':['application/javascript','('+studioOffice.toString()+')();'],
 '/desk/operations.css':['text/css',`a{color:#244b39;text-underline-offset:.2em}nav{margin-bottom:1em}article,fieldset,section,form,select,input{min-width:0;max-width:100%}main{overflow-wrap:anywhere}fieldset{border:1px solid #c4bdaf;margin:1em 0}input[type=checkbox]{display:inline;width:1.25em;min-height:1.25em;vertical-align:middle;margin-right:.7em;accent-color:#244b39}section{border-top:1px solid #c4bdaf;padding:1rem 0}button{max-width:100%;overflow-wrap:anywhere}button:hover{background:#163625}#message:not(:empty){background:#fffdf7;border-left:4px solid #714036;padding:12px}#message:empty,#issue:empty,.row:empty{display:none}#agenda{font-variant-numeric:tabular-nums}#agenda p{margin:0 0 .4rem}#workspace{margin-top:2rem}button:focus-visible,a:focus-visible{outline:3px solid #80344a;outline-offset:3px}`]
};
