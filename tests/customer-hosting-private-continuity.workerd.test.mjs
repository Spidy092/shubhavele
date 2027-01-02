import assert from 'node:assert/strict';
import {test} from 'node:test';
import {randomBytes} from 'node:crypto';
import {readFile,readdir} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {resolve} from 'node:path';
import {build} from 'esbuild';
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
import {readAuthEmail} from '../workers/application/auth-email.mjs';
import {createLocalPublicOfferJournalStore as publicStore} from '../tools/rehearsal/public-invitation-offer-d1-journal.mjs';
import {pinLocalCalendarOrder as pin} from './fixtures/hosting-sold-order-carrier.mjs';
import {addHostingCalendarMonthsIst} from '../workers/application/hosting-calendar-term.mjs';

// Actual local native owner and independent R2-only guest. Existing synthetic
// checkout fixture; no repeated first-write fault, no actual provider or
// customer, no renewal, restore, policy activation or account permission.
const root=fileURLToPath(new URL('../',import.meta.url)),origin='https://localhost:8788';

const wrapper=`
import app,{createApp} from './workers/application/index.mjs';
import {getIdentity} from './workers/application/auth.mjs';
import {checkoutFixture} from './tests/fixtures/checkout-provider.workerd.mjs';
const fixture=checkoutFixture(app);
export default {async fetch(req,env,ctx){
 const u=new URL(req.url),path=u.pathname,rawClock=req.headers.get('x-fixture-private-business-clock');
 if(rawClock!==null){
  // Explicit disposable private GET only. First verify the actual local
  // session at the real clock, then pass that same immutable identity to
  // the existing app's ordinary test adapter while controlling business time.
  if(env.APP_ENV!=='development'||env.AUTH_LOCAL_DEV!=='true'||
     env.TEST_HOSTING_CALENDAR_GUEST_GRACE!=='local-v1'||u.origin!==env.APP_ORIGIN||
     req.method!=='GET'||u.search||!/^\\/(?:api\\/invitations\\/[a-f0-9-]+|preview\\/[a-f0-9-]+\\/)$/.test(path))return new Response(null,{status:404});
  const clock=Number(rawClock);
  if(!Number.isSafeInteger(clock)||clock<=0||String(clock)!==rawClock)return new Response(null,{status:400});
  const identity=await getIdentity(req,env);
  if(!identity?.emailVerified)return Response.json({error:'not-authorized'},{status:401,headers:{'Cache-Control':'private, no-store'}});
  const context=Object.freeze({...identity});
  const selected=createApp({getIdentity:(candidate,e)=>candidate===req&&e===env?context:null});
  const before=Date.now;Date.now=()=>clock;
  try{return await selected.fetch(req,env,ctx);}finally{Date.now=before;}
 }
 if(path==='/__fixture/pay-owned-local-order'&&req.method==='POST'){
  const {session}=await req.json();
  return fixture.fetch(new Request(env.TEST_GATEWAY_ORIGIN+'/__fixture/pay',{method:'POST',headers:{origin:env.TEST_GATEWAY_ORIGIN},body:new URLSearchParams({session})}),env,ctx);
 }
 return fixture.fetch(req,env,ctx);
}};`;
const dayMs=86400000;
const clockWrapper=`
import delivery from './delivery.mjs';
export default {async fetch(request,env){
 const previous=Date.now,clock=request.headers.get('x-fixture-clock');
 if(clock!==null)Date.now=()=>Number(clock);
 try{return await delivery.fetch(request,env);}finally{Date.now=previous;}
}};`;

test('current fictional owner saved private draft remains distinct from the guest cutoff; no restoration or renewal authority',{timeout:120000},async t=>{
 const bindings={APP_ORIGIN:origin,APP_ENV:'development',AUTH_LOCAL_DEV:'true',AUTH_EMAIL_MODE:'capture',
  BETTER_AUTH_SECRET:randomBytes(36).toString('hex'),AUTH_EMAIL_OUTBOX_KEY:randomBytes(36).toString('hex'),
  TEST_HOSTING_SOLD_ORDER_CARRIER:'enabled',TEST_HOSTING_CALENDAR_WITHDRAWAL:'local-v1',TEST_HOSTING_CALENDAR_FIXED_BRIDGE:'local-v1',
  TEST_HOSTING_CALENDAR_FIRST_EMITTER:'local-v1',TEST_HOSTING_CALENDAR_GUEST_GRACE:'local-v1',
  CASHFREE_MODE:'sandbox',CASHFREE_CLIENT_ID:'local-checkout-fixture',CASHFREE_CLIENT_SECRET:'local-checkout-fixture-secret',
  PAYMENT_PRICE_PAISA:'12345',PUBLIC_ASSET_ORIGIN:'https://assets.example.test',TEST_GATEWAY_ORIGIN:'https://gateway.fixture.invalid'};
 const {outputFiles}=await build({stdin:{contents:wrapper,resolveDir:root},bundle:true,write:false,platform:'browser',format:'esm',conditions:['workerd','worker','module'],external:['node:*','cloudflare:*']});
 const outgoing=[];let runtime;
 t.after(async()=>{await runtime?.dispose();assert.deepEqual(outgoing,[]);});
 const deliverySource=await readFile(resolve(root,'workers/delivery/index.mjs'),'utf8');
 runtime=new Miniflare(convertV4MiniflareOptions({cf:false,workers:[
  {name:'app',compatibilityDate:'2026-12-10',compatibilityFlags:['nodejs_compat'],modules:[{type:'ESModule',path:'application.mjs',contents:outputFiles[0].text}],bindings,d1Databases:{DB:'fictional-private-continuity-app'},
   r2Buckets:{DRAFTS:'private',PUBLISHED_HTML:'public',PUBLIC_ASSETS:'assets'},outboundService:'deny'},
  {name:'publicOffer',compatibilityDate:'2026-12-10',modules:true,script:'export default {fetch(){return new Response(null,{status:404})}}',d1Databases:{DB:'fictional-private-continuity-public-offer'},outboundService:'deny'},
  {name:'graceGuest',compatibilityDate:'2026-12-10',modules:[{type:'ESModule',path:'fixture.mjs',contents:clockWrapper},{type:'ESModule',path:'delivery.mjs',contents:deliverySource}],
   r2Buckets:{PUBLISHED_HTML:'public'},bindings:{DELIVERY_ENV:'local-test',CALENDAR_FIRST_LIVE_VERSION:'calendar-first-live-v1',CALENDAR_GUEST_GRACE_VERSION:'calendar-grace-live-v1'},outboundService:'deny'},
  {name:'deny',compatibilityDate:'2026-12-10',modules:true,script:'export default {fetch(r,e){return e.RECORD.fetch(r)}}',serviceBindings:{RECORD(r){outgoing.push(new URL(r.url).hostname);return new Response(null,{status:502});}}}
 ]}));
 const app=await runtime.getWorker('app'),guest=await runtime.getWorker('graceGuest'),db=await runtime.getD1Database('DB','app'),publicDB=await runtime.getD1Database('DB','publicOffer'),bucket=await runtime.getR2Bucket('PUBLISHED_HTML','app');
 for(const name of (await readdir(resolve(root,'workers/application/migrations'))).filter(f=>f.endsWith('.sql')).sort()){
  const sql=await readFile(resolve(root,'workers/application/migrations',name),'utf8');
  await db.batch(sql.replace(/^\s*--.*$/gm,'').split(/;(?=\s*(?:CREATE|INSERT|ALTER|$))/).map(x=>x.trim()).filter(Boolean).map(x=>db.prepare(x)));
 }
 async function ddl(target,path){
  let buf='',trigger=false;
  for(const line of (await readFile(resolve(root,path),'utf8')).split(/\r?\n/)){
   if(/^\s*--/.test(line)||!line.trim())continue;buf+=line+'\n';if(/CREATE TRIGGER/i.test(line))trigger=true;
   if((trigger&&/\bEND;\s*$/i.test(line))||(!trigger&&/;\s*$/.test(line))){await target.prepare(buf.trim()).run();buf='';trigger=false;}
  }
  assert.equal(buf.trim(),'');
 }
 for(const file of ['hosting-sold-order-carrier.sql','hosting-calendar-first-live-rehearsal.sql'])await ddl(db,'tests/fixtures/'+file);
 await ddl(publicDB,'tools/rehearsal/migrations/public-invitation-offer-journal.local.sql');
 const store=publicStore({DB:publicDB,APP_ENV:'development',AUTH_LOCAL_DEV:'true',TEST_PUBLIC_OFFER_JOURNAL_D1:'enabled'});assert.ok(store);
 const offerId='standard-invitation';
 assert.equal((await store.apply(offerId,{action:'publish',operationId:crypto.randomUUID(),expectedVersion:0,terms:{
  currency:'INR',sellingAmountPaisa:12345,referenceAmountPaisa:null,hostingCalendarMonths:12,hostingStartBasis:'first-successful-publication',advertisedTotalTaxInclusive:true}})).ok,true);
 const json=async(r,status)=>{assert.equal(r.status,status,await r.clone().text());return r.json();};
 const post=(path,data,cookie)=>app.fetch(origin+path,{method:'POST',redirect:'manual',headers:{origin,'content-type':'application/json',...(cookie?{cookie}:{})},body:JSON.stringify(data)});
 const denial=async(r,status)=>{assert.equal(r.status,status,await r.clone().text());assert.match(r.headers.get('cache-control')||'',/no-store/);await r.body?.cancel();};
 async function account(label){
  const email=label+'@example.invalid',password='Fictional-'+randomBytes(20).toString('hex');
  const existing=new Set((await db.prepare("SELECT id FROM auth_email_outbox WHERE purpose='verify'").all()).results.map(x=>x.id));
  await json(await post('/api/auth/sign-up/email',{name:'Fictional '+label,email,password}),200);
  const rows=(await db.prepare("SELECT * FROM auth_email_outbox WHERE purpose='verify'").all()).results.filter(x=>!existing.has(x.id));assert.equal(rows.length,1);
  const mail=await readAuthEmail(bindings,rows[0]);assert.equal(mail.email,email);const verified=await app.fetch(mail.url,{redirect:'manual'});assert.ok([302,303].includes(verified.status));await verified.body?.cancel();
  const signed=await post('/api/auth/sign-in/email',{email,password});const cookie=signed.headers.getSetCookie().find(x=>/^(?:__Secure-)?better-auth.session_token=/.test(x)).split(';')[0];await json(signed,200);
  const identity=(await json(await app.fetch(origin+'/api/auth/get-session',{headers:{cookie}}),200)).user;assert.equal(identity.emailVerified,true);
  return {cookie,identity};
 }
 const owner=await account('fictional-recovery-owner'),other=await account('fictional-recovery-other');assert.notEqual(owner.identity.id,other.identity.id);
 const cookie=owner.cookie;
 const created=await json(await post('/api/invitations',{templateId:'naadu'},cookie),201),api='/api/invitations/'+created.id;
 const title='Fictional published original',privateTitle='Fictional private saved revision';
 const save=(version,title)=>app.fetch(origin+api,{method:'PUT',headers:{origin,cookie,'content-type':'application/json'},body:JSON.stringify({version,draft:{...created.draft,title,celebrants:'Fictional couple'}})}).then(r=>json(r,200));
 const saved=await save(created.version,title);
 const invite=await db.prepare('SELECT public_id,owner_id FROM invitations WHERE id=?').bind(created.id).first();assert.equal(invite.owner_id,owner.identity.id);
 const guestUrl=origin+'/i/'+invite.public_id+'/';
 const order=await json(await post(api+'/orders',{customerPhone:'9000000000'},cookie),200);
 const privateOrder=await db.prepare('SELECT * FROM payment_orders WHERE id=?').bind(order.orderId).first();
 assert.equal(privateOrder.hosting_days,null);
 const scope={invitationId:created.id,orderId:order.orderId,paidRevisionId:privateOrder.revision_id,ownerId:owner.identity.id};
 const localEnv={...bindings,DB:db};
 assert.deepEqual(await pin(localEnv,scope,store,offerId,1),{status:'pinned-before-capture',offerRevision:offerId+':v1'});
 const paid=await post('/__fixture/pay-owned-local-order',{session:order.paymentSessionId});assert.equal(paid.status,303);await paid.body?.cancel();
 assert.equal((await json(await post('/api/orders/'+order.orderId,{},cookie),200)).entitled,true);
 const run=()=>post('/__fixture/run-publication',{}).then(r=>json(r,200));
 // One ordinary synthetic paid first release and fixed bridge setup. Fault,
 // republish, withdrawal and grace behavior were already separately verified.
 await run();await run();
 const receipts=await db.prepare('SELECT * FROM calendar_first_live_rehearsal WHERE invitation_id=?').bind(created.id).first();
 const activation=JSON.parse(receipts.activation_json),first=JSON.parse(receipts.receipt_json);
 assert.ok(activation&&first);assert.equal(activation.expiresAtMs,addHostingCalendarMonthsIst(first.uploaded,12));
 const paidEnd=activation.expiresAtMs,guestEnd=paidEnd+15*dayMs;
 const status=await json(await app.fetch(origin+api+'/publication',{headers:{cookie}}),200);
 assert.equal(status.state,'live');assert.equal(status.liveGeneration,2);assert.equal(status.url,'/i/'+invite.public_id+'/');
 assert.equal(status.hostingGuestAccess.paidTermEndsAtMs,paidEnd);assert.equal(status.hostingGuestAccess.guestAccessEndsAtMs,guestEnd);
 assert.ok(!Object.hasOwn(status,'renewalAvailable')&&!Object.hasOwn(status,'renewalAmountPaisa')&&!Object.hasOwn(status,'renewalMonths'),'No separately authorized renewal terms in this local status');

 // Save a distinct private draft NOW at the actual pre-expiry clock; do not
 // republish it and do not attempt an edit/export/restore after expiry.
 const edited=await save(saved.version,privateTitle);assert.ok(edited.version>saved.version);
 const liveKey='live/'+invite.public_id+'/index.html';
 const snapshots=async()=>{
  const tables=['invitations','revisions','payment_orders','payment_captures','entitlements','publication_jobs','publication_live','calendar_first_live_rehearsal','local_hosting_calendar_order_pin'];
  const rows=Object.fromEntries(await Promise.all(tables.map(async table=>[table,(await db.prepare('SELECT * FROM '+table+' ORDER BY rowid').all()).results])));
  const files={};
  for(const k of [liveKey,'history/'+invite.public_id+'/1/index.html','history/'+invite.public_id+'/2/index.html']){
   const o=await bucket.get(k);assert.ok(o);files[k]={html:await o.text(),metadata:o.customMetadata,version:o.version,etag:o.httpEtag,uploaded:o.uploaded.getTime()};
  }
  return {rows,files};
 };
 const before=await snapshots(),original=before.files[liveKey];assert.match(original.html,/Fictional published original/);assert.doesNotMatch(original.html,/Fictional private saved revision/);
 const evidence=()=>app.fetch(origin+'/__fixture/evidence').then(r=>json(r,200));
 const gateway=await evidence();assert.equal(gateway.creates,1);assert.equal(gateway.confirmations,1);
 const clockGuest=(clock,opts={})=>guest.fetch(guestUrl,{method:opts.method||'GET',headers:{'x-fixture-clock':String(clock),...(opts.etag?{'If-None-Match':opts.etag}:{})}});
 const clockOwner=(path,clock,session)=>app.fetch(origin+path,{method:'GET',headers:session?{'x-fixture-private-business-clock':String(clock),cookie:session,'x-invitation-context':encodeURIComponent(session===owner.cookie?owner.identity.id:other.identity.id)}:{}});
 const preview='/preview/'+created.id+'/';
 for(const clock of [paidEnd,guestEnd-1]){
  const r=await clockGuest(clock);assert.equal(r.status,200);assert.equal(await r.text(),original.html);
 }
 for(const clock of [paidEnd,guestEnd,guestEnd+1]){
  const r=await clockOwner(api,clock,owner.cookie);assert.match(r.headers.get('cache-control')||'',/private.*no-store|no-store/);
  const detail=await json(r,200);assert.equal(detail.id,created.id);assert.equal(detail.version,edited.version);assert.equal(detail.draft.title,privateTitle);
  const view=await clockOwner(preview,clock,owner.cookie);assert.equal(view.status,200);assert.match(view.headers.get('cache-control')||'',/no-store/);
  const html=await view.text();assert.match(html,/Fictional private saved revision/);assert.doesNotMatch(html,/Fictional published original/);
  for(const path of [api,preview]){await denial(await clockOwner(path,clock,other.cookie),404);await denial(await clockOwner(path,clock,null),401);}
 }
 await denial(await clockGuest(guestEnd),404);await denial(await clockGuest(guestEnd,{method:'HEAD'}),404);await denial(await clockGuest(guestEnd,{etag:original.etag}),404);
 await denial(await clockGuest(guestEnd+1),404);
 // An unknown/missing fictional draft is unavailable, not reconstructed from
 // an archive or another invitation. No actual deletion or tombstone creation.
 const missing=crypto.randomUUID();
 await denial(await clockOwner('/api/invitations/'+missing,guestEnd,owner.cookie),404);
 await denial(await clockOwner('/preview/'+missing+'/',guestEnd,owner.cookie),404);
 assert.deepEqual(await snapshots(),before);assert.deepEqual(await evidence(),gateway);assert.deepEqual(outgoing,[]);
 t.diagnostic('Native local verified fictional session at real auth clock, existing exact ordinary owner GET detail + private preview under controlled test business clock at paid end and final guest cutoff; saved private revision stays separate from paid guest content; guest GET/HEAD/ETag denied at final, other owner/signed-out/missing denied, all original records/archive/financial/gateway unchanged. Current saved-copy access only, not proved 30-day archive/retention/edit/export, restoration after deletion, renewal terms, actual provider or full E06.');
});
