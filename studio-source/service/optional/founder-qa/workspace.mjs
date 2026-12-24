import {createPhotoStudioWorker} from '../../worker.mjs';
const base='/desk/founder-qa/workspace/', canonical='https://shubhavele.life';
const uuid='[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';
const readPath=new RegExp('^(?:clients|projects|galleries(?:/'+uuid+'(?:/revisions(?:/[1-9][0-9]{0,7})?)?)?)$');
const writePath=new RegExp('^(?:clients|projects|galleries(?:/'+uuid+'/(?:revisions|approvals))?)$');
async function payload(request,limit){
 const body=request.body;if(!body||Number(request.headers.get('content-length'))>limit)return null;
 const reader=body.getReader(),chunks=[];let n=0;
 try{for(;;){const {done,value}=await reader.read();if(done)break;if((n+=value.byteLength)>limit){await reader.cancel();return null;}chunks.push(value);}}
 finally{reader.releaseLock();}return new Blob(chunks);
}
export async function workspaceAPI(req,db,grant,ident,reply){
 const u=new URL(req.url),suffix=u.pathname.slice(base.length),prefix=grant.id+'/';
 if(!suffix.startsWith(prefix))return reply(404);
 const target=suffix.slice(prefix.length),write=req.method==='POST';
 if(!(write?writePath:readPath).test(target))return reply(404);
 if(write&&grant.actions>=grant.max_workspace_actions)return reply(409,'Workspace action limit reached. Existing work is still readable.');
 if(write&&(req.headers.get('content-type')||'').split(';')[0]!=='application/json')return reply(415,'Expected JSON');
 const body=write?await payload(req,grant.max_payload_bytes):null;if(write&&!body)return reply(413,'Workspace request exceeds the grant limit.');
 // Do not pass the main DB, R2, paid features, checkout, outbound adapters or operator identity.
 const worker=createPhotoStudioWorker({resolveIdentity:async()=>({subject:ident.subject,teamAdmin:false})});
 const resp=await worker.fetch(new Request(canonical+'/api/studios/'+grant.id+'/'+target,{method:req.method,
   headers:{'origin':canonical,...(write?{'content-type':'application/json'}:{})},...(write?{body}:{})}),{DB:db,STUDIO_ENV:'production'});
 const after=await db.prepare('SELECT a.max_workspace_actions,(SELECT count(*) FROM founder_qa_workspace_log WHERE grant_id=a.id) AS n FROM founder_qa_active a WHERE a.id=? AND a.owner_subject=?').bind(grant.id,ident.subject).first();
 if(!after)return reply(404);
 if(write&&resp.status>=500&&after.n>=after.max_workspace_actions)return reply(409,'Workspace action limit reached. Refresh before retrying.');
 return reply(resp.status,await resp.text(),{'content-type':'application/json; charset=utf-8'});
}
export const workspaceScript=String.raw`(function(){
 const area=document.querySelector('#workspace'),actions=document.querySelector('#actions'),status=document.querySelector('#workspace-status');
 const root='/desk/founder-qa/workspace/'+area.dataset.grant+'/';const elt=(tag,content)=>{const el=document.createElement(tag);if(content)el.textContent=content;return el;};
 async function api(path,body){const res=await fetch(root+path,{method:body?'POST':'GET',credentials:'same-origin',cache:'no-store',...(body?{headers:{'content-type':'application/json'},body:JSON.stringify(body)}:{})});
   if(!res.ok){const msg=await res.text();let error;try{error=JSON.parse(msg).error;}catch{}throw Error(error|| (msg.length<180&&msg)||'The action could not be completed. Refresh before retrying.');}return res.json();}
 const selections={};let galleryInfo=null;
 const select=(label,list,key)=>{const l=elt('label',label+' '),s=elt('select');s.setAttribute('aria-label',label);l.append(s);actions.append(l);for(const x of list){const o=elt('option',x.name);o.value=x.id;s.append(o);}if(list.some(x=>x.id===selections[key]))s.value=selections[key];selections[key]=s.value;s.onchange=()=>{selections[key]=s.value;refresh().catch(err=>status.textContent=err.message);};return s;};
 const create=(kind,parents)=>{const form=elt('form'),label=elt('label','Fictional '+kind+' name '),field=elt('input');field.required=true;field.maxLength=100;label.append(field);form.append(label);const button=elt('button','Create '+kind);form.append(button);actions.append(form);
  form.onsubmit=async ev=>{ev.preventDefault();button.disabled=true;try{const made=await api(kind==='gallery'?'galleries':kind+'s',{name:field.value,...parents});selections[kind]=made.id;await refresh();status.textContent='Saved '+kind+'.';}catch(e){status.textContent=e.message;button.disabled=false;}};};
 const action=(label,fn)=>{const b=elt('button',label);b.type='button';actions.append(b);b.onclick=async()=>{b.disabled=true;try{await fn();await refresh();status.textContent='Saved.';}catch(e){status.textContent=e.message;b.disabled=false;}};};
 let sequence=0;
 async function refresh(){
  const seq=++sequence;const [{clients},{projects},{galleries}]=await Promise.all(['clients','projects','galleries'].map(k=>api(k)));if(seq!==sequence)return;actions.replaceChildren();
  create('client',{});if(!clients.length){status.textContent='Start with a fictional client.';return;}select('Client',clients,'client');
  create('project',{clientId:selections.client});const ps=projects.filter(p=>p.clientId===selections.client);if(!ps.length){status.textContent='Add a project for this client.';return;}select('Project',ps,'project');
  create('gallery',{projectId:selections.project});const gs=galleries.filter(g=>g.projectId===selections.project);if(!gs.length){status.textContent='Add a gallery for this project.';return;}select('Gallery',gs,'gallery');
  const key='galleries/'+selections.gallery;galleryInfo=await api(key);if(seq!==sequence)return;const ver=galleryInfo.currentVersion;
  action('Save sample photo selection',()=>api(key+'/revisions',{expectedVersion:ver,items:[{assetId:'sample-portrait',fileName:'sample-portrait.png'}]}));
  if(ver>0)action('Approve current sample selection',()=>api(key+'/approvals',{version:ver,selectedAssetIds:['sample-portrait']}));
  status.textContent='Gallery revision '+ver+'. This is a private staff workflow, not a guest approval.';
 }
 refresh().catch(e=>{status.textContent=e.message;});
})();`;
