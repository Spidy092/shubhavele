import assert from 'node:assert/strict';
import {test} from 'node:test';
import {randomBytes,createHash} from 'node:crypto';
import {readFile,readdir} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {resolve} from 'node:path';
import {build} from 'esbuild';
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
import {readAuthEmail} from '../workers/application/auth-email.mjs';
import {createLocalPublicOfferJournalStore as publicStore} from '../tools/rehearsal/public-invitation-offer-d1-journal.mjs';
import {pinLocalCalendarOrder as pin,readLocalPaidHostingSoldTerm as readSold} from './fixtures/hosting-sold-order-carrier.mjs';
import {addHostingCalendarMonthsIst,FIRST_HOSTING_SUCCESS_CONTRACT} from '../workers/application/hosting-calendar-term.mjs';
import {classifyLocalPrivateRecovery,LOCAL_PRIVATE_RECOVERY_POLICY} from '../tools/rehearsal/hosting-private-recovery-policy.mjs';
import {LOCAL_CALENDAR_GRACE_POLICY} from '../tools/rehearsal/hosting-calendar-grace-policy.mjs';

// Actual local native owner and independent R2-only guest. Existing synthetic
// checkout fixture, selected initial live-object PUT fault only. No provider,
// real account, support grant, term/clock policy or customer-data change.
const root=fileURLToPath(new URL('../',import.meta.url)),origin='https://localhost:8788';
const digest=html=>createHash('sha256').update(html).digest('hex');
const wrapper=`
import app from './workers/application/index.mjs';
import {getIdentity} from './workers/application/auth.mjs';
import {queuePublication,getPublicationStatus,PublicationError} from './workers/application/publication.mjs';
import {queueLocalCalendarReminderIntents,readLocalCalendarReminderIntents} from './tests/fixtures/hosting-calendar-reminder-intents.mjs';
import {checkoutFixture} from './tests/fixtures/checkout-provider.workerd.mjs';
const fixture=checkoutFixture(app);
let mode='off',firstAttempts=0,firstWrites=0,firstConditions=[];
export default {async fetch(req,env,ctx){
 const path=new URL(req.url).pathname;
 if(path==='/__fixture/calendar-reminders'&&req.method==='POST'){
  if(env.APP_ENV!=='development'||env.AUTH_LOCAL_DEV!=='true'||new URL(req.url).origin!==env.APP_ORIGIN)return new Response(null,{status:404});
  const identity=await getIdentity(req,env);
  if(!identity?.emailVerified)return Response.json({error:'not-authorized'},{status:401});
  const {mode,input}=await req.json();
  const settings={...input,ownerId:identity.id};
  let raced=0;
  if(mode==='race'){
   const db=env.DB;
   env={...env,DB:{batch:db.batch.bind(db),withSession:db.withSession.bind(db),prepare(sql){
    const native=db.prepare(sql);
    if(!sql.includes('INSERT INTO hosting_reminder_intents'))return native;
    return {bind(...args){const statement=native.bind(...args);return {async run(){
     // Disposable synthetic current-owner scope mutation AFTER the existing
     // verified receipt/body read and immediately before the native INSERT.
     const update=await db.prepare("UPDATE invitations SET owner_id='fictional-raced-owner' WHERE id=? AND owner_id=?").bind(settings.invitationId,identity.id).run();
     if(update.meta.changes!==1)throw Error('fixture race did not mutate scope');
     raced++;
     return statement.run();
    }}}};
   }}};
  }
  const value=mode==='read'?await readLocalCalendarReminderIntents(env,settings):await queueLocalCalendarReminderIntents(env,settings);
  return Response.json(value,{headers:{'x-fixture-reminder-race':String(raced)}});
 }
 if(path==='/__fixture/grace-clock-status'&&req.method==='POST'){
  // Native session verified at the real clock, then only the disposable
  // owner-status function observes a deterministic future boundary.
  if(env.APP_ENV!=='development'||env.AUTH_LOCAL_DEV!=='true'||env.TEST_HOSTING_CALENDAR_GUEST_GRACE!=='local-v1'||new URL(req.url).origin!==env.APP_ORIGIN)return new Response(null,{status:404});
  const identity=await getIdentity(req,env);
  if(!identity?.emailVerified)return Response.json({error:'not-authorized'},{status:401});
  const {clock,invitationId}=await req.json();
  if(!Number.isSafeInteger(clock)||clock<=0)return new Response(null,{status:400});
  const previous=Date.now;Date.now=()=>clock;
  try{return Response.json(await getPublicationStatus(env,{ownerId:identity.id,invitationId}));}
  catch(e){if(e instanceof PublicationError)return Response.json({error:e.code},{status:e.status});throw e;}
  finally{Date.now=previous;}
 }
 if(path==='/__fixture/grace-clock-queue'&&req.method==='POST'){
  // Disposable harness-only seam: verify the actual native session using
  // the actual clock, then call the existing queue with a controlled clock.
  if(env.APP_ENV!=='development'||env.AUTH_LOCAL_DEV!=='true'||env.TEST_HOSTING_CALENDAR_GUEST_GRACE!=='local-v1'||new URL(req.url).origin!==env.APP_ORIGIN)return new Response(null,{status:404});
  const identity=await getIdentity(req,env);
  if(!identity?.emailVerified)return Response.json({error:'not-authorized'},{status:401});
  const {clock,invitationId,revisionId,idempotencyKey}=await req.json();
  if(!Number.isSafeInteger(clock)||clock<=0)return new Response(null,{status:400});
  const previous=Date.now;Date.now=()=>clock;
  try{
   return Response.json(await queuePublication({env,ownerId:identity.id,invitationId,revisionId,idempotencyKey,protectInitialPurchase:true}),{status:202});
  }catch(e){
   if(e instanceof PublicationError)return Response.json({error:e.code},{status:e.status});
   throw e;
  }finally{Date.now=previous;}
 }
 if(path==='/__fixture/calendar-fault'&&req.method==='POST'){const next=(await req.json()).mode;if(!['fail','lost','off'].includes(next))return new Response(null,{status:400});mode=next;return Response.json({mode,firstAttempts,firstWrites,firstConditions});}
 if(path==='/__fixture/calendar-fault'&&req.method==='GET')return Response.json({mode,firstAttempts,firstWrites,firstConditions});
 if(path==='/__fixture/pay-owned-local-order'&&req.method==='POST'){
  const {session}=await req.json();
  return fixture.fetch(new Request(env.TEST_GATEWAY_ORIGIN+'/__fixture/pay',{method:'POST',headers:{origin:env.TEST_GATEWAY_ORIGIN},body:new URLSearchParams({session})}),env,ctx);
 }
 {
  const bucket=env.PUBLISHED_HTML;
  env={...env,PUBLISHED_HTML:{
   head:bucket.head.bind(bucket),get:bucket.get.bind(bucket),delete:bucket.delete.bind(bucket),list:bucket.list.bind(bucket),
   async put(key,value,options){
    if(key.startsWith('live/')&&key.endsWith('/index.html')&&options?.customMetadata?.generation==='1'){
     firstAttempts++;firstConditions.push(new Headers(options.onlyIf).get('if-none-match'));
     if(mode==='fail')throw Error('fictional first live storage unavailable');
     const result=await bucket.put(key,value,options);if(result)firstWrites++;
     if(mode==='lost'&&result)throw Error('fictional first live acknowledgement lost');return result;
    }
    return bucket.put(key,value,options);
   }
  }};
 }
 if(path==='/__fixture/run-publication'&&req.method==='POST'&&req.headers.get('x-fixture-hide-grace-receipt')==='1'){
  // Hide ONLY the runner's exact registration lookup, keeping native D1
  // registration untouched and all other SQL on the original binding.
  if(env.APP_ENV!=='development'||env.AUTH_LOCAL_DEV!=='true'||env.TEST_HOSTING_CALENDAR_GUEST_GRACE!=='local-v1')return new Response(null,{status:404});
  let hidden=0;const db=env.DB;
  const DB={batch:db.batch.bind(db),withSession:db.withSession.bind(db),prepare(sql){
   const native=db.prepare(sql);
   if(!sql.includes('SELECT * FROM calendar_first_live_rehearsal WHERE invitation_id=?'))return native;
   return {bind(...args){const statement=native.bind(...args);return {async first(...columns){
    const actual=await statement.first(...columns);if(!actual)throw Error('expected existing local registration');
    hidden++;return null;
   }}}};
  }};
  const result=await fixture.fetch(req,{...env,DB},ctx),headers=new Headers(result.headers);
  headers.set('x-fixture-hidden-grace-receipt-reads',String(hidden));
  return new Response(result.body,{status:result.status,headers});
 }
 return fixture.fetch(req,env,ctx);
}};`;
const gracePolicy='owner-8299948189',graceDays=15,dayMs=86400000;
const firstGraceKind='calendar-first-grace-live-v1',fixedGraceKind='calendar-grace-live-v1';
const clockWrapper=`
import delivery from './delivery.mjs';
export default {async fetch(request,env){
 const previous=Date.now,clock=request.headers.get('x-fixture-clock');
 if(clock!==null)Date.now=()=>Number(clock);
 try{return await delivery.fetch(request,env);}finally{Date.now=previous;}
}};`;
for(const grace of [false,true])test(grace?'C07 local approved guest grace preserves exact first success and fixed republish clock':'C07 isolated canonical renderer first-live calendar receipt recovers native acknowledgement and bridges fixed expiry',{timeout:120000},async t=>{
 const bindings={APP_ORIGIN:origin,APP_ENV:'development',AUTH_LOCAL_DEV:'true',AUTH_EMAIL_MODE:'capture',
  BETTER_AUTH_SECRET:randomBytes(36).toString('hex'),AUTH_EMAIL_OUTBOX_KEY:randomBytes(36).toString('hex'),
  TEST_HOSTING_SOLD_ORDER_CARRIER:'enabled',TEST_HOSTING_CALENDAR_WITHDRAWAL:'local-v1',TEST_HOSTING_CALENDAR_FIXED_BRIDGE:'local-v1',TEST_HOSTING_CALENDAR_FIRST_EMITTER:'local-v1',
  ...(grace?{TEST_HOSTING_CALENDAR_GUEST_GRACE:'local-v1',TEST_HOSTING_CALENDAR_REMINDER_INTENTS:'local-v1'}:{}),
  CASHFREE_MODE:'sandbox',CASHFREE_CLIENT_ID:'local-checkout-fixture',CASHFREE_CLIENT_SECRET:'local-checkout-fixture-secret',
  PAYMENT_PRICE_PAISA:'12345',PUBLIC_ASSET_ORIGIN:'https://assets.example.test',TEST_GATEWAY_ORIGIN:'https://gateway.fixture.invalid'};
 const {outputFiles}=await build({stdin:{contents:wrapper,resolveDir:root},bundle:true,write:false,platform:'browser',format:'esm',conditions:['workerd','worker','module'],external:['node:*','cloudflare:*']});
 const outgoing=[];let runtime;
 t.after(async()=>{await runtime?.dispose();assert.deepEqual(outgoing,[]);});
 const deliverySource=await readFile(resolve(root,'workers/delivery/index.mjs'),'utf8');
 const clockWorker=(name,bindings)=>({name,compatibilityDate:'2026-12-10',modules:[{type:'ESModule',path:'fixture.mjs',contents:clockWrapper},{type:'ESModule',path:'delivery.mjs',contents:deliverySource}],r2Buckets:{PUBLISHED_HTML:'public'},bindings,outboundService:'deny'});
 const graceBindings={DELIVERY_ENV:'local-test',CALENDAR_FIRST_LIVE_VERSION:'calendar-first-live-v1',CALENDAR_GUEST_GRACE_VERSION:fixedGraceKind};
 runtime=new Miniflare(convertV4MiniflareOptions({cf:false,workers:[
  {name:'app',compatibilityDate:'2026-12-10',compatibilityFlags:['nodejs_compat'],modules:[{type:'ESModule',path:'application.mjs',contents:outputFiles[0].text}],bindings,d1Databases:{DB:'fictional-calendar-private-app'},
   r2Buckets:{DRAFTS:'private',PUBLISHED_HTML:'public',PUBLIC_ASSETS:'assets'},outboundService:'deny'},
  ...(grace?[{name:'appWithoutGrace',compatibilityDate:'2026-12-10',compatibilityFlags:['nodejs_compat'],modules:[{type:'ESModule',path:'application.mjs',contents:outputFiles[0].text}],
    bindings:Object.fromEntries(Object.entries(bindings).filter(([k])=>k!=='TEST_HOSTING_CALENDAR_GUEST_GRACE')),
    d1Databases:{DB:'fictional-calendar-private-app'},r2Buckets:{DRAFTS:'private',PUBLISHED_HTML:'public',PUBLIC_ASSETS:'assets'},outboundService:'deny'}]:[]),
  {name:'publicOffer',compatibilityDate:'2026-12-10',modules:true,script:'export default {fetch(){return new Response(null,{status:404})}}',d1Databases:{DB:'fictional-calendar-separate-offer'},outboundService:'deny'},
  {name:'localDelivery',compatibilityDate:'2026-12-10',modules:[{type:'ESModule',path:'delivery.mjs',contents:await readFile(resolve(root,'workers/delivery/index.mjs'),'utf8')}],r2Buckets:{PUBLISHED_HTML:'public'},bindings:{DELIVERY_ENV:'local-test',CALENDAR_FIRST_LIVE_VERSION:'calendar-first-live-v1'},outboundService:'deny'},
  {name:'delivery',compatibilityDate:'2026-12-10',modules:[{type:'ESModule',path:'delivery.mjs',contents:await readFile(resolve(root,'workers/delivery/index.mjs'),'utf8')}],
   r2Buckets:{PUBLISHED_HTML:'public'},outboundService:'deny'},
  ...(grace?[clockWorker('graceClock',graceBindings),clockWorker('legacyClock',{DELIVERY_ENV:'local-test',CALENDAR_FIRST_LIVE_VERSION:'calendar-first-live-v1'}),clockWorker('wrongClock',{...graceBindings,DELIVERY_ENV:'production'}),clockWorker('wrongGraceVersion',{...graceBindings,CALENDAR_GUEST_GRACE_VERSION:'wrong'})]:[]),
  {name:'deny',compatibilityDate:'2026-12-10',modules:true,script:'export default {fetch(r,e){return e.RECORD.fetch(r)}}',
   serviceBindings:{RECORD(r){outgoing.push(new URL(r.url).hostname);return new Response(null,{status:502})}}}
 ]}));
 const app=await runtime.getWorker('app'),guest=await runtime.getWorker('delivery'),localGuest=await runtime.getWorker('localDelivery'),db=await runtime.getD1Database('DB','app'),publicDB=await runtime.getD1Database('DB','publicOffer'),bucket=await runtime.getR2Bucket('PUBLISHED_HTML','app');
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
 if(grace){
  await ddl(db,'workers/application/optional-migrations/hosting-reminders/0001.sql');
  await ddl(db,'tests/fixtures/hosting-calendar-reminder-intents.sql');
 }
 await ddl(publicDB,'tools/rehearsal/migrations/public-invitation-offer-journal.local.sql');
 assert.equal((await publicDB.prepare("SELECT COUNT(*) n FROM sqlite_master WHERE name='payment_orders'").first()).n,0);
 assert.equal((await db.prepare("SELECT COUNT(*) n FROM sqlite_master WHERE name='local_public_offer_journal'").first()).n,0);
 const store=publicStore({DB:publicDB,APP_ENV:'development',AUTH_LOCAL_DEV:'true',TEST_PUBLIC_OFFER_JOURNAL_D1:'enabled'});assert.ok(store);
 const offerId='standard-invitation';
 assert.equal((await store.apply(offerId,{action:'publish',operationId:crypto.randomUUID(),expectedVersion:0,terms:{
  currency:'INR',sellingAmountPaisa:12345,referenceAmountPaisa:null,hostingCalendarMonths:12,hostingStartBasis:'first-successful-publication',advertisedTotalTaxInclusive:true}})).ok,true);
 const json=async(r,status)=>{assert.equal(r.status,status,await r.clone().text());return r.json();};
 const post=(path,data,cookie)=>app.fetch(origin+path,{method:'POST',redirect:'manual',headers:{origin,'content-type':'application/json',...(cookie?{cookie}:{})},body:JSON.stringify(data)});
 const email='fictional-c07-owner@example.invalid',password='Fictional-'+randomBytes(20).toString('hex');
 await json(await post('/api/auth/sign-up/email',{name:'Fictional C07 Owner',email,password}),200);
 const mail=await readAuthEmail(bindings,await db.prepare("SELECT * FROM auth_email_outbox WHERE purpose='verify'").first());
 assert.equal(mail.email,email);const verify=await app.fetch(mail.url,{redirect:'manual'});assert.ok([302,303].includes(verify.status));await verify.body?.cancel();
 const signed=await post('/api/auth/sign-in/email',{email,password});const cookie=signed.headers.getSetCookie().find(x=>/^(?:__Secure-)?better-auth.session_token=/.test(x)).split(';')[0];await json(signed,200);
 const identity=(await json(await app.fetch(origin+'/api/auth/get-session',{headers:{cookie}}),200)).user;assert.equal(identity.emailVerified,true);
 const created=await json(await post('/api/invitations',{templateId:'naadu'},cookie),201),api='/api/invitations/'+created.id,title='Fictional C07 first invitation';
 const saved=await json(await app.fetch(origin+api,{method:'PUT',headers:{origin,cookie,'content-type':'application/json'},body:JSON.stringify({version:created.version,draft:{...created.draft,title,celebrants:'Fictional couple'}})}),200);
 const before=await db.prepare('SELECT public_id,owner_id FROM invitations WHERE id=?').bind(created.id).first();assert.equal(before.owner_id,identity.id);
 const guestUrl=origin+'/i/'+before.public_id+'/';
 const key='live/'+before.public_id+'/index.html',archive1='history/'+before.public_id+'/1/index.html',archive2='history/'+before.public_id+'/2/index.html';
 const guestCheck=async(worker,status)=>{const r=await worker.fetch(guestUrl);assert.equal(r.status,status);if(status===404)assert.match(r.headers.get('cache-control'),/no-store/);return r.text();};
 const graceGuest=grace?await runtime.getWorker('graceClock'):null;
 const appWithoutGrace=grace?await runtime.getWorker('appWithoutGrace'):null;
 const legacyClock=grace?await runtime.getWorker('legacyClock'):null;
 const wrongClock=grace?await runtime.getWorker('wrongClock'):null;
 const wrongGraceVersion=grace?await runtime.getWorker('wrongGraceVersion'):null;
 const denial=async response=>{assert.equal(response.status,404);assert.match(response.headers.get('cache-control'),/no-store/);await response.body?.cancel();};
 const clockRequest=(worker,url,clock,{method='GET',etag}={})=>worker.fetch(url,{method,headers:{'x-fixture-clock':String(clock),...(etag?{'If-None-Match':etag}:{})}});
 const escapeMarker=x=>encodeURIComponent(x).replaceAll('-','%2D');
 const marker=(meta)=>meta.kind===firstGraceKind?
  `<!doctype html>\n<!-- sv:calendar-first-grace:v1:${escapeMarker(meta.publicId)}:1:${escapeMarker(meta.revisionId)}:12:Asia/Kolkata:15:${gracePolicy} -->\n`:
  `<!doctype html>\n<!-- sv:calendar-grace:v1:${escapeMarker(meta.publicId)}:${meta.generation}:${escapeMarker(meta.revisionId)}:${meta.expiresAt}:${meta.guestAccessEndsAt}:15:${gracePolicy} -->\n`;
 const assertGrace=async(obj,paidEnds)=>{
  const guestEnds=paidEnds+graceDays*dayMs,meta=obj.metadata;
  assert.ok(Number.isSafeInteger(guestEnds));
  assert.equal(meta.graceDays,'15');assert.equal(meta.policyRevision,gracePolicy);
  if(meta.kind===fixedGraceKind){assert.equal(meta.expiresAt,String(paidEnds));assert.equal(meta.guestAccessEndsAt,String(guestEnds));}
  else assert.equal(meta.kind,firstGraceKind);
  assert.ok(obj.html.startsWith(marker(meta)));assert.equal(meta.sha256,digest(obj.html));
  for(const stamp of [paidEnds-1,paidEnds,guestEnds-1]){
   const response=await clockRequest(graceGuest,guestUrl,stamp);
   assert.equal(response.status,200);assert.equal(response.headers.get('ETag'),obj.etag);assert.match(response.headers.get('cache-control'),/must-revalidate/);assert.equal(await response.text(),obj.html);
  }
  let r=await clockRequest(graceGuest,guestUrl,guestEnds-1,{method:'HEAD'});assert.equal(r.status,200);assert.equal(await r.text(),'');
  r=await clockRequest(graceGuest,guestUrl,guestEnds-1,{etag:obj.etag});assert.equal(r.status,304);assert.equal(await r.text(),'');
  for(const stamp of [guestEnds,guestEnds+1]){
   await denial(await clockRequest(graceGuest,guestUrl,stamp));
   await denial(await clockRequest(graceGuest,guestUrl,stamp,{method:'HEAD'}));
   await denial(await clockRequest(graceGuest,guestUrl,stamp,{etag:obj.etag}));
  }
  for(const worker of [legacyClock,wrongClock,wrongGraceVersion])await denial(await clockRequest(worker,guestUrl,paidEnds));
  await denial(await clockRequest(graceGuest,guestUrl.replace('localhost','shubhavele.life'),paidEnds));
  assert.deepEqual(await snapshot(),obj); // clock probes never rewrite live
 };
 const noGuests=async()=>{await guestCheck(guest,404);await guestCheck(localGuest,404);if(grace)await guestCheck(graceGuest,404);};
 const publication=()=>app.fetch(origin+api+'/publication',{headers:{cookie}}).then(r=>json(r,200));
 const receipts=()=>db.prepare('SELECT * FROM calendar_first_live_rehearsal WHERE invitation_id=?').bind(created.id).first();
 const jobs=async()=> (await db.prepare('SELECT * FROM publication_jobs WHERE invitation_id=? ORDER BY generation').bind(created.id).all()).results;
 const observed=()=>db.prepare('SELECT * FROM publication_live WHERE invitation_id=?').bind(created.id).first();
 const snapshot=async(name=key)=>{const obj=await bucket.get(name);return obj?{uploaded:obj.uploaded.getTime(),version:obj.version,etag:obj.httpEtag,metadata:obj.customMetadata,html:await obj.text()}:null;};
 const financial=async()=>Promise.all(['payment_orders','payment_captures','entitlements','local_hosting_calendar_order_pin'].map(async table=>(await db.prepare('SELECT * FROM '+table).all()).results));
 const evidence=()=>app.fetch(origin+'/__fixture/evidence').then(r=>json(r,200));
 const reminderRows=async()=> (await db.prepare('SELECT * FROM hosting_reminder_intents ORDER BY kind').all()).results;
 const reminderConfig=(nowMs,extra={})=>({enabled:true,invitationId:created.id,nowMs,
  reminderOffsetsDays:[7,1,1],boundaryNotices:[],...extra});
 const reminders=(mode,input)=>post('/__fixture/calendar-reminders',{mode,input},cookie).then(r=>json(r,200));
 const reminderUnconfirmed={status:'unavailable',planned:null,inserted:null};
 const reminderReadUnconfirmed={status:'unavailable',intents:[]};
 assert.deepEqual(await reminders('queue',{enabled:false}),{status:'disabled',planned:0,inserted:0});
 if(grace){
  const config=reminderConfig(Date.now()+1000);
  assert.deepEqual(await reminders('queue',config),reminderUnconfirmed);
  assert.deepEqual(await reminders('read',config),reminderReadUnconfirmed);
  assert.deepEqual(await reminderRows(),[]);
 }else{
  assert.deepEqual(await reminders('queue',reminderConfig(Date.now()+1000)),{status:'disabled',planned:0,inserted:0});
 }
 const fault=mode=>post('/__fixture/calendar-fault',{mode}).then(r=>json(r,200));
 const faultState=()=>app.fetch(origin+'/__fixture/calendar-fault').then(r=>json(r,200));
 const run=()=>post('/__fixture/run-publication',{}).then(r=>json(r,200));
 await noGuests();assert.equal(await receipts(),null);assert.deepEqual(await jobs(),[]);
 const order=await json(await post(api+'/orders',{customerPhone:'9000000000'},cookie),200);
 const privateOrder=await db.prepare('SELECT * FROM payment_orders WHERE id=?').bind(order.orderId).first();
 assert.equal(privateOrder.amount_paisa,12345);assert.equal(privateOrder.hosting_days,null);
 const scope={invitationId:created.id,orderId:order.orderId,paidRevisionId:privateOrder.revision_id,ownerId:identity.id};
 const localEnv={...bindings,DB:db};
 assert.deepEqual(await pin(localEnv,scope,store,offerId,1),{status:'pinned-before-capture',offerRevision:offerId+':v1'});
 const originalPin=await db.prepare('SELECT * FROM local_hosting_calendar_order_pin WHERE order_id=?').bind(order.orderId).first();
 assert.equal(originalPin.offer_version,1);assert.equal(originalPin.amount_paisa,12345);
 assert.equal(await receipts(),null);assert.equal(await snapshot(),null);assert.equal(await observed(),null);
 const paid=await post('/__fixture/pay-owned-local-order',{session:order.paymentSessionId});assert.equal(paid.status,303);await paid.body?.cancel();
 await fault('fail');
 const confirmed=await json(await post('/api/orders/'+order.orderId,{},cookie),200);assert.equal(confirmed.entitled,true);
 const sold=await readSold(localEnv,scope);assert.equal(sold.status,'awaiting-first-publication');assert.equal(sold.soldTerm.paidRevisionId,scope.paidRevisionId);
 assert.equal(sold.soldTerm.offerRevision,offerId+':v1');assert.equal(await receipts(),null);
 const queued=(await jobs())[0];assert.equal(queued.generation,1);assert.equal(queued.expires_at,null);
 await noGuests();assert.equal(await observed(),null);await run();
 const failed=(await jobs())[0];assert.equal(failed.generation,1);assert.equal(failed.work_state,'retry');
 assert.equal(failed.last_error,'publication-infrastructure-error');assert.equal(await snapshot(),null);await noGuests();
 const registration=await receipts(),archived=await snapshot(archive1);
 assert.ok(registration&&archived);assert.equal(registration.activation_json,null);assert.equal(registration.receipt_json,null);
 const target=JSON.parse(registration.target_json);
 assert.deepEqual(JSON.parse(registration.sold_json),sold.soldTerm);
 assert.deepEqual(target,{publicId:before.public_id,generation:1,kind:grace?firstGraceKind:'calendar-first-live-v1',revisionId:scope.paidRevisionId,months:12,calendar:'Asia/Kolkata',...(grace?{graceDays:15,policyRevision:gracePolicy}:{}),sha256:digest(archived.html),bodySha256:digest(archived.html.split('\n').slice(2).join('\n'))});
 assert.deepEqual(archived.metadata,{publicId:before.public_id,generation:'1',kind:grace?firstGraceKind:'calendar-first-live-v1',revisionId:scope.paidRevisionId,months:'12',calendar:'Asia/Kolkata',...(grace?{graceDays:'15',policyRevision:gracePolicy}:{}),sha256:target.sha256});
 assert.match(archived.html,/Fictional C07 first invitation/);
 assert.equal((await publication()).url,null);assert.equal(await observed(),null);
 const financialBefore=await financial(),gatewayBefore=await evidence();
 assert.deepEqual(financialBefore.map(x=>x.length),[1,1,1,1]);assert.equal(gatewayBefore.creates,1);assert.equal(gatewayBefore.confirmations,1);
 assert.deepEqual(await faultState(),{mode:'fail',firstAttempts:1,firstWrites:0,firstConditions:['*']});
 // Same already-paid generation, existing owner retry runs exactly one claim.
 const due=()=>db.prepare("UPDATE publication_jobs SET next_attempt_at=0 WHERE invitation_id=? AND generation=1 AND work_state='retry'").bind(created.id).run();
 const retry=()=>post(api+'/publication',{generation:1},cookie);
 async function failClosed(r){assert.equal(r.status,409,await r.clone().text());assert.deepEqual(await r.json(),{error:'unrecognized-live-object'});}
 await fault('lost');await due();await failClosed(await retry());
 const first=await snapshot();
 assert.ok(first);assert.ok(first.uploaded>=archived.uploaded);assert.equal(first.html,archived.html);assert.deepEqual(first.metadata,archived.metadata);
 assert.deepEqual(await snapshot(archive1),archived);assert.deepEqual(await receipts(),registration);
 assert.equal(await observed(),null);assert.equal((await jobs())[0].work_state,'retry');assert.equal((await jobs()).length,1);
 if(grace){await guestCheck(localGuest,404);await assertGrace(first,addHostingCalendarMonthsIst(first.uploaded,12));}
 else assert.equal(await guestCheck(localGuest,200),first.html);
 await guestCheck(guest,404);
 assert.deepEqual(await faultState(),{mode:'lost',firstAttempts:2,firstWrites:1,firstConditions:['*','*']});
 await fault('off');await due();await failClosed(await retry());
 const settled=await receipts(),activation=JSON.parse(settled.activation_json),raw=JSON.parse(settled.receipt_json);
 assert.ok(raw&&activation,'First receipt must survive retry: '+JSON.stringify((await jobs()).map(j=>({generation:j.generation,work_state:j.work_state,last_error:j.last_error,attempts:j.attempts}))));
 assert.equal(settled.target_json,registration.target_json);assert.equal(settled.sold_json,registration.sold_json);
 assert.deepEqual(raw,{publicId:before.public_id,generation:1,revisionId:scope.paidRevisionId,kind:grace?firstGraceKind:'calendar-first-live-v1',months:12,calendar:'Asia/Kolkata',...(grace?{graceDays:15,policyRevision:gracePolicy}:{}),sha256:target.sha256,bodySha256:target.bodySha256,uploaded:first.uploaded,version:first.version,etag:first.etag});
 assert.deepEqual(activation.soldTerm,sold.soldTerm);
 assert.deepEqual(activation.firstSuccess,{contract:FIRST_HOSTING_SUCCESS_CONTRACT,invitationId:created.id,orderId:order.orderId,offerRevision:offerId+':v1',paidRevisionId:scope.paidRevisionId,publishedRevisionId:scope.paidRevisionId,receiptRef:'r2receipt:'+digest(JSON.stringify(raw)),publicationGeneration:1,kind:'live',firstSuccessfulPublication:true,firstSucceededAtMs:first.uploaded,artifactSha256:target.sha256});
 assert.equal(activation.expiresAtMs,addHostingCalendarMonthsIst(first.uploaded,12));
 assert.equal(await observed(),null);assert.deepEqual(await snapshot(),first);assert.deepEqual(await snapshot(archive1),archived);
 let latest=await jobs();assert.equal(latest.length,2);assert.equal(latest[0].work_state,'superseded');assert.equal(latest[0].expires_at,null);assert.equal(latest[1].generation,2);
 assert.equal(latest[1].revision_id,scope.paidRevisionId);assert.equal(latest[1].expires_at,activation.expiresAtMs);assert.equal(latest[1].work_state,'queued');
 assert.deepEqual(await financial(),financialBefore);
 // Existing canonical gen2 bridge worker: finite fixed marker, same exact paid body and URL.
 await run();latest=await jobs();assert.deepEqual(latest.map(x=>[x.generation,x.work_state]),[[1,'superseded'],[2,'done']]);
 const fixed=await snapshot(),fixedArchive=await snapshot(archive2);
 assert.equal(fixed.metadata.kind,grace?fixedGraceKind:'live');assert.equal(fixed.metadata.generation,'2');assert.equal(fixed.metadata.expiresAt,String(activation.expiresAtMs));
 assert.equal(fixed.metadata.sha256,digest(fixed.html));assert.equal(fixed.html,fixedArchive.html);
 assert.equal(fixed.html.split('\n').slice(2).join('\n'),first.html.split('\n').slice(2).join('\n'));
 assert.equal((await observed()).expires_at,activation.expiresAtMs);assert.equal((await observed()).generation,2);
 const finalStatus=await publication();assert.equal(finalStatus.liveGeneration,2);assert.equal(finalStatus.hostingExpiresAt,activation.expiresAtMs);
 const expectGuestStatus=status=>{
  const expected=status.hostingGuestAccess;
  assert.ok(expected);
  assert.deepEqual(Object.keys(expected).sort(),['contract','graceDays','guestAccessEndsAtMs','observedAtMs','paidTermEndsAtMs','phase']);
  assert.equal(expected.contract,'hosting-guest-access/v1');
  assert.equal(expected.paidTermEndsAtMs,activation.expiresAtMs);
  assert.equal(expected.guestAccessEndsAtMs,activation.expiresAtMs+graceDays*dayMs);
  assert.equal(expected.graceDays,15);assert.equal(expected.phase,'active');
  assert.ok(Number.isSafeInteger(expected.observedAtMs)&&expected.observedAtMs>=activation.firstSuccess.firstSucceededAtMs&&expected.observedAtMs<activation.expiresAtMs);
 };
 if(grace){
  expectGuestStatus(finalStatus);
  const beforeDisabled=await snapshot(),receiptDisabled=await receipts(),observedDisabled=await observed(),jobsDisabled=await jobs();
  await failClosed(await appWithoutGrace.fetch(origin+api+'/publication',{headers:{cookie}}));
  assert.deepEqual(await snapshot(),beforeDisabled);assert.deepEqual(await receipts(),receiptDisabled);
  assert.deepEqual(await observed(),observedDisabled);assert.deepEqual(await jobs(),jobsDisabled);
 }
 assert.equal(new URL(finalStatus.url,origin).href,guestUrl);
 if(grace){await guestCheck(guest,404);await guestCheck(localGuest,404);await assertGrace(fixed,activation.expiresAtMs);}
 else {assert.equal(await guestCheck(guest,200),fixed.html);assert.equal(await guestCheck(localGuest,200),fixed.html);}
 assert.deepEqual(await receipts(),settled);assert.deepEqual(await snapshot(archive1),archived);
 assert.equal((await db.prepare('SELECT draft_version FROM invitations WHERE id=?').bind(created.id).first()).draft_version,saved.version);
 assert.deepEqual(await financial(),financialBefore);assert.deepEqual(financialBefore[3],[originalPin]);
 const gatewayAfter=await evidence();assert.equal(gatewayAfter.creates,gatewayBefore.creates);assert.equal(gatewayAfter.confirmations,gatewayBefore.confirmations);
 await run();assert.deepEqual(await snapshot(),fixed);assert.deepEqual(await snapshot(archive2),fixedArchive);assert.deepEqual(await receipts(),settled);
 const reminderAt=activation.expiresAtMs-dayMs;
 if(grace){
  const cfg=reminderConfig(reminderAt),noOffsets=reminderConfig(reminderAt,{reminderOffsetsDays:[]});
  assert.deepEqual(await reminders('queue',noOffsets),{status:'ready',planned:0,inserted:0});
  assert.deepEqual(await reminders('queue',reminderConfig(activation.expiresAtMs,{reminderOffsetsDays:[]})),{status:'ready',planned:0,inserted:0});
  assert.deepEqual(await reminderRows(),[]);
  // Prove a genuine native scope change at the statement, not a substitute DB.
  const race=await post('/__fixture/calendar-reminders',{mode:'race',input:cfg},cookie);
  assert.equal(race.headers.get('x-fixture-reminder-race'),'1');
  assert.deepEqual(await json(race,200),reminderUnconfirmed);
  assert.deepEqual(await reminderRows(),[]);
  assert.equal((await db.prepare('SELECT owner_id FROM invitations WHERE id=?').bind(created.id).first()).owner_id,'fictional-raced-owner');
  assert.deepEqual(await reminders('read',cfg),reminderReadUnconfirmed);
  assert.equal((await db.prepare("UPDATE invitations SET owner_id=? WHERE id=? AND owner_id='fictional-raced-owner'").bind(identity.id,created.id).run()).meta.changes,1);
  const queued=await Promise.all([reminders('queue',cfg),reminders('queue',cfg)]);
  assert.ok(queued.every(x=>x.status==='ready'&&x.planned===2));assert.equal(queued.reduce((a,v)=>a+v.inserted,0),2);
  assert.deepEqual(await reminders('queue',cfg),{status:'ready',planned:2,inserted:0});
  const visible=(await reminders('read',cfg)).intents;
  assert.deepEqual(visible.map(x=>x.kind),['pre-expiry-1d','pre-expiry-7d']);
  assert.ok(visible.every(x=>x.invitationId===created.id&&x.ownerIdAtPlan===identity.id&&x.orderId===order.orderId&&
   x.expiresAtMs===activation.expiresAtMs&&x.generationAtPlan===2&&x.plannedAtMs===reminderAt));
  assert.deepEqual((await reminders('read',reminderConfig(reminderAt-1))).intents,[]);
  assert.deepEqual((await reminders('read',reminderConfig(reminderAt,{reminderOffsetsDays:[1]}))).intents.map(x=>x.kind),['pre-expiry-1d']);
  assert.deepEqual(await receipts(),settled);assert.deepEqual(await snapshot(),fixed);assert.deepEqual(await financial(),financialBefore);
 }
 // Real later owner edit and republish, on the same paid invitation and link.
 // This is a new generation, never a second activation or payment.
 const edited=await json(await app.fetch(origin+api,{method:'PUT',headers:{origin,cookie,'content-type':'application/json'},body:JSON.stringify({version:saved.version,draft:{...created.draft,title:'Fictional C07 updated invitation',celebrants:'Fictional couple'}})}),200);
 assert.ok(edited.version>saved.version);
 const republished=await json(await post(api+'/publish',{idempotencyKey:'fixture-c07-republish'},cookie),202);
 assert.equal(republished.generation,3);assert.equal((await jobs())[2].expires_at,activation.expiresAtMs);
 if(grace){
  assert.deepEqual(await reminders('queue',reminderConfig(reminderAt)),reminderUnconfirmed);
  assert.deepEqual(await reminders('read',reminderConfig(reminderAt)),reminderReadUnconfirmed);
 }
 if(grace){
  const beforeHidden=await snapshot(),beforeObserved=await observed(),beforeReceipt=await receipts(),beforeJobs=await jobs();
  assert.deepEqual(beforeHidden,fixed);assert.equal(beforeJobs[2].work_state,'queued');
  assert.equal(await snapshot('history/'+before.public_id+'/3/index.html'),null);
  const result=await app.fetch(origin+'/__fixture/run-publication',{method:'POST',headers:{origin,'content-type':'application/json','x-fixture-hide-grace-receipt':'1'},body:'{}'});
  assert.ok(Number(result.headers.get('x-fixture-hidden-grace-receipt-reads'))>=1,'runner actually hit hidden registration read');
  await json(result,200);
  const failed=(await jobs())[2];assert.equal(failed.generation,3);assert.equal(failed.work_state,'retry');assert.equal(failed.expires_at,activation.expiresAtMs);
  assert.deepEqual(await snapshot(),beforeHidden);assert.equal(await snapshot('history/'+before.public_id+'/3/index.html'),null);
  assert.deepEqual(await observed(),beforeObserved);assert.deepEqual(await receipts(),beforeReceipt);
  assert.deepEqual(await financial(),financialBefore);
  // Now restore only ordinary read visibility and make that same retry due.
  await db.prepare("UPDATE publication_jobs SET next_attempt_at=0 WHERE invitation_id=? AND generation=3 AND work_state='retry'").bind(created.id).run();
 }
 await run();
 const newer=await publication();assert.equal(newer.liveGeneration,3);assert.equal(newer.hostingExpiresAt,activation.expiresAtMs);
 if(grace)expectGuestStatus(newer);
 assert.equal(new URL(newer.url,origin).href,guestUrl);
 const repub=await snapshot();assert.equal(repub.metadata.generation,'3');assert.equal(repub.metadata.expiresAt,String(activation.expiresAtMs));
 if(grace){
  const cfg=reminderConfig(reminderAt),boundaryNotices=['grace-entered','grace-expired'];
  assert.deepEqual(await reminders('queue',cfg),{status:'ready',planned:2,inserted:0});
  assert.ok((await reminders('read',cfg)).intents.every(x=>x.generationAtPlan===2));
  const graceStart=reminderConfig(activation.expiresAtMs,{boundaryNotices});
  assert.deepEqual(await reminders('queue',graceStart),{status:'ready',planned:1,inserted:1});
  assert.deepEqual((await reminders('read',graceStart)).intents.map(x=>x.kind),['grace-entered']);
  const lastGrace=reminderConfig(activation.expiresAtMs+15*dayMs-1,{boundaryNotices});
  assert.deepEqual(await reminders('queue',lastGrace),{status:'ready',planned:1,inserted:0});
  assert.deepEqual((await reminders('read',lastGrace)).intents.map(x=>x.kind),['grace-entered']);
  const cutoff=reminderConfig(activation.expiresAtMs+15*dayMs,{boundaryNotices});
  assert.deepEqual(await reminders('queue',cutoff),{status:'ready',planned:1,inserted:1});
  assert.deepEqual((await reminders('read',cutoff)).intents.map(x=>x.kind),['grace-expired']);
  assert.equal((await reminderRows()).length,4);
  assert.deepEqual(await receipts(),settled);assert.deepEqual(await snapshot(),repub);assert.deepEqual(await financial(),financialBefore);
 }
 // Test-runner-only native carrier reader, assigned inside the grace branch.
 // Fictional retention observations are not native Customer consent or authority.
 let readNativeRecoveryCarrier;
 if(grace){
  await guestCheck(guest,404);await guestCheck(localGuest,404);
  await assertGrace(repub,activation.expiresAtMs);assert.match(repub.html,/Fictional C07 updated invitation/);
  assert.equal(fixed.metadata.guestAccessEndsAt,repub.metadata.guestAccessEndsAt);
  assert.deepEqual(await snapshot(),repub);
  // Exact actual native owner readback on the latest same-link generation.
  // getPublicationStatus returns publicPath; the ordinary application route
  // already maps this exact field to url. Do not fabricate a route response.
  const paidEnds=activation.expiresAtMs,guestEnds=paidEnds+graceDays*dayMs;
  const beforeStatus={live:await snapshot(),jobs:await jobs(),observed:await observed(),receipt:await receipts(),financial:await financial(),gateway:await evidence()};
  const ownerStatusAt=(clock,invitationId=created.id,session=cookie)=>post('/__fixture/grace-clock-status',{clock,invitationId},session);
  for(const [clock,phase,visible] of [[paidEnds-1,'active',true],[paidEnds,'grace',true],[guestEnds-1,'grace',true],[guestEnds,'expired',false]]){
   const dto=await json(await ownerStatusAt(clock),200);
   assert.equal(dto.state,visible?'live':'expired');
   assert.equal(dto.publicId,visible?before.public_id:null);
   assert.equal(dto.publicPath,visible?new URL(guestUrl).pathname:null);
   if(visible)assert.equal(new URL(dto.publicPath,origin).href,guestUrl);
   assert.equal(dto.hostingExpiresAt,paidEnds);assert.equal(dto.liveGeneration,3);assert.equal(dto.pending,null);
   assert.deepEqual(dto.hostingGuestAccess,{contract:'hosting-guest-access/v1',paidTermEndsAtMs:paidEnds,guestAccessEndsAtMs:guestEnds,graceDays:15,phase,observedAtMs:clock});
   assert.deepEqual(await snapshot(),beforeStatus.live);assert.deepEqual(await jobs(),beforeStatus.jobs);
   assert.deepEqual(await observed(),beforeStatus.observed);assert.deepEqual(await receipts(),beforeStatus.receipt);
  }
  // Existing real verified session, current saved draft and native paid grace
  // status are the observed facts. Synthetic D10 inputs remain test-only and
  // explicitly separate; this closure creates no real access or support request.
  readNativeRecoveryCarrier=async clock=>{
   const session=await json(await app.fetch(origin+'/api/auth/get-session',{headers:{cookie}}),200);
   assert.equal(session.user.id,identity.id);assert.equal(session.user.emailVerified,true);
   const detail=await json(await app.fetch(origin+api,{headers:{cookie}}),200);
   const inv=await db.prepare('SELECT id,owner_id,public_id,draft_version,draft FROM invitations WHERE id=? AND owner_id=?').bind(detail.id,session.user.id).first();
   assert.ok(inv);assert.equal(detail.id,created.id);assert.equal(detail.version,inv.draft_version);
   assert.deepEqual(detail.draft,JSON.parse(inv.draft));assert.equal(detail.version,edited.version);
   const nativeFirst=await receipts(),nativeLive=await observed(),nativeObject=await snapshot();
   const dto=await json(await ownerStatusAt(clock),200);
   // A completed guest withdrawal has no live grace carrier. It is not a
   // D10 deletion record or proof that private data exists or is erased.
   if(dto.state==='unpublished'){
    assert.equal(nativeLive.kind,'tombstone');assert.equal(nativeObject.metadata.kind,'tombstone');
    assert.equal(dto.liveGeneration,nativeLive.generation);
    assert.equal(nativeObject.metadata.generation,String(nativeLive.generation));
    assert.ok(!Object.hasOwn(dto,'hostingGuestAccess'));
    return null;
   }
   if(!dto.hostingGuestAccess||nativeLive?.kind!=='live'||nativeObject?.metadata?.kind!==fixedGraceKind||dto.pending!==null)return null;
   const soldTerm=JSON.parse(nativeFirst.sold_json),existingActivation=JSON.parse(nativeFirst.activation_json);
   assert.equal(nativeFirst.order_id,soldTerm.orderId);assert.equal(nativeFirst.public_id,inv.public_id);
   assert.equal(soldTerm.invitationId,inv.id);assert.deepEqual(existingActivation.soldTerm,soldTerm);
   assert.equal(nativeLive.public_id,inv.public_id);assert.equal(nativeObject.metadata.publicId,inv.public_id);
   assert.equal(nativeObject.metadata.generation,String(nativeLive.generation));assert.equal(nativeLive.generation,dto.liveGeneration);
   assert.equal(nativeObject.metadata.revisionId,nativeLive.revision_id);
   assert.equal(nativeObject.metadata.expiresAt,String(nativeLive.expires_at));assert.equal(nativeLive.expires_at,dto.hostingExpiresAt);
   assert.equal(nativeObject.metadata.guestAccessEndsAt,String(dto.hostingGuestAccess.guestAccessEndsAtMs));
   assert.equal(dto.hostingGuestAccess.observedAtMs,clock);
   assert.deepEqual(await receipts(),nativeFirst);assert.deepEqual(await observed(),nativeLive);assert.deepEqual(await snapshot(),nativeObject);
   // Same row at both local observations, not a cross-store atomicity claim.
   assert.deepEqual(await db.prepare('SELECT id,owner_id,public_id,draft_version,draft FROM invitations WHERE id=? AND owner_id=?').bind(detail.id,session.user.id).first(),inv);
   const publication={kind:'live',publicId:inv.public_id,generation:nativeLive.generation,revisionId:nativeLive.revision_id,paidEndsAtMs:dto.hostingExpiresAt,
    invitationId:inv.id,orderId:soldTerm.orderId,offerRevision:soldTerm.offerRevision,paidRevisionId:soldTerm.paidRevisionId};
   return {ownerId:session.user.id,draftVersion:inv.draft_version,graceInput:{soldTerm,existingActivation,publication,policy:LOCAL_CALENDAR_GRACE_POLICY,nowMs:clock}};
  };
  const offRecovery={state:'unavailable',privateReviewCandidate:false,supportReviewRequestCandidate:false};
  const carrier=await readNativeRecoveryCarrier(guestEnds);
  assert.ok(carrier);assert.equal(carrier.draftVersion,edited.version);
  // A test-authored synthetic tenant is distinct from the actual owner ID.
  const syntheticTenant='fixture-explicit-private-retention-tenant';
  assert.notEqual(syntheticTenant,carrier.ownerId);
  const p=carrier.graceInput.publication;
  const recoveryScope={tenantId:syntheticTenant,currentOwnerId:carrier.ownerId,invitationId:p.invitationId,orderId:p.orderId,offerRevision:p.offerRevision,paidRevisionId:p.paidRevisionId,
   publicationGeneration:p.generation,publishedRevisionId:p.revisionId,publicId:p.publicId};
  const recoveryPolicy={...LOCAL_PRIVATE_RECOVERY_POLICY,recoveryDays:30};
  const scriptedConsent={version:'fictional-private-retention-consent-v1',granted:true,withdrawnAtMs:null,expiresAtMs:null};
  const syntheticObservation={scope:{...recoveryScope},verifiedOwnerId:carrier.ownerId,observedAtMs:guestEnds,
   requiredConsentVersion:scriptedConsent.version,consentRecord:scriptedConsent,retentionState:'unknown',tombstones:[],tombstoneInventoryComplete:true,withdrawn:false};
  const input={graceInput:carrier.graceInput,policy:recoveryPolicy,scope:recoveryScope,observation:syntheticObservation};
  const deadline={recoveryStartsAtMs:guestEnds,recoveryEndsAtMs:guestEnds+30*dayMs};
  // Ordinary product has no such observation authority. Fail closed absent it.
  assert.deepEqual(classifyLocalPrivateRecovery({...input,observation:null}),offRecovery);
  assert.deepEqual(classifyLocalPrivateRecovery(input),{...offRecovery,state:'retention-unconfirmed',supportReviewRequestCandidate:true,...deadline});
  // Explicit test-only observation, NOT inferred from the native draft read.
  const confirmed={...syntheticObservation,retentionState:'confirmed-available'};
  assert.deepEqual(classifyLocalPrivateRecovery({...input,observation:confirmed}),{...offRecovery,state:'review-window',privateReviewCandidate:true,supportReviewRequestCandidate:true,...deadline});
  assert.deepEqual(classifyLocalPrivateRecovery({...input,observation:{...confirmed,tombstones:[{tenantId:syntheticTenant,service:'invitation',recordId:p.invitationId}]}}),offRecovery);
  assert.deepEqual(await snapshot(),beforeStatus.live);assert.deepEqual(await observed(),beforeStatus.observed);assert.deepEqual(await receipts(),beforeStatus.receipt);
  assert.deepEqual(await jobs(),beforeStatus.jobs);assert.deepEqual(await financial(),beforeStatus.financial);assert.deepEqual(await evidence(),beforeStatus.gateway);
  t.diagnostic('Existing native saved-current-owner detail and paid guest-grace carrier joined with explicitly scripted local-only D10 observation. Missing observation unavailable, unknown retention support-review candidate only, fictional confirmed inventory both candidate flags, synthetic D10 tombstone neither. No actual consent/custody/inventory, access, recovery, support submission or lifecycle activation.');
  assert.deepEqual(await json(await ownerStatusAt(paidEnds,created.id,''),401),{error:'not-authorized'});
  assert.deepEqual(await json(await ownerStatusAt(paidEnds,crypto.randomUUID()),404),{error:'invitation-not-found'});
  assert.deepEqual(await snapshot(),beforeStatus.live);assert.deepEqual(await jobs(),beforeStatus.jobs);
  assert.deepEqual(await observed(),beforeStatus.observed);assert.deepEqual(await receipts(),beforeStatus.receipt);
  assert.deepEqual(await financial(),beforeStatus.financial);assert.deepEqual(await evidence(),beforeStatus.gateway);
  t.diagnostic('Actual authenticated native owner readback at paid E-1/E and guest G-1/G observes exact active/grace/expired policy and stable publicPath, then null at cutoff; no publication state, receipt, financial, or R2 rewrite. Test clock never enters real auth or product route.');
 }else assert.match(await guestCheck(guest,200),/Fictional C07 updated invitation/);
 assert.deepEqual(await receipts(),settled);assert.deepEqual(await snapshot(archive1),archived);assert.deepEqual(await snapshot(archive2),fixedArchive);
 assert.deepEqual(await financial(),financialBefore);const lastGateway=await evidence();assert.deepEqual(lastGateway,gatewayAfter);
 assert.deepEqual(await faultState(),{mode:'off',firstAttempts:2,firstWrites:1,firstConditions:['*','*']});
 if(grace){
  const assertPaidQueueDenied=async(label)=>{
   const priorJobs=await jobs(),priorReceipt=await receipts(),priorLive=await snapshot(),priorObserved=await observed();
   const selected=priorJobs.find(j=>j.generation===3);assert.ok(selected?.revision_id);
   for(const [index,clock] of [activation.expiresAtMs,activation.expiresAtMs+graceDays*dayMs-1].entries()){
    const response=await post('/__fixture/grace-clock-queue',{clock,invitationId:created.id,revisionId:selected.revision_id,idempotencyKey:'fixture-grace-expired-'+label+'-'+index},cookie);
    assert.deepEqual(await json(response,409),{error:'hosting-term-expired'});
    assert.deepEqual(await jobs(),priorJobs);assert.deepEqual(await snapshot(),priorLive);
    assert.deepEqual(await observed(),priorObserved);assert.deepEqual(await receipts(),priorReceipt);
   }
  };
  await assertPaidQueueDenied('before-withdrawal');
  // Explicit actual owner withdrawal in the existing fictional local fixture
  // (application clock unchanged). Guest clock can be in the later grace
  // interval and still must reject the completed authoritative tombstone.
  const withdrawKey='fixture-c07-grace-withdrawal';
  const withdrawal=await json(await post(api+'/unpublish',{idempotencyKey:withdrawKey},cookie),202);
  assert.deepEqual(withdrawal,{generation:4,kind:'tombstone'});
  await run();
  const tombstone=await snapshot(),afterWithdraw=await observed(),withdrawJobs=await jobs();
  assert.equal(tombstone.metadata.kind,'tombstone');assert.equal(tombstone.metadata.generation,'4');
  assert.equal(afterWithdraw.kind,'tombstone');assert.equal(afterWithdraw.generation,4);assert.equal(afterWithdraw.expires_at,null);
  assert.equal(withdrawJobs.at(-1).kind,'tombstone');assert.equal(withdrawJobs.at(-1).work_state,'done');assert.equal(withdrawJobs.at(-1).expires_at,null);
  assert.notEqual(tombstone.version,repub.version);assert.deepEqual(await snapshot('history/'+before.public_id+'/4/index.html').then(o=>({html:o.html,metadata:o.metadata})),{html:tombstone.html,metadata:tombstone.metadata});
  for(const clock of [activation.expiresAtMs-1,activation.expiresAtMs,activation.expiresAtMs+graceDays*dayMs-1]){
   await denial(await clockRequest(graceGuest,guestUrl,clock));
   await denial(await clockRequest(graceGuest,guestUrl,clock,{method:'HEAD'}));
   await denial(await clockRequest(graceGuest,guestUrl,clock,{etag:repub.etag}));
  }
  // Existing completed native guest withdrawal invalidates the recovery
  // carrier. No new write or actual D10 private deletion is performed.
  assert.equal(typeof readNativeRecoveryCarrier,'function');
  assert.equal(await readNativeRecoveryCarrier(activation.expiresAtMs+graceDays*dayMs),null);
  assert.deepEqual(await snapshot(),tombstone);assert.deepEqual(await observed(),afterWithdraw);
  assert.deepEqual(await jobs(),withdrawJobs);assert.deepEqual(await receipts(),settled);
  assert.deepEqual(await financial(),financialBefore);assert.deepEqual(await evidence(),gatewayAfter);
  await assertPaidQueueDenied('after-withdrawal');
  const deniedConfig=reminderConfig(activation.expiresAtMs+15*dayMs,{boundaryNotices:['grace-entered','grace-expired']});
  assert.deepEqual(await reminders('queue',deniedConfig),reminderUnconfirmed);
  assert.deepEqual(await reminders('read',deniedConfig),reminderReadUnconfirmed);
  assert.equal((await reminderRows()).length,4,'immutable intent history is not delivery');
  assert.deepEqual(await json(await post(api+'/unpublish',{idempotencyKey:withdrawKey},cookie),202),withdrawal);
  await run();
  assert.deepEqual(await snapshot(),tombstone);assert.deepEqual(await receipts(),settled);
  assert.deepEqual(await financial(),financialBefore);assert.deepEqual(await evidence(),gatewayAfter);
  assert.deepEqual(await snapshot(archive1),archived);assert.deepEqual(await snapshot(archive2),fixedArchive);
  t.diagnostic('Actual local owner withdrawal and completed generation-4 tombstone denies at paid boundary and through remaining guest grace, including old ETag/HEAD. First receipt, sold term, provider counters and prior archives unchanged. No real production payment or publication.');
 }
 assert.deepEqual(outgoing,[]);
 t.diagnostic('Local #730 native application/Naadu canonical renderer joined #781 fictional pre-capture sold pin with gen1 first live write failure and lost ACK, validated archive/native uploaded receipt, gen2 fixed bridge same paid revision/body/URL and later owner republish preserving expiry, one synthetic charge. No actual publishing/provider, production activation or formal C07/E06 acceptance.');
});
