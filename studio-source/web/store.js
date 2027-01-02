/** Small browser-only repository; this is not the hosted multi-user service. */
const ROOT='shubhavele.photo.desk.v1:';
export const PROJECTS_STORAGE_KEY=ROOT+'projects';
export const CLIENTS_STORAGE_KEY=ROOT+'clients';
export const DEMO='demo-mysuru';
export const stages=['Planning','Gallery selection','Album design','Ready for delivery','Delivered'];
const sampleClient={id:'client-demo',name:'Mira & Kiran',email:'',phone:'',note:'Fictional client for the sample project.'};
const sampleProject={id:DEMO,title:'Mira & Kiran',partnerOne:'Mira',partnerTwo:'Kiran',date:'2027-02-14',venue:'The Courtyard, Mysuru',stage:'Gallery selection',clientId:'client-demo'};
const directoryField=k=>k==='projects'||k==='clients';
let activeDirectory=null;
function read(k,fallback){
 if(activeDirectory&&directoryField(k))return activeDirectory[k]??fallback;
 const v=localStorage.getItem(ROOT+k);return v===null?fallback:JSON.parse(v);
}
function write(k,v){
 if(activeDirectory&&directoryField(k)){activeDirectory[k]=v;return;}
 localStorage.setItem(ROOT+k,JSON.stringify(v));
}
export function init(){
 return directoryWrite(()=>{if(activeDirectory.projects===null){
  write('clients',[sampleClient]);write('projects',[sampleProject]);if(!getActive())setActive(DEMO);
 }});
}
export const projects=()=>read('projects',[]);
export const clients=()=>read('clients',[]);
export const getActive=()=>read('active','');
export const setActive=(id)=>write('active',id);
export const fresh=(prefix)=>prefix+'-'+crypto.randomUUID();
function assertClientLink(id){
 if(id&&!clients().some(row=>row.id===id))
  throw Error('This client is no longer available. Choose another client or select No client linked, then save again.');
}
export function createProject(p){return directoryWrite(()=>{
 const all=projects();
 if(all.some(row=>row.id===p.id))throw Error('This project already exists.');
 assertClientLink(p.clientId);
 write('projects',[...all,p]);
})}
export function updateProject(p,expected){
 return projectWrite(p.id,()=>directoryWrite(()=>{
  const all=projects(),index=all.findIndex(row=>row.id===p.id);
  if(index<0)throw Error('This project is no longer available. Open Projects and choose another project.');
  // The form writes a complete project, so don't silently replace details
  // changed by another tab after the operator opened it.
  if(JSON.stringify(all[index])!==JSON.stringify(expected))
   throw Error('This project changed in another tab. Your edits were not saved. Copy your changes, then cancel and reopen Edit project to see the saved details.');
  assertClientLink(p.clientId);
  all[index]=p;write('projects',all);
 }));
}
export function updateClient(c,expected){return directoryWrite(()=>{
 const all=clients(),n=all.findIndex(i=>i.id===c.id);
 if(expected!==undefined){
  if(n<0)throw Error('This client is no longer available. Your edits were not saved. Copy your changes before closing this form.');
  if(JSON.stringify(all[n])!==JSON.stringify(expected))
   throw Error('This client changed in another tab. Your edits were not saved. Copy your changes, then cancel and reopen Edit client to see the saved details.');
 }
 if(n<0)all.push(c);else all[n]=c;write('clients',all);
})}
export function removeClient(id){return directoryWrite(()=>{if(projects().some(p=>p.clientId===id))throw new Error('Unlink this client from their projects first.');write('clients',clients().filter(c=>c.id!==id))})}
let database;
function db(){return database??=new Promise((res,rej)=>{const o=indexedDB.open('shubhavele.photo.desk.assets.v1',1);o.onupgradeneeded=()=>{o.result.createObjectStore('projects',{keyPath:'projectId'})};o.onsuccess=()=>{o.result.onversionchange=()=>{o.result.close();database=null};res(o.result)};o.onerror=()=>{database=null;rej(o.error)};o.onblocked=()=>{database=null;rej(new Error('Close the other Photo Studio tab, then retry.'))}})}
async function operation(id,mutate){const conn=await db();return new Promise((res,rej)=>{const tx=conn.transaction('projects',mutate?'readwrite':'readonly'),store=tx.objectStore('projects'),r=store.get(id);let answer; r.onsuccess=()=>{try{answer=r.result;if(mutate){answer=mutate(answer);if(answer===null)store.delete(id);else store.put(answer)}}catch(e){tx.abort();rej(e)}};tx.oncomplete=()=>res(answer);tx.onerror=()=>rej(tx.error||new Error('Could not access gallery storage.'));tx.onabort=()=>rej(tx.error||new Error('The gallery change was not saved.'))})}
// The committed directory is an IndexedDB row; localStorage is a synchronous
// projection for existing views and emits the existing cross-tab notifications.
// Import old browser lists on first open. All subsequent writers compare and
// commit inside one native transaction across tabs, including without Web Locks.
// A lock around localStorage alone is not a substitute for committing this row.
let directoryDb;
function openDirectory(){
 return directoryDb??=new Promise((ok,bad)=>{
  const q=indexedDB.open('shubhavele.photo.desk.directory.v1',1);
  q.onupgradeneeded=()=>q.result.createObjectStore('directory');
  q.onsuccess=()=>{q.result.onversionchange=()=>{q.result.close();directoryDb=null};ok(q.result)};
  q.onerror=()=>{directoryDb=null;bad(q.error)};q.onblocked=()=>{directoryDb=null;bad(Error('Close other Studio tabs and reopen the project directory.'))};
 });
}
async function directoryWrite(fn){
 const db=await openDirectory();
 const saved=await new Promise((ok,bad)=>{
  const tx=db.transaction('directory','readwrite'),st=tx.objectStore('directory'),q=st.get('index');let answer,record;
  q.onsuccess=()=>{try{
   record=q.result||{generation:crypto.randomUUID(),revision:0,projects:read('projects',null),clients:read('clients',null)};
   if(typeof record.generation!=='string'||!record.generation||!Number.isSafeInteger(record.revision)||record.revision<0||
      (record.projects!==null&&!Array.isArray(record.projects))||
      (record.clients!==null&&!Array.isArray(record.clients)))throw Error('Local directory needs recovery. No records were changed.');
   const before=JSON.stringify([record.projects,record.clients]);activeDirectory=record;
   try{answer=fn()}finally{activeDirectory=null}
   if(!q.result||before!==JSON.stringify([record.projects,record.clients])){record.revision++;st.put(record,'index')}
  }catch(err){tx.abort();bad(err)}};
  tx.oncomplete=()=>ok({record,answer});tx.onabort=tx.onerror=()=>bad(tx.error||Error('The local directory change was not committed.'));
 });
 // A delayed completion must not replace a newer projection. Revision is
 // written last; if cache storage fails the committed row survives a restart.
 try{
  const projected=read('directory-revision',null);
  if(projected?.generation!==saved.record.generation||saved.record.revision>=projected.revision){
   if(saved.record.clients!==null)write('clients',saved.record.clients);
   if(saved.record.projects!==null)write('projects',saved.record.projects);
   write('directory-revision',{generation:saved.record.generation,revision:saved.record.revision});
  }
 }catch{throw Error('The directory is saved in this browser, but its display could not refresh. Free browser storage and reopen before retrying.')}
 return saved.answer;
}
function assertProject(id){
 if(!projects().some(p=>p.id===id))throw Error('This project is no longer available. Choose a project before editing.');
}
// Serialize cooperating tabs' local Gallery writes and the existing delete
// action. In browsers without Web Locks, recheck existence at each write.
const projectWrite=(id,fn)=>navigator.locks?.request?navigator.locks.request(ROOT+'media:'+id,fn):fn();
export async function removeProject(id){
 return projectWrite(id,async()=>{
  const {deleteAlbumAssets}=await import('../album/media.mjs');
  await deleteAlbumAssets(id);await operation(id,()=>null);
  const prefix=ROOT+'p:'+id+':';
  for(let i=localStorage.length-1;i>=0;i--){const key=localStorage.key(i);if(key?.startsWith(prefix))localStorage.removeItem(key)}
  await directoryWrite(()=>{write('projects',projects().filter(p=>p.id!==id));
   if(getActive()===id)setActive(projects()[0]?.id||'');});
 });
}
const titles=['COURTYARD_001','GARLAND_002','MANDAP_003','COURTYARD_004','ARCHES_005','PALMS_006'];const ceremonies=['Wedding','Mehendi','Wedding','Reception','Reception','Mehendi'];
let seed;
function demoPhotos(){return seed??=Promise.all(titles.map(async(name,i)=>{const r=await fetch(new URL('./assets/proof-'+(i+1)+'.jpg',import.meta.url));if(!r.ok)throw new Error('Could not load the sample illustrations.');const blob=await r.blob();const src=await new Promise((res,rej)=>{const f=new FileReader();f.onload=()=>res(f.result);f.onerror=()=>rej(f.error);f.readAsDataURL(blob)});return {id:'proof-'+(i+1),name:name+'.jpg',ceremony:ceremonies[i],src}})).catch(e=>{seed=null;throw e})}
async function record(id,{materializeEmpty=false}={}){
 assertProject(id);
 const v=await operation(id);assertProject(id);if(v)return v;
 // Ordinary client gallery reads need no stored record until a write.
 if(id!==DEMO&&!materializeEmpty)return {projectId:id,photos:[],approvedIds:[]};
 const photos=id===DEMO?await demoPhotos():[];
 return projectWrite(id,()=>operation(id,current=>{
  assertProject(id);return current||{projectId:id,photos,approvedIds:[]};
 }));
}
const fire=(name,projectId)=>document.dispatchEvent(new CustomEvent(name,{detail:{projectId}}));
const photoHandoff=value=>value&&Number.isSafeInteger(value.revision)&&value.revision>0&&
 typeof value.approvedAt==='string'&&value.approvedAt.length<=30&&Number.isFinite(Date.parse(value.approvedAt))?
 {revision:value.revision,approvedAt:value.approvedAt}:null;
const approvedPhotos=v=>{const byId=new Map(v.photos.map(p=>[p.id,p]));return v.approvedIds.map(k=>byId.get(k)).filter(Boolean)};
const samePhoto=(a,b)=>!!a&&!!b&&a.name===b.name&&a.src===b.src&&(a.ceremony||'')===(b.ceremony||'');
export function makeContext(project,announce){const id=project.id,prefix='p:'+id+':';
 // Do not pass internal response history to the album, gallery, invitation or export modules.
 const {briefRevisions:_privateBrief,...creativeProject}=project;
 return{
 project:creativeProject,localAlbumMirror:true,load:(key,fallback)=>read(prefix+key,fallback),save:(key,v)=>{assertProject(id);write(prefix+key,v)},announce,
 listPhotos:async()=>(await record(id)).photos,
 async setPhotos(items){
  if(!Array.isArray(items)||new Set(items.map(v=>v.id)).size!==items.length||items.some(v=>!v||typeof v.id!=='string'||typeof v.name!=='string'||typeof v.src!=='string'||!/^data:image\/(?:jpeg|png|webp);base64,/i.test(v.src)))throw new Error('Each proof needs a unique ID, filename and a local JPEG, PNG or WebP image.');
  if(items.length>2500)throw new Error('The gallery limit is 2,500 proofs.');
  const incoming=new Map(items.map(p=>[p.id,p]));let invalidated=false;
  await projectWrite(id,()=>operation(id,old=>{
   assertProject(id);
   const approved=old?.approvedIds||[],previous=new Map((old?.photos||[]).map(p=>[p.id,p]));
   const handoff=photoHandoff(old?.albumHandoff);
   // A named revision can't silently survive removal or replacement of an approved proof.
   const changed=Boolean(handoff)&&approved.some(key=>!samePhoto(previous.get(key),incoming.get(key)));
   const remaining=changed?[]:approved.filter(key=>incoming.has(key));
   invalidated=changed||remaining.length!==approved.length;
   return {projectId:id,photos:items.map(p=>({id:p.id,name:p.name,src:p.src,ceremony:p.ceremony||''})),
    approvedIds:remaining,albumHandoff:changed?null:handoff};
  }));
  fire('studio:photos',id);if(invalidated)fire('studio:approved',id);
 },
 async getApprovedPhotos(){return approvedPhotos(await record(id))},
 async getAlbumSource(){
  // Snapshot approved IDs, photo bytes and their handoff metadata from one IDB record.
  const v=await record(id),approved=approvedPhotos(v);
  return {photos:v.photos,approved,selection:approved.length>0&&approved.length===v.approvedIds.length?photoHandoff(v.albumHandoff):null};
 },
 async setApprovedIds(ids,selection=null){
  if(!Array.isArray(ids)||new Set(ids).size!==ids.length)throw new Error('Choose each proof once.');
  const handoff=photoHandoff(selection);
  if(selection&&(!handoff||!ids.length))throw new Error('The selected gallery revision is unavailable.');
  await record(id,{materializeEmpty:true});
  await projectWrite(id,()=>operation(id,old=>{
   assertProject(id);
   if(!old||ids.some(s=>!old.photos.some(p=>p.id===s)))throw new Error('The gallery changed. Please review the current proofs.');
   return {...old,approvedIds:[...ids],albumHandoff:handoff};
  }));
  fire('studio:approved',id);
 }
}}

// Keep the transcribed response, field decisions and resulting project edits in
// one local write. A separate project's response or a stale review cannot edit it.
function updateBriefRecord(id,transform){
 if(!navigator.locks?.request)throw Error('This browser cannot safely save brief reviews across tabs. Reopen in a browser with Web Locks support.');
 return projectWrite(id,()=>directoryWrite(()=>{
  const list=projects(),index=list.findIndex(p=>p.id===id);
  if(index<0)throw Error('This project is no longer available.');
  const next=transform(list[index]);if(next.id!==id)throw Error('Project changed. Nothing was saved.');
  list[index]=next;write('projects',list);
 }));
}

export const recordReceivedBrief=(opened,values)=>updateBriefRecord(opened.id,latest=>recordBrief(latest,opened,values));
export const decideReceivedBrief=(opened,revision,values)=>updateBriefRecord(opened.id,latest=>decideBrief(latest,opened,revision,values));

// Local staff transcription only. This is not a client upload, an authenticated submission or an approval.
export const BRIEF_FIELDS=Object.freeze({partnerOne:'Partner one',partnerTwo:'Partner two',date:'Event date',venue:'Venue'});
const limits={partnerOne:70,partnerTwo:70,date:10,venue:180};
const text=(v)=>String(v??'').trim();
function check(k,v){
 if(typeof v!=='string'||v.length>limits[k])throw Error('Check '+BRIEF_FIELDS[k]+': the value is too long or not text.');
 if(k==='date'){const d=new Date(v+'T00:00:00Z');if(!/^\d{4}-\d{2}-\d{2}$/.test(v)||Number.isNaN(d.valueOf())||d.toISOString().slice(0,10)!==v)throw Error('Enter a valid event date.');}
}
export function recordBrief(project,opened,submitted){
 if(!project?.id||project.id!==opened?.id)throw Error('Choose the intended project again.');
 const revisions=project.briefRevisions||[];
 if(revisions.some(r=>r.fields.some(f=>!f.decision)))throw Error('Finish reviewing the open brief before recording a new one.');
 const fields=[];
 for(const key of Object.keys(BRIEF_FIELDS)){
  if(!Object.hasOwn(submitted,key))continue;
  if(typeof submitted[key]!=='string')throw Error('Use text for '+BRIEF_FIELDS[key]+'.');
  const proposed=text(submitted[key]);if(!proposed||proposed===text(opened[key]))continue;
  check(key,proposed);fields.push({key,baseline:text(opened[key]),proposed});
 }
 if(!fields.length)throw Error('Enter at least one proposed change. Blank fields do not clear existing details.');
 return {...project,briefRevisions:[...revisions,{id:crypto.randomUUID(),source:'local-staff-transcription',at:new Date().toISOString(),fields}]};
}
export function decideBrief(project,opened,revision,choices){
 if(!project?.id||project.id!==opened?.id)throw Error('Choose the intended project again.');
 const i=project.briefRevisions?.findIndex(r=>r.id===revision)??-1;
 if(i<0)throw Error('This brief revision is not in this project.');
 const r=project.briefRevisions[i],copy={...project},rows=r.fields.map(f=>({...f}));let changed=0;
 for(const row of rows){
  const action=choices[row.key];if(!action||action==='later')continue;
  if(!['use','keep'].includes(action)||row.decision||text(opened[row.key])!==text(project[row.key]))
   throw Error('A reviewed field changed since you opened this brief. Nothing was applied. Close and review the latest values.');
  if(action==='use')copy[row.key]=row.proposed;
  row.decision={action,previous:text(project[row.key]),at:new Date().toISOString()};changed++;
 }
 if(!changed)throw Error('Choose Use proposed or Keep current for at least one field.');
 copy.briefRevisions=project.briefRevisions.map((v,n)=>n===i?{...v,fields:rows}:v);return copy;
}
