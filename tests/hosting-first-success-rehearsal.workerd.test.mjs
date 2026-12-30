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
 import {registerFirstSuccess,promoteWithFirstSuccess,withdrawAuthorizedFixture} from './tests/fixtures/hosting-first-success-rehearsal.mjs';
 globalThis.fetch=async()=>{throw new Error('Unexpected external request')};
 export default {async fetch(request,env){
  const mode=new URL(request.url).pathname,data=await request.json();
  try{
   if(mode==='/register')return Response.json(await registerFirstSuccess(env,data));
   const bucket=env.PUBLISHED_HTML;
   if(['/fail-before','/lose-live-ack','/withdraw-lose-live-ack','/hold-first'].includes(mode)){
    env={...env,PUBLISHED_HTML:{
     head:bucket.head.bind(bucket),get:bucket.get.bind(bucket),
     async put(key,value,options){
      if(mode==='/hold-first'){const gate=await env.PAUSE.fetch('https://fixture.test/claim');if(!gate.ok)throw Error('fixture gate unavailable');return bucket.put(key,value,options);}
      if(mode==='/fail-before')throw new Error('fictional live write failed before commit');
      const result=await bucket.put(key,value,options);
      if(result)throw new Error('fictional live acknowledgement lost after commit');
      return result;
     }
    }};
   }else if(!['/promote','/withdraw'].includes(mode))return new Response(null,{status:404});
   if(mode.startsWith('/withdraw'))return Response.json(await withdrawAuthorizedFixture(env,data));
   return Response.json(await promoteWithFirstSuccess(env,data));
  }catch(error){return Response.json({error:error.code||error.message},{status:409})}
 }};
`;
const deferred=()=>{let resolve;const promise=new Promise(done=>{resolve=done});return {resolve,promise}};
async function fixture(t){
 const gate={arrived:deferred(),release:deferred()};
 const {outputFiles}=await build({stdin:{contents:workerSource,resolveDir:root},bundle:true,write:false,platform:'browser',format:'esm',conditions:['workerd','worker','module']});
 const runtime=new Miniflare(convertV4MiniflareOptions({workers:[
  {name:'orchestration-fixture',compatibilityDate:'2026-12-10',modules:[{type:'ESModule',path:'worker.mjs',contents:outputFiles[0].text}],d1Databases:{DB:'rehearsal-db'},r2Buckets:{PUBLISHED_HTML:'rehearsal-live'},serviceBindings:{async PAUSE(request){if(new URL(request.url).pathname!=='/claim')return new Response(null,{status:404});gate.arrived.resolve();await gate.release.promise;return new Response(null,{status:204});}}},
  {name:'guest-fixture',compatibilityDate:'2026-12-10',modules:[{type:'ESModule',path:'delivery.mjs',contents:await read('workers/delivery/index.mjs')}],r2Buckets:{PUBLISHED_HTML:'rehearsal-live'}}
 ]}));
 t.after(async()=>{gate.release.resolve();await runtime.dispose()});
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
 return {db,bucket,record,snapshot,call,guestRead,gate,guest};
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
 const final=candidate(2,activation.expiresAtMs);
 const next=await f.call('/promote',payload(s,final));
 assert.equal(next.outcome,'done');assert.deepEqual(next.activation,activation);
 const current=await f.snapshot(live(publicId));
 assert.notEqual(current.version,original.version);assert.ok(current.uploaded>original.uploaded);
 assert.equal(current.html,final.html);assert.equal(await f.guestRead(publicId,200),final.html);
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

const tombstone=(id,generation)=>{
 const html=`<!doctype html>\n<!-- sv:1:${id.replaceAll('-','%2D')}:${generation}:tombstone:: -->\n<html lang="en"><title>Invitation unavailable</title><p>Invitation unavailable.</p></html>`;
 return {publicId:id,generation,kind:'tombstone',revisionId:null,expiresAt:null,html,sha256:sha(html)};
};
const terminal=async(f,s,expected)=>{
 const row=await f.record(s.invitationId);
 assert.ok(row.withdrawal_intent_json&&row.withdrawal_receipt_json);
 const receipt=JSON.parse(row.withdrawal_receipt_json);
 assert.equal(receipt.termStatus,expected);assert.equal(receipt.tombstone.kind,'tombstone');
 const denied=await f.snapshot(live(receipt.tombstone.publicId));
 assert.equal(receipt.tombstone.uploaded,denied.uploaded);assert.equal(receipt.tombstone.version,denied.version);
 assert.equal(receipt.tombstone.sha256,denied.metadata.sha256);assert.equal(receipt.tombstone.etag,denied.etag);
 assert.equal(denied.metadata.kind,'tombstone');await f.guestRead(denied.metadata.publicId,404);
 return row;
};

test('authorized local withdrawal preserves a recorded first success and recovers exact pending visible first success once',async t=>{
 const f=await fixture(t),expiry=Date.now()+3600000;
 for(const [i,mode] of ['recorded','lost'].entries()){
  const id='fictional-calendar-withdrawal-'+mode,s=sold(Date.now()-2000,{invitationId:'fictional-'+mode+'-invitation',orderId:'fictional-'+mode+'-order'});
  const a=candidate(1,expiry,id),b=candidate(3,expiry,id),deny=tombstone(id,2);
  await f.call('/register',{soldTerm:s,artifact:a});
  let originalActivation=null;
  if(mode==='recorded')originalActivation=(await f.call('/promote',payload(s,a))).activation;
  else assert.match((await f.call('/lose-live-ack',payload(s,a),409)).error,/lost after commit/);
  const first=await f.snapshot(live(id));assert.equal(await f.guestRead(id,200),a.html);
  if(mode==='lost')assert.equal((await f.record(s.invitationId)).activation_json,null);
  const withdrew=await f.call(i?'/withdraw-lose-live-ack':'/withdraw',payload(s,deny));
  assert.equal(withdrew.status,'withdrawn');assert.equal(withdrew.termStatus,'recorded');
  assert.equal(withdrew.activation.firstSuccess.firstSucceededAtMs,first.uploaded);
  if(originalActivation)assert.deepEqual(withdrew.activation,originalActivation);
  const recorded=await terminal(f,s,'recorded'),oldDenial=await f.snapshot(live(id));
  const replay=await f.call('/withdraw',payload(s,deny));assert.deepEqual(replay,withdrew);
  assert.deepEqual(await f.record(s.invitationId),recorded);assert.deepEqual(await f.snapshot(live(id)),oldDenial);
  assert.equal((await f.call('/promote',payload(s,b),409)).error,'rehearsal-withdrawn-or-pending');
  assert.equal(await f.guestRead(id,404),'Invitation not found.','guest remains withdrawn regardless of term state');
 }
});

test('authorized local withdrawal continues after first receipt CAS fault, records explicit unresolved term and denies every unsafe republish',async t=>{
 const f=await fixture(t),id='fictional-calendar-withdrawal-unresolved',s=sold(Date.now()-2000),expiry=Date.now()+3600000,a=candidate(1,expiry,id),deny=tombstone(id,2);
 await f.call('/register',{soldTerm:s,artifact:a});
 assert.match((await f.call('/lose-live-ack',payload(s,a),409)).error,/lost after commit/);
 const first=await f.snapshot(live(id));assert.equal(await f.guestRead(id,200),a.html);
 await f.db.prepare(`CREATE TRIGGER injected_activation_receipt_failure BEFORE UPDATE ON hosting_first_success_rehearsal
  WHEN NEW.activation_json IS NOT NULL AND OLD.activation_json IS NULL
  BEGIN SELECT RAISE(ABORT,'fictional first receipt unavailable'); END;`).run();
 const withdrew=await f.call('/withdraw',payload(s,deny));
 assert.deepEqual(withdrew,{status:'withdrawn',termStatus:'unresolved-first-success',activation:null});
 const recorded=await terminal(f,s,'unresolved-first-success');
 assert.equal(recorded.activation_json,null);assert.equal(recorded.r2_receipt_json,null);
 assert.notEqual((await f.snapshot(live(id))).version,first.version);
 await f.db.prepare('DROP TRIGGER injected_activation_receipt_failure').run();
 assert.equal((await f.call('/promote',payload(s,a),409)).error,'rehearsal-withdrawn-or-pending');
 assert.equal((await f.call('/promote',payload(s,candidate(3,expiry,id)),409)).error,'rehearsal-withdrawn-or-pending');
 await assert.rejects(()=>f.db.prepare('UPDATE hosting_first_success_rehearsal SET activation_json=?,r2_receipt_json=? WHERE invitation_id=?').bind('{}','{}',s.invitationId).run(),/immutable first-success rehearsal record/);
 assert.deepEqual(await f.record(s.invitationId),recorded);await f.guestRead(id,404);
});

test('authorized withdrawal while first native conditional PUT is held wins; lost withdrawal disposition stays denied until exact retry',async t=>{
 const f=await fixture(t),id='fictional-calendar-withdrawal-held',s=sold(Date.now()-2000),expiry=Date.now()+3600000,a=candidate(1,expiry,id),deny=tombstone(id,2);
 await f.call('/register',{soldTerm:s,artifact:a});
 // Actual older candidate is paused between eligibility and native R2 CAS.
 const old=f.call('/hold-first',payload(s,a),409);
 await Promise.race([f.gate.arrived.promise,old.then(()=>{throw Error('did not hold first actual conditional write')})]);
 assert.equal(await f.bucket.head(live(id)),null);await f.guestRead(id,404);
 await f.db.prepare(`CREATE TRIGGER injected_withdrawal_receipt_failure BEFORE UPDATE ON hosting_first_success_rehearsal
  WHEN NEW.withdrawal_receipt_json IS NOT NULL AND OLD.withdrawal_receipt_json IS NULL
  BEGIN SELECT RAISE(ABORT,'fictional withdrawal receipt lost'); END;`).run();
 const pending=await f.call('/withdraw',payload(s,deny));
 assert.deepEqual(pending,{status:'withdrawn-receipt-pending',termStatus:'unconfirmed'});
 const actualTombstone=await f.snapshot(live(id));assert.equal(actualTombstone.metadata.kind,'tombstone');
 const pendingRow=await f.record(s.invitationId);assert.ok(pendingRow.withdrawal_intent_json);
 assert.equal(pendingRow.withdrawal_receipt_json,null);assert.equal(pendingRow.activation_json,null);
 await f.guestRead(id,404);
 f.gate.release.resolve();
 assert.equal((await old).error,'rehearsal-withdrawn-or-pending');
 assert.deepEqual(await f.snapshot(live(id)),actualTombstone);
 assert.equal((await f.call('/promote',payload(s,candidate(3,expiry,id)),409)).error,'rehearsal-withdrawn-or-pending');
 await f.db.prepare('DROP TRIGGER injected_withdrawal_receipt_failure').run();
 const recovered=await f.call('/withdraw',payload(s,deny));
 assert.deepEqual(recovered,{status:'withdrawn',termStatus:'unresolved-first-success',activation:null});
 const recorded=await terminal(f,s,'unresolved-first-success');
 assert.equal(recorded.activation_json,null);assert.deepEqual(await f.snapshot(live(id)),actualTombstone);
});

// Pure fixture artifact framing: preserve the already-published exact HTML
// content and revision, changing only the existing generation/expiry marker.
// The initial expiry below is the existing finite test eligibility fixture,
// NOT an approved provisional commercial expiry or guest access grace.
function reframed(artifact,generation,expiresAt){
 const body=artifact.html.split('\n').slice(2).join('\n');
 const html=`<!doctype html>\n<!-- sv:1:${artifact.publicId.replaceAll('-','%2D')}:${generation}:live:${artifact.revisionId.replaceAll('-','%2D')}:${expiresAt??''} -->\n${body}`;
 return {...artifact,generation,expiresAt,html,sha256:sha(html)};
}
test('local final India expiry: same URL and revision use next immutable artifact, not first-generation rewrite or a reset',async t=>{
 const f=await fixture(t),id='fictional-calendar-c07-final-expiry',s=sold(Date.now()-2000);
 const technicalFixtureExpiry=Date.now()+3600000,first=candidate(1,technicalFixtureExpiry,id);
 await f.call('/register',{soldTerm:s,artifact:first});
 const paid=await f.call('/promote',payload(s,first));
 const activation=paid.activation,firstStored=await f.snapshot(live(id)),record=await f.record(s.invitationId);
 const expectedExpiry=addHostingCalendarMonthsIst(firstStored.uploaded,12);
 assert.equal(activation.firstSuccess.firstSucceededAtMs,firstStored.uploaded);
 assert.equal(activation.expiresAtMs,expectedExpiry);
 assert.notEqual(expectedExpiry,technicalFixtureExpiry);
 assert.equal(firstStored.metadata.expiresAt,String(technicalFixtureExpiry));
 const url='https://guest.fixture/i/'+id+'/';
 const initialGuest=await f.guest.fetch(url);
 assert.equal(initialGuest.status,200);assert.equal(initialGuest.headers.get('ETag'),firstStored.etag);
 assert.equal(await initialGuest.text(),first.html);
 // Exact production identity includes generation, revision, expiry and SHA.
 // Changing the first generation's marker is not permitted.
 const sameGen=reframed(first,1,expectedExpiry);
 assert.equal((await f.call('/promote',payload(s,sameGen),409)).error,'rehearsal-older-or-conflicting-generation');
 for(const wrong of [technicalFixtureExpiry,expectedExpiry+1,null]){
  const changed=reframed(first,2,wrong);
  assert.equal((await f.call('/promote',payload(s,changed),409)).error,'rehearsal-calendar-expiry-conflict');
 }
 assert.deepEqual(await f.snapshot(live(id)),firstStored);assert.deepEqual(await f.record(s.invitationId),record);
 await pause();
 const final=reframed(first,2,expectedExpiry);
 assert.equal(final.revisionId,first.revisionId);
 assert.equal(final.html.split('\n').slice(2).join('\n'),first.html.split('\n').slice(2).join('\n'));
 assert.notEqual(final.sha256,first.sha256);
 const completed=await f.call('/promote',payload(s,final));
 assert.equal(completed.outcome,'done');assert.deepEqual(completed.activation,activation);
 const current=await f.snapshot(live(id));
 assert.equal(current.metadata.publicId,id);assert.equal(current.metadata.generation,'2');
 assert.equal(current.metadata.revisionId,first.revisionId);assert.equal(current.metadata.expiresAt,String(expectedExpiry));
 assert.equal(current.metadata.sha256,final.sha256);assert.equal(current.html,final.html);
 assert.ok(current.uploaded>firstStored.uploaded);assert.notEqual(current.version,firstStored.version);assert.notEqual(current.etag,firstStored.etag);
 const oldTag=await f.guest.fetch(url,{headers:{'If-None-Match':firstStored.etag}});
 assert.equal(oldTag.status,200);assert.equal(oldTag.headers.get('ETag'),current.etag);assert.equal(await oldTag.text(),final.html);
 const finalTag=await f.guest.fetch(url,{headers:{'If-None-Match':current.etag}});
 assert.equal(finalTag.status,304);assert.equal(await finalTag.text(),'');
 // Same-generation final replay and delayed original first generation replay
 // cannot rewrite R2 or reset the original privately recorded first clock.
 const exactReplay=await f.call('/promote',payload(s,final));
 assert.equal(exactReplay.outcome,'done');assert.deepEqual(exactReplay.activation,activation);
 const oldReplay=await f.call('/promote',payload(s,first));
 assert.equal(oldReplay.outcome,'superseded');assert.deepEqual(oldReplay.activation,activation);
 assert.equal((await f.call('/promote',payload(s,reframed(final,3,expectedExpiry+86400000)),409)).error,'rehearsal-calendar-expiry-conflict');
 assert.deepEqual(await f.snapshot(live(id)),current);
 assert.deepEqual(await f.record(s.invitationId),record);
 const raw=JSON.parse(record.r2_receipt_json);
 assert.equal(raw.uploaded,firstStored.uploaded);assert.equal(raw.version,firstStored.version);assert.equal(raw.etag,firstStored.etag);
 assert.notEqual(raw.uploaded,current.uploaded);
 assert.equal(activation.expiresAtMs,expectedExpiry);
});
