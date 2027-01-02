import assert from 'node:assert/strict';
import {test} from 'node:test';
import {randomBytes} from 'node:crypto';
import {readFile,readdir} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {resolve} from 'node:path';
import {build} from 'esbuild';
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
import {readAuthEmail} from '../workers/application/auth-email.mjs';

// Actual local native owner and independent R2-only guest. Existing synthetic
// checkout fixture, selected initial live-object PUT fault only. No provider,
// real account, support grant, term/clock policy or customer-data change.
const root=fileURLToPath(new URL('../',import.meta.url)),origin='https://localhost:8788';
const wrapper=`
import app from './workers/application/index.mjs';
import {checkoutFixture} from './tests/fixtures/checkout-provider.workerd.mjs';
import {associateLocalPublicationSupportFailure as associate} from './tools/rehearsal/customer-publication-support-association.mjs';
const fixture=checkoutFixture(app);
let outage=false,failedPuts=0,expireNext=null,expiredAttempts=0;
export default {async fetch(req,env,ctx){
 const path=new URL(req.url).pathname;
 if(path==='/__fixture/associate-publication-failure'||path==='/__fixture/associate-publication-failure-off'){
  const scope=await (await env.ASSOCIATION_SCOPE.fetch('https://local-fixture.invalid/scope')).json();
  const db=env.DB;let associationBatch=false;
  const scopedDB={prepare(sql){if(sql.includes('INSERT INTO local_publication_support_links'))associationBatch=true;return db.prepare(sql);},
   async batch(statements){if(associationBatch){associationBatch=false;await env.ASSOCIATION_FENCE.fetch('https://local-fixture.invalid/fence');}return db.batch(statements);},
   exec:db.exec.bind(db),withSession:db.withSession.bind(db)};
  return associate(req,{...env,DB:scopedDB,...(path.endsWith('-off')?{TEST_PUBLICATION_SUPPORT_ASSOCIATION:'disabled'}:{})},scope);
 }
 if(path==='/__fixture/c05-outage'&&req.method==='POST'){const input=await req.json();outage=input.enabled===true;expireNext=input.expireNext??null;return Response.json({outage,failedPuts,expiredAttempts});}
 if(path==='/__fixture/c05-outage'&&req.method==='GET')return Response.json({outage,failedPuts,expiredAttempts});
 if(path==='/__fixture/pay-owned-local-order'&&req.method==='POST'){
  const {session}=await req.json();
  return fixture.fetch(new Request(env.TEST_GATEWAY_ORIGIN+'/__fixture/pay',{method:'POST',headers:{origin:env.TEST_GATEWAY_ORIGIN},body:new URLSearchParams({session})}),env,ctx);
 }
 if(outage){
  const bucket=env.PUBLISHED_HTML;
  env={...env,PUBLISHED_HTML:{
   head:bucket.head.bind(bucket),get:bucket.get.bind(bucket),delete:bucket.delete.bind(bucket),list:bucket.list.bind(bucket),
   async put(key,...args){if(key.startsWith('live/')&&key.endsWith('/index.html')){failedPuts++;
    if(expireNext){const exact=expireNext;expireNext=null;
     const changed=await env.DB.prepare("UPDATE publication_jobs SET lease_until=0 WHERE invitation_id=? AND generation=? AND work_state='running' AND lease_id IS NOT NULL").bind(exact.invitationId,exact.generation).run();
     if(changed.meta.changes===1)expiredAttempts++;
    }
    throw Error('fictional initial live storage unavailable');}return bucket.put(key,...args);}
  }};
 }
 return fixture.fetch(req,env,ctx);
}};`;
test('explicit fixed local owner support receipt associates only the exact existing paid publication failure',{timeout:120000},async t=>{
 const bindings={APP_ORIGIN:origin,APP_ENV:'development',AUTH_LOCAL_DEV:'true',AUTH_EMAIL_MODE:'capture',
  BETTER_AUTH_SECRET:randomBytes(36).toString('hex'),AUTH_EMAIL_OUTBOX_KEY:randomBytes(36).toString('hex'),
  TEST_SUPPORT_INTAKE:'enabled',TEST_PUBLICATION_FAILURE_RECEIPTS:'enabled',TEST_PUBLICATION_SUPPORT_ASSOCIATION:'enabled',
  CASHFREE_MODE:'sandbox',CASHFREE_CLIENT_ID:'local-checkout-fixture',CASHFREE_CLIENT_SECRET:'local-checkout-fixture-secret',
  PAYMENT_PRICE_PAISA:'12345',PUBLIC_ASSET_ORIGIN:'https://assets.example.test',TEST_GATEWAY_ORIGIN:'https://gateway.fixture.invalid'};
 const {outputFiles}=await build({stdin:{contents:wrapper,resolveDir:root},bundle:true,write:false,platform:'browser',format:'esm',conditions:['workerd','worker','module'],external:['node:*','cloudflare:*']});
 const outgoing=[];let runtime,fixtureScope=null,fence=null;
 const deferred=()=>{let resolve;const promise=new Promise(r=>{resolve=r});return {promise,resolve};};
 t.after(async()=>{try{fence?.release.resolve();}finally{await runtime?.dispose();assert.deepEqual(outgoing,[]);}});
 runtime=new Miniflare(convertV4MiniflareOptions({cf:false,workers:[
  {name:'app',compatibilityDate:'2026-12-10',compatibilityFlags:['nodejs_compat'],modules:[{type:'ESModule',path:'application.mjs',contents:outputFiles[0].text}],bindings,d1Databases:['DB'],
   r2Buckets:{DRAFTS:'private',PUBLISHED_HTML:'public',PUBLIC_ASSETS:'assets'},outboundService:'deny',
   serviceBindings:{ASSOCIATION_SCOPE(){return Response.json(fixtureScope);},async ASSOCIATION_FENCE(){const held=fence;if(held){fence=null;held.started.resolve();await held.release.promise;}return new Response(null,{status:204});}}},
  {name:'delivery',compatibilityDate:'2026-12-10',modules:[{type:'ESModule',path:'delivery.mjs',contents:await readFile(resolve(root,'workers/delivery/index.mjs'),'utf8')}],
   r2Buckets:{PUBLISHED_HTML:'public'},outboundService:'deny'},
  {name:'deny',compatibilityDate:'2026-12-10',modules:true,script:'export default {fetch(r,e){return e.RECORD.fetch(r)}}',
   serviceBindings:{RECORD(r){outgoing.push(new URL(r.url).hostname);return new Response(null,{status:502})}}}
 ]}));
 const app=await runtime.getWorker('app'),guest=await runtime.getWorker('delivery'),db=await runtime.getD1Database('DB','app');
 for(const name of (await readdir(resolve(root,'workers/application/migrations'))).filter(f=>f.endsWith('.sql')).sort()){
  const sql=await readFile(resolve(root,'workers/application/migrations',name),'utf8');
  await db.batch(sql.replace(/^\s*--.*$/gm,'').split(/;(?=\s*(?:CREATE|INSERT|ALTER|$))/).map(x=>x.trim()).filter(Boolean).map(x=>db.prepare(x)));
 }
 // Existing gated ordinary support schema and new failure receipt schema;
 // install only in this disposable isolated local DB, not a production migration.
 async function applyOptional(path){
  const sql=await readFile(resolve(root,path),'utf8');
  let statement='',trigger=false;
  for(const line of sql.split(/\r?\n/)){
   const s=line.trim();if(!s||s.startsWith('--'))continue;
   statement+=line+'\n';if(/^CREATE TRIGGER\b/i.test(s))trigger=true;
   if(s.endsWith(';')&&(!trigger||/\bEND;$/i.test(s))){await db.prepare(statement).run();statement='';trigger=false}
  }
  assert.equal(statement,'');
 }
 await applyOptional('workers/application/optional-migrations/support-intake/0001.sql');
 await applyOptional('tools/rehearsal/migrations/publication-failure-receipts.local.sql');
 await applyOptional('tools/rehearsal/migrations/customer-publication-support-association.local.sql');
 const failureReceipts=async()=> (await db.prepare('SELECT * FROM local_publication_failure_receipts ORDER BY invitation_id,generation,attempt').all()).results;
 const caseRows=async()=>Promise.all(['support_intake_requests','support_intake_events'].map(async table=>(await db.prepare('SELECT * FROM '+table).all()).results));
 assert.deepEqual(await failureReceipts(),[]);assert.deepEqual(await caseRows(),[[],[]]);
 const json=async(r,status)=>{assert.equal(r.status,status,await r.clone().text());return r.json();};
 const post=(path,data,cookie)=>app.fetch(origin+path,{method:'POST',redirect:'manual',headers:{origin,'content-type':'application/json',...(cookie?{cookie}:{})},body:JSON.stringify(data)});
 const email='fictional-c05-owner@example.invalid',password='Fictional-'+randomBytes(20).toString('hex');
 await json(await post('/api/auth/sign-up/email',{name:'Fictional C05 Owner',email,password}),200);
 const mail=await readAuthEmail(bindings,await db.prepare("SELECT * FROM auth_email_outbox WHERE purpose='verify'").first());
 assert.equal(mail.email,email);const verify=await app.fetch(mail.url,{redirect:'manual'});assert.ok([302,303].includes(verify.status));await verify.body?.cancel();
 const signed=await post('/api/auth/sign-in/email',{email,password});const cookie=signed.headers.getSetCookie().find(x=>/^(?:__Secure-)?better-auth.session_token=/.test(x)).split(';')[0];await json(signed,200);
 const identity=(await json(await app.fetch(origin+'/api/auth/get-session',{headers:{cookie}}),200)).user;assert.equal(identity.emailVerified,true);
 const created=await json(await post('/api/invitations',{templateId:'naadu'},cookie),201),api='/api/invitations/'+created.id,title='Fictional C05 first invitation';
 const saved=await json(await app.fetch(origin+api,{method:'PUT',headers:{origin,cookie,'content-type':'application/json'},body:JSON.stringify({version:created.version,draft:{...created.draft,title,celebrants:'Fictional couple'}})}),200);
 const before=await db.prepare('SELECT public_id,owner_id FROM invitations WHERE id=?').bind(created.id).first();assert.equal(before.owner_id,identity.id);
 const guestUrl=origin+'/i/'+before.public_id+'/';
 const noGuest=async()=>{const r=await guest.fetch(guestUrl);assert.equal(r.status,404);assert.match(r.headers.get('cache-control'),/no-store/);assert.doesNotMatch(await r.text(),/Fictional C05 first invitation/);};
 const publication=()=>app.fetch(origin+api+'/publication',{headers:{cookie}}).then(r=>json(r,200));
 const job=()=>db.prepare('SELECT * FROM publication_jobs WHERE invitation_id=?').bind(created.id).first();
 const counts=async()=>Object.fromEntries(await Promise.all(['payment_orders','payment_captures','entitlements','publication_jobs'].map(async table=>[table,(await db.prepare('SELECT COUNT(*) n FROM '+table).first()).n])));
 const evidence=()=>app.fetch(origin+'/__fixture/evidence').then(r=>json(r,200));
 await noGuest();const order=await json(await post(api+'/orders',{customerPhone:'9000000000'},cookie),200);
 const paid=await post('/__fixture/pay-owned-local-order',{session:order.paymentSessionId});assert.equal(paid.status,303);await paid.body?.cancel();
 await json(await post('/__fixture/c05-outage',{enabled:true}),200);
 const confirmed=await json(await post('/api/orders/'+order.orderId,{},cookie),200);assert.equal(confirmed.entitled,true);
 const queued=await job();assert.ok(queued);const generation=queued.generation;assert.equal(generation,1);assert.deepEqual(await failureReceipts(),[]);
 await noGuest();await json(await post('/__fixture/run-publication',{}),200);
 const failed=await job();assert.equal(failed.generation,generation);assert.equal(failed.work_state,'retry');assert.equal(failed.last_error,'publication-infrastructure-error');
 const verifyReceipt=(row,jobRow)=>{
  assert.deepEqual(Object.keys(row).sort(),['attempt','failure_category','generation','invitation_id','recorded_at']);
  assert.equal(row.invitation_id,created.id);assert.equal(row.generation,generation);
  assert.equal(row.attempt,jobRow.attempts);assert.ok(Number.isSafeInteger(row.attempt)&&row.attempt>0);
  assert.equal(row.failure_category,'infrastructure');assert.ok(Number.isSafeInteger(row.recorded_at)&&row.recorded_at>0);
 };
 const firstReceipts=await failureReceipts();assert.equal(firstReceipts.length,1);verifyReceipt(firstReceipts[0],failed);
 assert.deepEqual(await caseRows(),[[],[]]);
 assert.equal((await publication()).url,null);await noGuest();const financial=await counts();assert.deepEqual(financial,{payment_orders:1,payment_captures:1,entitlements:1,publication_jobs:1});
 const gateway=await evidence();assert.equal(gateway.creates,1);assert.equal(gateway.confirmations,1);
 const initialFault=await json(await app.fetch(origin+'/__fixture/c05-outage'),200);assert.ok(initialFault.failedPuts>=1);

 // A second genuine failure before any support request gives two separately
 // eligible immutable attempt rows for the conflicting-link replay check.
 const due=()=>db.prepare("UPDATE publication_jobs SET next_attempt_at=0 WHERE invitation_id=? AND generation=? AND work_state='retry'").bind(created.id,generation).run();
 await due();await json(await post('/__fixture/run-publication',{}),200);
 const receipts=await failureReceipts();assert.equal(receipts.length,2);assert.deepEqual(receipts[0],firstReceipts[0]);verifyReceipt(receipts[1],await job());
 const links=async()=> (await db.prepare('SELECT * FROM local_publication_support_links ORDER BY request_id').all()).results;
 assert.deepEqual(await links(),[]);assert.deepEqual(await caseRows(),[[],[]]);await noGuest();
 const pinnedOrder=await db.prepare('SELECT * FROM payment_orders WHERE id=?').bind(order.orderId).first();
 assert.equal(pinnedOrder.state,'paid');assert.equal(pinnedOrder.invitation_id,created.id);
 const pinnedRevision=await db.prepare('SELECT * FROM revisions WHERE id=?').bind(pinnedOrder.revision_id).first();
 assert.equal(pinnedRevision.invitation_id,created.id);assert.equal(pinnedRevision.draft_version,saved.version);
 assert.equal(JSON.parse(pinnedRevision.snapshot).title,title);

 // A real second verified fictional account, not an operator, administrator or
 // custody transition. Mail is the existing local encrypted capture fixture.
 const existingMailIds=new Set((await db.prepare("SELECT id FROM auth_email_outbox WHERE purpose='verify'").all()).results.map(x=>x.id));
 const otherEmail='fictional-c05-other@example.invalid',otherPassword='Fictional-'+randomBytes(20).toString('hex');
 await json(await post('/api/auth/sign-up/email',{name:'Fictional C05 Other',email:otherEmail,password:otherPassword}),200);
 const newMailRows=(await db.prepare("SELECT * FROM auth_email_outbox WHERE purpose='verify'").all()).results.filter(x=>!existingMailIds.has(x.id));
 assert.equal(newMailRows.length,1);const otherMail=await readAuthEmail(bindings,newMailRows[0]);assert.equal(otherMail.email,otherEmail);
 const otherVerified=await app.fetch(otherMail.url,{redirect:'manual'});assert.ok([302,303].includes(otherVerified.status));await otherVerified.body?.cancel();
 const otherSigned=await post('/api/auth/sign-in/email',{email:otherEmail,password:otherPassword});
 const otherCookie=otherSigned.headers.getSetCookie().find(x=>/^(?:__Secure-)?better-auth.session_token=/.test(x)).split(';')[0];await json(otherSigned,200);
 const otherIdentity=(await json(await app.fetch(origin+'/api/auth/get-session',{headers:{cookie:otherCookie}}),200)).user;
 assert.equal(otherIdentity.emailVerified,true);assert.notEqual(otherIdentity.id,identity.id);

 // Cases are deliberately submitted via the existing ordinary local owner
 // entry. Attachment is separate and explicit; no automatic intake or link.
 const requests='/api/support/requests';
 async function submitCase(owner,session,category,subject){
  const r=await app.fetch(origin+requests,{method:'POST',headers:{origin,cookie:session,'content-type':'application/json','x-invitation-context':encodeURIComponent(owner)},
   body:JSON.stringify({clientRequestId:crypto.randomUUID(),category,subject,message:'Fictional customer explicitly requests help.'})});
  const result=await json(r,201);assert.equal(result.replayed,false);
  const row=await db.prepare('SELECT * FROM support_intake_requests WHERE requester_id=? AND acknowledgement_code=?').bind(owner,result.case.acknowledgementCode).first();
  assert.ok(row);assert.equal(row.requester_id,owner);assert.equal(row.related_site_id,null);assert.equal(row.related_studio_id,null);
  return row;
 }
 const own=await submitCase(identity.id,cookie,'platform_technical','Fictional publishing problem');
 const wrongKind=await submitCase(identity.id,cookie,'self_service_help','Fictional unrelated help');
 const other=await submitCase(otherIdentity.id,otherCookie,'platform_technical','Fictional unrelated customer');
 const snapshots=async()=>Promise.all(['payment_orders','payment_captures','entitlements','publication_jobs','support_intake_requests','support_intake_events','local_publication_failure_receipts'].map(async table=>(await db.prepare('SELECT * FROM '+table+' ORDER BY rowid').all()).results));
 const beforeLink=await snapshots();assert.deepEqual(await links(),[]);
 const recorded=receipts[0],second=receipts[1];
 // Set server-side trusted fixture scope from actual observed original native
 // creation, capture, case and receipt. This is not a real custody source or
 // a browser parameter. No assumption about historical owner based on row.
 const makeScope=(c=own,f=recorded)=>({originalOwnerId:identity.id,requestId:c.id,acknowledgementCode:c.acknowledgement_code,
   invitationId:created.id,orderId:pinnedOrder.id,revisionId:pinnedRevision.id,generation:f.generation,attempt:f.attempt,receiptRecordedAt:f.recorded_at});
 fixtureScope=makeScope();
 const endpoint='/__fixture/associate-publication-failure';
 const body=(s=fixtureScope)=>({acknowledgementCode:s.acknowledgementCode,invitationId:s.invitationId,generation:s.generation,attempt:s.attempt,attach:true});
 const associate=(session=cookie,owner=identity.id,data=body(),path=endpoint,extra={})=>app.fetch(origin+path,{method:'POST',headers:{origin,...(session?{cookie:session}:{}),'content-type':'application/json','x-invitation-context':encodeURIComponent(owner),...extra},body:JSON.stringify(data)});
 async function deny(pending){const r=await pending;assert.equal(r.status,404,await r.clone().text());assert.deepEqual(await r.json(),{state:'unavailable'});}
 await deny(associate(cookie,identity.id,body(),endpoint+'-off'));
 await deny(associate(cookie,identity.id,{...body(),attach:false}));
 await deny(associate(cookie,identity.id,{...body(),detail:'never accepted'}));
 await deny(associate(cookie,identity.id,{...body(),attempt:second.attempt}));
 await deny(associate(otherCookie,identity.id));await deny(associate(cookie,otherIdentity.id));
 await deny(associate(null,identity.id));
 // The native local runtime rejects mismatched Origin before fixture dispatch.
 const wrongOrigin=await associate(cookie,identity.id,body(),endpoint,{origin:'https://not-local.invalid'});
 assert.equal(wrongOrigin.status,403);assert.match(await wrongOrigin.text(),/Invalid Origin header/);
 await deny(associate(cookie,identity.id,body(),endpoint,{'sec-fetch-site':'cross-site'}));
 fixtureScope=makeScope(wrongKind);await deny(associate());
 fixtureScope=makeScope(other);await deny(associate());
 fixtureScope={...makeScope(),orderId:crypto.randomUUID()};await deny(associate());
 fixtureScope={...makeScope(),revisionId:crypto.randomUUID()};await deny(associate());
 fixtureScope={...makeScope(),receiptRecordedAt:recorded.recorded_at+1};await deny(associate());
 fixtureScope=makeScope();assert.deepEqual(await links(),[]);

 // Hold the association statement after verified native session resolution,
 // then change only disposable current ownership. This is a negative test of
 // the atomic fence, NOT a transfer workflow or approval. Restore the fixture
 // after the held attempt; no grant or actual customer data is involved.
 const hold=deferred(),release=deferred();fence={started:hold,release};
 let pending=associate();
 try{
  await Promise.race([hold.promise,pending.then(async r=>{throw Error('Association settled before atomic fence: '+r.status+' '+await r.text());})]);
  const changed=await db.prepare('UPDATE invitations SET owner_id=? WHERE id=? AND owner_id=?').bind(otherIdentity.id,created.id,identity.id).run();assert.equal(changed.meta.changes,1);
  release.resolve();await deny(pending);assert.deepEqual(await links(),[]);
 }finally{
  release.resolve();await Promise.resolve(pending).catch(()=>{});
  await db.prepare('UPDATE invitations SET owner_id=? WHERE id=? AND owner_id=?').bind(identity.id,created.id,otherIdentity.id).run();
 }
 // These exact fixture calls are concurrent deliberate retries of the same
 // owner consent and immutable tuple. No duplicate association or other write.
 const winners=await Promise.all([associate(),associate(),associate()]);
 for(const r of winners){assert.equal(r.status,200,await r.clone().text());assert.deepEqual(await r.json(),{state:'linked'});}
 const storedLinks=await links();assert.equal(storedLinks.length,1);
 const link=storedLinks[0];assert.equal(link.request_id,own.id);assert.equal(link.requester_id,identity.id);
 assert.equal(link.invitation_id,created.id);assert.equal(link.order_id,pinnedOrder.id);assert.equal(link.revision_id,pinnedRevision.id);
 assert.equal(link.generation,recorded.generation);assert.equal(link.attempt,recorded.attempt);assert.equal(link.receipt_recorded_at,recorded.recorded_at);
 assert.ok(link.associated_at>=own.created_at);
 // The same case cannot silently repoint to a different separately valid
 // attempt even with an exact trusted fixture scope. No product policy implied.
 fixtureScope=makeScope(own,second);await deny(associate());assert.deepEqual(await links(),storedLinks);
 fixtureScope=makeScope();assert.equal((await associate()).status,200);assert.deepEqual(await links(),storedLinks);
 await assert.rejects(db.prepare('UPDATE local_publication_support_links SET attempt=attempt+1 WHERE request_id=?').bind(own.id).run(),/immutable/i);
 await assert.rejects(db.prepare('DELETE FROM local_publication_support_links WHERE request_id=?').bind(own.id).run(),/immutable/i);
 await assert.rejects(db.prepare('INSERT OR REPLACE INTO local_publication_support_links (request_id,requester_id,invitation_id,order_id,revision_id,generation,attempt,receipt_recorded_at,associated_at) VALUES (?,?,?,?,?,?,?,?,?)').bind(link.request_id,link.requester_id,link.invitation_id,link.order_id,link.revision_id,link.generation,link.attempt,link.receipt_recorded_at,link.associated_at).run(),/immutable/i);
 assert.deepEqual(await links(),storedLinks);assert.deepEqual(await snapshots(),beforeLink);
 assert.deepEqual(await counts(),financial);assert.deepEqual(await failureReceipts(),receipts);await noGuest();
 const finalGateway=await evidence();assert.equal(finalGateway.creates,gateway.creates);assert.equal(finalGateway.confirmations,gateway.confirmations);
 assert.deepEqual(outgoing,[]);
 t.diagnostic('Actual isolated native direct-customer case and two original paid publication failure attempts, explicit exact trusted fictional tuple association only, no automatic link, cross-account/wrong category/missing references denied, ownership changed before atomic statement denied, concurrent exact retry one immutable link, conflicting attempt unavailable; all intake, payment, job, failure rows unchanged, no new purchase, guest 404, no egress. No native operator case mapping/grant/read, historical custody proof or production authority; AT-C05 remains bounded incomplete.');
});
