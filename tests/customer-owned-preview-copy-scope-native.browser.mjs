import test from 'node:test';
import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import {readFile,stat} from 'node:fs/promises';
import {resolve,sep} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {build} from 'esbuild';
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
import {chromium,expect} from '@playwright/test';
import {readAuthEmail} from '../workers/application/auth-email.mjs';
import {verifyCustomerWorkspaceArtifact} from '../src/lib/customer-workspace-static-build.mjs';

// Actual ordinary local native owner + frozen share-preview inventory, not
// the protected viewer route or public invitation/point-of-sale. Browser
// clipboard is replaced with a fictional controllable promise sink only.
const origin='https://localhost:8788',root=fileURLToPath(new URL('../',import.meta.url));
const dist=resolve(process.env.CUSTOMER_NATIVE_DIST||resolve(root,'dist'));
const policy={scope:'preview',recipientVerification:'verified-email',ownerCounts:true,pendingReserves:true,replacements:false,clock:'issuance',replenish:false};
test('old owner preview-copy completion cannot report against another current saved invitation',{timeout:120000},async t=>{
 const artifact=await verifyCustomerWorkspaceArtifact(pathToFileURL(dist));
 t.diagnostic('OWNER_COPY_PACKAGED_ARTIFACT '+JSON.stringify(artifact));
 const bindings={APP_ORIGIN:origin,APP_ENV:'development',AUTH_LOCAL_DEV:'true',AUTH_EMAIL_MODE:'capture',
  AUTH_EMAIL_OUTBOX_KEY:randomBytes(36).toString('hex'),BETTER_AUTH_SECRET:randomBytes(36).toString('hex'),
  SHARED_PREVIEW_POLICY:JSON.stringify(policy)};
 const bundled=await build({entryPoints:[resolve(root,'workers/application/index.mjs')],bundle:true,write:false,
  platform:'browser',format:'esm',conditions:['workerd','worker','module'],external:['node:*','cloudflare:*']});
 const egress=[],unexpected=[],errors=[],nativeReads=[],blockedDecorations=[];let mf,browser,context;
 t.after(async()=>{
  try{if(context){await Promise.all(context.pages().map(p=>p.close()));await context.unrouteAll({behavior:'wait'});await context.close();}}
  finally{try{await browser?.close();}finally{await mf?.dispose();assert.deepEqual(egress,[]);}}
 });
 mf=new Miniflare(convertV4MiniflareOptions({cf:false,workers:[
  {name:'app',compatibilityDate:'2026-12-10',compatibilityFlags:['nodejs_compat'],modules:[{type:'ESModule',path:'app.mjs',contents:bundled.outputFiles[0].text}],
   bindings,d1Databases:{DB:'fictional-copy-owner'},r2Buckets:{DRAFTS:'private',PUBLISHED_HTML:'live',PUBLIC_ASSETS:'assets'},outboundService:'deny'},
  {name:'deny',compatibilityDate:'2026-12-10',modules:true,script:'export default {fetch(r,e){return e.RECORD.fetch(r)}}',
   serviceBindings:{RECORD(r){egress.push(new URL(r.url).hostname);return new Response(null,{status:502})}}}
 ]}));
 const db=await mf.getD1Database('DB','app'),app=await mf.getWorker('app'),
  drafts=await mf.getR2Bucket('DRAFTS','app'),published=await mf.getR2Bucket('PUBLISHED_HTML','app'),assets=await mf.getR2Bucket('PUBLIC_ASSETS','app');
 for(const name of ['0001_auth.sql','0002_invitations.sql','0003_payments.sql','0004_publication.sql','0005_hosting.sql','0006_commerce.sql']){
  const sql=(await readFile(resolve(root,'workers/application/migrations',name),'utf8')).replace(/^\s*--.*$/gm,'');
  await db.batch(sql.split(';').map(x=>x.trim()).filter(Boolean).map(x=>db.prepare(x)));
 }
 const json=async(response,status=200)=>{const r=await response;assert.equal(r.status,status,await r.clone().text());return r.json();};
 let cookie;
 const call=(path,method='GET',data,extra={})=>app.fetch(new URL(path,origin),{method,redirect:'manual',
  headers:{...(cookie?{cookie}:{}),...(!['GET','HEAD'].includes(method)?{origin}:{}),...(data===undefined?{}:{'content-type':'application/json'}),...extra},
  ...(data===undefined?{}:{body:JSON.stringify(data)})});
 const email='fictional-owner-link-copy@example.invalid',password='Fictional local passphrase '+randomBytes(12).toString('hex');
 await json(call('/api/auth/sign-up/email','POST',{name:'Fictional owner',email,password}));
 const mail=await readAuthEmail(bindings,await db.prepare("SELECT * FROM auth_email_outbox WHERE purpose='verify'").first());
 assert.equal(mail.email,email);assert.equal(new URL(mail.url).origin,origin);
 const verified=await app.fetch(mail.url,{redirect:'manual'});assert.ok([302,303].includes(verified.status));await verified.body?.cancel();
 const signed=await call('/api/auth/sign-in/email','POST',{email,password});
 cookie=signed.headers.getSetCookie().find(v=>/^(?:__Secure-)?better-auth\.session_token=/.test(v)).split(';')[0];await json(signed);
 const session=await json(call('/api/auth/get-session?disableCookieCache=true'));
 const owner=session.user.id;assert.equal(session.user.emailVerified,true);assert.equal(session.session.userId,owner);
 const ctxHeaders={'x-invitation-context':encodeURIComponent(owner)};
 async function invitation(title){
  const created=await json(call('/api/invitations','POST',{templateId:'naadu'}),201),api='/api/invitations/'+created.id;
  const saved=await json(call(api,'PUT',{version:created.version,draft:{...created.draft,title,celebrants:'Fictional hosts'}},ctxHeaders));
  // Existing approved native local fixture issuance only; no recipients,
  // provider, live link or viewing of the shared/private preview bytes.
  const receipt=await json(call(api+'/previews','POST',{idempotencyKey:crypto.randomUUID(),memberEmails:[]},ctxHeaders),201);
  const listed=await json(call(api+'/previews','GET',undefined,ctxHeaders));
  assert.equal(listed.previews.length,1);assert.equal(listed.previews[0].id,receipt.id);assert.deepEqual(listed.previews[0].recipients,[]);
  const grant=listed.previews[0];assert.ok(grant.expiresAt>Date.now());assert.equal(grant.revokedAt,null);
  const url=new URL(grant.url,origin);assert.equal(url.origin,origin);assert.match(url.pathname,/^\/share-preview\/[a-f0-9-]{36}\/?$/);
  return {id:created.id,api,title,version:saved.version,grantId:grant.id,url:url.href};
 }
 const A=await invitation('Fictional first saved invitation'),B=await invitation('Fictional second saved invitation');
 assert.notEqual(A.grantId,B.grantId);assert.notEqual(A.url,B.url);
 const tables=['invitations','revisions','preview_grants','media','payment_orders','payment_captures','entitlements','publication_jobs','publication_live','reconciliation_cooldowns'];
 const snapshot=()=>Promise.all(tables.map(name=>db.prepare('SELECT * FROM '+name+' ORDER BY rowid').all().then(x=>x.results)));
 const before=await snapshot();assert.deepEqual(before.map(x=>x.length),[2,2,2,0,0,0,0,0,0,0]);
 const bucketMeta=async bucket=>{
  const listed=await bucket.list();assert.equal(listed.truncated,false);
  return Promise.all(listed.objects.map(x=>x.key).sort().map(async key=>{
   const o=await bucket.head(key);assert.ok(o);
   return {key,etag:o.etag,version:o.version,size:o.size,customMetadata:o.customMetadata,httpMetadata:o.httpMetadata};
  }));
 };
 const frozen=await bucketMeta(drafts);
 assert.deepEqual(frozen.map(x=>x.key),[A,B].map(x=>'previews/'+x.grantId+'/index.html').sort());
 assert.deepEqual(await bucketMeta(published),[]);assert.deepEqual(await bucketMeta(assets),[]);
 const executablePath=process.env.LOCAL_CHROMIUM||process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE;
 browser=await chromium.launch({headless:true,...(executablePath?{executablePath}:{}),args:['--no-sandbox','--disable-dev-shm-usage','--mute-audio']});
 context=await browser.newContext({viewport:{width:390,height:844},reducedMotion:'reduce',serviceWorkers:'block'});
 const at=cookie.indexOf('=');await context.addCookies([{name:cookie.slice(0,at),value:cookie.slice(at+1),url:origin,httpOnly:true,secure:true,sameSite:'Lax'}]);
 // Do not invoke an OS/system clipboard API at any point. One promise per
 // explicit button action, with deterministic response controlled from test.
 await context.addInitScript(()=>{
  const calls=[];
  Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText(value){
   return new Promise((resolve,reject)=>{calls.push({value,resolve,reject,settled:false});});
  }}});
  window.__fictionalCopySink={
   list:()=>calls.map(({value,settled})=>({value,settled})),
   async settle(index,failure){
    const call=calls[index];if(!call||call.settled)throw Error('unexpected clipboard settlement');
    call.settled=true;if(failure)call.reject(Error('fictional clipboard denied'));else call.resolve();
    // Let the actual asynchronous callback and busy finally finish.
    await Promise.resolve();await new Promise(resolve=>setTimeout(resolve,0));
   }
  };
 });
 const appStatic=new Set(['studio.js','studio.css','formal-invitation-editor.js','design-copy.js','customer-planning.js','customer-registration-presentation.js','customer-hosting-presentation.js','customer-payment-presentation.js','invitation-list-cards.js','customer-suggestion-status.js','customer-public-offer.js','customer-registration-drafts.js','razorpay-test-checkout.js','customer-template-switch.js','customer-ceremony-calendar.js','customer-alias-readback.js','customer-rsvp-aggregate.js'].map(name=>'/app/'+name));
 const allowed=new Set(['/api/auth/capabilities','/api/auth/get-session','/api/auth/operator-capabilities','/api/templates','/api/invitations','/api/save-date/capabilities',
  ...[A,B].flatMap(x=>[x.api,x.api+'/previews',x.api+'/orders',x.api+'/publication'])]);
 await context.route('**/*',async route=>{
  const req=route.request(),u=new URL(req.url()),p=u.pathname;
  if(u.origin!==origin){unexpected.push(u.origin);return route.abort();}
  if(p.startsWith('/api/')){
   const queryOK=!u.search||(p==='/api/auth/get-session'&&u.search==='?disableCookieCache=true');
   if(req.method()!=='GET'||!allowed.has(p)||!queryOK){unexpected.push(req.method()+' '+p+u.search);return route.abort();}
   const response=await app.fetch(req.url(),{method:'GET',headers:await req.allHeaders(),redirect:'manual'});
   const raw=Buffer.from(await response.arrayBuffer());const entry={path:p,status:response.status};
   if([A.api,B.api,A.api+'/previews',B.api+'/previews'].includes(p))entry.value=JSON.parse(raw);
   nativeReads.push(entry);
   return route.fulfill({status:response.status,headers:Object.fromEntries(response.headers),body:raw});
  }
  if(req.method()!=='GET'||/^\/(?:i|preview|share-preview)\//.test(p)){unexpected.push(req.method()+' '+p+u.search);return route.abort();}
  const blocked=!u.search&&(/^(?:\/art\/[a-z0-9-]+\.webp|\/brand\/(?:brand-symbol\.webp|logo-transparent\.webp|favicon\.ico|favicon-32\.png))$/.test(p)||
   /^\/_astro\/[A-Za-z0-9_.-]+\.(?:webp|png|jpe?g|svg|gif|avif)$/.test(p)||
   (/^\/(?:audio|music)\//.test(p)&&/\.(?:mp3|wav|ogg|m4a|webm|mp4)$/i.test(p)));
  if(blocked){blockedDecorations.push(p);return route.abort();}
  const exactEntry=p==='/app/'&&[A,B].some(x=>u.search==='?invitation='+x.id);
  const knownAsset=!u.search&&(appStatic.has(p)||/^\/_astro\/[A-Za-z0-9_.-]+\.(?:js|mjs|css|woff2|woff)$/.test(p));
  if(!exactEntry&&!knownAsset){unexpected.push(req.method()+' '+p+u.search);return route.abort();}
  let file=resolve(dist,'.'+decodeURIComponent(p));if(!file.startsWith(dist+sep))return route.abort();
  try{if((await stat(file)).isDirectory())file=resolve(file,'index.html');return route.fulfill({path:file});}
  catch{return route.fulfill({status:404,body:'Not present in compiled fixture'});}
 });
 const page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));page.setDefaultTimeout(20000);
 const status=page.locator('#studio-status');
 const row=x=>page.locator('#preview-list li[data-preview-id="'+x.grantId+'"]');
 const copy=x=>row(x).getByRole('button',{name:'Copy link',exact:true});
 const selected=async x=>{
  await expect(page.getByLabel('Invitation title')).toHaveValue(x.title);
  await expect(page.locator('#save-state')).toHaveText('Saved');
  await expect(copy(x)).toBeVisible();await expect(copy(x)).toBeEnabled();
  await expect(row(x).getByRole('link',{name:'Open shareable preview'})).toHaveAttribute('href',x.url);
  await expect(row(x===A?B:A)).toHaveCount(0);
  const detail=nativeReads.filter(r=>r.path===x.api).at(-1),previews=nativeReads.filter(r=>r.path===x.api+'/previews').at(-1);
  assert.equal(detail.status,200);assert.equal(detail.value.id,x.id);assert.equal(detail.value.version,x.version);assert.equal(detail.value.draft.title,x.title);
  assert.equal(previews.status,200);assert.equal(previews.value.previews.length,1);assert.equal(previews.value.previews[0].id,x.grantId);
 };
 await page.goto(origin+'/app/?invitation='+A.id);await selected(A);
 const select=async x=>{await page.locator('#invite-list button[data-id="'+x.id+'"]').click();await selected(x);};
 const calls=()=>page.evaluate(()=>window.__fictionalCopySink.list());
 const start=async x=>{
  const before=(await calls()).length;await copy(x).click();
  await expect.poll(async()=> (await calls()).length).toBe(before+1);
  assert.deepEqual((await calls())[before],{value:x.url,settled:false});
  return before;
 };
 const finish=(index,failure=false)=>page.evaluate(({index,failure})=>window.__fictionalCopySink.settle(index,failure),{index,failure});
 const copied='Link copied.',fallback='Clipboard access is unavailable. Open the link and copy it from your address bar.';
 // Current same-owner/same-invitation success and error must remain intact.
 await finish(await start(A));await expect(status).toHaveText(copied);await expect(copy(A)).toBeEnabled();
 await finish(await start(A),true);await expect(status).toHaveText(fallback);await expect(copy(A)).toBeEnabled();
 // Held success from A: select actual B, ensure new native B detail and
 // preview; settling old A may not imply B's link was copied.
 const staleSuccess=await start(A);await select(B);
 const Bbefore=await status.textContent();assert.notEqual(Bbefore,copied);
 await finish(staleSuccess);
 const Bafter=await status.textContent();await selected(B);
 // Held rejection from A: B's own explicit copy succeeds while A is pending.
 // A's later rejection must not replace B's valid current confirmation.
 await select(A);
 const staleFailure=await start(A);await select(B);
 await finish(await start(B));await expect(status).toHaveText(copied);await expect(copy(B)).toBeEnabled();
 await finish(staleFailure,true);
 const BafterFailure=await status.textContent();await selected(B);
 assert.deepEqual(await calls(),[A,A,A,A,B].map(x=>({value:x.url,settled:true})));
 assert.deepEqual(await snapshot(),before);assert.deepEqual(await bucketMeta(drafts),frozen);
 assert.deepEqual(await bucketMeta(published),[]);assert.deepEqual(await bucketMeta(assets),[]);
 assert.deepEqual(unexpected,[]);assert.deepEqual(egress,[]);assert.deepEqual(errors,[]);
 t.diagnostic('OWNER_COPY_SCOPE '+JSON.stringify({beforeStaleSuccess:Bbefore,afterStaleSuccess:Bafter,afterStaleFailure:BafterFailure,ownSuccess:copied,calls:5,blockedDecorations:blockedDecorations.length}));
 // All setup, native selected scope, no-write and positive controls reached.
 // The existing unconditional global completion is the only causal failure.
 assert.equal(Bafter,Bbefore,'old A clipboard success must not report on current B');
 assert.equal(BafterFailure,copied,'old A clipboard failure must not overwrite current B confirmation');
});