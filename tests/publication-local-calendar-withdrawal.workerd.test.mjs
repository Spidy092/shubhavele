import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
import {initialPublicationStatement,queueUnpublication,queuePublication,reconcileRestoredPublication,runPublicationJobs,getPublicationStatus} from '../workers/application/publication.mjs';
import {prepareFirstCalendarArtifact,registerCalendarFirst,publishCalendarFirst} from './fixtures/hosting-calendar-first-live-rehearsal.mjs';
const read=p=>readFile(new URL('../'+p,import.meta.url),'utf8');
const hash=s=>createHash('sha256').update(s).digest('hex');
const publicId='fixture-local-calendar-withdrawal';
const invitationId='11111111-1111-4111-8111-111111111111',ownerId='fixture-owner',revisionId='fixture-revision',orderId='fixture-paid-order';
const liveKey='live/'+publicId+'/index.html';
const archive='history/'+publicId+'/2/index.html';
const ownerOpts={ownerId,invitationId,idempotencyKey:'fixture-local-calendar-withdrawal'};
const source=await read('workers/delivery/index.mjs');
async function fixture(t,{lost=false}={}){
 const r2Buckets={PUBLISHED_HTML:'calendar-withdrawal-local'};
 const guest=(name,bindings={})=>({name,compatibilityDate:'2026-12-01',modules:[{type:'ESModule',path:'delivery.mjs',contents:source}],r2Buckets,bindings});
 const mf=new Miniflare(convertV4MiniflareOptions({workers:[
  {name:'storage',compatibilityDate:'2026-12-01',modules:true,script:'export default {fetch(){return new Response(null,{status:404})}}',d1Databases:{DB:'calendar-withdrawal-local-db'},r2Buckets},
  guest('guest-default'),guest('guest-local',{DELIVERY_ENV:'local-test',CALENDAR_FIRST_LIVE_VERSION:'calendar-first-live-v1'})
 ]}));
 t.after(()=>mf.dispose());
 const DB=await mf.getD1Database('DB','storage'),PUBLISHED_HTML=await mf.getR2Bucket('PUBLISHED_HTML','storage');
 for(const file of ['0001_auth.sql','0002_invitations.sql','0003_payments.sql','0004_publication.sql','0005_hosting.sql','0006_commerce.sql']){
  const sql=(await read('workers/application/migrations/'+file)).replace(/^\s*--.*$/gm,'');
  await DB.batch(sql.split(';').map(s=>s.trim()).filter(Boolean).map(s=>DB.prepare(s)));
 }
 await DB.batch((await read('tests/fixtures/hosting-calendar-first-live-rehearsal.sql')).split('\n-- statement\n').map(s=>DB.prepare(s)));
 const now=Date.now()-2000;
 await DB.batch([
  DB.prepare("INSERT INTO user (id,name,email,emailVerified,createdAt,updatedAt) VALUES ('fixture-owner','Fictional person','owner@example.test',1,?,?)").bind(now,now),
  DB.prepare("INSERT INTO invitations (id,owner_id,public_id,template_id,draft,created_at,updated_at) VALUES (?,?,?,'fixture','{}',?,?)").bind(invitationId,ownerId,publicId,now,now),
  DB.prepare("INSERT INTO revisions (id,invitation_id,draft_version,snapshot,created_at) VALUES (?,?,1,'{}',?)").bind(revisionId,invitationId,now),
  DB.prepare("INSERT INTO payment_orders (id,invitation_id,revision_id,amount_paisa,currency,provider,idempotency_key,state,created_at,expires_at,paid_at) VALUES (?,?,?,100,'INR','cashfree_sandbox','synthetic-only','paid',?,?,?)").bind(orderId,invitationId,revisionId,now-1000,now+10000,now),
  DB.prepare("INSERT INTO payment_captures VALUES ('fixture-capture',?,100,'INR',?)").bind(orderId,now),
  DB.prepare('INSERT INTO entitlements(invitation_id,order_id,granted_at) VALUES(?,?,?)').bind(invitationId,orderId,now)
 ]);
 const env={DB,PUBLISHED_HTML,APP_ENV:'development',AUTH_LOCAL_DEV:'true',TEST_HOSTING_SOLD_ORDER_CARRIER:'enabled',TEST_HOSTING_CALENDAR_WITHDRAWAL:'local-v1'};
 await initialPublicationStatement(env,{invitationId,revisionId,orderId,expiresAt:null,now}).run();
 const sold={contract:'hosting-sold-term/v1',kind:'calendar-months',invitationId,orderId,offerRevision:'fixture-offer-v1',paidRevisionId:revisionId,purchasedAtMs:now,months:12,calendar:'Asia/Kolkata'};
 const artifact=await prepareFirstCalendarArtifact({soldTerm:sold,publicId,revisionId,rendered:'<!doctype html><html lang="en"><title>Fictional local calendar withdrawal</title><p>Only local fixture</p></html>'});
 await registerCalendarFirst(env,{soldTerm:sold,artifact});
 const params={invitationId,orderId,artifact};
 if(lost){
  // Actual native R2 success followed by lost acknowledgement. The local
  // fixture's private first receipt is intentionally still unresolved.
  const storage=PUBLISHED_HTML;
  await assert.rejects(()=>publishCalendarFirst({...env,PUBLISHED_HTML:{
   head:storage.head.bind(storage),get:storage.get.bind(storage),async put(...args){
    const result=await storage.put(...args);if(result)throw Error('fixture native ACK lost');return result;
   }
  }},params),/fixture native ACK lost/);
 }else await publishCalendarFirst(env,params);
 // Fixture models the original purchase intent waiting for recovery, not a
 // fabricated successful source first-marker job. Let the new canonical owner
 // tombstone run independently while that older retry is deferred.
 await DB.prepare("UPDATE publication_jobs SET work_state='retry',next_attempt_at=?,last_error='fictional-local-first-pending' WHERE invitation_id=? AND generation=1")
  .bind(Date.now()+3600000,invitationId).run();
 const row=()=>DB.prepare('SELECT * FROM calendar_first_live_rehearsal WHERE invitation_id=?').bind(invitationId).first();
 const jobs=()=>DB.prepare('SELECT * FROM publication_jobs WHERE invitation_id=? ORDER BY generation').bind(invitationId).all().then(r=>r.results);
 const observed=()=>DB.prepare('SELECT * FROM publication_live WHERE invitation_id=?').bind(invitationId).first();
 const snap=async key=>{const o=await PUBLISHED_HTML.get(key);return o?{html:await o.text(),metadata:o.customMetadata,version:o.version,etag:o.httpEtag,uploaded:o.uploaded.getTime()}:null};
 const defaultGuest=await mf.getWorker('guest-default'),localGuest=await mf.getWorker('guest-local');
 const guestRead=async(worker,status)=>{const r=await worker.fetch('https://localhost/i/'+publicId+'/');assert.equal(r.status,status);if(status===404)assert.match(r.headers.get('cache-control'),/no-store/);return r.text();};
 return {DB,PUBLISHED_HTML,env,row,jobs,observed,snap,artifact,guestRead,defaultGuest,localGuest};
}
const errorCode=code=>error=>error?.code===code;
test('actual existing owner withdrawal queues canonical next tombstone for verified local calendar first marker and preserves known/unresolved receipt',async t=>{
 for(const lost of [false,true]){
  const f=await fixture(t,{lost}),before=await f.snap(liveKey),receipt=await f.row(),oldJob=(await f.jobs())[0];
  assert.equal(before.metadata.kind,'calendar-first-live-v1');assert.equal(await f.guestRead(f.localGuest,200),f.artifact.html);
  await f.guestRead(f.defaultGuest,404);
  if(lost){assert.equal(receipt.activation_json,null);assert.equal(receipt.receipt_json,null);}else{
   assert.equal(JSON.parse(receipt.activation_json).firstSuccess.firstSucceededAtMs,before.uploaded);assert.ok(receipt.receipt_json);
  }
  assert.equal(await f.observed(),null);
  await assert.rejects(()=>queueUnpublication({...ownerOpts,ownerId:'wrong-owner',env:f.env}),errorCode('invitation-not-found'));
  await assert.rejects(()=>queueUnpublication({...ownerOpts,env:{...f.env,TEST_HOSTING_CALENDAR_WITHDRAWAL:'off'}}),errorCode('unrecognized-live-object'));
  await assert.rejects(()=>queuePublication({...ownerOpts,revisionId,env:f.env}),errorCode('unrecognized-live-object'));
  await assert.rejects(()=>reconcileRestoredPublication(f.env,{invitationId,publicId}),errorCode('unrecognized-live-object'));
  await assert.rejects(()=>getPublicationStatus(f.env,{ownerId,invitationId}),errorCode('unrecognized-live-object'));
  assert.deepEqual(await f.jobs(),[oldJob]);assert.deepEqual(await f.snap(liveKey),before);
  const queued=await queueUnpublication({...ownerOpts,env:f.env});
  assert.deepEqual(queued,{generation:2,kind:'tombstone'});
  const pending=await f.jobs();assert.equal(pending.length,2);assert.deepEqual(pending[0],oldJob);
  assert.equal(pending[1].generation,2);assert.equal(pending[1].kind,'tombstone');assert.equal(pending[1].revision_id,null);assert.equal(pending[1].expires_at,null);
  assert.equal(await f.observed(),null,'no special logical-live observation or term inferred during queue');
  assert.deepEqual(await f.snap(liveKey),before);assert.equal(await f.guestRead(f.localGuest,200),f.artifact.html);
  const outcome=await runPublicationJobs(f.env,{render(){throw Error('tombstone must not render')}});
  assert.deepEqual(outcome,{done:1});
  const tombstone=await f.snap(liveKey),saved=await f.snap(archive),current=await f.observed(),jobs=await f.jobs();
  assert.equal(tombstone.metadata.kind,'tombstone');assert.equal(tombstone.metadata.generation,'2');
  assert.deepEqual(tombstone.metadata,saved.metadata);assert.equal(tombstone.html,saved.html);assert.equal(tombstone.metadata.sha256,hash(tombstone.html));
  assert.notEqual(tombstone.etag,before.etag);assert.notEqual(tombstone.version,before.version);
  assert.equal(current.generation,2);assert.equal(current.kind,'tombstone');assert.equal(current.expires_at,null);
  assert.equal(jobs.length,2);assert.deepEqual(jobs[0],oldJob);assert.equal(jobs[1].work_state,'done');assert.equal(jobs[1].lease_id,null);
  await f.guestRead(f.localGuest,404);await f.guestRead(f.defaultGuest,404);
  assert.deepEqual(await f.row(),receipt,'known or unresolved first receipt and immutable sold scope are never inferred/reset by withdrawal');
  assert.deepEqual(await queueUnpublication({...ownerOpts,env:f.env}),queued);
  assert.deepEqual(await f.snap(liveKey),tombstone);assert.deepEqual(await f.row(),receipt);
 }
});

test('actual local owner withdrawal rejects malformed or unverified calendar current identity without relaxing ordinary gate',async t=>{
 for(const mode of ['malformed','identity']){
  const f=await fixture(t),before=await f.snap(liveKey),receipt=await f.row();
  if(mode==='malformed'){
   const html=before.html.replace(':12:Asia/Kolkata -->',':13:Asia/Kolkata -->');
   await f.PUBLISHED_HTML.put(liveKey,html,{customMetadata:{...before.metadata,sha256:hash(html)}});
  }else{
   // Deliberate fixture-only corrupted first job scope, not a legitimate owner action.
   await f.DB.prepare("UPDATE publication_jobs SET request_key='fixture-unknown-origin' WHERE invitation_id=? AND generation=1").bind(invitationId).run();
  }
  const uncertain=await f.snap(liveKey),jobs=await f.jobs();
  await assert.rejects(()=>queueUnpublication({...ownerOpts,env:f.env}),errorCode(mode==='malformed'?'calendar-first-object-integrity-mismatch':'calendar-first-withdrawal-identity-unverified'));
  assert.deepEqual(await f.jobs(),jobs);assert.equal(await f.observed(),null);
  assert.deepEqual(await f.snap(liveKey),uncertain);assert.deepEqual(await f.row(),receipt);
 }
});
