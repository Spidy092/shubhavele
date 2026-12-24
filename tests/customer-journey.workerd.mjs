import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {build} from 'esbuild';
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
import {readAuthEmail} from '../workers/application/auth-email.mjs';
import {preparePrivateProof,studioOutageWorker} from './studio-proof-storage-outage.fixture.mjs';

test('integrated workerd: real signup and auth, idempotent Naadu claim, frozen preview, mocked Cashfree, isolated R2 guest, same-link republish', async t=>{
 const origin='https://localhost:8788';
 const bindings={APP_ORIGIN:origin,APP_ENV:'development',AUTH_LOCAL_DEV:'true',AUTH_EMAIL_MODE:'capture',
  BETTER_AUTH_SECRET:'local-journey-synthetic-secret-more-than-thirty-two',AUTH_EMAIL_OUTBOX_KEY:'local-journey-outbox-secret-more-than-thirty-two',
  CASHFREE_CLIENT_ID:'fixture-provider',CASHFREE_CLIENT_SECRET:'fixture-provider-secret',CASHFREE_MODE:'sandbox',PAYMENT_PRICE_PAISA:'12345',
  MAX_UPLOAD_BYTES:'1048576',MAX_IMAGE_DIMENSION:'2048',MAX_IMAGES_PER_INVITATION:'8',PUBLIC_ASSET_ORIGIN:'https://assets.example.test',
  SHARED_PREVIEW_POLICY:JSON.stringify({scope:'preview',recipientVerification:'verified-email',ownerCounts:false,pendingReserves:true,replacements:false,clock:'issuance',replenish:false})};
 const code=`
import app from './workers/application/index.mjs';
const orders=new Map(); const paid=new Map();
let loseCreate=false, publicationOutage=false, creates=0, lookups=0, currentTestPrice=null;
globalThis.fetch=async (url,options)=>{
 const u=new URL(url); if(u.origin!=='https://sandbox.cashfree.com')throw new Error('Fixture refuses all other outbound calls');
 if(options.method==='POST'&&u.pathname==='/pg/orders') {
  const x=JSON.parse(options.body);
  if(orders.has(x.order_id))return Response.json({}, {status:409});
  const o={order_id:x.order_id,order_amount:x.order_amount,order_currency:x.order_currency,cf_order_id:888+creates,payment_session_id:'local'};
  orders.set(x.order_id,o);creates++;
  if(loseCreate){loseCreate=false;throw new Error('fixture lost gateway response after creating order');}
  return Response.json({...o,order_status:'ACTIVE'});
 }
 const id=u.pathname.split('/')[3], o=orders.get(id);
 if(!o)return new Response(null,{status:404});
 lookups++;
 if(u.pathname.endsWith('/payments'))return Response.json((paid.get(id)??[]).map(offset=>({
  order_id:id,cf_payment_id:o.cf_order_id+offset,payment_amount:o.order_amount,payment_currency:o.order_currency,payment_status:'SUCCESS',is_captured:true,
 })));
 return Response.json({...o,order_status:paid.has(id)?'PAID':'ACTIVE'});
};
export default {fetch(req,env,ctx){
 const u=new URL(req.url);
 if(u.pathname==='/__fixture/lose-create'){loseCreate=true;return Response.json({ok:true});}
 if(u.pathname==='/__fixture/new-quote'){currentTestPrice='19900';return Response.json({ok:true});}
 if(currentTestPrice) env={...env,PAYMENT_PRICE_PAISA:currentTestPrice};
 if(u.pathname==='/__fixture/checkout-count')return Response.json({creates,lookups});
 if(u.pathname==='/__fixture/outage'){publicationOutage=u.searchParams.get('on')==='1';return Response.json({ok:true});}
 if(publicationOutage) env={...env,PUBLISHED_HTML:{head(){throw new Error('test storage outage');},get(){throw new Error('test storage outage');}}};
 if(u.pathname==='/__fixture/publish') {const pending=[];return (async()=>{await app.scheduled({},env,{waitUntil(p){pending.push(p)}});await Promise.all(pending);return Response.json({ok:true});})();}
 if(u.pathname==='/__fixture/capture') {
  paid.set(u.searchParams.get('id'),u.searchParams.get('twice')==='1'?[12,10012,12]:[12]);
  return Response.json({ok:true});
 }
 return app.fetch(req,env,ctx);
}};
`;
 const compiled=await build({stdin:{contents:code,resolveDir:process.cwd()},bundle:true,write:false,platform:'browser',format:'esm',conditions:['workerd','worker','module'],external:['node:*','cloudflare:*']});
 const outgoing=[], outboundService='journey-no-egress';
 const mf=new Miniflare(convertV4MiniflareOptions({cf:false,workers:[
  {name:'journey-app',compatibilityDate:'2026-12-01',compatibilityFlags:['nodejs_compat'],modules:[{type:'ESModule',path:'app.mjs',contents:compiled.outputFiles[0].text}],bindings,outboundService,d1Databases:{DB:'journey-db'},r2Buckets:{DRAFTS:'journey-drafts',PUBLISHED_HTML:'journey-live',PUBLIC_ASSETS:'journey-assets'}},
  {name:'journey-delivery',compatibilityDate:'2026-12-01',modules:[{type:'ESModule',path:'guest.mjs',contents:await fs.readFile('workers/delivery/index.mjs','utf8')}],r2Buckets:{PUBLISHED_HTML:'journey-live'},outboundService},
  await studioOutageWorker(outboundService),
  {name:outboundService,compatibilityDate:'2026-12-01',modules:true,
   script:'export default {fetch(request,env){return env.DENY.fetch(request)}}',
   serviceBindings:{DENY(request){outgoing.push(new URL(request.url).hostname);return new Response(null,{status:502})}}}
 ]}));
 try{
  const db=await mf.getD1Database('DB','journey-app');
  for(const path of (await fs.readdir('workers/application/migrations')).sort()){
   const sql=(await fs.readFile('workers/application/migrations/'+path,'utf8')).replace(/^\s*--.*$/gm,'');
   await db.batch(sql.split(';').map(x=>x.trim()).filter(Boolean).map(x=>db.prepare(x)));
  }
  const worker=await mf.getWorker('journey-app'), guest=await mf.getWorker('journey-delivery');
  let cookie='';
  const request=(path,data,method=data===undefined?'GET':'POST')=>worker.fetch(origin+path,{method,headers:{...(cookie?{Cookie:cookie}:{}),...(data===undefined?{}:{Origin:origin,'Content-Type':'application/json'})},body:data===undefined?undefined:JSON.stringify(data),redirect:'manual'});
  const email='integrated-fixture@example.test',password='Fictional long passphrase 418';
  assert.equal((await request('/api/auth/sign-up/email',{name:'Journey fixture',email,password})).status,200);
  const outbox=await db.prepare("SELECT * FROM auth_email_outbox WHERE purpose='verify'").first();
  const verified=await readAuthEmail(bindings,outbox);
  const verify=await worker.fetch(verified.url,{redirect:'manual'});assert.ok([200,302,303].includes(verify.status),await verify.clone().text());
  const logged=await request('/api/auth/sign-in/email',{email,password});assert.equal(logged.status,200,await logged.clone().text());cookie=logged.headers.getSetCookie().map(c=>c.split(';')[0]).join('; ');
  const identity=(await (await request('/api/auth/get-session')).json()).user;
  assert.equal(identity.emailVerified,true);
  const claimInput={templateId:'naadu',localDraftId:'9ccc4a33-1285-46d7-b5d6-cc1ccc501234',expectedOwnerId:identity.id,
   draft:{templateId:'naadu',title:'Naadu private draft fixture',celebrants:'ಮೀರಾ ಮತ್ತು ಕಿರಣ್',
    sections:[{id:'secret-rehearsal',type:'text',enabled:false,title:'Private rehearsal fixture',text:'Not for guests'},
      {id:'note-retained',type:'text',title:'Retained directions fixture',text:'The east entrance'}],
   ceremonies:[{id:'greeting',enabled:true,title:'Fictional Mehendi',date:'2028-02-14',time:'17:30',timeZone:'Asia/Kolkata',venue:'Fictional hall'},{id:'private-gathering',enabled:false,title:'Private ceremony fixture'}]}};
  const created=await request('/api/invitations/claim-local',claimInput);assert.equal(created.status,201,await created.clone().text());
  let draft=await created.json();const route='/api/invitations/'+draft.id;
  const retryClaim=await request('/api/invitations/claim-local',claimInput);assert.equal(retryClaim.status,200);
  assert.equal((await retryClaim.json()).id,draft.id);
  assert.equal((await (await request('/api/invitations')).json()).invitations.length,1);
  const privatePreview=await request('/preview/'+draft.id+'/');assert.equal(privatePreview.status,200);
  const html=await privatePreview.text();assert.match(html,/Naadu private draft fixture/);assert.doesNotMatch(html,/Private rehearsal fixture/);
  const originalPreview='/preview/'+draft.id+'/';
  const compareUrl=version=>originalPreview+'?compare=classic-ivory&v='+version;
  const comparedVersion=draft.version;
  const snapshotState=async()=>Promise.all(['invitations','revisions','payment_orders','entitlements','preview_grants','publication_jobs'].map(table=>
   db.prepare('SELECT * FROM '+table+' ORDER BY rowid').all().then(r=>r.results)));
  const beforeComparison=await snapshotState();
  assert.match(html,/Compare with Classic Ivory/);
  const compared=await request(compareUrl(comparedVersion));
  assert.equal(compared.status,200);assert.match(compared.headers.get('cache-control'),/private, no-store/);
  const compareHtml=await compared.text();
  assert.match(compareHtml,/data-template="classic-ivory"/);
  assert.match(compareHtml,/Naadu private draft fixture/);assert.match(compareHtml,/Retained directions fixture/);
  assert.match(compareHtml,/East entrance|east entrance/);
  assert.match(compareHtml,/Naadu ceremony programme \(2 entries\)/);
  assert.match(compareHtml,/text \(hidden\)/);
  assert.doesNotMatch(compareHtml,/Private rehearsal fixture|Private ceremony fixture|Fictional Mehendi/);
  assert.match(compareHtml,/Back to original preview/);
  assert.equal(await (await request(originalPreview)).text(),html);
  assert.equal((await worker.fetch(origin+compareUrl(comparedVersion))).status,401);
  const ownerCookie=cookie;
  cookie='';
  const viewerEmail='different-verified-owner@example.test';
  assert.equal((await request('/api/auth/sign-up/email',{email:viewerEmail,password,name:'Different owner fixture'})).status,200);
  const viewerMail=await db.prepare("SELECT * FROM auth_email_outbox WHERE purpose='verify' ORDER BY created_at DESC LIMIT 1").first();
  const viewerLink=await readAuthEmail(bindings,viewerMail);
  assert.equal(viewerLink.email,viewerEmail);
  assert.ok([302,303].includes((await worker.fetch(viewerLink.url,{redirect:'manual'})).status));
  const viewerLogin=await request('/api/auth/sign-in/email',{email:viewerEmail,password});
  assert.equal(viewerLogin.status,200);
  cookie=viewerLogin.headers.getSetCookie().map(c=>c.split(';')[0]).join('; ');
  assert.equal((await request(compareUrl(comparedVersion))).status,404);
  cookie=ownerCookie;
  assert.equal((await request(route,{version:draft.version,draft:{...draft.draft,templateId:'classic-ivory'}},'PUT')).status,400);
  assert.equal((await request(originalPreview+'?compare=woodland-birthday&v='+comparedVersion)).status,404);
  assert.equal((await request(compareUrl(comparedVersion)+'&v='+comparedVersion)).status,404);
  assert.deepEqual(await snapshotState(),beforeComparison);
  const save=async title=>{const r=await request(route,{version:draft.version,draft:{...draft.draft,title,eventDate:'2027-01-30',venue:'Synthetic Hall'}},'PUT');assert.equal(r.status,200);draft=await r.json();};
  await save('Invitation fixture before payment');
  const staleComparison=await request(compareUrl(comparedVersion));assert.equal(staleComparison.status,409);
  assert.match(await staleComparison.text(),/Your saved draft changed/);
  const shared=await request(route+'/previews',{idempotencyKey:'journey-preview-fixture',memberEmails:[]});assert.equal(shared.status,201,await shared.clone().text());
  const sharedUrl=(await shared.json()).url;
  assert.match(await (await request(sharedUrl)).text(),/Invitation fixture before payment/);
  await request('/__fixture/lose-create');
  const lost=await request(route+'/orders',{customerPhone:'9000000000',price:1,paid:true});assert.equal(lost.status,503);
  assert.equal((await request(route+'/publish',{idempotencyKey:'unpaid-should-not-publish'})).status,403);
  const initial=(await (await request(route+'/orders')).json()).order;
  // A catalogue change applies to new purchases, not the existing order, even after reload.
  await request('/__fixture/new-quote');
  assert.deepEqual((await (await request('/api/templates')).json()).sandboxPrice,{currency:'INR',amountPaisa:19900});
  const frozenOrder=(await (await request(route+'/orders')).json()).order;
  assert.equal(frozenOrder.amountPaisa,12345);assert.equal(frozenOrder.currency,'INR');
  assert.equal(frozenOrder.orderId,initial.orderId);
  assert.equal(initial.amountPaisa,12345);assert.equal(initial.status,'creating');assert.equal('paymentSessionId' in initial,false);
  assert.equal((await (await request(route+'/publication')).json()).url,null);
  // Checkout and publication must use the same immutable snapshot; viewing it spends no shared credit.
  const checkoutPreview='/preview/'+draft.id+'/checkout/'+initial.orderId+'/';
  const extract=(source,tag)=>source.match(new RegExp('<'+tag+'\\b[\\s\\S]*?</'+tag+'>'))?.[0];
  assert.equal((await worker.fetch(origin+checkoutPreview)).status,401);
  const wrongOrder=initial.orderId.slice(0,-1)+(initial.orderId.endsWith('0')?'1':'0');
  assert.equal((await request('/preview/'+draft.id+'/checkout/'+wrongOrder+'/')).status,404);
  const other=await request('/api/invitations',{templateId:'naadu'});
  assert.equal(other.status,201);
  const otherInvite=await other.json();
  assert.equal((await request('/preview/'+otherInvite.id+'/checkout/'+initial.orderId+'/')).status,404);
  const preview=await request(checkoutPreview);assert.equal(preview.status,200);
  assert.match(preview.headers.get('cache-control'),/no-store/);
  const checkoutHtml=await preview.text();
  for(const tag of ['main','style'])assert.ok(extract(checkoutHtml,tag));
  assert.match(checkoutHtml,/Invitation fixture before payment/);
  const checkoutRevision=await db.prepare('SELECT snapshot FROM revisions WHERE id=? AND invitation_id=?').bind(initial.revisionId,draft.id).first();
  assert.deepEqual(JSON.parse(checkoutRevision.snapshot)._versions,{schema:1,template:1,renderer:1});
  assert.doesNotMatch(checkoutHtml,/Private rehearsal fixture|Private ceremony fixture/);
  const head=await request(checkoutPreview,undefined,'HEAD');
  assert.equal(head.status,200);assert.equal(await head.text(),'');
  // Read-only preview cannot make a customer paid or alter the pending order.
  assert.equal((await db.prepare('SELECT COUNT(*) AS n FROM entitlements WHERE invitation_id=?').bind(draft.id).first()).n,0);
  assert.equal((await (await request(route+'/orders')).json()).order.status,'creating');
  assert.equal((await (await request('/__fixture/checkout-count')).json()).creates,1);
  await db.prepare('UPDATE payment_orders SET expires_at=? WHERE id=?').bind(Date.now()-60_000,initial.orderId).run();
  await save('Second draft stays private until republished');
  assert.match(await (await request('/preview/'+draft.id+'/')).text(),/Second draft stays private until republished/);
  assert.equal(await (await request(checkoutPreview)).text(),checkoutHtml);
  await request('/__fixture/capture?id='+initial.orderId);
  await request('/__fixture/outage?on=1');
  // Outage bindings are missing put: stale Resume cannot open a payment session.
  const attempt=await request(route+'/orders',{resumeOrderId:initial.orderId});assert.equal(attempt.status,503);
  assert.deepEqual(await attempt.json(),{error:'CHECKOUT_STORAGE_NOT_CONFIGURED'});
  assert.equal((await db.prepare('SELECT COUNT(*) AS n FROM entitlements WHERE invitation_id=?').bind(draft.id).first()).n,0);
  // The owner may independently verify the same existing capture, even while publication is unavailable.
  const held=await(await request('/api/orders/'+initial.orderId)).json();
  assert.equal(held.orderId,initial.orderId);assert.equal(held.resumeBlocked,true);assert.equal(held.paymentSessionId,null);
  const reconciliation=await request('/api/orders/'+initial.orderId,{});
  assert.equal(reconciliation.status,200,await reconciliation.clone().text());
  const paid=await reconciliation.json();assert.equal(paid.amountPaisa,12345);assert.equal(paid.currency,'INR');assert.equal(paid.orderId,initial.orderId);assert.equal(paid.revisionId,initial.revisionId);assert.equal(paid.entitled,true);assert.equal(paid.paymentSessionId,null);
  assert.equal((await request(route+'/publication')).status,503);
  const known=(await (await request(route+'/orders')).json()).order;assert.equal(known.entitled,true);assert.equal('paymentSessionId' in known,false);
  assert.equal((await (await request('/__fixture/checkout-count')).json()).creates,1);
  assert.equal((await db.prepare('SELECT count(*) AS n FROM payment_orders WHERE invitation_id=?').bind(draft.id).first()).n,1);
  await request('/__fixture/publish');
  await request('/__fixture/outage?on=0');
  const failed=await (await request(route+'/publication')).json();assert.equal(failed.url,null);assert.equal(failed.pending.work_state,'retry');
  await db.prepare('UPDATE publication_jobs SET next_attempt_at=0 WHERE invitation_id=?').bind(draft.id).run();
  const retried=await request(route+'/publication',{generation:failed.pending.generation});assert.equal(retried.status,200);assert.ok((await retried.json()).url);
  const published=await(await request(route+'/publication')).json();assert.ok(published.url,JSON.stringify(published));
  const checkoutGuest=await (await guest.fetch(origin+published.url)).text();
  assert.match(checkoutGuest,/Invitation fixture before payment/);
  for(const tag of ['main','style'])assert.equal(extract(checkoutGuest,tag),extract(checkoutHtml,tag));
  const paidBeforeComparison=await snapshotState();
  const paidCompare=await request(compareUrl(draft.version));assert.equal(paidCompare.status,200);await paidCompare.body.cancel();
  assert.equal(await (await request(checkoutPreview+'?compare=classic-ivory&v='+draft.version)).text(),checkoutHtml);
  assert.equal(await (await guest.fetch(origin+published.url)).text(),checkoutGuest);
  assert.deepEqual(await snapshotState(),paidBeforeComparison);
  assert.equal((await db.prepare('SELECT COUNT(*) AS n FROM preview_grants WHERE invitation_id=?').bind(draft.id).first()).n,1);
  const upload=await worker.fetch(origin+route+'/uploads',{method:'POST',headers:{Cookie:cookie,Origin:origin,'Content-Type':'image/png'},body:Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+j1ZkAAAAASUVORK5CYII=','base64')});
  assert.equal(upload.status,201);
  const assetId=(await upload.json()).id;
  const prior=draft;
  const edited=await request(route,{version:prior.version,draft:{...prior.draft,
    coverImageAssetId:assetId,coverImageAlt:'Post-publication fixture photo',
    sections:[...prior.draft.sections,{type:'text',id:'hidden-copy',enabled:false,title:'Private copied directions',text:'Keep this hidden'}]
  }},'PUT');
  assert.equal(edited.status,200);
  draft=await edited.json();
  assert.equal((await request(route,{version:prior.version,draft:prior.draft},'PUT')).status,409);
  assert.equal((await (await request(route)).json()).draft.coverImageAssetId,assetId);
  assert.equal(await (await guest.fetch(origin+published.url)).text(),checkoutGuest);
  const frozen=await (await request(sharedUrl)).text();
  assert.match(frozen,/Invitation fixture before payment/);
  assert.doesNotMatch(frozen,/Post-publication fixture photo/);
  assert.equal((await request(route+'/publish',{idempotencyKey:'journey-owner-republish'})).status,202);
  await request('/__fixture/publish');
  assert.equal((await(await request(route+'/publication')).json()).url,published.url);
  const start=performance.now();const guestBody=await (await guest.fetch(origin+published.url)).text();
  assert.match(guestBody,/Second draft stays private until republished/);
  assert.notEqual(extract(guestBody,'main'),extract(checkoutHtml,'main'));
  assert.equal(await (await request(checkoutPreview)).text(),checkoutHtml);
  assert.match(guestBody,/Fictional Mehendi/);
  assert.match(guestBody,/Post-publication fixture photo/);
  assert.doesNotMatch(guestBody,/Private copied directions/);
  assert.doesNotMatch(guestBody,/Private rehearsal fixture|Private ceremony fixture/);
  t.diagnostic('Local workerd guest response including complete body: '+(performance.now()-start).toFixed(1)+' ms wall; not deployed CPU.');
  const largest=Array.from({length:32},(_,i)=>({id:'section-'+i,type:'text',title:'H'.repeat(160),text:'&'.repeat(1500),enabled:true}));
  const largeSave=await request(route,{version:draft.version,draft:{...draft.draft,title:'Large fixture',coverImageAssetId:'',coverImageAlt:'',sections:largest}},'PUT');
  assert.equal(largeSave.status,200,await largeSave.clone().text());
  assert.equal((await request(route+'/publish',{idempotencyKey:'journey-large-not-another-order'})).status,202);
  const startPublish=performance.now();
  await request('/__fixture/publish');
  const startGuest=performance.now();
  const maxHtml=await(await guest.fetch(origin+published.url)).text();
  assert.match(maxHtml,/Large fixture/);
  // A separate old-style mutable draft has no pin; its first freeze is still Woodland v1.
  const woodlandCreated=await request('/api/invitations',{templateId:'woodland-birthday'});assert.equal(woodlandCreated.status,201);
  const woodland=await woodlandCreated.json();
  assert.equal(Object.hasOwn(woodland.draft,'_versions'),false);
  const woodlandSave=await request('/api/invitations/'+woodland.id,{version:woodland.version,draft:{...woodland.draft,title:'Synthetic birthday version fixture'}},'PUT');
  assert.equal(woodlandSave.status,200);
  assert.equal((await request('/preview/'+woodland.id+'/woodland-storybook/')).status,404,'Woodland study stays independently off without its opt-in');
  const woodlandGrant=await request('/api/invitations/'+woodland.id+'/previews',{idempotencyKey:'woodland-version-preview',memberEmails:[]});assert.equal(woodlandGrant.status,201,await woodlandGrant.clone().text());
  const woodlandRevision=await db.prepare('SELECT snapshot FROM revisions WHERE invitation_id=?').bind(woodland.id).first();
  const woodlandSnapshot=JSON.parse(woodlandRevision.snapshot);
  assert.equal(woodlandSnapshot.templateId,'woodland-birthday');
  assert.deepEqual(woodlandSnapshot._versions,{schema:1,template:1,renderer:1});
  const woodlandHTML=await (await request((await woodlandGrant.json()).url)).text();
  assert.match(woodlandHTML,/data-template="woodland-birthday" data-layout="storybook"/);
  assert.match(woodlandHTML,/Synthetic birthday version fixture/);
  assert.equal((maxHtml.match(/<section/g)||[]).length>=32,true);
  t.diagnostic('32-section escape-heavy fixture: '+new TextEncoder().encode(maxHtml).length+
    ' bytes; local publish plus guest '+(performance.now()-startPublish).toFixed(1)+' ms wall; guest including body '+(performance.now()-startGuest).toFixed(1)+' ms wall. No deployed CPU or memory measurement.');

  // A Cashfree return may point to a known order for an older invitation.
  // Seed only the sidebar summaries; they have no payment, media or publication records.
  const returnedInvite='/api/invitations/'+otherInvite.id;
  const returnedSave=await request(returnedInvite,{version:otherInvite.version,draft:{...otherInvite.draft,title:'Older owner order fixture'}},'PUT');
  assert.equal(returnedSave.status,200,await returnedSave.clone().text());
  const studioProof=await preparePrivateProof(mf);
  const beforeStudioFault=await guest.fetch(origin+published.url);
  assert.equal(beforeStudioFault.status,200);
  const publishedEtag=beforeStudioFault.headers.get('etag');
  assert.ok(publishedEtag);
  assert.equal(await beforeStudioFault.text(),maxHtml);
  await studioProof.proveUnavailable();
  const providerCheckout=await request(returnedInvite+'/orders',{customerPhone:'9000000000'});
  assert.equal(providerCheckout.status,200,await providerCheckout.clone().text());
  const original=await providerCheckout.json();
  assert.equal(original.status,'active');
  const beforeCount=(await(await request('/__fixture/checkout-count')).json()).creates;
  const newer=Date.now()+60_000;
  await db.prepare("WITH RECURSIVE n(i) AS (VALUES(1) UNION ALL SELECT i+1 FROM n WHERE i<100) INSERT INTO invitations (id,owner_id,public_id,template_id,draft,created_at,updated_at) SELECT 'recent-preview-fixture-'||i,?,'recent-public-fixture-'||i,'naadu','{}',?,?+i FROM n").bind(identity.id,newer,newer).run();
  const sidebar=(await(await request('/api/invitations')).json()).invitations;
  assert.equal(sidebar.length,100);
  assert.ok(sidebar.every(item=>item.id!==otherInvite.id));
  const returnedOrder='/api/orders/'+original.orderId;
  const stored=await request(returnedOrder);
  assert.equal(stored.status,200);
  assert.equal((await stored.json()).invitationId,otherInvite.id);
  assert.equal((await worker.fetch(origin+returnedOrder)).status,401);
  await request('/__fixture/capture?id='+original.orderId+'&twice=1'); // two captures and one replay, no webhook
  const beforeCheck=await (await request(returnedOrder)).json();
  assert.equal(beforeCheck.status,'active');assert.equal(beforeCheck.entitled,false);
  assert.equal((await(await request(returnedInvite+'/publication')).json()).url,null);
  const checked=await request(returnedOrder,{});
  assert.equal(checked.status,200,await checked.clone().text());
  const recovered=await checked.json();
  assert.equal(recovered.orderId,original.orderId);
  assert.equal(recovered.revisionId,original.revisionId);
  assert.equal(recovered.entitled,true);
  assert.equal(recovered.paymentSessionId,null);
  const providerId=Number(await db.prepare('SELECT provider_order_id FROM payment_orders WHERE id=?').bind(original.orderId).first('provider_order_id'));
  const captured=await db.prepare('SELECT provider_payment_id FROM payment_captures WHERE order_id=? ORDER BY rowid').bind(original.orderId).all();
  assert.deepEqual(captured.results.map(row=>row.provider_payment_id),[String(providerId+12),String(providerId+10012)]);
  assert.equal((await db.prepare('SELECT COUNT(*) AS n FROM entitlements WHERE invitation_id=?').bind(otherInvite.id).first()).n,1);
  assert.equal((await db.prepare('SELECT COUNT(*) AS n FROM payment_orders WHERE invitation_id=?').bind(otherInvite.id).first()).n,1);
  assert.equal((await db.prepare('SELECT COUNT(*) AS n FROM publication_jobs WHERE invitation_id=?').bind(otherInvite.id).first()).n,1);
  assert.equal((await(await request('/__fixture/checkout-count')).json()).creates,beforeCount);
  assert.equal((await request(returnedOrder,{})).status,429);
  assert.equal((await(await request(returnedOrder)).json()).status,'paid');

  // A lost publication worker must not trigger a new payment. Simulate just its
  // persisted lease, with the existing purchase and optional expiry kept unchanged.
  const paymentSnapshot=async()=>Promise.all([
   db.prepare('SELECT id,state,amount_paisa,currency,revision_id,expires_at,paid_at,last_checked_at FROM payment_orders WHERE id=?').bind(original.orderId).first(),
   db.prepare('SELECT order_id,granted_at FROM entitlements WHERE invitation_id=?').bind(otherInvite.id).first(),
  ]);
  const publicationJob=async()=>db.prepare('SELECT * FROM publication_jobs WHERE invitation_id=?').bind(otherInvite.id).first();
  const scheduled=async()=>assert.equal((await request('/__fixture/publish')).status,200);
  const paymentBefore=await paymentSnapshot(), queued=await publicationJob();
  const providerBefore=await(await request('/__fixture/checkout-count')).json();
  assert.equal(queued.work_state,'queued');
  assert.equal(queued.generation,1);
  assert.equal(queued.revision_id,original.revisionId);
  assert.equal(queued.request_key,'purchase:'+original.orderId);
  const expectedGuest='/i/'+(await db.prepare('SELECT public_id FROM invitations WHERE id=?').bind(otherInvite.id).first('public_id'))+'/';

  await db.prepare("UPDATE publication_jobs SET work_state='running',attempts=1,lease_id=?,lease_until=? WHERE invitation_id=? AND generation=?")
   .bind('lost-local-publication-worker',Date.now()+120_000,otherInvite.id,queued.generation).run();
  const heldJob=await publicationJob();
  assert.equal((await request(returnedInvite+'/publication',{generation:queued.generation})).status,200);
  await scheduled();
  assert.deepEqual(await publicationJob(),heldJob,'a healthy lease is not stolen by owner retry or the scheduler');
  assert.deepEqual(await paymentSnapshot(),paymentBefore);
  assert.equal((await guest.fetch(origin+expectedGuest)).status,404);

  // Only elapse the lost lease; do not enqueue a generation, alter a term or recheck money.
  await db.prepare('UPDATE publication_jobs SET lease_until=0 WHERE invitation_id=? AND generation=?')
   .bind(otherInvite.id,queued.generation).run();
  await scheduled();
  const completed=await publicationJob();
  assert.equal(completed.work_state,'done');
  assert.equal(completed.attempts,2);
  assert.equal(completed.lease_id,null);
  assert.equal(completed.generation,queued.generation);
  assert.equal(completed.revision_id,queued.revision_id);
  assert.equal(completed.request_key,queued.request_key);
  assert.equal(completed.expires_at,queued.expires_at);
  assert.equal((await db.prepare('SELECT COUNT(*) AS n FROM publication_jobs WHERE invitation_id=?').bind(otherInvite.id).first()).n,1);
  assert.deepEqual(await paymentSnapshot(),paymentBefore);
  assert.deepEqual(await(await request('/__fixture/checkout-count')).json(),providerBefore);

  // Guest reads continue while the unrelated Studio proof store remains unavailable.
  const secondPublication=await (await request(returnedInvite+'/publication')).json();
  assert.equal(secondPublication.url,expectedGuest);
  assert.equal(secondPublication.liveGeneration,queued.generation);
  assert.ok(secondPublication.url);
  assert.notEqual(secondPublication.url,published.url);
  const [stillPublished,newGuest]=await Promise.all([
   guest.fetch(origin+published.url),guest.fetch(origin+secondPublication.url)
  ]);
  assert.equal(stillPublished.status,200);
  assert.equal(stillPublished.headers.get('etag'),publishedEtag);
  assert.equal(await stillPublished.text(),maxHtml);
  assert.equal(newGuest.status,200);
  const newGuestHtml=await newGuest.text();
  assert.match(newGuestHtml,/Older owner order fixture/);
  assert.doesNotMatch(newGuestHtml,/Synthetic private gallery|private-proof\.png/);
  await studioProof.proveRestored();

  // Simulate loss of required original bytes after the owner's checkout was frozen and paid.
  const correction=await(await request('/api/invitations',{templateId:'classic-ivory'})).json();
  const correctionPath='/api/invitations/'+correction.id;
  const savedPublic=(await db.prepare('SELECT public_id FROM invitations WHERE id=?').bind(correction.id).first()).public_id;
  const stableGuest='/i/'+savedPublic+'/';
  const photo=await worker.fetch(origin+correctionPath+'/uploads',{method:'POST',headers:{Cookie:cookie,Origin:origin,'Content-Type':'image/png'},body:Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+j1ZkAAAAASUVORK5CYII=','base64')});
  assert.equal(photo.status,201,await photo.clone().text());
  const asset=await photo.json();
  const bought=await(await request(correctionPath,{version:correction.version,draft:{...correction.draft,title:'Purchased version with photo',coverImageAssetId:asset.id}},'PUT')).json();
  const submitted=await request(correctionPath+'/orders',{customerPhone:'9000000000'});
  assert.equal(submitted.status,200,await submitted.clone().text());
  const paidOrder=await submitted.json();
  const frozenPath='/preview/'+correction.id+'/checkout/'+paidOrder.orderId+'/';
  const originalPrivate=await(await request(frozenPath)).text();
  assert.match(originalPrivate,/Purchased version with photo/);
  assert.ok(originalPrivate.includes(asset.url));
  const providerCreates=(await(await request('/__fixture/checkout-count')).json()).creates;
  await request('/__fixture/capture?id='+paidOrder.orderId);
  assert.equal((await(await request('/api/orders/'+paidOrder.orderId,{})).json()).entitled,true);
  assert.equal((await guest.fetch(origin+stableGuest)).status,404);
  const ordinaryPublish=key=>request(correctionPath+'/publish',{idempotencyKey:key});
  assert.equal((await ordinaryPublish('avoid-bypass-queued')).status,409);
  await db.prepare("UPDATE publication_jobs SET work_state='running',lease_id='fixture-held',lease_until=? WHERE invitation_id=?").bind(Date.now()+30_000,correction.id).run();
  assert.equal((await ordinaryPublish('avoid-bypass-leased')).status,409);
  await db.prepare("UPDATE publication_jobs SET work_state='queued',lease_id=NULL,lease_until=NULL WHERE invitation_id=?").bind(correction.id).run();
  await request('/__fixture/outage?on=1');
  await request('/__fixture/publish');
  await request('/__fixture/outage?on=0');
  const status=async()=>await(await request(correctionPath+'/publication')).json();
  const transitional=await status();
  assert.equal(transitional.entitled,true);
  assert.equal(transitional.pending.last_error,'publication-infrastructure-error');
  assert.equal((await ordinaryPublish('avoid-bypass-transient')).status,409);
  assert.equal((await db.prepare('SELECT COUNT(*) AS n FROM publication_jobs WHERE invitation_id=?').bind(correction.id).first()).n,1);
  const proposed=async({generation=1,version=bought.version,key='explicit-corrected-snapshot'}={})=>request(correctionPath+'/publish',{
    idempotencyKey:key,replacesFailedGeneration:generation,draftVersion:version});
  const corrected=await(await request(correctionPath,{version:bought.version,draft:{...bought.draft,title:'Explicitly corrected version',coverImageAssetId:''}},'PUT')).json();
  assert.equal((await proposed({version:corrected.version})).status,409,'infrastructure outage is exact-retry only');
  const missingPhoto=(await db.prepare('SELECT storage_key FROM media WHERE id=?').bind(asset.id).first()).storage_key;
  const draftBucket=await mf.getR2Bucket('DRAFTS','journey-app');
  await draftBucket.delete(missingPhoto);
  await db.prepare('UPDATE publication_jobs SET next_attempt_at=0 WHERE invitation_id=? AND generation=1').bind(correction.id).run();
  const missingMediaStatus=await(await request(correctionPath+'/publication',{generation:1})).json();
  assert.equal(missingMediaStatus.entitled,true);
  assert.equal(missingMediaStatus.url,null);
  assert.equal(missingMediaStatus.pending.last_error,'publication-media-unavailable');
  assert.equal(missingMediaStatus.pending.replaceable,true);
  assert.equal(missingMediaStatus.checkoutOrderId,paidOrder.orderId);
  assert.equal((await proposed({generation:2,version:corrected.version})).status,409);
  assert.equal((await proposed()).status,409);
  assert.equal((await ordinaryPublish('no-explicit-selection')).status,409);
  const stillBroken=await(await request(correctionPath,{version:corrected.version,draft:{...corrected.draft,coverImageAssetId:asset.id}},'PUT')).json();
  assert.equal((await proposed({version:stillBroken.version})).status,409);
  const finalCandidate=await(await request(correctionPath,{version:stillBroken.version,draft:corrected.draft},'PUT')).json();
  const confirmedPreview='/preview/'+correction.id+'/?correction='+finalCandidate.version;
  assert.match(await(await request(confirmedPreview)).text(),/Explicitly corrected version/);
  assert.equal((await request('/preview/'+correction.id+'/?correction='+stillBroken.version)).status,409);
  cookie=viewerLogin.headers.getSetCookie().map(c=>c.split(';')[0]).join('; ');
  assert.equal((await proposed({version:finalCandidate.version})).status,404);
  assert.equal((await request(confirmedPreview)).status,404);
  cookie=ownerCookie;
  const [firstChoice,competingChoice]=await Promise.all([proposed({version:finalCandidate.version}),proposed({version:finalCandidate.version,key:'competing-correction'})]);
  assert.deepEqual([firstChoice.status,competingChoice.status].sort(),[202,409]);
  const winningKey=firstChoice.status===202?'explicit-corrected-snapshot':'competing-correction';
  const selection=await (firstChoice.status===202?firstChoice:competingChoice).json();
  assert.equal(selection.generation,2);
  assert.deepEqual(await(await proposed({version:finalCandidate.version,key:winningKey})).json(),selection,'only one replacement generation');
  assert.equal((await guest.fetch(origin+stableGuest)).status,404,'queueing cannot publish by itself');
  await request('/__fixture/publish');
  assert.equal((await status()).url,stableGuest);
  const correctedGuest=await(await guest.fetch(origin+stableGuest)).text();
  assert.match(correctedGuest,/Explicitly corrected version/);
  assert.doesNotMatch(correctedGuest,/Purchased version with photo/);
  assert.equal(await(await request(frozenPath)).text(),originalPrivate);
  assert.equal((await db.prepare('SELECT order_id FROM entitlements WHERE invitation_id=?').bind(correction.id).first()).order_id,paidOrder.orderId);
  assert.equal((await(await request('/__fixture/checkout-count')).json()).creates,providerCreates);
  assert.equal((await db.prepare('SELECT COUNT(*) AS n FROM payment_orders WHERE invitation_id=?').bind(correction.id).first()).n,1);

  // Real owner endpoint: a requested take-offline is pending until the native
  // delivery tombstone, then the same paid URL remains reserved for an explicitly
  // selected later version. The current released candidate is text-only.
  const beforeStop=await guest.fetch(origin+stableGuest);
  assert.equal(beforeStop.status,200);
  const servedTag=beforeStop.headers.get('etag');
  assert.ok(servedTag);
  assert.equal(await beforeStop.text(),correctedGuest);
  const ownedStatus=await status();
  assert.equal(ownedStatus.publicId,savedPublic);
  assert.equal(ownedStatus.liveGeneration,2);
  const paymentEvidenceBefore=await(await request('/__fixture/checkout-count')).json();
  const durableCommerce=async()=>Promise.all(['payment_orders','payment_captures','entitlements'].map(table=>
   db.prepare('SELECT * FROM '+table+' ORDER BY rowid').all().then(result=>result.results)));
  const commerceBeforeStop=await durableCommerce();
  const beforeStopVersion=await(await request(correctionPath)).json();
  const takeOffline=()=>request(correctionPath+'/unpublish',{idempotencyKey:'owner-take-offline'});
  const stop=await takeOffline();
  assert.equal(stop.status,202);
  const stopIntent=await stop.json();
  assert.deepEqual(stopIntent,{generation:3,kind:'tombstone'});
  const repeatedStop=await takeOffline();
  assert.equal(repeatedStop.status,202);
  assert.deepEqual(await repeatedStop.json(),stopIntent);
  const pendingStop=await status();
  assert.equal(pendingStop.state,'live');
  assert.equal(pendingStop.url,stableGuest);
  assert.equal(pendingStop.pending.kind,'tombstone');
  assert.equal(pendingStop.pending.generation,stopIntent.generation);
  const whileStopping=await guest.fetch(origin+stableGuest,{headers:{'If-None-Match':servedTag}});
  assert.equal(whileStopping.status,304,'only the committed delivery tombstone can take the page offline');

  await request('/__fixture/publish');
  const stopped=await status();
  assert.deepEqual({state:stopped.state,url:stopped.url,generation:stopped.liveGeneration,
   pending:stopped.pending,entitled:stopped.entitled},
   {state:'unpublished',url:null,generation:stopIntent.generation,pending:null,entitled:true});
  const mustNotBeServed=async()=>{
   for(const method of ['GET','HEAD']){
    const gone=await guest.fetch(origin+stableGuest,{method,headers:{'If-None-Match':servedTag,Range:'bytes=0-500'}});
    assert.equal(gone.status,404,'the former cache validator must not return a cached success after take-offline');
    assert.match(gone.headers.get('cache-control'),/no-store/);
    assert.equal(gone.headers.get('etag'),null);
    assert.equal(await gone.text(),method==='GET'?'Invitation not found.':'');
   }
  };
  await mustNotBeServed();
  const retainedOwner=await(await request(correctionPath)).json();
  assert.deepEqual(retainedOwner,beforeStopVersion,'taking public HTML offline does not remove the private draft');
  const revivedTitle='Fictional invitation explicitly republished after going offline';
  const saveWhileOffline=await request(correctionPath,{version:retainedOwner.version,
   draft:{...retainedOwner.draft,title:revivedTitle}},'PUT');
  assert.equal(saveWhileOffline.status,200);
  const nextDraft=await saveWhileOffline.json();
  const nextPrivate=await request('/preview/'+correction.id+'/');
  assert.equal(nextPrivate.status,200);
  assert.match(await nextPrivate.text(),/explicitly republished after going offline/);
  await mustNotBeServed();

  const reopen=()=>request(correctionPath+'/publish',{idempotencyKey:'owner-republish-offline'});
  const reopened=await reopen();
  assert.equal(reopened.status,202);
  const reopenIntent=await reopened.json();
  assert.deepEqual(reopenIntent,{generation:4,kind:'live'});
  const repeatedReopen=await reopen();
  assert.equal(repeatedReopen.status,202);
  assert.deepEqual(await repeatedReopen.json(),reopenIntent);
  const pendingReopen=await status();
  assert.equal(pendingReopen.state,'unpublished');
  assert.equal(pendingReopen.url,null);
  assert.equal(pendingReopen.pending.generation,reopenIntent.generation);
  await mustNotBeServed();

  await request('/__fixture/publish');
  const back=await status();
  assert.deepEqual({state:back.state,url:back.url,publicId:back.publicId,generation:back.liveGeneration,
   pending:back.pending,entitled:back.entitled},
   {state:'live',url:stableGuest,publicId:savedPublic,generation:reopenIntent.generation,pending:null,entitled:true});
  const nextPublic=await guest.fetch(origin+stableGuest,{headers:{'If-None-Match':servedTag}});
  assert.equal(nextPublic.status,200);
  assert.notEqual(nextPublic.headers.get('etag'),servedTag);
  const restarted=await nextPublic.text();
  assert.ok(restarted.includes(revivedTitle));
  assert.doesNotMatch(restarted,/Explicitly corrected version/);
  assert.doesNotMatch(restarted,/Purchased version with photo/);
  const publishedJobs=(await db.prepare('SELECT generation,kind,revision_id FROM publication_jobs WHERE invitation_id=? ORDER BY generation')
   .bind(correction.id).all()).results;
  assert.deepEqual(publishedJobs.map(row=>[row.generation,row.kind]),[[1,'live'],[2,'live'],[3,'tombstone'],[4,'live']]);
  assert.equal(await db.prepare('SELECT draft_version FROM revisions WHERE id=?').bind(publishedJobs.at(-1).revision_id)
   .first('draft_version'),nextDraft.version);
  assert.equal(await(await request(frozenPath)).text(),originalPrivate);
  assert.deepEqual(await durableCommerce(),commerceBeforeStop,'take-offline and republish do not alter payment, capture, or entitlement rows');
  assert.deepEqual(await(await request('/__fixture/checkout-count')).json(),paymentEvidenceBefore,'no in-memory gateway traffic during either operation');

  assert.deepEqual(outgoing,[],'application, delivery and Photo Studio made no outbound connections');
  t.diagnostic('DEV-29 local private-proof interruption: exact prior guest HTML and ETag unchanged, separate synthetic TEST order reconciled once and published, same private proof recovered after restore.');

 }finally{await mf.dispose();}
});
