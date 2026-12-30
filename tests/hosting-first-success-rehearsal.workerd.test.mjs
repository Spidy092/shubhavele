import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {build} from 'esbuild';
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
import {addHostingCalendarMonthsIst} from '../workers/application/hosting-calendar-term.mjs';

const root=fileURLToPath(new URL('../',import.meta.url));
const read=path=>readFile(new URL('../'+path,import.meta.url),'utf8');
const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
const publicId='fixture-calendar-c07-first-success';
const sold=(now,overrides={})=>({contract:'hosting-sold-term/v1',kind:'calendar-months',
 invitationId:'fictional-c07-invitation',orderId:'fictional-c07-paid-order',offerRevision:'fictional-c07-offer-v1',
 paidRevisionId:'fictional-c07-paid-revision',purchasedAtMs:now,months:12,calendar:'Asia/Kolkata',...overrides});
const candidate=(generation,expiresAt,id=publicId)=>{
 const revisionId='fictional-c07-revision'+generation;
 const html=`<!doctype html>\n<!-- sv:1:${id.replaceAll('-','%2D')}:${generation}:live:${revisionId.replaceAll('-','%2D')}:${expiresAt} -->\n<html lang="en"><title>Fictional C07 ${generation}</title><p>Local technical fixture only.</p></html>`;
 return {publicId:id,generation,kind:'live',revisionId,expiresAt,html,sha256:sha(html)};
};
const live=id=>'live/'+id+'/index.html';
const archive=(id,generation)=>'history/'+id+'/'+generation+'/index.html';
const workerSource=`
 import {registerFirstSuccess,promoteWithFirstSuccess} from './tests/fixtures/hosting-first-success-rehearsal.mjs';
 globalThis.fetch=async()=>{throw new Error('Unexpected external request')};
 export default {async fetch(request,env){
  const mode=new URL(request.url).pathname,data=await request.json();
  try{
   if(mode==='/register')return Response.json(await registerFirstSuccess(env,data));
   const bucket=env.PUBLISHED_HTML;
   if(mode==='/fail-before' || mode==='/lose-live-ack'){
    env={...env,PUBLISHED_HTML:{
     head:bucket.head.bind(bucket),get:bucket.get.bind(bucket),
     async put(key,value,options){
      if(mode==='/fail-before')throw new Error('fictional live write failed before commit');
      const result=await bucket.put(key,value,options);
      if(result)throw new Error('fictional live acknowledgement lost after commit');
      return result;
     }
    }};
   }else if(mode!=='/promote')return new Response(null,{status:404});
   return Response.json(await promoteWithFirstSuccess(env,data));
  }catch(error){return Response.json({error:error.code||error.message},{status:409})}
 }};
`;
async function fixture(t){
 const {outputFiles}=await build({stdin:{contents:workerSource,resolveDir:root},bundle:true,write:false,platform:'browser',format:'esm',conditions:['workerd','worker','module']});
 const runtime=new Miniflare(convertV4MiniflareOptions({workers:[
  {name:'orchestration-fixture',compatibilityDate:'2026-12-10',modules:[{type:'ESModule',path:'worker.mjs',contents:outputFiles[0].text}],d1Databases:{DB:'rehearsal-db'},r2Buckets:{PUBLISHED_HTML:'rehearsal-live'}},
  {name:'guest-fixture',compatibilityDate:'2026-12-10',modules:[{type:'ESModule',path:'delivery.mjs',contents:await read('workers/delivery/index.mjs')}],r2Buckets:{PUBLISHED_HTML:'rehearsal-live'}}
 ]}));
 t.after(()=>runtime.dispose());
 const db=await runtime.getD1Database('DB','orchestration-fixture');
 const bucket=await runtime.getR2Bucket('PUBLISHED_HTML','orchestration-fixture');
 const app=await runtime.getWorker('orchestration-fixture'),guest=await runtime.getWorker('guest-fixture');
 const ddl=await read('tests/fixtures/hosting-first-success-rehearsal.sql');
 await db.batch(ddl.split('\n-- statement\n').map(s=>db.prepare(s)));
 const call=async(mode,data,code=200)=>{
  const r=await app.fetch('https://app.fixture'+mode,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(data)});
  assert.equal(r.status,code,await r.clone().text());return r.json();
 };
 const record=id=>db.prepare('SELECT * FROM hosting_first_success_rehearsal WHERE invitation_id=?').bind(id).first();
 const snapshot=async key=>{
  const r=await bucket.get(key);if(!r)return null;return {uploaded:r.uploaded.getTime(),version:r.version,etag:r.httpEtag,metadata:r.customMetadata,html:await r.text()};
 };
 const guestRead=async(id,code)=>{
  const r=await guest.fetch('https://guest.fixture/i/'+id+'/');assert.equal(r.status,code);return r.text();
 };
 return {db,bucket,record,snapshot,call,guestRead};
}
const pause=()=>new Promise(r=>setTimeout(r,30));
function metadata(a){return {publicId:a.publicId,generation:String(a.generation),kind:a.kind,revisionId:a.revisionId,expiresAt:String(a.expiresAt),sha256:a.sha256};}
function payload(s,a){return {invitationId:s.invitationId,orderId:s.orderId,artifact:a};}

test('local first calendar success: failed initial write and lost ACK cannot start from paid/archive or be overwritten before private receipt CAS',async t=>{
 const f=await fixture(t),s=sold(Date.now()-1000);
 const expiry=Date.now()+3600000; // existing local guest eligibility fixture ONLY; not resolved commercial expiry.
 const a=candidate(1,expiry),b=candidate(2,expiry);
 const initial=await f.call('/register',{soldTerm:s,artifact:a});
 assert.deepEqual(initial,{status:'awaiting-first-publication',activation:null});
 // Preparation object is explicitly not publication evidence.
 await f.bucket.put(archive(publicId,1),a.html,{customMetadata:metadata(a),onlyIf:new Headers({'If-None-Match':'*'})});
 const prepared=await f.snapshot(archive(publicId,1));
 assert.ok(prepared.uploaded>=s.purchasedAtMs);
 await pause();
 assert.match((await f.call('/fail-before',payload(s,a),409)).error,/fictional live write failed before commit/);
 let r=await f.record(s.invitationId);
 assert.equal(r.activation_json,null);assert.equal(r.r2_receipt_json,null);
 assert.equal(await f.bucket.head(live(publicId)),null);await f.guestRead(publicId,404);
 assert.equal((await f.call('/promote',payload(s,b),409)).error,'rehearsal-awaiting-original-first-receipt');
 assert.equal((await f.call('/promote',{...payload(s,a),orderId:'wrong-order'},409)).error,'rehearsal-scope-denied');
 assert.equal((await f.call('/register',{soldTerm:{...s,offerRevision:'different-offer'},artifact:a},409)).error,'rehearsal-registration-conflict');
 assert.match((await f.call('/lose-live-ack',payload(s,a),409)).error,/fictional live acknowledgement lost after commit/);
 const original=await f.snapshot(live(publicId));
 assert.ok(original.uploaded>prepared.uploaded);assert.equal(original.html,a.html);
 assert.equal(await f.guestRead(publicId,200),a.html);
 r=await f.record(s.invitationId);assert.equal(r.activation_json,null);assert.equal(r.r2_receipt_json,null);
 // Even a genuinely visible candidate remains protected from generation 2
 // until exact current live readback and once-only private D1 receipt succeed.
 assert.equal((await f.call('/promote',payload(s,b),409)).error,'rehearsal-awaiting-original-first-receipt');
 await f.db.prepare(`CREATE TRIGGER injected_first_receipt_failure BEFORE UPDATE ON hosting_first_success_rehearsal
  BEGIN SELECT RAISE(ABORT,'fictional D1 receipt fault'); END;`).run();
 assert.match((await f.call('/promote',payload(s,a),409)).error,/fictional D1 receipt fault/);
 assert.deepEqual(await f.snapshot(live(publicId)),original);
 r=await f.record(s.invitationId);assert.equal(r.activation_json,null);assert.equal(r.r2_receipt_json,null);
 await f.db.prepare('DROP TRIGGER injected_first_receipt_failure').run();
 await pause();
 const outcomes=await Promise.all([f.call('/promote',payload(s,a)),f.call('/promote',payload(s,a))]);
 assert.equal(outcomes[0].status,'recorded');assert.equal(outcomes[1].status,'recorded');
 assert.deepEqual(outcomes[0].activation,outcomes[1].activation);
 const activation=outcomes[0].activation;
 assert.equal(activation.firstSuccess.firstSucceededAtMs,original.uploaded);
 assert.notEqual(activation.firstSuccess.firstSucceededAtMs,s.purchasedAtMs);
 assert.notEqual(activation.firstSuccess.firstSucceededAtMs,prepared.uploaded);
 assert.equal(activation.firstSuccess.publishedRevisionId,a.revisionId);
 assert.equal(activation.firstSuccess.paidRevisionId,s.paidRevisionId);
 assert.equal(activation.firstSuccess.publicationGeneration,1);
 assert.equal(activation.firstSuccess.artifactSha256,a.sha256);
 assert.equal(activation.soldTerm.calendar,'Asia/Kolkata');
 assert.equal(activation.expiresAtMs,addHostingCalendarMonthsIst(original.uploaded,12));
 r=await f.record(s.invitationId);
 const raw=JSON.parse(r.r2_receipt_json);
 assert.deepEqual({uploaded:raw.uploaded,version:raw.version,etag:raw.etag},{uploaded:original.uploaded,version:original.version,etag:original.etag});
 assert.equal(raw.receiptRef,activation.firstSuccess.receiptRef);
 assert.deepEqual(await f.snapshot(live(publicId)),original);
 assert.deepEqual(await f.snapshot(archive(publicId,1)),prepared);
 await assert.rejects(()=>f.db.prepare('UPDATE hosting_first_success_rehearsal SET activation_json=? WHERE invitation_id=?').bind('{}',s.invitationId).run(),/immutable first-success rehearsal record/);
 await pause();
 const next=await f.call('/promote',payload(s,b));
 assert.equal(next.outcome,'done');assert.deepEqual(next.activation,activation);
 const current=await f.snapshot(live(publicId));
 assert.notEqual(current.version,original.version);assert.ok(current.uploaded>original.uploaded);
 assert.equal(current.html,b.html);assert.equal(await f.guestRead(publicId,200),b.html);
 assert.deepEqual(await f.record(s.invitationId),r,'republish cannot change sold first-success receipt/start/expiry');
 const replay=await f.call('/promote',payload(s,a));
 assert.equal(replay.outcome,'superseded');assert.deepEqual(replay.activation,activation);
 assert.deepEqual(await f.record(s.invitationId),r);assert.deepEqual(await f.snapshot(live(publicId)),current);
});

test('local first calendar success: mismatched or pre-existing untracked live never supplies a clock; prior legacy remains unchanged',async t=>{
 const f=await fixture(t),now=Date.now()-2000,expiry=Date.now()+3600000,s=sold(now),a=candidate(1,expiry),b=candidate(2,expiry);
 const legacy={contract:'hosting-sold-term/v1',kind:'legacy-days',invitationId:'fictional-legacy-invitation',orderId:'fictional-legacy-order',
  offerRevision:'legacy-v1',paidRevisionId:'fictional-old-revision',purchasedAtMs:now,days:14,expiresAtMs:now+14*86400000};
 const old=await f.call('/register',{soldTerm:legacy,artifact:a});assert.deepEqual(old,{status:'legacy-retained',soldTerm:legacy});
 assert.equal(await f.record(legacy.invitationId),null);
 assert.equal((await f.call('/promote',payload(legacy,a),409)).error,'rehearsal-scope-denied');
 assert.equal((await f.call('/register',{soldTerm:{...s,calendar:'UTC'},artifact:a},409)).error,'rehearsal-invalid-sold-term');
 assert.equal((await f.call('/register',{soldTerm:s,artifact:{...a,sha256:'0'.repeat(64)}},409)).error,'rehearsal-invalid-artifact');
 // Deliberately private fixture corruption, not a valid publication:
 // a key existed before any trusted registration.
 await f.bucket.put(live(publicId),b.html,{customMetadata:metadata(b)});
 const foreign=await f.snapshot(live(publicId));
 assert.equal((await f.call('/register',{soldTerm:s,artifact:a},409)).error,'rehearsal-untracked-live');
 assert.equal(await f.record(s.invitationId),null);
 assert.deepEqual(await f.snapshot(live(publicId)),foreign);
 const id='fictional-calendar-c07-conflict',different=sold(now,{invitationId:'fictional-conflict-owner',orderId:'fictional-conflict-order'}),good=candidate(1,expiry,id),wrong=candidate(2,expiry,id);
 await f.call('/register',{soldTerm:different,artifact:good});
 await f.bucket.put(live(id),wrong.html,{customMetadata:metadata(wrong)});
 const wrongReceipt=await f.snapshot(live(id));
 assert.equal((await f.call('/promote',payload(different,good),409)).error,'rehearsal-live-not-exact');
 assert.equal((await f.record(different.invitationId)).activation_json,null);
 assert.deepEqual(await f.snapshot(live(id)),wrongReceipt);
});
