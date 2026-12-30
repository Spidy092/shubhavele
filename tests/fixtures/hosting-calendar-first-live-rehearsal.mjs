// NONSHIPPING C07 initial calendar carrier feasibility rehearsal.
// New kind deliberately fails closed in the unchanged production guest Worker.
// All caller authority is fixture-only, already trusted; no route or grant.
import {liveKey} from '../../workers/application/publication.mjs';
import {addHostingCalendarMonthsIst,resolveHostingSoldTerm,FIRST_HOSTING_SUCCESS_CONTRACT} from '../../workers/application/hosting-calendar-term.mjs';
const KIND='calendar-first-live-v1',enc=new TextEncoder(),max=512*1024;
const fail=code=>{throw Object.assign(Error(code),{code})};
const id=v=>typeof v==='string'&&/^[a-zA-Z0-9_-]{16,96}$/.test(v);
const opaque=v=>typeof v==='string'&&/^[A-Za-z0-9_.:-]{1,128}$/.test(v);
const digest=v=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
const positive=v=>Number.isSafeInteger(v)&&v>0;
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const exact=(o,keys)=>o&&Object.keys(o).sort().join(',')===[...keys].sort().join(',');
const hash=async bytes=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',enc.encode(bytes))),b=>b.toString(16).padStart(2,'0')).join('');
const esc=v=>encodeURIComponent(v).replaceAll('-','%2D');
const firstMarker=x=>`<!doctype html>\n<!-- sv:calendar-first:v1:${esc(x.publicId)}:1:${esc(x.revisionId)}:12:Asia/Kolkata -->\n`;
const fixedMarker=x=>`<!doctype html>\n<!-- sv:1:${esc(x.publicId)}:${x.generation}:live:${esc(x.revisionId)}:${x.expiresAt} -->\n`;
const soldCheck=soldTerm=>{
 const r=resolveHostingSoldTerm({soldTerm,existingActivation:null,firstSuccessReceipt:null});
 if(r.status!=='awaiting-first-publication'||r.soldTerm.months!==12||r.soldTerm.calendar!=='Asia/Kolkata')fail('first-calendar-sold-term-unavailable');
 return r.soldTerm;
};
function firstIdentity(publicId,revisionId){
 if(!id(publicId)||!opaque(revisionId))fail('calendar-invalid-identity');
 return {publicId,generation:1,kind:KIND,revisionId,months:12,calendar:'Asia/Kolkata'};
}
const bodyOf=(html,marker)=>{
 if(typeof html!=='string'||enc.encode(html).byteLength>max||!html.startsWith(marker))fail('calendar-artifact-marker-invalid');
 const body=html.slice(marker.length);
 if(!/^<html\b[\s\S]*<\/html>$/i.test(body))fail('calendar-artifact-body-invalid');
 return body;
};
export async function prepareFirstCalendarArtifact({soldTerm,publicId,revisionId,rendered}){
 soldCheck(soldTerm);
 const identity=firstIdentity(publicId,revisionId);
 const body=rendered?.match(/^\s*<!doctype html>\s*(<html\b[\s\S]*<\/html>)\s*$/i)?.[1];
 if(!body)fail('calendar-artifact-body-invalid');
 const html=firstMarker(identity)+body;
 bodyOf(html,firstMarker(identity));
 return {...identity,sha256:await hash(html),bodySha256:await hash(body),html};
}
const firstMeta=x=>({publicId:x.publicId,generation:'1',kind:KIND,revisionId:x.revisionId,months:'12',calendar:'Asia/Kolkata',sha256:x.sha256});
const fixedMeta=x=>({publicId:x.publicId,generation:String(x.generation),kind:'live',revisionId:x.revisionId,expiresAt:String(x.expiresAt),sha256:x.sha256});
const options=(meta,prior)=>({customMetadata:meta,httpMetadata:{contentType:'text/html; charset=utf-8'},onlyIf:new Headers(prior?{'If-Match':prior}:{'If-None-Match':'*'})});
const target=x=>({publicId:x.publicId,generation:x.generation,kind:x.kind,revisionId:x.revisionId,months:x.months,calendar:x.calendar,sha256:x.sha256,bodySha256:x.bodySha256});
async function validateCandidate(a){
 const i=firstIdentity(a?.publicId,a?.revisionId);
 if(a.kind!==i.kind||a.generation!==1||a.months!==12||a.calendar!=='Asia/Kolkata'||!digest(a.sha256)||!digest(a.bodySha256))fail('calendar-candidate-invalid');
 const body=bodyOf(a.html,firstMarker(i));
 if(await hash(a.html)!==a.sha256||await hash(body)!==a.bodySha256)fail('calendar-candidate-invalid');
 return target(a);
}
async function decodeObject(obj,publicId){
 if(!obj)return null;
 try{
  const m=obj.customMetadata,uploaded=obj.uploaded?.getTime();
  if(!m||m.publicId!==publicId||!id(publicId)||!opaque(m.revisionId)||!digest(m.sha256)||
    !positive(uploaded)||obj.size>max||typeof obj.version!=='string'||!obj.version||typeof obj.httpEtag!=='string'||!obj.httpEtag)fail('calendar-storage-identity-invalid');
  let identity,marker,expiresAt;
  if(m.kind===KIND){
   if(!exact(m,['publicId','generation','kind','revisionId','months','calendar','sha256'])||
     m.generation!=='1'||m.months!=='12'||m.calendar!=='Asia/Kolkata')fail('calendar-storage-term-invalid');
   identity=firstIdentity(publicId,m.revisionId);marker=firstMarker(identity);
   expiresAt=addHostingCalendarMonthsIst(uploaded,12);
  }else if(m.kind==='live'){
   if(!exact(m,['publicId','generation','kind','revisionId','expiresAt','sha256'])||
     !/^\d+$/.test(m.generation)||!/^\d+$/.test(m.expiresAt)||!positive(Number(m.generation))||
     Number(m.generation)<2||!positive(Number(m.expiresAt)))fail('calendar-storage-fixed-invalid');
   identity={publicId,generation:Number(m.generation),kind:'live',revisionId:m.revisionId,expiresAt:Number(m.expiresAt)};
   marker=fixedMarker(identity);expiresAt=identity.expiresAt;
  }else fail('calendar-storage-kind-invalid');
  const html=await obj.text(),body=bodyOf(html,marker);
  if(await hash(html)!==m.sha256)fail('calendar-storage-digest-invalid');
  return {...identity,sha256:m.sha256,bodySha256:await hash(body),uploaded,version:obj.version,etag:obj.httpEtag,expiresAt,html,body};
 }finally{if(!obj.bodyUsed)await obj.body?.cancel().catch(()=>{});}
}
const read=(bucket,publicId)=>bucket.get(liveKey(publicId)).then(obj=>decodeObject(obj,publicId));
// Guest is independent R2-only. The optional now parameter is a local test seam,
// never a request header/clock exposed by any actual route.
export async function calendarGuestFetch(request,env,now=Date.now()){
 const failure=(status,message,extras={})=>new Response(request.method==='HEAD'?null:message,{status,headers:{'Cache-Control':'no-store, max-age=0','Content-Type':'text/plain; charset=utf-8',...extras}});
 const publicId=new URL(request.url).pathname.match(/^\/i\/([A-Za-z0-9_-]+)\/?$/)?.[1];
 if(!id(publicId))return failure(404,'Invitation not found.');
 if(!['GET','HEAD'].includes(request.method))return failure(405,'Method not allowed.',{Allow:'GET, HEAD'});
 let obj;
 try{obj=await env.PUBLISHED_HTML.get(liveKey(publicId));}catch{return failure(503,'Invitation temporarily unavailable.');}
 let current;
 try{current=await decodeObject(obj,publicId);}catch{return failure(404,'Invitation not found.');}
 if(!current||!positive(now)||now<current.uploaded||now>=current.expiresAt)return failure(404,'Invitation not found.');
 const headers={'Cache-Control':'public, no-cache, max-age=0, must-revalidate','Content-Type':'text/html; charset=utf-8',
  'Content-Security-Policy':"default-src 'none'; style-src 'self' https: 'unsafe-inline'; img-src 'self' https: data:; font-src 'self' https: data:; base-uri 'none'; frame-ancestors 'none'; form-action 'none'; object-src 'none'",
  'Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff',ETag:current.etag};
 if((request.headers.get('If-None-Match')||'').split(',').some(v=>v.trim()==='*'||v.trim().replace(/^W\//,'')===current.etag))return new Response(null,{status:304,headers});
 return new Response(request.method==='HEAD'?null:current.html,{status:200,headers});
}
const db=(env,sql,...a)=>env.DB.prepare(sql).bind(...a);
const row=(env,invitationId)=>db(env,'SELECT * FROM calendar_first_live_rehearsal WHERE invitation_id=?',invitationId).first();
const rawReceipt=x=>({publicId:x.publicId,generation:x.generation,revisionId:x.revisionId,kind:x.kind,months:x.months,calendar:x.calendar,sha256:x.sha256,bodySha256:x.bodySha256,uploaded:x.uploaded,version:x.version,etag:x.etag});
async function verifyRecord(r){
 if(!r)fail('calendar-scope-unavailable');
 const sold=soldCheck(JSON.parse(r.sold_json)),first=JSON.parse(r.target_json);
 if(sold.invitationId!==r.invitation_id||sold.orderId!==r.order_id||first.publicId!==r.public_id)fail('calendar-scope-unavailable');
 if(r.activation_json===null&&r.receipt_json===null)return {sold,first,activation:null,raw:null};
 const activation=JSON.parse(r.activation_json),raw=JSON.parse(r.receipt_json);
 const checked=resolveHostingSoldTerm({soldTerm:sold,existingActivation:activation,firstSuccessReceipt:null});
 if(checked.status!=='recorded'||!same(first,target(raw))||raw.uploaded!==activation.firstSuccess.firstSucceededAtMs||
    raw.sha256!==activation.firstSuccess.artifactSha256||raw.revisionId!==activation.firstSuccess.publishedRevisionId||
    'r2receipt:'+await hash(JSON.stringify(raw))!==activation.firstSuccess.receiptRef)fail('calendar-receipt-conflict');
 return {sold,first,activation:checked.activation,raw};
}
export async function registerCalendarFirst(env,{soldTerm,artifact}){
 const sold=soldCheck(soldTerm),first=await validateCandidate(artifact);
 let r=await row(env,sold.invitationId);
 if(!r){
  if(await env.PUBLISHED_HTML.head(liveKey(first.publicId)))fail('calendar-untracked-existing-object');
  await db(env,`INSERT OR IGNORE INTO calendar_first_live_rehearsal(invitation_id,order_id,public_id,sold_json,target_json)
   VALUES (?,?,?,?,?)`,sold.invitationId,sold.orderId,first.publicId,JSON.stringify(sold),JSON.stringify(first)).run();
  r=await row(env,sold.invitationId);
 }
 const record=await verifyRecord(r);
 if(r.order_id!==sold.orderId||r.public_id!==first.publicId||!same(record.sold,sold)||!same(record.first,first))fail('calendar-registration-conflict');
 return {status:record.activation?'recorded':'awaiting-first-publication'};
}
function matchesFinal(current,record){
 return current?.kind==='live'&&current.generation===2&&current.publicId===record.first.publicId&&
  current.revisionId===record.first.revisionId&&current.bodySha256===record.first.bodySha256&&
  current.expiresAt===record.activation?.expiresAtMs;
}
export async function publishCalendarFirst(env,{invitationId,orderId,artifact}){
 const r=await row(env,invitationId),record=await verifyRecord(r),first=await validateCandidate(artifact);
 if(r.order_id!==orderId||!same(first,record.first))fail('calendar-scope-unavailable');
 const bucket=env.PUBLISHED_HTML,key=liveKey(first.publicId);
 let current=await read(bucket,first.publicId);
 if(record.activation&&matchesFinal(current,record))return {status:'recorded',outcome:'superseded',activation:record.activation};
 if(!current){
  if(record.activation)fail('calendar-recorded-live-missing');
  // If this native PUT acknowledgement is lost the next call reads exactly
  // the existing R2 object's authoritative uploaded/version/etag; no rewrite.
  await bucket.put(key,artifact.html,options(firstMeta(artifact),null));
  current=await read(bucket,first.publicId);
 }
 if(!current||current.kind!==KIND||!same(target(current),first))fail('calendar-existing-object-conflict');
 const raw=rawReceipt(current);
 const firstSuccessReceipt={contract:FIRST_HOSTING_SUCCESS_CONTRACT,invitationId:record.sold.invitationId,
  orderId,offerRevision:record.sold.offerRevision,paidRevisionId:record.sold.paidRevisionId,publishedRevisionId:first.revisionId,
  receiptRef:'r2receipt:'+await hash(JSON.stringify(raw)),publicationGeneration:1,kind:'live',firstSuccessfulPublication:true,
  firstSucceededAtMs:raw.uploaded,artifactSha256:raw.sha256};
 const resolved=resolveHostingSoldTerm({soldTerm:record.sold,existingActivation:record.activation,firstSuccessReceipt});
 if(!['activation-candidate','recorded'].includes(resolved.status))fail('calendar-first-receipt-invalid');
 if(!record.activation)await db(env,`UPDATE calendar_first_live_rehearsal SET activation_json=?,receipt_json=?
   WHERE invitation_id=? AND order_id=? AND public_id=? AND sold_json=? AND target_json=? AND activation_json IS NULL AND receipt_json IS NULL`,
   JSON.stringify(resolved.activation),JSON.stringify(raw),invitationId,orderId,r.public_id,r.sold_json,r.target_json).run();
 const saved=await verifyRecord(await row(env,invitationId));
 if(!same(saved.activation,resolved.activation)||!same(saved.raw,raw))fail('calendar-first-receipt-cas-conflict');
 return {status:'recorded',outcome:'done',activation:saved.activation};
}
export async function finalizeCalendarFirst(env,{invitationId,orderId}){
 const r=await row(env,invitationId),record=await verifyRecord(r);
 if(r.order_id!==orderId||!record.activation)fail('calendar-first-receipt-required');
 const bucket=env.PUBLISHED_HTML,id=record.first.publicId,key=liveKey(id);
 let current=await read(bucket,id);
 if(matchesFinal(current,record))return {status:'recorded',activation:record.activation};
 if(!current||current.kind!==KIND||!same(rawReceipt(current),record.raw))fail('calendar-first-receipt-conflict');
 const identity={publicId:id,generation:2,kind:'live',revisionId:record.first.revisionId,expiresAt:record.activation.expiresAtMs};
 const html=fixedMarker(identity)+current.body,artifact={...identity,sha256:await hash(html)};
 // This bridge deliberately accepts only the exact recorded original first
 // carrier and one CAS; no general overwrite or old marker reinterpretation.
 await bucket.put(key,html,options(fixedMeta(artifact),current.etag));
 current=await read(bucket,id);
 if(!matchesFinal(current,record)||current.sha256!==artifact.sha256)fail('calendar-final-unconfirmed');
 return {status:'recorded',activation:record.activation};
}
