import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
import {addHostingCalendarMonthsIst} from '../workers/application/hosting-calendar-term.mjs';

// Actual current standalone Delivery Worker + native disposable R2. The
// clock seam exists only in this test wrapper, never in shipped source.
const source=await readFile(new URL('../workers/delivery/index.mjs',import.meta.url),'utf8');
const firstKind='calendar-first-grace-live-v1',fixedKind='calendar-grace-live-v1';
const policy='owner-8299948189',span=15*86400000;
const key=id=>'live/'+id+'/index.html';
const url=(id,host='localhost')=>'https://'+host+'/i/'+id+'/';
const sha=text=>createHash('sha256').update(text).digest('hex');
const escape=v=>encodeURIComponent(v).replaceAll('-','%2D');
const body='<html lang="en"><title>Fictional approved grace</title><p>Local record only</p></html>';
const wrapper=`
import delivery from './delivery.mjs';
export default {async fetch(request,env){
 const previous=Date.now,clock=request.headers.get('x-fixture-clock');
 if(clock!==null)Date.now=()=>Number(clock);
 try{return await delivery.fetch(request,env);}finally{Date.now=previous;}
}};`;
function artifact(id,kind,paid,revision='fixture-grace-revision',generation='2'){
 const meta={kind,publicId:id,generation:kind===firstKind?'1':generation,revisionId:revision,graceDays:'15',policyRevision:policy};
 const marker=kind===firstKind?
  'sv:calendar-first-grace:v1:'+escape(id)+':1:'+escape(revision)+':12:Asia/Kolkata:15:'+policy:
  'sv:calendar-grace:v1:'+escape(id)+':'+generation+':'+escape(revision)+':'+paid+':'+(paid+span)+':15:'+policy;
 if(kind===firstKind)Object.assign(meta,{months:'12',calendar:'Asia/Kolkata'});
 else Object.assign(meta,{expiresAt:String(paid),guestAccessEndsAt:String(paid+span)});
 const html='<!doctype html>\n<!-- '+marker+' -->\n'+body;
 return {html,meta:{...meta,sha256:sha(html)}};
}
const request=(worker,id,clock,{host='localhost',method='GET',tag}={})=>worker.fetch(url(id,host),{method,headers:{'x-fixture-clock':String(clock),...(tag?{'If-None-Match':tag}:{})}});
async function denied(r){
 assert.equal(r.status,404);assert.match(r.headers.get('cache-control'),/no-store/);await r.body?.cancel();
}
async function fixture(t){
 const r2Buckets={PUBLISHED_HTML:'delivery-local-grace-fixture'};
 const enabled={DELIVERY_ENV:'local-test',CALENDAR_FIRST_LIVE_VERSION:'calendar-first-live-v1',CALENDAR_GUEST_GRACE_VERSION:fixedKind};
 const worker=(name,bindings)=>({name,compatibilityDate:'2026-12-10',r2Buckets,bindings,modules:[
  {type:'ESModule',path:'fixture.mjs',contents:wrapper},{type:'ESModule',path:'delivery.mjs',contents:source}]});
 const runtime=new Miniflare(convertV4MiniflareOptions({workers:[
  worker('enabled',enabled),worker('default-off',{}),worker('old-only',{DELIVERY_ENV:'local-test',CALENDAR_FIRST_LIVE_VERSION:'calendar-first-live-v1'}),
  worker('wrong-environment',{...enabled,DELIVERY_ENV:'production'}),worker('wrong-version',{...enabled,CALENDAR_GUEST_GRACE_VERSION:'unknown'})
 ]}));
 t.after(()=>runtime.dispose());
 const workers=Object.fromEntries(await Promise.all(['enabled','default-off','old-only','wrong-environment','wrong-version'].map(async name=>[name,await runtime.getWorker(name)])));
 return {workers,bucket:await runtime.getR2Bucket('PUBLISHED_HTML','enabled')};
}
async function expectGrace(f,id,a,put,paid){
 const cutoff=paid+span;
 for(const clock of [paid-1,paid,cutoff-1]){
  const r=await request(f.workers.enabled,id,clock);assert.equal(r.status,200);
  assert.equal(r.headers.get('ETag'),put.httpEtag);assert.match(r.headers.get('cache-control'),/must-revalidate/);
  assert.match(r.headers.get('content-security-policy'),/default-src 'none'/);assert.equal(await r.text(),a.html);
 }
 let r=await request(f.workers.enabled,id,cutoff-1,{method:'HEAD'});
 assert.equal(r.status,200);assert.equal(await r.text(),'');assert.equal(r.headers.get('ETag'),put.httpEtag);
 r=await request(f.workers.enabled,id,cutoff-1,{tag:put.httpEtag});assert.equal(r.status,304);assert.equal(await r.text(),'');
 for(const clock of [cutoff,cutoff+1]){
  await denied(await request(f.workers.enabled,id,clock));
  await denied(await request(f.workers.enabled,id,clock,{method:'HEAD'}));
  await denied(await request(f.workers.enabled,id,clock,{tag:put.httpEtag}));
 }
 for(const name of ['default-off','old-only','wrong-environment','wrong-version'])await denied(await request(f.workers[name],id,paid));
 await denied(await request(f.workers.enabled,id,paid,{host:'shubhavele.life'}));
 const exact=await f.bucket.get(key(id));assert.equal(await exact.text(),a.html);
 assert.equal(exact.version,put.version);assert.deepEqual(exact.customMetadata,a.meta);
}
test('native independent first and fixed approved guest grace: exact cutoff, ETag/HEAD, no rewrite',{timeout:60000},async t=>{
 const f=await fixture(t),firstId='fictional-grace-first-native',first=artifact(firstId,firstKind);
 const firstPut=await f.bucket.put(key(firstId),first.html,{customMetadata:first.meta});assert.ok(firstPut);
 const uploaded=firstPut.uploaded.getTime(),paid=addHostingCalendarMonthsIst(uploaded,12);
 assert.ok(Number.isSafeInteger(paid)&&paid>uploaded);
 await denied(await request(f.workers.enabled,firstId,uploaded-1));
 await expectGrace(f,firstId,first,firstPut,paid);
 // Explicit fixed marker carries original date, never recalculates term or
 // grace from its new upload. Distinct synthetic key, no actual publication.
 const fixedId='fictional-grace-fixed-native',fixed=artifact(fixedId,fixedKind,paid);
 const fixedPut=await f.bucket.put(key(fixedId),fixed.html,{customMetadata:fixed.meta});
 await expectGrace(f,fixedId,fixed,fixedPut,paid);
 const updated=artifact(fixedId,fixedKind,paid,'fixture-grace-updated','3');
 const repub=await f.bucket.put(key(fixedId),updated.html,{customMetadata:updated.meta});
 assert.equal(updated.meta.expiresAt,fixed.meta.expiresAt);
 assert.equal(updated.meta.guestAccessEndsAt,fixed.meta.guestAccessEndsAt);
 await expectGrace(f,fixedId,updated,repub,paid);
 t.diagnostic('Actual standalone native R2 first upload and explicit fixed generation 2/3 markers preserve guest access through paid cutoff and 15-day grace; exact cutoff rejects cached GET and HEAD. No application order/payment/publication or deployment claim.');
});

test('native explicit grace markers reject malformed authority and preserve legacy cutoff/tombstone',{timeout:60000},async t=>{
 const f=await fixture(t),paid=Date.now()+24*60*60*1000;
 for(const kind of [firstKind,fixedKind]){
  const id='fictional-grace-bad-'+kind,a=artifact(id,kind,paid);
  const wrongPolicyHtml=a.html.replace(policy,'wrong-policy');
  const wrongRevisionHtml=a.html.replace(escape(a.meta.revisionId),'other%2Drevision');
  const cases=[
   {html:a.html,meta:{...a.meta,graceDays:'14'}},
   {html:a.html,meta:{...a.meta,policyRevision:'wrong-policy'}},
   {html:a.html,meta:{...a.meta,sha256:'0'.repeat(64)}},
   {html:a.html,meta:{...a.meta,publicId:'fictional-grace-other-id'}},
   {html:a.html,meta:{...a.meta,revisionId:'fixture-other-revision'}},
   {html:a.html,meta:{...a.meta,unexpected:'extra'}},
   {html:wrongPolicyHtml,meta:{...a.meta,sha256:sha(wrongPolicyHtml)}},
   {html:wrongRevisionHtml,meta:{...a.meta,sha256:sha(wrongRevisionHtml)}},
   {html:a.html,meta:{...a.meta,generation:kind===firstKind?'2':'1'}},
  ];
  if(kind===fixedKind){
   const wrongCutoffHtml=a.html.replace(String(paid+span),String(paid+span+1));
   cases.push({html:a.html,meta:{...a.meta,guestAccessEndsAt:String(paid+span+1)}},
    {html:wrongCutoffHtml,meta:{...a.meta,guestAccessEndsAt:String(paid+span+1),sha256:sha(wrongCutoffHtml)}},
    {html:a.html,meta:{...a.meta,expiresAt:'not-a-date'}});
  }else cases.push({html:a.html,meta:{...a.meta,months:'13'}},{html:a.html,meta:{...a.meta,calendar:'UTC'}},{html:a.html,meta:{...a.meta,expiresAt:String(paid)}});
  for(const bad of cases){
   const put=await f.bucket.put(key(id),bad.html,{customMetadata:bad.meta});
   await denied(await request(f.workers.enabled,id,put.uploaded.getTime()+1));
  }
 }
 for(const [label,expiresAt] of [['finite',paid],['null',null],['tombstone',null]]){
  const id='fictional-grace-legacy-'+label,html='<html><p>Existing legacy '+label+'</p></html>';
  const meta={publicId:id,generation:'1',kind:label==='tombstone'?'tombstone':'live',revisionId:'fixture-legacy',sha256:sha(html),...(expiresAt===null?{}:{expiresAt:String(expiresAt)})};
  const put=await f.bucket.put(key(id),html,{customMetadata:meta});
  for(const name of ['enabled','default-off']){
   const worker=f.workers[name];
   if(label==='tombstone'){await denied(await request(worker,id,paid-1));continue;}
   let r=await request(worker,id,paid-1);assert.equal(r.status,200);assert.equal(await r.text(),html);
   r=await request(worker,id,paid,{tag:put.httpEtag});
   if(label==='finite')await denied(r);else {assert.equal(r.status,304);assert.equal(await r.text(),'');}
  }
 }
});
