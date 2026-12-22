/** Small browser-only repository; this is not the hosted multi-user service. */
const ROOT='shubhavele.photo.desk.v1:';
export const PROJECTS_STORAGE_KEY=ROOT+'projects';
export const DEMO='demo-mysuru';
export const stages=['Planning','Gallery selection','Album design','Ready for delivery','Delivered'];
const sampleClient={id:'client-demo',name:'Mira & Kiran',email:'',phone:'',note:'Fictional client for the sample project.'};
const sampleProject={id:DEMO,title:'Mira & Kiran',partnerOne:'Mira',partnerTwo:'Kiran',date:'2027-02-14',venue:'The Courtyard, Mysuru',stage:'Gallery selection',clientId:'client-demo'};
function read(k, fallback){const v=localStorage.getItem(ROOT+k);return v===null?fallback:JSON.parse(v)}
function write(k,v){localStorage.setItem(ROOT+k,JSON.stringify(v))}
export function init(){if(localStorage.getItem(ROOT+'projects')===null){write('clients',[sampleClient]);write('projects',[sampleProject]);write('active',DEMO)}}
export const projects=()=>read('projects',[]);
export const clients=()=>read('clients',[]);
export const getActive=()=>read('active','');
export const setActive=(id)=>write('active',id);
export const fresh=(prefix)=>prefix+'-'+crypto.randomUUID();
function assertClientLink(id){
 if(id&&!clients().some(row=>row.id===id))
  throw Error('This client is no longer available. Choose another client or select No client linked, then save again.');
}
export function createProject(p){
 const all=projects();
 if(all.some(row=>row.id===p.id))throw Error('This project already exists.');
 assertClientLink(p.clientId);
 write('projects',[...all,p]);
}
export function updateProject(p,expected){
 return projectWrite(p.id,()=>{
  const all=projects(),index=all.findIndex(row=>row.id===p.id);
  if(index<0)throw Error('This project is no longer available. Open Projects and choose another project.');
  // The form writes a complete project, so don't silently replace details
  // changed by another tab after the operator opened it.
  if(JSON.stringify(all[index])!==JSON.stringify(expected))
   throw Error('This project changed in another tab. Your edits were not saved. Copy your changes, then cancel and reopen Edit project to see the saved details.');
  assertClientLink(p.clientId);
  all[index]=p;write('projects',all);
 });
}
export function updateClient(c){const all=clients();const n=all.findIndex(i=>i.id===c.id);if(n<0)all.push(c);else all[n]=c;write('clients',all)}
export function removeClient(id){if(projects().some(p=>p.clientId===id))throw new Error('Unlink this client from their projects first.');write('clients',clients().filter(c=>c.id!==id))}
let database;
function db(){return database??=new Promise((res,rej)=>{const o=indexedDB.open('shubhavele.photo.desk.assets.v1',1);o.onupgradeneeded=()=>{o.result.createObjectStore('projects',{keyPath:'projectId'})};o.onsuccess=()=>{o.result.onversionchange=()=>{o.result.close();database=null};res(o.result)};o.onerror=()=>{database=null;rej(o.error)};o.onblocked=()=>{database=null;rej(new Error('Close the other Photo Studio tab, then retry.'))}})}
async function operation(id,mutate){const conn=await db();return new Promise((res,rej)=>{const tx=conn.transaction('projects',mutate?'readwrite':'readonly'),store=tx.objectStore('projects'),r=store.get(id);let answer; r.onsuccess=()=>{try{answer=r.result;if(mutate){answer=mutate(answer);if(answer===null)store.delete(id);else store.put(answer)}}catch(e){tx.abort();rej(e)}};tx.oncomplete=()=>res(answer);tx.onerror=()=>rej(tx.error||new Error('Could not access gallery storage.'));tx.onabort=()=>rej(tx.error||new Error('The gallery change was not saved.'))})}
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
  write('projects',projects().filter(p=>p.id!==id));
  if(getActive()===id)setActive(projects()[0]?.id||'');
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
export function makeContext(project,announce){const id=project.id,prefix='p:'+id+':';return{
 project,load:(key,fallback)=>read(prefix+key,fallback),save:(key,v)=>{assertProject(id);write(prefix+key,v)},announce,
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
