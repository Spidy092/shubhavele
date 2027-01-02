import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { Miniflare, convertV4MiniflareOptions } from 'miniflare';
import { createApp } from '../workers/application/index.mjs';
import { currentTemplatePins } from '../workers/application/template-version.mjs';
import delivery from '../workers/delivery/index.mjs';

const origin='https://fixture.invalid';
const owner={id:'customer-a',email:'owner@example.test',membershipEmailVerified:true};
const other={id:'customer-b',email:'other@example.test',membershipEmailVerified:true};
const viewer={id:'customer-v',email:'viewer@example.test',membershipEmailVerified:true};
const impostor={...viewer,id:'customer-x',membershipEmailVerified:false};
const policies={scope:'account',recipientVerification:'verified-email',ownerCounts:false,pendingReserves:true,replacements:false,clock:'issuance',replenish:false};
const runtime=async(callback)=>{
 const mf=new Miniflare(convertV4MiniflareOptions({workers:[{name:'app-fixture',modules:true,script:'export default {fetch(){return new Response("test bindings")}}',compatibilityDate:'2026-12-01',d1Databases:['DB'],r2Buckets:['DRAFTS','PUBLISHED_HTML','PUBLIC_ASSETS']}]}));
 try{
  const env={...(await mf.getBindings('app-fixture')),APP_ORIGIN:origin,APP_ENV:'development',SHARED_PREVIEW_POLICY:JSON.stringify(policies),MAX_UPLOAD_BYTES:'2000000',MAX_IMAGE_DIMENSION:'1000',MAX_IMAGES_PER_INVITATION:'3',PUBLIC_ASSET_ORIGIN:'https://assets.fixture.invalid'};
  for(const name of ['0002_invitations.sql','0003_payments.sql','0004_publication.sql']){
   const sql=(await fs.readFile(new URL('../workers/application/migrations/'+name,import.meta.url),'utf8')).replace(/^\s*--.*$/gm,'');
   await env.DB.batch(sql.split(';').map(x=>x.trim()).filter(Boolean).map(x=>env.DB.prepare(x)));
  }
  const identities=new Map([['a',owner],['b',other],['v',viewer],['x',impostor]]);
  const app=createApp({getIdentity:async req=>identities.get(req.headers.get('cookie'))});
  const req=(path,{user='a',method='GET',body,headers={}}={})=>app.fetch(new Request(origin+path,{method,headers:{...(user?{Cookie:user}:{}),...(method==='GET'||method==='HEAD'?{}:{Origin:origin}),...(body==null?{}:{'Content-Type':'application/json'}),...headers},body:body instanceof Uint8Array||body instanceof Blob?body:body==null?undefined:JSON.stringify(body)}),env);
  await callback({env,req,app});
 } finally{await mf.dispose();}
};
const create=async(req)=>{const list=await (await req('/api/templates')).json();const r=await req('/api/invitations',{method:'POST',body:{templateId:list.templates[0].id}});assert.equal(r.status,201);return r.json();};
const update=(req,row,fields)=>req('/api/invitations/'+row.id,{method:'PUT',body:{version:row.version,draft:{...row.draft,title:'Fixture title',eventDate:'2027-01-05',...fields}}});
const submit=(req,id,key,memberEmails=[])=>req('/api/invitations/'+id+'/previews',{method:'POST',body:{idempotencyKey:key,memberEmails}});
const png=new Uint8Array(Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRhoAAAAASUVORK5CYII=','base64'));

test('D1: cross-owner draft, preview and upload isolated; stale autosave rejected; shared preview allowance is atomic and account scoped',()=>runtime(async({env,req})=>{
 const row=await create(req),second=await create(req);
 const good=await update(req,row,{});assert.equal(good.status,200);
 const stale=await update(req,row,{title:'Unwanted overwrite'});assert.equal(stale.status,409);assert.equal((await stale.json()).draft.title,'Fixture title');
 assert.equal((await req('/api/invitations/'+row.id,{user:'b'})).status,404);
 assert.equal((await req('/preview/'+row.id+'/',{user:'b'})).status,404);
 assert.equal((await req('/api/invitations/'+row.id+'/uploads',{user:'b',method:'POST',body:png,headers:{'Content-Type':'image/png'}})).status,404);
 const a=await update(req,second,{});assert.equal(a.status,200);
 const rs=await Promise.all([submit(req,row.id,'preview-001',[viewer.email]),submit(req,second.id,'preview-002',['b@example.test']),submit(req,row.id,'preview-003',['c@example.test']),submit(req,second.id,'preview-004',['d@example.test'])]);
 assert.deepEqual(rs.map(r=>r.status).sort(),[201,201,201,409]);
 const l=(await env.DB.prepare('SELECT * FROM preview_grants ORDER BY slot').all()).results;
 const first=l[0];assert.equal(l.length,3);assert.equal(first.expires_at-first.issued_at,3600000);
 const replay=await submit(req,first.invitation_id,first.request_key,JSON.parse(first.recipients));
 const data=await replay.json();assert.equal(data.id,first.id);assert.equal(data.expiresAt,first.expires_at);
 const changed=await submit(req,first.invitation_id,first.request_key,['different@example.test']);assert.equal(changed.status,409);
}));

test('owner upload rejects an ordinarily mislabeled or incomplete photo without consuming a slot',()=>runtime(async({env,req})=>{
 const row=await create(req),path='/api/invitations/'+row.id;
 const replacement=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGO41CMHAAOwAX3z2KkBAAAAAElFTkSuQmCC','base64');
 const upload=file=>req(path+'/uploads',{method:'POST',body:file,headers:{'Content-Type':file.type}});
 const oldResponse=await upload(new File([png],'original.png',{type:'image/png'}));
 assert.equal(oldResponse.status,201);
 const old=await oldResponse.json();
 assert.equal((await update(req,row,{coverImageAssetId:old.id,coverImageAlt:'Existing fixture photo'})).status,200);
 const saved=await (await req(path)).json();
 const mediaRows=async()=>(await env.DB.prepare('SELECT id,mime,storage_key FROM media WHERE invitation_id=? ORDER BY id').bind(row.id).all()).results;
 const privateKeys=async()=>(await env.DRAFTS.list({prefix:'owned/'+row.id+'/'})).objects.map(object=>object.key).sort();
 const beforeRows=await mediaRows(),beforeKeys=await privateKeys();
 assert.equal(beforeRows.length,1);
 assert.equal(beforeKeys.length,1);
 // The browser sends the file body and declared MIME, not the original name.
 for(const file of [new File([replacement],'renamed.jpg',{type:'image/jpeg'}),
                    new File([replacement.subarray(0,-8)],'incomplete.png',{type:'image/png'})]){
  const rejected=await upload(file);
  assert.equal(rejected.status,415,file.name);
  assert.deepEqual(await rejected.json(),{error:'invalid_image'});
  assert.deepEqual(await mediaRows(),beforeRows);
  assert.deepEqual(await privateKeys(),beforeKeys);
  assert.deepEqual(await (await req(path)).json(),saved);
 }
 const retry=await upload(new File([replacement],'complete.png',{type:'image/png'}));
 assert.equal(retry.status,201);
 const attached=await retry.json();
 const ownerRead=await req(attached.url);
 assert.equal(ownerRead.status,200);
 assert.equal(ownerRead.headers.get('content-type'),'image/png');
 assert.deepEqual(Buffer.from(await ownerRead.arrayBuffer()),replacement);
 assert.deepEqual(Buffer.from(await (await req(old.url)).arrayBuffer()),Buffer.from(png));
 assert.equal((await mediaRows()).length,2);
 assert.equal((await privateKeys()).length,2);
 assert.deepEqual(await (await req(path)).json(),saved,'upload alone does not select a cover');
 assert.equal((await env.PUBLIC_ASSETS.list()).objects.length,0);
 assert.equal((await env.PUBLISHED_HTML.list()).objects.length,0);
}));

test('D1 + R2: protected images ignore range and conditionals; idle crawler is generic; draft changes do not change a grant; removal denies resources',()=>runtime(async({env,req})=>{
 const row=await create(req);
 const upload=await req('/api/invitations/'+row.id+'/uploads',{method:'POST',body:png,headers:{'Content-Type':'image/png'}});assert.equal(upload.status,201);
 const img=await upload.json();
 const invalid=await req('/api/invitations/'+row.id+'/uploads',{method:'POST',body:new TextEncoder().encode('<svg/>'),headers:{'Content-Type':'image/png'}});assert.equal(invalid.status,415);
 const item=await update(req,row,{coverImageAssetId:img.id,coverImageAlt:'Synthetic flower'});assert.equal(item.status,200);
 const grant=await (await submit(req,row.id,'expiry-001',[viewer.email])).json();assert.ok(grant.url);
 const crawler=await req(grant.url,{user:null});assert.doesNotMatch(await crawler.text(),/Fixture title/);
 assert.equal((await req(grant.url,{user:'x'})).status,404);
 const allowed=await req(grant.url,{user:'v'});assert.match(await allowed.text(),/Fixture title/);
 const media=grant.url+'media/'+img.id;
 const response=await req(media,{user:'v',headers:{Range:'bytes=0-2','If-None-Match':'*'}});assert.equal(response.status,200);assert.match(response.headers.get('Cache-Control'),/no-store/);
 assert.deepEqual(new Uint8Array(await response.arrayBuffer()),png);
 const current=await item.json();assert.equal((await update(req,current,{title:'Private updated content'})).status,200);
 assert.doesNotMatch(await (await req(grant.url,{user:'v'})).text(),/Private updated content/);
 const expired=Date.now()-1000; await env.DB.prepare('UPDATE preview_grants SET issued_at=?, expires_at=? WHERE id=?').bind(expired-3600000,expired,grant.id).run();
 for(const url of [grant.url,media])for(const method of ['GET','HEAD'])assert.equal((await req(url,{user:'v',method,headers:{Range:'bytes=0-2','If-None-Match':'*'}})).status,404);
 const revokeGrant=await (await submit(req,row.id,'revoked-01',[viewer.email])).json();
 assert.equal((await req('/api/invitations/'+row.id+'/previews/'+revokeGrant.id,{method:'DELETE'})).status,200);
 assert.equal((await req(revokeGrant.url,{user:'v'})).status,404);
}));

test('D1 policy cap spans grants and a blocked issuance does not spend a credit',()=>runtime(async({env,req})=>{
 const row=await create(req);
 assert.equal((await update(req,row,{})).status,200);
 const bad=await submit(req,row.id,'member-node-0',['one@example.test','two@example.test','three@example.test','four@example.test']);
 assert.ok([400,409].includes(bad.status));
 assert.equal((await submit(req,row.id,'member-good-a',['one@example.test','two@example.test'])).status,201);
 const rejected=await submit(req,row.id,'member-bad-b',['three@example.test','four@example.test']);
 assert.equal(rejected.status,409);
 assert.equal((await rejected.json()).error,'member_limit');
 assert.equal(await env.DB.prepare('SELECT count(*) AS n FROM preview_grants').first('n'),1);
 assert.equal((await submit(req,row.id,'member-good-b',['three@example.test'])).status,201);
}));
test('Actual local R2 binding: an entitled draft publishes then republishes at the same URL; guest does not access app dependencies',()=>runtime(async({env,req,app})=>{
 const row=await create(req);
 const upload=await req('/api/invitations/'+row.id+'/uploads',{method:'POST',body:png,headers:{'Content-Type':'image/png'}});
 const img=await upload.json();assert.equal(upload.status,201);
 assert.equal((await env.PUBLIC_ASSETS.list()).objects.length,0);
 const first=await update(req,row,{title:'Original customer fixture',coverImageAssetId:img.id,coverImageAlt:'Synthetic photo'});assert.equal(first.status,200);

 await submit(req,row.id,'snapshot-001');
 const rev=await env.DB.prepare('SELECT id FROM revisions WHERE invitation_id=?').bind(row.id).first('id');
 await env.DB.prepare("INSERT INTO payment_orders (id,invitation_id,revision_id,amount_paisa,currency,provider,idempotency_key,state,created_at,expires_at) VALUES ('local-fixture-entitlement',?,?,100,'INR','cashfree_sandbox','fixture-key','paid',0,10)").bind(row.id,rev).run();
 await env.DB.prepare('INSERT INTO entitlements(invitation_id,order_id,granted_at) VALUES (?,?,?)').bind(row.id,'local-fixture-entitlement',Date.now()).run();
 const path='/api/invitations/'+row.id;
 const run=async()=>{const tasks=[]; await app.scheduled({},env,{waitUntil(p){tasks.push(p);}});await Promise.all(tasks);};
 const p=await req(path+'/publish',{method:'POST',body:{idempotencyKey:'publish-001'}});assert.equal(p.status,202,await p.clone().text());
 await run();
 const published=await (await req(path+'/publication')).json();assert.ok(published.url,JSON.stringify(published));
 const onlyR2=new Proxy({PUBLISHED_HTML:env.PUBLISHED_HTML},{get(t,k){if(k!=='PUBLISHED_HTML')throw new Error('Unexpected guest dependency '+String(k));return t[k];}});
 const guest=()=>delivery.fetch(new Request(origin+published.url),onlyR2);
 const html=await (await guest()).text();
 assert.match(html,/Original customer fixture/);
 assert.match(html,/https:\/\/assets.fixture.invalid\/customers\//);
 const copied=(await env.PUBLIC_ASSETS.list()).objects;
 assert.equal(copied.length,1);
 assert.deepEqual(new Uint8Array(await (await env.PUBLIC_ASSETS.get(copied[0].key)).arrayBuffer()),png);
 assert.equal((await update(req,await first.json(),{title:'Second customer fixture'})).status,200);
 assert.match(await (await guest()).text(),/Original customer fixture/);
 assert.equal((await req(path+'/publish',{method:'POST',body:{idempotencyKey:'publish-002'}})).status,202);
 await run();
 const fresh=await(await req(path+'/publication')).json();assert.equal(fresh.url,published.url);assert.match(await (await guest()).text(),/Second customer fixture/);
}));

test('staging checkout uses the same preflight for the catalogue and order creation',async t=>runtime(async({env,req})=>{
 const complete={CASHFREE_MODE:'sandbox',CASHFREE_CLIENT_ID:'unused-cashfree-fixture-id',
  CASHFREE_CLIENT_SECRET:'unused-cashfree-fixture-secret',PAYMENT_PRICE_PAISA:'12345',
  CASHFREE_WEBHOOK_URL:origin+'/api/webhooks/cashfree'};
 Object.assign(env,complete);
 const row=await create(req);
 assert.equal((await update(req,row,{})).status,200);
 const path='/api/invitations/'+row.id+'/orders';
 const providerRequests=[];
 const realFetch=globalThis.fetch;
 t.mock.method(globalThis,'fetch',async(input,...options)=>{
  const url=new URL(input instanceof Request?input.url:input);
  if(url.origin==='https://sandbox.cashfree.com'){
   providerRequests.push(url.pathname);
   throw new Error('No Cashfree calls are allowed in the preflight fixture');
  }
  return realFetch(input,...options);
 });

 const read=async ()=>{
  const response=await req('/api/templates',{user:null});
  assert.equal(response.status,200);
  const body=await response.text();
  assert.doesNotMatch(body,/unused-cashfree-fixture/);
  const {checkoutEnabled,sandboxPrice}=JSON.parse(body);
  return {checkoutEnabled,sandboxPrice};
 };
 assert.deepEqual(await read(),{checkoutEnabled:true,sandboxPrice:{amountPaisa:12345,currency:'INR'}});
 const cases=[
  ['price exponent',{PAYMENT_PRICE_PAISA:'1e3'},503,'PAYMENT_PRICE_NOT_CONFIGURED'],
  ['price decimal notation',{PAYMENT_PRICE_PAISA:'100.0'},503,'PAYMENT_PRICE_NOT_CONFIGURED'],
  ['price above bound',{PAYMENT_PRICE_PAISA:'100000001'},503,'PAYMENT_PRICE_NOT_CONFIGURED'],
  ['price below bound',{PAYMENT_PRICE_PAISA:'99'},503,'PAYMENT_PRICE_NOT_CONFIGURED'],
  ['price missing',{PAYMENT_PRICE_PAISA:undefined},503,'PAYMENT_PRICE_NOT_CONFIGURED'],
  ['placeholder origin uses HTTP',{APP_ORIGIN:origin.replace('https:','http:')},403,'origin_not_allowed'],
  ['return URL has a path',{APP_ORIGIN:origin+'/app'},403,'origin_not_allowed'],
  ['return origin has a trailing slash',{APP_ORIGIN:origin+'/'},403,'origin_not_allowed'],
  ['return origin has redundant default port',{APP_ORIGIN:origin+':443'},403,'origin_not_allowed'],
  ['return URL has a query',{APP_ORIGIN:origin+'?x=1'},403,'origin_not_allowed'],
  ['notify URL uses HTTP',{CASHFREE_WEBHOOK_URL:'http://notify.fixture.invalid/api/webhooks/cashfree'},503,'PAYMENTS_SANDBOX_NOT_CONFIGURED'],
  ['key is missing',{CASHFREE_CLIENT_SECRET:undefined},503,'PAYMENTS_SANDBOX_NOT_CONFIGURED'],
  ['key is whitespace',{CASHFREE_CLIENT_SECRET:'  '},503,'PAYMENTS_SANDBOX_NOT_CONFIGURED'],
  ['gateway mode is not sandbox',{CASHFREE_MODE:'production'},503,'PAYMENTS_SANDBOX_NOT_CONFIGURED'],
  ['app is production',{APP_ENV:'production'},503,'live_checkout_not_approved'],
 ];
 for(const [label,config,status,error] of cases){
  Object.assign(env,{APP_ENV:'development',APP_ORIGIN:origin},complete,config);
  assert.deepEqual(await read(),{checkoutEnabled:false,sandboxPrice:null},label);
  const response=await req(path,{method:'POST',body:{customerPhone:'9000000000'}});
  assert.equal(response.status,status,label);
  assert.deepEqual(await response.json(),{error},label);
 }
 assert.equal(await env.DB.prepare('SELECT COUNT(*) AS n FROM revisions WHERE invitation_id=?').bind(row.id).first('n'),0);
 assert.equal(await env.DB.prepare('SELECT COUNT(*) AS n FROM payment_orders WHERE invitation_id=?').bind(row.id).first('n'),0);
 Object.assign(env,complete,{APP_ENV:'development',APP_ORIGIN:origin});
 // Public configuration read and normal verification route do not contact the provider.
 const unsigned=await req('/api/webhooks/cashfree',{user:null,method:'POST',body:{}});
 assert.equal(unsigned.status,401);
 assert.deepEqual(await unsigned.json(),{error:'CASHFREE_SIGNATURE_INVALID'});
 assert.deepEqual(providerRequests,[]);
 Object.assign(env,{CASHFREE_WEBHOOK_URL:undefined,PAYMENT_PRICE_PAISA:'100000000'});
 assert.deepEqual(await read(),{checkoutEnabled:true,sandboxPrice:{amountPaisa:100000000,currency:'INR'}});
}));

test('staging storage misconfiguration stops a stale new checkout but leaves recorded order recovery available',async t=>runtime(async({env,req})=>{
 Object.assign(env,{APP_ENV:'staging',CASHFREE_MODE:'sandbox',CASHFREE_CLIENT_ID:'fixture-only-id',
  CASHFREE_CLIENT_SECRET:'fixture-only-secret',PAYMENT_PRICE_PAISA:'12345'});
 const good=await(await req('/api/templates',{user:null})).json();
 assert.equal(good.checkoutEnabled,true);
 assert.equal(good.paymentCheckEnabled,true);
 const row=await create(req);
 assert.equal((await update(req,row,{})).status,200);
 const orderRoute='/api/invitations/'+row.id+'/orders';
 const requests=[],recordedId='shv_'+'7'.repeat(32),textOrderId='shv_'+'6'.repeat(32);
 let verifyOriginal=false,verifyText=false;
 const realFetch=globalThis.fetch;
 t.mock.method(globalThis,'fetch',async(input,...options)=>{
  const url=new URL(input instanceof Request?input.url:input);
  if(url.origin==='https://sandbox.cashfree.com'){
   requests.push(url.pathname);
   if(verifyOriginal&&url.pathname==='/pg/orders/'+recordedId)return Response.json({
    order_id:recordedId,cf_order_id:6001,order_status:'PAID',order_amount:123.45,order_currency:'INR',
   });
   if(verifyOriginal&&url.pathname==='/pg/orders/'+recordedId+'/payments')return Response.json([{
    order_id:recordedId,cf_payment_id:6002,payment_status:'SUCCESS',is_captured:true,payment_amount:123.45,payment_currency:'INR',
   }]);
   if(verifyText&&url.pathname==='/pg/orders/'+textOrderId)return Response.json({
    order_id:textOrderId,cf_order_id:7001,order_status:'ACTIVE',order_amount:123.45,order_currency:'INR',
    payment_session_id:'private-text-fixture-session',
   });
   throw new Error('Synthetic probe: gateway must never be called');
  }
  return realFetch(input,...options);
 });
 const body=async()=>{
  const data=await(await req('/api/templates',{user:null})).text();
  assert.doesNotMatch(data,/PUBLISHED_HTML|PUBLIC_ASSETS|PUBLIC_ASSET_ORIGIN|DRAFTS|fixture-only-secret|fixture-only-id/);
  const payload=JSON.parse(data);
  assert.deepEqual(Object.keys(payload).sort(),['checkoutEnabled','invitationCreateIntentVersion','paymentCheckEnabled','sandboxPrice','sectionTypes','sharedPreviewsEnabled','templates']);
  return payload;
 };
 const diagnostics=[];
 t.mock.method(console,'error',(...args)=>diagnostics.push(args));
 for(const [key,value] of [['PUBLISHED_HTML',undefined],['DRAFTS',undefined],['PUBLIC_ASSETS',{}]]){
  const original=env[key];
  env[key]=value;
  const offers=await body();
  const attempted=await req(orderRoute,{method:'POST',body:{customerPhone:'9000000000'}});
  const count=async table=>(await env.DB.prepare('SELECT COUNT(*) AS n FROM '+table+' WHERE invitation_id=?').bind(row.id).first()).n;
  assert.deepEqual({
   checkoutEnabled:offers.checkoutEnabled,paymentCheckEnabled:offers.paymentCheckEnabled,quote:offers.sandboxPrice,providerRequests:requests.slice(),
   status:attempted.status,body:await attempted.json(),revisions:await count('revisions'),orders:await count('payment_orders'),
  },{checkoutEnabled:false,paymentCheckEnabled:true,quote:null,providerRequests:[],status:503,body:{error:'CHECKOUT_STORAGE_NOT_CONFIGURED'},revisions:0,orders:0},key);
  assert.deepEqual(diagnostics.pop(),['checkout_storage_not_configured',{issues:[key]}]);
  env[key]=original;
 }
 const db=env.DB;
 env.DB=undefined;
 const withoutDB=await body();
 assert.equal(withoutDB.checkoutEnabled,false);
 assert.equal(withoutDB.paymentCheckEnabled,false);
 assert.equal(withoutDB.sandboxPrice,null);
 env.DB=db;
 // Asset routing is needed for the chosen photos, not for the general text-only offer.
 const upload=await req('/api/invitations/'+row.id+'/uploads',{method:'POST',body:png,headers:{'Content-Type':'image/png'}});
 assert.equal(upload.status,201);
 const current=await(await req('/api/invitations/'+row.id)).json();
 assert.equal((await update(req,current,{coverImageAssetId:(await upload.json()).id})).status,200);
 const assetOrigin=env.PUBLIC_ASSET_ORIGIN;
 for(const unconfigured of [undefined,'https://assets.fixture.invalid/wrong-path','https://assets.test.invalid']){
  env.PUBLIC_ASSET_ORIGIN=unconfigured;
  assert.equal((await body()).checkoutEnabled,true);
  const denied=await req(orderRoute,{method:'POST',body:{customerPhone:'9000000000'}});
  assert.equal(denied.status,503);
  assert.deepEqual(await denied.json(),{error:'CHECKOUT_STORAGE_NOT_CONFIGURED'});
  assert.deepEqual(diagnostics.pop(),['checkout_storage_not_configured',{issues:['PUBLIC_ASSET_ORIGIN']}]);
 }
 env.PUBLIC_ASSET_ORIGIN=assetOrigin;
 assert.deepEqual(requests,[]);
 assert.equal(await db.prepare('SELECT COUNT(*) AS n FROM revisions').first('n'),0);
 assert.equal(await db.prepare('SELECT COUNT(*) AS n FROM payment_orders').first('n'),0);
 // A prior open synthetic record is checkable, but its session must not be handed out.
 const seed=async(invitationId,orderId,providerRef,session)=>{
  const saved=await(await req('/api/invitations/'+invitationId)).json();
  const revisionId='revision-'+orderId;
  const snapshot=JSON.stringify({...saved.draft,_versions:currentTemplatePins(saved.draft.templateId)});
  await db.prepare('INSERT INTO revisions(id,invitation_id,draft_version,snapshot,created_at) VALUES (?,?,?,?,0)').bind(revisionId,invitationId,saved.version,snapshot).run();
  await db.prepare("INSERT INTO payment_orders(id,invitation_id,revision_id,amount_paisa,currency,provider,idempotency_key,state,created_at,expires_at,provider_order_id,payment_session_id) VALUES (?,?,?,12345,'INR','cashfree_sandbox',?,'active',0,?,?,?)").bind(orderId,invitationId,revisionId,orderId,Date.now()+60_000,providerRef,session).run();
  return saved;
 };
 const withPhoto=await seed(row.id,recordedId,'6001','private-synthetic-session');
 const text=await create(req);
 await update(req,text,{});
 await seed(text.id,textOrderId,'7001','private-text-fixture-session');
 const textRoute='/api/invitations/'+text.id+'/orders';
 // Later text-only edits must not override the media in the photo order's immutable revision.
 await update(req,withPhoto,{coverImageAssetId:''});
 env.PUBLIC_ASSET_ORIGIN='https://assets.test.invalid';
 const noPhotoSession=await req(orderRoute,{method:'POST',body:{resumeOrderId:recordedId}});
 assert.equal(noPhotoSession.status,503);
 assert.deepEqual(await noPhotoSession.json(),{error:'CHECKOUT_STORAGE_NOT_CONFIGURED'});
 assert.deepEqual(diagnostics.pop(),['checkout_storage_not_configured',{issues:['PUBLIC_ASSET_ORIGIN']}]);
 const photoStatus=await(await req('/api/orders/'+recordedId)).json();
 assert.equal(photoStatus.status,'active');
 assert.equal(photoStatus.resumeBlocked,true);
 assert.equal(photoStatus.paymentSessionId,null);
 assert.deepEqual(requests,[]);
 verifyText=true;
 const textResume=await req(textRoute,{method:'POST',body:{resumeOrderId:textOrderId}});
 assert.equal(textResume.status,200,await textResume.clone().text());
 assert.equal((await textResume.json()).paymentSessionId,'private-text-fixture-session');
 assert.deepEqual(requests,['/pg/orders/'+textOrderId]);
 await db.prepare('UPDATE revisions SET snapshot=? WHERE id=?').bind('{}','revision-'+textOrderId).run();
 const diagnosticsBeforeUncertain=diagnostics.length;
 const uncertain=await req(textRoute,{method:'POST',body:{resumeOrderId:textOrderId}});
 assert.equal(uncertain.status,409);
 assert.deepEqual(await uncertain.json(),{error:'payment_revision_unavailable'});
 assert.equal(diagnostics.length,diagnosticsBeforeUncertain);
 assert.equal((await(await req('/api/orders/'+textOrderId)).json()).paymentSessionId,null);
 assert.deepEqual(requests,['/pg/orders/'+textOrderId]);
 requests.length=0;
 env.PUBLIC_ASSET_ORIGIN=assetOrigin;
 env.PUBLISHED_HTML=undefined;
 for(const path of [orderRoute,'/api/orders/'+recordedId]){
  const response=await req(path);
  assert.equal(response.status,200);
  const dto=await response.json(), summary=dto.order??dto;
  assert.equal(summary.orderId,recordedId);
  assert.equal(summary.status,'active');
  assert.equal(summary.entitled,false);
  assert.equal(summary.resumeBlocked,true);
  assert.ok(!summary.paymentSessionId);
 }
 const resume=await req(orderRoute,{method:'POST',body:{resumeOrderId:recordedId}});
 assert.equal(resume.status,503);
 assert.deepEqual(await resume.json(),{error:'CHECKOUT_STORAGE_NOT_CONFIGURED'});
 assert.deepEqual(requests,[]);
 verifyOriginal=true;
 const checked=await req('/api/orders/'+recordedId,{method:'POST',body:{}});
 assert.equal(checked.status,200,await checked.clone().text());
 const paid=await checked.json();
 assert.equal(paid.orderId,recordedId);
 assert.equal(paid.status,'paid');
 assert.equal(paid.entitled,true);
 assert.equal(paid.paymentSessionId,null);
 const alreadyPaid=await req(orderRoute,{method:'POST',body:{resumeOrderId:recordedId}});
 assert.equal(alreadyPaid.status,200);
 assert.equal((await alreadyPaid.json()).paymentSessionId,null);
 assert.deepEqual(requests,['/pg/orders/'+recordedId,'/pg/orders/'+recordedId+'/payments']);
 assert.equal(await db.prepare('SELECT COUNT(*) AS n FROM payment_orders WHERE invitation_id=?').bind(row.id).first('n'),1);
}));

test('REQ-023: final slot race, exact one-hour boundary and no credit after withdrawal', t=>runtime(async({req})=>{
 const row=await create(req);
 assert.equal((await update(req,row,{})).status,200);
 const issue=key=>submit(req,row.id,key,[viewer.email]);
 const first=await (await issue('boundary-first')).json();
 const second=await (await issue('boundary-second')).json();
 const race=await Promise.all([issue('boundary-third'),issue('boundary-fourth')]);
 assert.deepEqual(race.map(r=>r.status).sort(),[201,409]);
 assert.equal((await req('/api/invitations/'+row.id+'/previews/'+second.id,{method:'DELETE'})).status,200);
 assert.equal((await req(second.url,{user:'v'})).status,404);
 const clock=t.mock.method(Date,'now',()=>first.expiresAt-1);
 const last=await req(first.url,{user:'v'});
 assert.equal(last.status,200);
 await last.body.cancel();
 clock.mock.mockImplementation(()=>first.expiresAt);
 assert.equal((await req(first.url,{user:'v'})).status,404);
 assert.equal((await issue('boundary-fifth')).status,409);
 assert.deepEqual(await (await issue('boundary-first')).json(),first);
}));

test('website previews permit the owner and three verified guests independently on each of three links',()=>runtime(async({env,req})=>{
 env.SHARED_PREVIEW_POLICY=await fs.readFile(new URL('../deploy/site-test/shared-preview-policy.json',import.meta.url),'utf8');
 const row=await create(req);
 assert.equal((await update(req,row,{})).status,200);
 const guests=[viewer.email,'one@example.test','two@example.test'];
 assert.equal((await submit(req,row.id,'too-many-guests',[...guests,other.email])).status,400);
 const first=await (await submit(req,row.id,'three-guest-first',guests)).json();
 assert.equal(first.expiresAt-first.issuedAt,3600000);
 for(const user of ['a','v'])assert.match(await (await req(first.url,{user})).text(),/Fixture title/);
 for(const user of ['x','b'])assert.equal((await req(first.url,{user})).status,404);
 const second=await submit(req,row.id,'three-guest-second',[other.email,'three@example.test','four@example.test']);
 assert.equal(second.status,201);
 assert.match(await (await req((await second.json()).url,{user:'b'})).text(),/Fixture title/);
 assert.equal((await submit(req,row.id,'third-preview')).status,201);
 assert.equal((await submit(req,row.id,'fourth-preview')).status,409);
}));
