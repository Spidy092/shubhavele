const html=`<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Photographer desk · Shubhavele</title><link rel="stylesheet" href="/desk/style.css"><main><header><small>SHUBHAVELE &nbsp;/&nbsp; PHOTOGRAPHER DESK</small><h1>Gallery delivery</h1><p>Create a client gallery, send private passes and retrieve the couple’s approved files.</p></header><p id="status" role="status" aria-live="polite">Checking studio access…</p><button id="reload-access" type="button">Refresh studio access</button><p id="team-entry" hidden><a href="/activate/team/">Manage studio owner activation</a></p><section id="workspace" hidden><label>Your studio <select id="studio"></select></label><div class="row" id="studio-tools" hidden><article><h2>1. Client & project</h2><label>Client <select id="client"></select></label><label>New client name <input id="new-client" maxlength="160"></label><button id="add-client">Add client</button><label>Project <select id="project"></select></label><label>New project name <input id="new-project" maxlength="160"></label><button id="add-project">Add project</button></article><article><h2>2. Private gallery</h2><label>Gallery <select id="gallery"></select></label><label>New gallery name <input id="new-gallery" maxlength="160"></label><button id="add-gallery">Add gallery</button><label>Ceremony for new photos (optional) <input id="ceremony" maxlength="120" placeholder="e.g. Mehendi"></label><label>Proof photographs <input type="file" id="files" accept="image/jpeg,image/png" multiple></label><button id="upload">Import proofs</button><section id="import-feedback" aria-labelledby="import-feedback-title" hidden><h3 id="import-feedback-title">Files to check</h3><ul id="import-issues"></ul><p>Keep the originals. Follow the advice for each file. Existing previews are not replaced.</p></section><p>Only resized PNG proofs leave this browser. Original files stay with the studio. Re-select the same files to retry an interrupted upload.</p><output id="summary"></output></article><article><h2>3. Share & approve</h2><label>Pass type <select id="role"><option value="family">Family · suggestions</option><option value="couple">Couple · final approval</option></select></label><label>Expiry in hours <input id="hours" type="number" min="1" max="168" value="24"></label><button id="issue">Create review pass</button><label hidden id="outlabel">Private link · copy for the intended recipient<input id="out" readonly></label><button id="refresh">Refresh review status</button><div id="grants"></div><button id="export" disabled>Download approved file list</button></article></div></section></main><script src="/desk/client.js" defer></script></html>`;
const css=`*{box-sizing:border-box}body{font:16px/1.4 system-ui;background:#f4f0e8;color:#25251f;margin:0}main{max-width:1200px;margin:auto;padding:clamp(16px,4vw,48px)}small{letter-spacing:.13em;font-weight:700}h1,h2{font-family:Georgia,serif;font-weight:500}h1{font-size:clamp(2.4rem,6vw,4.5rem);line-height:1.05;margin:16px 0}h2{margin-top:0}.row{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,280px),1fr));gap:14px;margin-top:20px}article{background:#fffdf7;border:1px solid #c4bdaf;border-radius:10px;padding:18px}label{display:block;margin:12px 0 6px;font-weight:600}button,input,select{min-height:42px;font:inherit;padding:8px;border-radius:4px;border:1px solid #bdb4a6;background:white;color:inherit}input,select{display:block;width:100%}button{background:#244b39;color:white;border-color:#244b39;cursor:pointer;margin:4px 4px 4px 0}button:disabled{opacity:.45;cursor:not-allowed}p,output,#import-issues li{overflow-wrap:anywhere}#import-feedback{margin:.65rem 0;padding:.7rem;border-left:3px solid #8d581e;background:#fbf3e5}#import-feedback h3{margin:0;font-size:1rem}#import-issues{padding-left:1.25rem;margin:.35rem 0}#status{font-weight:600;min-height:1.5em}[hidden]{display:none!important}button:focus-visible,input:focus-visible,select:focus-visible{outline:3px solid #336fa4;outline-offset:2px}`;
function browser(){
 const $=id=>document.getElementById(id),say=t=>{$('status').textContent=t};let session,clients=[],projects=[],galleries=[],detail=null,approved=null,busy=false;
 const path=()=>'/api/studios/'+encodeURIComponent($('studio').value),gal=()=>path()+'/galleries/'+encodeURIComponent($('gallery').value);
 const api=async(url,{method='GET',body,raw}={})=>{const r=await fetch(url,{method,credentials:'same-origin',cache:'no-store',headers:raw?{'Content-Type':'image/png'}:(body?{'Content-Type':'application/json'}:{}),body:raw??(body?JSON.stringify(body):undefined)});let data;try{data=await r.json()}catch{}if(!r.ok){const e=Error(data?.error||'Studio unavailable');e.status=r.status;throw e}return data};
 const options=(id,items,preferred,requireChoice=false)=>{
  const el=$(id),old=preferred??el.value;el.replaceChildren();
  if(!items.length){el.append(new Option('None yet',''));return}
  for(const o of items)el.append(new Option(o.name,o.id));
  if(items.some(o=>o.id===old))el.value=old;
  else if(requireChoice){const choose=new Option('Choose a '+id,'');choose.disabled=true;el.prepend(choose);el.value='';}
 };
 function hidePass(){$('out').value='';$('outlabel').hidden=true;}
 function clearImportIssues(){$('import-issues').replaceChildren();$('import-feedback').hidden=true;}
 function clearInputs(){for(const id of ['new-client','new-project','new-gallery','ceremony','files'])$(id).value='';clearImportIssues();}
 function clearReview(){detail=null;approved=null;$('summary').textContent='';$('grants').replaceChildren();$('export').disabled=true;$('upload').disabled=true;}
 function clearStudio(){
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
   $('export').disabled=!approved;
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
  try{return await f();}catch(e){if(e.status===401)clearSession();say(e.message);}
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
   const response=await fetch(url,{credentials:'same-origin',cache:'no-store',redirect:'error'});
   if(!response.ok||response.headers.get('Content-Type')?.split(';',1)[0].trim().toLowerCase()!=='image/png'){
    await response.body?.cancel();return false;
   }
   const image=await createImageBitmap(await response.blob());image.close();return true;
  }catch{return false}
 }
 $('files').onchange=clearImportIssues;
 $('upload').onclick=()=>act(async()=>{if(!detail)throw Error('Create or select a gallery first.');const fs=[...$('files').files];if(!fs.length||fs.length>25)throw Error('Select between one and 25 photos per batch.');clearImportIssues();const url=gal(),items=[...(detail.latestRevision?.items||[])],seen=new Set(items.map(x=>x.assetId));let added=0,ok=0,kept=0,failed=0;
 for(const [i,file] of fs.entries()){say('Preparing '+(i+1)+' of '+fs.length+' · '+file.name);let p;
  try{p=await prepare(file)}catch(e){
   // Local preparation has not written a gallery revision or proof for this file.
   const issue=document.createElement('li');
   issue.textContent='File '+(i+1)+': '+file.name+' · '+(e instanceof LocalPhotoProblem?e.message:'Could not read or prepare this file. Reselect it.');
   $('import-issues').append(issue);$('import-feedback').hidden=false;failed++;continue;
  }
  if(!seen.has(p.assetId)){if(items.length>=2500)throw Error('This gallery already has 2,500 proofs.');const ceremony=$('ceremony').value.trim();items.push({assetId:p.assetId,fileName:p.fileName,...(ceremony?{ceremony}:{})});try{await api(url+'/revisions',{method:'POST',body:{expectedVersion:detail.currentVersion,items}});detail.currentVersion++;detail.latestRevision={items:[...items]};seen.add(p.assetId);added++}catch(e){await refresh();throw e}}
 const proofUrl=url+'/proofs/'+encodeURIComponent(p.assetId);
 try{await api(proofUrl,{method:'PUT',raw:p.proof});ok++}catch(e){
  if(e.status!==409){await refresh();throw e}
  if(!await storedProofReadable(proofUrl)||gal()!==url){await refresh();throw Error('Could not confirm the existing proof. Keep the original and refresh the gallery before retrying.')}
  ok++;kept++;
 }}
 if(!failed)$('files').value='';hidePass();await refresh();say(ok+(ok===1?' proof ready; ':' proofs ready; ')+added+' added to the gallery.'+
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
 $('export').onclick=()=>act(async()=>{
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
   return {assetId,fileName:a.fileName,...(a.ceremony?{ceremony:a.ceremony}:{}),...(/^sha256:[a-f0-9]{64}$/.test(assetId)?{sourceSHA256:assetId.slice(7)}:{})};
 });
 const doc={studio,gallery,project,revision:final.version,approvedAt:final.approvedAt,records};
 const objectUrl=URL.createObjectURL(new Blob([JSON.stringify(doc,null,2)],{type:'application/json'}));
 const link=document.createElement('a');link.href=objectUrl;link.download='approved-gallery-v'+final.version+'.json';link.click();
 setTimeout(()=>URL.revokeObjectURL(objectUrl),2000);say('Downloaded the approved file list (revision '+final.version+').');
 });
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
export function deskPage(request,path){if(request.method!=='GET')return null;const pair={'/desk/':['text/html',html],'/desk/client.js':['application/javascript',js],'/desk/style.css':['text/css',css]}[path];if(!pair)return null;
return new Response(pair[1],{headers:{'content-type':pair[0]+'; charset=utf-8','cache-control':'no-store','referrer-policy':'no-referrer','x-content-type-options':'nosniff','content-security-policy':"default-src 'none'; script-src 'self'; style-src 'self'; img-src blob:; connect-src 'self'; frame-ancestors 'none'; form-action 'none'; base-uri 'none'"}})}
