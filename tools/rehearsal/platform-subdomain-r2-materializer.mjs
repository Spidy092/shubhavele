// Isolated Phase-2 producer rehearsal only. No product import, HTTP route,
// provider, actual grant/price/payment, production binding or D1 migration.
// Trusted observers are installed by the synthetic fixture, not browser data.
// Reservation is never publication authority. No real .life hostname accepted.
import {types} from 'node:util';
import {platformSubdomainRehearsalNamespace} from './platform-subdomain-reservation.mjs';
const LABEL=/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;
const ID=/^[A-Za-z0-9_-]{16,96}$/;
const UUID=/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;
const TOKEN=/^[A-Za-z0-9_-]{1,96}$/;
const valid=(v,re)=>typeof v==='string'&&re.exec(v)?.[0]===v;
const label=v=>valid(v,LABEL)&&!v.startsWith('xn--');
const positive=v=>Number.isSafeInteger(v)&&v>0;
const instant=v=>positive(v)&&v<=8640000000000000;
const version=v=>Number.isSafeInteger(v)&&v>=0&&v<Number.MAX_SAFE_INTEGER;
const known=['live','www','send','rsend','studio-pilot']; // verified inventory, required in the explicit fixture policy; no production configuration
const gate=e=>e?.APP_ENV==='development'&&e.AUTH_LOCAL_DEV==='true'&&e.TEST_PLATFORM_SUBDOMAIN_R2_MATERIALIZER==='enabled';
const fail=status=>({status});
const json=v=>JSON.stringify(v);
const root=h=>'subdomain-routes/'+h+'/';
const keys=['schema','hostname','bindingId','publicId'];
const anchorOf=r=>({schema:1,hostname:r.hostname,bindingId:r.bindingId,publicId:r.publicId});
function exact(o,fields){
 if(!o||typeof o!=='object'||types.isProxy(o)||Array.isArray(o)||![Object.prototype,null].includes(Object.getPrototypeOf(o))||Reflect.ownKeys(o).length!==fields.length)return null;
 const out=Object.create(null);
 for(const k of fields){const d=Object.getOwnPropertyDescriptor(o,k);if(!d||!Object.hasOwn(d,'value')||!d.enumerable)return null;out[k]=d.value}
 return out;
}
function configuration(env){
 if(!gate(env)||!env.SUBDOMAIN_MAPPINGS?.get||!env.SUBDOMAIN_MAPPINGS?.put||!env.SUBDOMAIN_MAPPINGS?.list||!env.PUBLISHED_HTML?.head)return null;
 const base=env.TEST_PLATFORM_SUBDOMAIN_BASE_HOST,ns=platformSubdomainRehearsalNamespace(base);
 const p=exact(env.TEST_PLATFORM_SUBDOMAIN_POLICY,['namespace','version','syntax','retirement','rename','minLength','maxLength','reserved']);
 if(!ns||!p||p.namespace!==ns||!valid(p.version,TOKEN)||p.version!==env.TEST_PLATFORM_SUBDOMAIN_POLICY_VERSION||
 p.syntax!=='lowercase-ascii-label'||p.retirement!=='hold-no-reuse'||p.rename!=='disabled'||!positive(p.minLength)||!positive(p.maxLength)||p.minLength>p.maxLength||p.maxLength>63||
 !Array.isArray(p.reserved)||types.isProxy(p.reserved)||!p.reserved.length||p.reserved.length>1024)return null;
 const reserved=Array.from(p.reserved);
 if(!reserved.every(label)||new Set(reserved).size!==reserved.length||!known.every(v=>reserved.includes(v)))return null;
 return {base,policyVersion:p.version,minLength:p.minLength,maxLength:p.maxLength,reserved};
}
function eligibleHost(h,c){
 if(typeof h!=='string'||!h.endsWith('.'+c.base))return false;
 const s=h.slice(0,-c.base.length-1);
 return label(s)&&s.length>=c.minLength&&s.length<=c.maxLength&&!c.reserved.includes(s);
}
const freshness=(v,start,end)=>instant(v)&&v>=start&&v<=end;
const sameAnchor=(a,b)=>a&&b&&json(anchorOf(a))===json(anchorOf(b));
const tag=o=>typeof o?.etag==='string'&&o.etag.length>0&&o.etag.length<=128?o.etag:null;
const etag=o=>o?.httpEtag||('"'+o.etag+'"');
async function readJson(bucket,key){
 const o=await bucket.get(key);if(!o)return {status:'missing'};
 if(typeof o.text!=='function'||!positive(o.size)||o.size>2048||!tag(o)||o.httpMetadata?.contentType!=='application/json'){try{await o.body?.cancel()}catch{}return {status:'invalid'}}
 // Native R2 body is one-shot; read text once without acquiring .body.
 const text=await o.text();
 if(new TextEncoder().encode(text).length!==o.size)return {status:'invalid'};
 try{return {status:'ok',record:JSON.parse(text),text,etag:etag(o)}}catch{return {status:'invalid'}}
}
const canonical=(s,value)=>s?.status==='ok'&&s.text===json(value);
function anchorIn(s,host){
 const r=exact(s?.record,keys);if(!r||r.schema!==1||r.hostname!==host||!valid(r.bindingId,UUID)||!valid(r.publicId,ID))return null;
 const a=anchorOf(r);return canonical(s,a)?a:null;
}
function projectionIn(s,a,c){
 const r=s?.record;
 if(!r||!sameAnchor(a,r)||r.policyVersion!==c.policyVersion||!positive(r.projectionVersion))return null;
 const common={...a,policyVersion:c.policyVersion,reservationVersion:r.reservationVersion,projectionVersion:r.projectionVersion,state:r.state};
 let v;
 if(r.state==='active'&&r.reservationVersion===1&&positive(r.publicationGeneration)&&r.accessMode==='public'&&positive(r.accessRevision)&&instant(r.expiresAt)){
  v={...common,publicationGeneration:r.publicationGeneration,accessMode:'public',accessRevision:r.accessRevision,expiresAt:r.expiresAt};
 }else if((r.state==='suspended'&&r.reservationVersion===1)||(r.state==='retired'&&r.reservationVersion===2)){v=common}
 else return null;
 return canonical(s,v)?v:null;
}
async function readCurrent(bucket,k,host,c){
 const [a,p]=await Promise.all([readJson(bucket,k+'binding.json'),readJson(bucket,k+'current.json')]);
 if(a.status==='missing'&&p.status==='missing'){
  // An incomplete/restored history is never silently re-created.
  const list=await bucket.list({prefix:k,limit:1});
  return Array.isArray(list?.objects)&&list.objects.length===0&&!list.truncated?{status:'empty'}:fail('unavailable');
 }
 const anchor=anchorIn(a,host),current=anchor&&projectionIn(p,anchor,c);
 if(!anchor||!current)return fail('unavailable');
 const historical=await readJson(bucket,k+'versions/'+current.projectionVersion+'.json');
 if(!canonical(historical,current))return fail('unavailable');
 return {status:'current',anchor,current,anchorSnapshot:a,currentSnapshot:p};
}
const reservedShape=['schema','hostname','bindingId','publicId','mappingVersion','state'];
const authShape=['schema','hostname','bindingId','publicId','reservationVersion','source','state','authorityRevision','receiptId','publicationGeneration','accessRevision','expiresAt','observedAt'];
const pubShape=['schema','publicId','publicationGeneration','kind','accessMode','accessRevision','expiresAt','observedAt'];
function stripTime(v){return Object.fromEntries(Object.entries(v).filter(([k])=>k!=='observedAt'))}
async function observe(env,c,observers,host,action){
 try{
 const start=Date.now();
 const outer=exact(await observers.readReservation({hostname:host,requestReceivedAt:start}),['policyVersion','observedAt','status','reservation']);
 const r=exact(outer?.reservation,reservedShape);
 if(!outer||outer.status!=='current'||outer.policyVersion!==c.policyVersion||!freshness(outer.observedAt,start,Date.now())||
 !r||r.schema!==1||r.hostname!==host||!valid(r.bindingId,UUID)||!valid(r.publicId,ID)||
 !((r.state==='reserved'&&r.mappingVersion===1)||(r.state==='retired'&&r.mappingVersion===2)))return null;
 const anchor=anchorOf(r);
 if(action==='retire'){
  return r.state==='retired'?{anchor,reservationVersion:2,state:'retired',seal:json([anchor,r.mappingVersion,r.state,c.policyVersion])}:null;
 }
 if(r.state!=='reserved')return null;
 const authStart=Date.now();
 const auth=exact(await observers.readAuthority({hostname:host,bindingId:r.bindingId,publicId:r.publicId,reservationVersion:1,requestReceivedAt:authStart}),authShape);
 if(!auth||auth.schema!==1||!sameAnchor(auth,anchor)||auth.reservationVersion!==1||
 !['synthetic-verified-paid','synthetic-approved-sponsor'].includes(auth.source)||!positive(auth.authorityRevision)||!valid(auth.receiptId,ID)||
 !positive(auth.publicationGeneration)||!positive(auth.accessRevision)||!instant(auth.expiresAt)||!freshness(auth.observedAt,authStart,Date.now()))return null;
 if(action==='suspend'){
  return ['suspended','held'].includes(auth.state)?{anchor,reservationVersion:1,state:'suspended',authorityPublicationGeneration:auth.publicationGeneration,
   authorityAccessRevision:auth.accessRevision,seal:json([anchor,stripTime(auth),c.policyVersion])}:null;
 }
 if(action!=='activate'||auth.state!=='active'||auth.expiresAt<=Date.now())return null;
 const pubStart=Date.now();
 const p=exact(await observers.readPublication({publicId:r.publicId,requestReceivedAt:pubStart}),pubShape);
 if(!p||p.schema!==1||p.publicId!==r.publicId||p.kind!=='live'||p.accessMode!=='public'||
 !positive(p.publicationGeneration)||!positive(p.accessRevision)||!instant(p.expiresAt)||p.expiresAt<=Date.now()||
 p.publicationGeneration!==auth.publicationGeneration||p.accessRevision!==auth.accessRevision||p.expiresAt!==auth.expiresAt||
 !freshness(p.observedAt,pubStart,Date.now()))return null;
 const live=await env.PUBLISHED_HTML.head('live/'+r.publicId+'/index.html'),meta=live?.customMetadata;
 if(!tag(live)||!positive(live.size)||live.httpMetadata?.contentType!=='text/html; charset=utf-8'||meta?.kind!=='live'||
 meta.publicId!==r.publicId||meta.generation!==String(p.publicationGeneration)||meta.accessMode!=='public'||
 meta.accessRevision!==String(p.accessRevision)||meta.expiresAt!==String(p.expiresAt)||p.expiresAt<=Date.now())return null;
 return {anchor,reservationVersion:1,state:'active',publicationGeneration:p.publicationGeneration,accessRevision:p.accessRevision,expiresAt:p.expiresAt,
  seal:json([anchor,stripTime(auth),stripTime(p),tag(live),live.size,c.policyVersion])};
 }catch{return null}
}
function targetFor(observation,c,n){
 const common={...observation.anchor,policyVersion:c.policyVersion,reservationVersion:observation.reservationVersion,projectionVersion:n,state:observation.state};
 return observation.state==='active'?{...common,publicationGeneration:observation.publicationGeneration,accessMode:'public',
 accessRevision:observation.accessRevision,expiresAt:observation.expiresAt}:common;
}
async function writeImmutable(bucket,key,value){
 const saved=await bucket.put(key,json(value),{httpMetadata:{contentType:'application/json'},onlyIf:new Headers({'If-None-Match':'*'})});
 if(saved)return canonical(await readJson(bucket,key),value);
 // Exact existing immutable version may acknowledge an earlier interrupted
 // attempt; conflicting bytes never get overwritten.
 return canonical(await readJson(bucket,key),value);
}
const sameObs=(a,b)=>!!(a&&b&&a.seal===b.seal);
function canAdvance(current,target,observation){
 if(!current)return true;
 if(current.state==='retired')return false;
 if(current.state==='suspended')return target.state==='retired';
 if(target.state==='suspended')return observation.authorityPublicationGeneration>=current.publicationGeneration&&observation.authorityAccessRevision>=current.accessRevision;
 if(target.state!=='active')return true;
 // No older generation/access observation, duplicate active successor or
 // terminal resurrection. Actual renewal/custody policy remains separate.
 return target.publicationGeneration>=current.publicationGeneration&&target.accessRevision>=current.accessRevision&&
 (target.publicationGeneration>current.publicationGeneration||target.accessRevision>current.accessRevision);
}
async function commitPointer(bucket,k,target,expectedTag){
 const saved=await bucket.put(k+'current.json',json(target),{httpMetadata:{contentType:'application/json'},
  onlyIf:new Headers(expectedTag?{'If-Match':expectedTag}:{'If-None-Match':'*'})});
 return !!saved;
}
// A just-written active pointer whose post-CAS observation no longer agrees
// is not acknowledged. Try a new terminal local hold via exact pointer CAS;
// never delete, restore old bytes or overwrite an independently newer state.
async function quarantine(bucket,k,target,c){
 if(target.projectionVersion>=Number.MAX_SAFE_INTEGER)return false;
 const current=await readCurrent(bucket,k,target.hostname,c);
 if(current.status!=='current'||json(current.current)!==json(target))return false;
 const tombstone={...anchorOf(target),policyVersion:c.policyVersion,reservationVersion:1,projectionVersion:target.projectionVersion+1,state:'suspended'};
 if(!await writeImmutable(bucket,k+'versions/'+tombstone.projectionVersion+'.json',tombstone))return false;
 if(!await commitPointer(bucket,k,tombstone,current.currentSnapshot.etag))return false;
 const confirmed=await readCurrent(bucket,k,target.hostname,c);
 return confirmed.status==='current'&&json(confirmed.current)===json(tombstone);
}
/** Installed only with trusted synthetic observers. Input cannot supply
 * public ID, prices, approval flags, terms, publication or role assertions.
 * R2 CAS is not a transaction across independent authority stores. */
export function createLocalPlatformSubdomainMaterializer(env,observers){
 const c=configuration(env),o=exact(observers,['readReservation','readAuthority','readPublication']);
 if(!c||!o||Object.values(o).some(f=>typeof f!=='function'))return null;
 return Object.freeze({async apply(input){
  const q=exact(input,['hostname','action','expectedProjectionVersion']);
  if(json(configuration(env))!==json(c)||!q||!eligibleHost(q.hostname,c)||!['activate','suspend','retire'].includes(q.action)||!version(q.expectedProjectionVersion))return fail('not-applied');
  const bucket=env.SUBDOMAIN_MAPPINGS,k=root(q.hostname);let pointerAttempted=false;
  try{
   const before=await observe(env,c,o,q.hostname,q.action);
   if(!before)return fail('not-applied');
   const target=targetFor(before,c,q.expectedProjectionVersion+1);
   const prior=await readCurrent(bucket,k,q.hostname,c);
   if(!['empty','current'].includes(prior.status))return fail('unavailable');
   if(prior.status==='current'&&!sameAnchor(prior.anchor,before.anchor))return fail('not-applied');
   const prev=prior.current;
   if(prev?.projectionVersion===target.projectionVersion&&json(prev)===json(target)){
    if(!sameObs(before,await observe(env,c,o,q.hostname,q.action)))return fail('not-applied');
    const check=await readCurrent(bucket,k,q.hostname,c);
    return check.status==='current'&&json(check.current)===json(target)?{status:'recorded',replayed:true,projection:target}:fail('unavailable');
   }
   if((prev?.projectionVersion??0)!==q.expectedProjectionVersion||!canAdvance(prev,target,before))return fail('not-applied');
   if(!sameObs(before,await observe(env,c,o,q.hostname,q.action)))return fail('not-applied');
   if(prior.status==='empty'){
    // First and only anchor writer. An incomplete anchor/current pair is
    // explicitly unavailable until a separately reviewed recovery protocol.
    const saved=await bucket.put(k+'binding.json',json(before.anchor),{httpMetadata:{contentType:'application/json'},onlyIf:new Headers({'If-None-Match':'*'})});
    if(!saved||!canonical(await readJson(bucket,k+'binding.json'),before.anchor))return fail('unavailable');
   }
   if(!await writeImmutable(bucket,k+'versions/'+target.projectionVersion+'.json',target))return fail('not-applied');
   if(!sameObs(before,await observe(env,c,o,q.hostname,q.action)))return fail('not-applied');
   const anchorNow=await readJson(bucket,k+'binding.json');
   if(!canonical(anchorNow,before.anchor))return fail('unavailable');
   pointerAttempted=true;
   if(!await commitPointer(bucket,k,target,prior.currentSnapshot?.etag))return fail('not-applied');
   const confirmed=await readCurrent(bucket,k,q.hostname,c);
   if(confirmed.status!=='current'||json(confirmed.current)!==json(target))return fail('uncertain');
   if(!sameObs(before,await observe(env,c,o,q.hostname,q.action))){
    if(target.state==='active'&&await quarantine(bucket,k,target,c))return fail('quarantined');
    return fail('uncertain');
   }
   const final=await readCurrent(bucket,k,q.hostname,c);
   return final.status==='current'&&json(final.current)===json(target)?{status:'recorded',replayed:false,projection:target}:fail('uncertain');
  }catch{return fail(pointerAttempted?'uncertain':'unavailable')}
 }});
}
