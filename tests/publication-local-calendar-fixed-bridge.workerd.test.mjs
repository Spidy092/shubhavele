import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
import {createPaymentOrder,reconcilePaymentOrder} from '../workers/application/payments.mjs';
import * as publication from '../workers/application/publication.mjs';
const {liveKey,queueUnpublication,runPublicationJobs} = publication;
import {addHostingCalendarMonthsIst} from '../workers/application/hosting-calendar-term.mjs';
import {createLocalPublicOfferJournalStore as publicStore} from '../tools/rehearsal/public-invitation-offer-d1-journal.mjs';
import {pinLocalCalendarOrder as pin,readLocalPaidHostingSoldTerm as read} from './fixtures/hosting-sold-order-carrier.mjs';
import {prepareFirstCalendarArtifact,registerCalendarFirst,publishCalendarFirst} from './fixtures/hosting-calendar-first-live-rehearsal.mjs';
const secret='fictional-sandbox-secret';
const digest=html=>createHash('sha256').update(html).digest('hex');
function fictionalGateway(){
 const orders=new Map();let writes=0,reads=0;
 return {get writes(){return writes},get reads(){return reads},
  capture(id,number){const o=orders.get(id);assert.ok(o);o.order_status='PAID';o.payments=[{order_id:id,cf_payment_id:number,payment_status:'SUCCESS',payment_amount:o.order_amount,payment_currency:'INR',is_captured:true}]},
  async fetcher(url,opts){
   const u=new URL(url);assert.equal(u.origin,'https://sandbox.cashfree.com');assert.equal(opts.redirect,'error');
   assert.equal(opts.headers['x-client-secret'],secret);
   if(u.pathname==='/pg/orders'&&opts.method==='POST'){
    const body=JSON.parse(opts.body);assert.equal(orders.has(body.order_id),false);writes++;
    const row={...body,cf_order_id:String(4300+writes),order_status:'ACTIVE',payment_session_id:'fixture_'+body.order_id,payments:[]};
    orders.set(body.order_id,row);return Response.json(row);
   }
   reads++;const [,pg,kind,id,sub]=u.pathname.split('/');assert.equal(pg,'pg');assert.equal(kind,'orders');
   const row=orders.get(id);return row?Response.json(sub==='payments'?row.payments:row):Response.json({}, {status:404});
  }};
}
async function ddl(db,path){
 let buf='',trigger=false;
 for(const line of (await readFile(new URL('../'+path,import.meta.url),'utf8')).split(/\r?\n/)){
  if(/^\s*--/.test(line)||!line.trim())continue;buf+=line+'\n';
  if(/CREATE TRIGGER/i.test(line))trigger=true;
  if((trigger&&/\bEND;\s*$/i.test(line))||(!trigger&&/;\s*$/.test(line))){await db.prepare(buf.trim()).run();buf='';trigger=false;}
 }
 assert.equal(buf.trim(),'');
}
const row=(db,sql,...v)=>db.prepare(sql).bind(...v).first();
const rows=(db,sql,...v)=>db.prepare(sql).bind(...v).all().then(r=>r.results);

async function fixture(t,{lostFirst=false}={}){
 const stub=(name,id,bucket)=>({name,modules:true,compatibilityDate:'2026-12-10',script:'export default {fetch(){return new Response(null,{status:404})}}',d1Databases:{DB:id},...(bucket?{r2Buckets:{PUBLISHED_HTML:bucket}}:{})});
 const delivery=await readFile(new URL('../workers/delivery/index.mjs',import.meta.url),'utf8');
 const guestWorker=(name,bindings={})=>({name,compatibilityDate:'2026-12-10',modules:[{type:'ESModule',path:'delivery.mjs',contents:delivery}],r2Buckets:{PUBLISHED_HTML:'bridge-live'},bindings});
 const runtime=new Miniflare(convertV4MiniflareOptions({workers:[
  stub('private','bridge-private','bridge-live'),stub('public','bridge-public'),
  guestWorker('default-guest'),guestWorker('local-guest',{DELIVERY_ENV:'local-test',CALENDAR_FIRST_LIVE_VERSION:'calendar-first-live-v1'})
 ]}));t.after(()=>runtime.dispose());
 const DB=await runtime.getD1Database('DB','private'),publicDB=await runtime.getD1Database('DB','public'),bucket=await runtime.getR2Bucket('PUBLISHED_HTML','private');
 const defaultGuest=await runtime.getWorker('default-guest'),localGuest=await runtime.getWorker('local-guest');
 for(const f of ['0001_auth.sql','0002_invitations.sql','0003_payments.sql','0004_publication.sql','0005_hosting.sql','0006_commerce.sql'])await ddl(DB,'workers/application/migrations/'+f);
 for(const f of ['hosting-sold-order-carrier.sql','hosting-calendar-first-live-rehearsal.sql'])await ddl(DB,'tests/fixtures/'+f);
 await ddl(publicDB,'tools/rehearsal/migrations/public-invitation-offer-journal.local.sql');
 const start=Date.now()-120000;let now=start;
 const input={invitationId:'bridge-fake-inv',revisionId:'bridge-fake-rev',ownerId:'fictional-bridge-owner',customerPhone:'9999999999'};
 const publicId='fictional-c07-canonical-bridge-public';
 await DB.prepare("INSERT INTO invitations(id,owner_id,public_id,template_id,draft,created_at,updated_at) VALUES (?,?,?,'naadu','{}',?,?)").bind(input.invitationId,input.ownerId,publicId,start,start).run();
 await DB.prepare("INSERT INTO revisions(id,invitation_id,draft_version,snapshot,created_at) VALUES (?,?,1,'{}',?)").bind(input.revisionId,input.invitationId,start).run();
 const g=fictionalGateway(),env={DB,PUBLISHED_HTML:bucket,APP_ENV:'development',AUTH_LOCAL_DEV:'true',APP_ORIGIN:'https://localhost:8788',
  CASHFREE_MODE:'sandbox',CASHFREE_CLIENT_ID:'fictional-id',CASHFREE_CLIENT_SECRET:secret,PAYMENT_PRICE_PAISA:'4900',
  TEST_HOSTING_SOLD_ORDER_CARRIER:'enabled',TEST_HOSTING_CALENDAR_WITHDRAWAL:'local-v1',TEST_HOSTING_CALENDAR_FIXED_BRIDGE:'local-v1'};
 const opts={now:()=>now,fetcher:g.fetcher};
 const store=publicStore({DB:publicDB,APP_ENV:'development',AUTH_LOCAL_DEV:'true',TEST_PUBLIC_OFFER_JOURNAL_D1:'enabled'}),offerId='standard-invitation';
 assert.equal((await store.apply(offerId,{action:'publish',operationId:crypto.randomUUID(),expectedVersion:0,terms:{
  currency:'INR',sellingAmountPaisa:4900,referenceAmountPaisa:null,hostingCalendarMonths:12,hostingStartBasis:'first-successful-publication',advertisedTotalTaxInclusive:true}})).ok,true);
 const order=await createPaymentOrder(env,input,opts),scope={invitationId:input.invitationId,orderId:order.orderId,paidRevisionId:input.revisionId,ownerId:input.ownerId};
 assert.equal((await pin(env,scope,store,offerId,1)).status,'pinned-before-capture');
 now+=30000;g.capture(order.orderId,'884000111');assert.equal((await reconcilePaymentOrder(env,{orderId:scope.orderId,ownerId:scope.ownerId},opts)).entitled,true);
 const pending=await read(env,scope);assert.equal(pending.status,'awaiting-first-publication');
 const first=await prepareFirstCalendarArtifact({soldTerm:pending.soldTerm,publicId,revisionId:scope.paidRevisionId,rendered:'<!doctype html><html lang="en"><title>Fictional canonical bridge</title><p>Preserve exact body.</p></html>'});
 const payload={invitationId:scope.invitationId,orderId:scope.orderId,artifact:first};
 await registerCalendarFirst(env,{soldTerm:pending.soldTerm,artifact:first});
 if(lostFirst){
  await assert.rejects(()=>publishCalendarFirst({...env,PUBLISHED_HTML:{head:bucket.head.bind(bucket),get:bucket.get.bind(bucket),async put(...args){const result=await bucket.put(...args);assert.ok(result);throw Error('fictional first ACK lost')}}},payload),/first ACK lost/);
 }else await publishCalendarFirst(env,payload);
 const receipt=()=>row(DB,'SELECT * FROM calendar_first_live_rehearsal WHERE invitation_id=?',scope.invitationId);
 const jobs=()=>rows(DB,'SELECT * FROM publication_jobs WHERE invitation_id=? ORDER BY generation',scope.invitationId);
 const observed=()=>row(DB,'SELECT * FROM publication_live WHERE invitation_id=?',scope.invitationId);
 const publicUrl='https://localhost/i/'+publicId+'/';
 const snapshot=async key=>{const obj=await bucket.get(key||liveKey(publicId));return obj?{uploaded:obj.uploaded.getTime(),version:obj.version,etag:obj.httpEtag,metadata:obj.customMetadata,html:await obj.text()}:null;};
 const guest=async(worker,status)=>{const r=await worker.fetch(publicUrl);assert.equal(r.status,status);return r.text();};
 const run=(config=env)=>runPublicationJobs(config,{render(){throw Error('bridge/tombstone must never invoke external renderer')}});
 const gateQueue=(config=env,ownerId=scope.ownerId)=>publication.queueLocalCalendarFixedBridge(config,{ownerId,invitationId:scope.invitationId});
 const financial=async()=>({orders:await rows(DB,'SELECT * FROM payment_orders ORDER BY id'),captures:await rows(DB,'SELECT * FROM payment_captures'),entitlements:await rows(DB,'SELECT * FROM entitlements'),pin:await rows(DB,'SELECT * FROM local_hosting_calendar_order_pin'),provider:{reads:g.reads,writes:g.writes}});
 return {DB,bucket,env,scope,publicId,payload,receipt,jobs,observed,snapshot,guest,localGuest,defaultGuest,run,gateQueue,financial};
}
const errorCode=code=>error=>error?.code===code;
const gate=()=>{let resolve;const promise=new Promise(r=>{resolve=r});return {promise,resolve}};

test('actual local canonical fixed bridge job/lease/archive recovers lost fixed ACK after durable first receipt, same URL/no reset',async t=>{
 const f=await fixture(t,{lostFirst:true}),before=await f.snapshot(),paymentBefore=await f.financial();
 assert.equal((await f.receipt()).activation_json,null);assert.equal(await f.guest(f.localGuest,200),before.html);await f.guest(f.defaultGuest,404);
 const original=(await f.jobs())[0];assert.equal(original.generation,1);assert.equal(original.work_state,'queued');
 await assert.rejects(()=>f.gateQueue(),errorCode('calendar-fixed-bridge-receipt-unavailable'));
 assert.equal(await f.observed(),null);assert.deepEqual(await f.jobs(),[original]);assert.deepEqual(await f.snapshot(),before);
 const first=(await publishCalendarFirst(f.env,f.payload)).activation,privateReceipt=await f.receipt();
 assert.equal(first.firstSuccess.firstSucceededAtMs,before.uploaded);assert.equal(first.expiresAtMs,addHostingCalendarMonthsIst(before.uploaded,12));
 await assert.rejects(()=>f.gateQueue({...f.env,TEST_HOSTING_CALENDAR_FIXED_BRIDGE:'off'}),errorCode('calendar-fixed-bridge-disabled'));
 await assert.rejects(()=>f.gateQueue(f.env,'wrong-owner'),errorCode('invitation-not-found'));
 const queued=await f.gateQueue();assert.deepEqual(queued,{generation:2,kind:'live'});
 assert.deepEqual(await f.gateQueue(),queued);
 let jobs=await f.jobs();assert.equal(jobs.length,2);assert.deepEqual(jobs[0],original);
 assert.equal(jobs[1].generation,2);assert.equal(jobs[1].revision_id,f.scope.paidRevisionId);assert.equal(jobs[1].expires_at,first.expiresAtMs);
 assert.equal(jobs[1].work_state,'queued');assert.match(jobs[1].request_key,/^calendar-fixed-bridge:/);
 assert.equal(await f.observed(),null);assert.deepEqual(await f.snapshot(),before);
 // Actual runner claims the older intent, uses existing supersession, no
 // fictitious gen1 done and no observation/clock/write.
 assert.deepEqual(await f.run(),{superseded:1});
 jobs=await f.jobs();assert.equal(jobs[0].work_state,'superseded');assert.equal(jobs[1].work_state,'queued');
 assert.equal(await f.observed(),null);assert.deepEqual(await f.snapshot(),before);
 // Actual current runner freezes the exact same body to canonical archive2
 // then loses acknowledgement after native live CAS. No D1 gen2 observation yet.
 const wrap={...f.env,PUBLISHED_HTML:{head:f.bucket.head.bind(f.bucket),get:f.bucket.get.bind(f.bucket),
  async put(key,value,options){const result=await f.bucket.put(key,value,options);if(key.startsWith('live/')&&result)throw Error('fictional fixed bridge ACK lost');return result;}}};
 assert.deepEqual(await f.run(wrap),{retry:1});
 const fixed=await f.snapshot(),archived=await f.snapshot('history/'+f.publicId+'/2/index.html');
 assert.equal(fixed.metadata.kind,'live');assert.equal(fixed.metadata.generation,'2');assert.equal(fixed.metadata.revisionId,before.metadata.revisionId);
 assert.equal(fixed.metadata.expiresAt,String(first.expiresAtMs));assert.equal(fixed.html,archived.html);
 assert.equal(fixed.html.split('\n').slice(2).join('\n'),before.html.split('\n').slice(2).join('\n'));
 assert.equal(fixed.metadata.sha256,digest(fixed.html));assert.equal(await f.observed(),null);
 assert.equal((await f.jobs())[1].work_state,'retry');assert.equal((await f.jobs())[1].lease_id,null);
 assert.equal(await f.guest(f.defaultGuest,200),fixed.html);
 assert.deepEqual(await f.gateQueue(),queued);
 await f.DB.prepare("UPDATE publication_jobs SET next_attempt_at=0 WHERE invitation_id=? AND generation=2").bind(f.scope.invitationId).run();
 assert.deepEqual(await f.run(),{done:1});
 jobs=await f.jobs();assert.equal(jobs.length,2);assert.equal(jobs[0].work_state,'superseded');assert.equal(jobs[1].work_state,'done');
 const observed=await f.observed();assert.equal(observed.generation,2);assert.equal(observed.kind,'live');assert.equal(observed.expires_at,first.expiresAtMs);
 assert.deepEqual(await f.snapshot(),fixed);assert.deepEqual(await f.snapshot('history/'+f.publicId+'/2/index.html'),archived);
 assert.deepEqual(await f.receipt(),privateReceipt);assert.deepEqual(await f.financial(),paymentBefore);
 assert.deepEqual(await f.gateQueue(),queued);assert.deepEqual(await f.snapshot(),fixed);
});

test('actual native fixed bridge CAS held while authorized newer tombstone wins, never resurrects or resets first receipt',async t=>{
 const f=await fixture(t),first=await f.snapshot(),receipt=await f.receipt(),payments=await f.financial();
 assert.deepEqual(await f.gateQueue(),{generation:2,kind:'live'});
 assert.deepEqual(await f.run(),{superseded:1});
 const entered=gate(),release=gate();
 const wrap={...f.env,PUBLISHED_HTML:{head:f.bucket.head.bind(f.bucket),get:f.bucket.get.bind(f.bucket),
  async put(key,value,options){if(key.startsWith('live/')&&options.customMetadata.generation==='2'){entered.resolve();await release.promise;}return f.bucket.put(key,value,options);}}};
 const old=f.run(wrap);t.after(()=>release.resolve());
 await Promise.race([entered.promise,old.then(()=>{throw Error('bridge CAS did not pause')})]);
 assert.deepEqual(await f.snapshot(),first);assert.equal((await f.jobs())[1].work_state,'running');assert.equal(await f.observed(),null);
 const withdrew=await queueUnpublication({env:f.env,ownerId:f.scope.ownerId,invitationId:f.scope.invitationId,idempotencyKey:'fixture-owner-withdrawal-bridge'});
 assert.deepEqual(withdrew,{generation:3,kind:'tombstone'});
 assert.deepEqual(await f.run(),{done:1});
 const denied=await f.snapshot();
 assert.equal(denied.metadata.kind,'tombstone');assert.equal(denied.metadata.generation,'3');
 await f.guest(f.localGuest,404);await f.guest(f.defaultGuest,404);
 release.resolve();assert.deepEqual(await old,{superseded:1});
 assert.deepEqual(await f.snapshot(),denied);const jobs=await f.jobs();
 assert.deepEqual(jobs.map(j=>[j.generation,j.work_state]),[[1,'superseded'],[2,'superseded'],[3,'done']]);
 assert.equal((await f.observed()).generation,3);assert.deepEqual(await f.receipt(),receipt);assert.deepEqual(await f.financial(),payments);
 await assert.rejects(()=>f.gateQueue(),errorCode('calendar-fixed-bridge-superseded'));
});

test('actual local bridge refuses malformed durable calendar receipt without writing a job or source artifact',async t=>{
 const f=await fixture(t),before=await f.snapshot(),old=await f.jobs();
 // Synthetic deliberately corrupt private storage; immutable production
 // source does not expose this and no real database is touched.
 await f.DB.prepare('DROP TRIGGER calendar_first_live_rehearsal_immutable').run();
 await f.DB.prepare("UPDATE calendar_first_live_rehearsal SET receipt_json='{}' WHERE invitation_id=?").bind(f.scope.invitationId).run();
 await assert.rejects(()=>f.gateQueue(),errorCode('calendar-fixed-bridge-receipt-unverified'));
 assert.deepEqual(await f.jobs(),old);assert.equal(await f.observed(),null);assert.deepEqual(await f.snapshot(),before);
});

test('actual local bridge rechecks exact original paid grant after archive preparation before live CAS',async t=>{
 const f=await fixture(t),first=await f.snapshot(),receipt=await f.receipt();
 assert.deepEqual(await f.gateQueue(),{generation:2,kind:'live'});
 assert.deepEqual(await f.run(),{superseded:1});
 const prepared=gate(),release=gate();let livePuts=0;
 const wrap={...f.env,PUBLISHED_HTML:{head:f.bucket.head.bind(f.bucket),get:f.bucket.get.bind(f.bucket),
  async put(key,value,options){
   if(key.startsWith('live/'))livePuts++;
   const result=await f.bucket.put(key,value,options);
   if(key.startsWith('history/')&&options.customMetadata.generation==='2'){prepared.resolve();await release.promise;}
   return result;
  }}};
 const run=f.run(wrap);
 try{
  await Promise.race([prepared.promise,run.then(()=>{throw Error('bridge archive preparation did not pause')})]);
  assert.equal((await f.jobs())[1].work_state,'running');assert.deepEqual(await f.snapshot(),first);
  // Deliberate synthetic changed grant in the existing mutable D1 entitlement
  // table. Generic existence remains TRUE, but original trusted sold order is
  // no longer the grant. No provider request or real database.
  const now=Date.now(),other='fictional-local-substituted-paid-order';
  await f.DB.batch([
   f.DB.prepare("INSERT INTO payment_orders (id,invitation_id,revision_id,amount_paisa,currency,provider,idempotency_key,state,created_at,expires_at,paid_at) VALUES (?,?,?,4900,'INR','cashfree_sandbox','fictional-substituted-order-key','paid',?,?,?)").bind(other,f.scope.invitationId,f.scope.paidRevisionId,now-1000,now+60000,now),
   f.DB.prepare("INSERT INTO payment_captures VALUES ('fictional-substitute-capture',?,4900,'INR',?)").bind(other,now),
   f.DB.prepare("UPDATE entitlements SET order_id=?,granted_at=? WHERE invitation_id=?").bind(other,now,f.scope.invitationId)
  ]);
  assert.equal((await row(f.DB,'SELECT order_id FROM entitlements WHERE invitation_id=?',f.scope.invitationId)).order_id,other);
  release.resolve();
  const result=await run;
  t.diagnostic('EXACT_GRANT_FINAL_OUTCOME '+JSON.stringify(result));
  assert.deepEqual(result,{retry:1});
  const jobs=await f.jobs();assert.equal(jobs[1].work_state,'retry');assert.equal(jobs[1].last_error,'calendar-fixed-bridge-scope-changed');
  assert.equal(livePuts,0);assert.equal(await f.observed(),null);assert.deepEqual(await f.snapshot(),first);
  assert.ok(await f.snapshot('history/'+f.publicId+'/2/index.html'),'prepared archive alone is not guest publication');
  assert.deepEqual(await f.receipt(),receipt);
 }finally{release.resolve();}
});
