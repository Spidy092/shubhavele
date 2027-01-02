import assert from 'node:assert/strict';
import {test} from 'node:test';
import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {randomBytes} from 'node:crypto';
import {createServer} from 'node:http';
import {build} from 'esbuild';
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
import {chromium} from 'playwright';
import {expect} from '@playwright/test';
import {readAuthEmail} from '../workers/application/auth-email.mjs';

const root=fileURLToPath(new URL('../',import.meta.url)),dist=path.join(root,'dist');
// Actual compiled ordinary app and disposable Worker/D1, no mocked sessions or receipts.
// Actual lost committed response vs actual distinct competing save. Only
// transport is fault-injected. No real customer/provider/checkout/production.
for(const mode of ['canonical-lost-ack','genuine-divergence'])test('REQ028 native ordinary save post-failure retry '+mode,{timeout:120000},async t=>{
 let worker,origin,mf,browser;
 let observedFirst=null,observedRetry=null,ownerCookie=null;
 const outbound=[],contexts=new Set();
 const types={'.html':'text/html; charset=utf-8','.js':'text/javascript','.mjs':'text/javascript','.css':'text/css','.woff2':'font/woff2','.woff':'font/woff'};
 const server=createServer(async(req,res)=>{
  try{
   const u=new URL(req.url,origin);
   if(u.pathname.startsWith('/api/')||u.pathname.startsWith('/preview/')){
    const chunks=[];for await(const c of req)chunks.push(c);
    const r=await worker.fetch(u.href,{method:req.method,headers:Object.fromEntries(Object.entries(req.headers).filter(([k])=>k!=='host')),...(['GET','HEAD'].includes(req.method)?{}:{body:Buffer.concat(chunks)}),redirect:'manual'});
    const h=Object.fromEntries(r.headers);delete h['set-cookie'];const cookies=r.headers.getSetCookie();if(cookies.length)h['set-cookie']=cookies;
    res.writeHead(r.status,h);res.end(Buffer.from(await r.arrayBuffer()));return;
   }
   const f=path.resolve(dist,'.'+u.pathname+(u.pathname.endsWith('/')?'index.html':''));
   if(!f.startsWith(dist+path.sep)||!types[path.extname(f)]||!['GET','HEAD'].includes(req.method))throw Error('Outside static fixture');
   const bytes=await fs.readFile(f);res.writeHead(200,{'content-type':types[path.extname(f)],'cache-control':'no-store'});res.end(req.method==='HEAD'?undefined:bytes);
  }catch{res.writeHead(404);res.end();}
 });
 // Match the merged local fixture teardown ordering: browser resources before
 // the disposable runtime, including partial setup, with every error retained.
 t.after(async()=>{
  const cleanupErrors=[];
  const cleanup=async action=>{try{await action();}catch(error){cleanupErrors.push(error);}};
  for(const ctx of contexts)await cleanup(()=>ctx.close());
  if(browser)await cleanup(()=>browser.close());
  if(server.listening)await cleanup(()=>new Promise((resolve,reject)=>{server.closeAllConnections();server.close(error=>error?reject(error):resolve());}));
  if(mf)await cleanup(()=>mf.dispose());
  await cleanup(()=>assert.deepEqual(outbound,[]));
  if(cleanupErrors.length)throw new AggregateError(cleanupErrors,'Continuous local fixture cleanup failed');
 });
 await new Promise(r=>server.listen(0,'127.0.0.1',r));origin='http://127.0.0.1:'+server.address().port;
 const bindings={APP_ORIGIN:origin,APP_ENV:'development',AUTH_LOCAL_DEV:'true',AUTH_EMAIL_MODE:'capture',BETTER_AUTH_SECRET:randomBytes(32).toString('hex'),AUTH_EMAIL_OUTBOX_KEY:randomBytes(32).toString('hex')};
 const {outputFiles}=await build({stdin:{contents:"import {createApp} from './workers/application/index.mjs';export default createApp();",resolveDir:root},bundle:true,write:false,platform:'browser',format:'esm',conditions:['workerd','worker','module'],external:['node:*','cloudflare:*']});
 mf=new Miniflare(convertV4MiniflareOptions({workers:[{name:'app',modules:true,script:outputFiles[0].text,compatibilityDate:'2026-12-10',compatibilityFlags:['nodejs_compat'],d1Databases:['DB'],r2Buckets:['DRAFTS','PUBLISHED_HTML','PUBLIC_ASSETS'],bindings,outboundService:'deny'},{name:'deny',modules:true,compatibilityDate:'2026-12-10',script:'export default{fetch(req,env){return env.RECORD.fetch(req)}}',serviceBindings:{RECORD(req){outbound.push(new URL(req.url).hostname);return new Response(null,{status:502});}}}]}));
 worker=await mf.getWorker('app');const db=await mf.getD1Database('DB','app');
 for(const name of ['0001_auth.sql','0002_invitations.sql','0003_payments.sql','0004_publication.sql','0005_hosting.sql','0006_commerce.sql']){
  const sql=(await fs.readFile(path.join(root,'workers/application/migrations',name),'utf8')).replace(/^\s*--.*$/gm,'');
  await db.batch(sql.split(/;(?=\s*(?:CREATE|INSERT|ALTER|$))/).map(x=>x.trim()).filter(Boolean).map(x=>db.prepare(x)));
 }
 const email='native-save-canonical-'+mode+'@example.invalid',password='Fixture-'+randomBytes(16).toString('hex');
 const signup=await worker.fetch(origin+'/api/auth/sign-up/email',{method:'POST',headers:{origin,'content-type':'application/json'},body:JSON.stringify({name:'Fictional Customer',email,password})});assert.equal(signup.status,200);await signup.body?.cancel();
 const mail=await readAuthEmail(bindings,await db.prepare("SELECT * FROM auth_email_outbox WHERE purpose='verify'").first());assert.equal(mail.email,email);
 const verified=await worker.fetch(mail.url,{redirect:'manual'});assert.ok([302,303].includes(verified.status));await verified.body?.cancel();
 const count=async()=>Number((await db.prepare('SELECT count(*) n FROM invitations').first()).n);
 assert.equal(await count(),0);
 assert.ok(process.env.LOCAL_CHROMIUM,'Use designated existing Chromium');
 browser=await chromium.launch({executablePath:process.env.LOCAL_CHROMIUM,headless:true,args:['--no-sandbox','--disable-dev-shm-usage','--mute-audio']});
 const outside=[],unexpected=[],errors=[],creates=[],puts=[],previewReads=[];let createdId=null;
 async function context(){
  const ctx=await browser.newContext({viewport:{width:390,height:844},serviceWorkers:'block',reducedMotion:'reduce'});
  contexts.add(ctx);
  await ctx.route('**/*',async route=>{
   const req=route.request(),u=new URL(req.url()),p=u.pathname;
   if(u.origin!==origin){outside.push(u.origin);return route.abort();}
   if(['image','media'].includes(req.resourceType())||/^\/(art|brand|audio|music)\//.test(p))return route.abort();
   if(p.startsWith('/i/')||/\.(?:ics|mp3|wav|ogg|m4a)$/i.test(p)||(/^\/api\//.test(p)&&/\/(?:uploads|media|assets|scene-assets|qr|calendar)(?:\/|$)/.test(p))){unexpected.push(req.method()+' '+p);return route.abort();}
   if(req.method()==='POST'&&p==='/api/auth/sign-in/email')return route.continue();
   if(req.method()==='POST'&&p==='/api/invitations/create-intent'){creates.push(req.postDataJSON());if(creates.length===1)return route.continue();}
   if(req.method()==='PUT'&&createdId&&p==='/api/invitations/'+createdId){
    puts.push(req.postDataJSON());
    if(puts.length===1){
     ownerCookie=await req.headerValue('cookie');assert.ok(ownerCookie);
     if(mode==='canonical-lost-ack'){
      // Real native PUT fulfils and commits; only the browser response is lost.
      const actual=await route.fetch({maxRedirects:0,maxRetries:0});observedFirst={status:actual.status(),body:await actual.json()};
     }else observedFirst={status:'aborted-before-native'};
     return route.abort('failed');
    }
    if(puts.length===2){
     const actual=await route.fetch({maxRedirects:0,maxRetries:0});observedRetry={status:actual.status(),body:await actual.json()};
     return route.fulfill({response:actual});
    }
   }
   if(!['GET','HEAD'].includes(req.method())){unexpected.push(req.method()+' '+p);return route.abort();}
   if(p.startsWith('/preview/')){previewReads.push(p);unexpected.push('GET '+p);return route.abort();}

   return route.continue();
  });
  return ctx;
 }
 const snapshot=async id=>{const row=await db.prepare('SELECT id,owner_id,template_id,draft_version,draft FROM invitations WHERE id=?').bind(id).first();assert.ok(row);return {id:row.id,owner:row.owner_id,templateId:row.template_id,version:row.draft_version,draft:JSON.parse(row.draft)};};
 const match=(p,m='GET')=>r=>new URL(r.url()).pathname===p&&r.request().method()===m;
 async function signIn(page){
  page.on('pageerror',e=>errors.push(e.message));
  const actualCatalogue=page.waitForResponse(match('/api/templates'));await page.goto(origin+'/app/');await assertCatalogue(await actualCatalogue);
  async function assertCatalogue(cat){assert.equal(cat.status(),200);const catalogue=await cat.json();
  assert.equal(catalogue.invitationCreateIntentVersion,1);
  const heldFlags={sharedPreviewsEnabled:catalogue.sharedPreviewsEnabled,checkoutEnabled:catalogue.checkoutEnabled,paymentCheckEnabled:catalogue.paymentCheckEnabled,sandboxPrice:catalogue.sandboxPrice,resumeOnly:catalogue.resumeOnly??false};
  t.diagnostic('Actual ordinary catalogue flags: '+JSON.stringify(heldFlags));
  assert.deepEqual(heldFlags,{sharedPreviewsEnabled:false,checkoutEnabled:false,paymentCheckEnabled:false,sandboxPrice:null,resumeOnly:false});
  const design=(Array.isArray(catalogue.templates)?catalogue.templates:Object.entries(catalogue.templates).map(([id,meta])=>({...meta,id}))).find(item=>item.id==='naadu');assert.ok(design);assert.equal(design.category,'wedding');}
  await expect(page.locator('#auth-form [name=email]')).toBeVisible();await page.locator('#auth-form [name=email]').fill(email);await page.locator('#auth-form [name=password]').fill(password);
  const login=page.waitForResponse(match('/api/auth/sign-in/email','POST')),list=page.waitForResponse(match('/api/invitations'));
  await page.locator('#auth-submit').click();assert.equal((await login).status(),200);
  const listed=await list;assert.equal(listed.status(),200);const body=await listed.json();assert.ok(body.ownerId);assert.equal(await listed.request().headerValue('x-invitation-context'),encodeURIComponent(body.ownerId));
  await expect(page.locator('#workspace')).toBeVisible();return body;
 }
 const first=await context(),page=await first.newPage();
 const empty=await signIn(page);assert.deepEqual(empty.invitations,[]);await expect(page.getByText('No invitations yet.',{exact:true})).toBeVisible();
 t.diagnostic('Actual ordinary catalogue and fictional browser sign-in; no saved drafts');
 await page.locator('#template-select').selectOption('naadu');await expect(page.locator('#template-select')).toHaveValue('naadu');
 const createResponse=page.waitForResponse(match('/api/invitations/create-intent','POST'));
 await page.locator('#create-submit').click();const created=await createResponse;assert.equal(created.status(),201);const row=await created.json();createdId=row.id;assert.ok(createdId);assert.equal(row.draft.templateId,'naadu');assert.equal(creates.length,1);assert.equal(creates[0].templateId,'naadu');assert.equal(creates[0].expectedOwnerId,empty.ownerId);assert.equal(await count(),1);
 const baseline=await snapshot(createdId);assert.equal(baseline.owner,empty.ownerId);assert.equal(baseline.templateId,'naadu');assert.equal(baseline.version,row.version);assert.deepEqual(baseline.draft,row.draft);
 const form=page.locator('#draft-form'),title=form.locator('[name=title]'),map=form.locator('[name=mapUrl]');
 const inputTitle='  Fictional canonical receipt title  ',inputMap='https://example.invalid';
 const saveState=page.locator('#save-state'),versionText=page.locator('#editor-draft-version');
 await expect(form).toBeVisible();await expect(saveState).toHaveText('Saved');
 const excluded=['payment_orders','payment_captures','entitlements','publication_jobs','publication_live','preview_grants','media','revisions'];
 const rowCounts=async()=>Promise.all(excluded.map(async table=>Number((await db.prepare('SELECT count(*) n FROM '+table).first()).n)));
 const unrelatedBefore=await rowCounts();assert.deepEqual(unrelatedBefore,excluded.map(()=>0));
 // Two real user input operations inside the existing debounce. Explicitly
 // inspect exact submitted bytes; no synthetic canonical response.
 await title.fill(inputTitle);await map.fill(inputMap);
 const retry=page.locator('#draft-save-retry');
 await expect(retry).toBeVisible();await expect(saveState).toHaveText('Not saved');
 await expect(saveState).toHaveAttribute('data-save-status','error');
 await expect(versionText).toContainText('Saved draft version '+baseline.version);
 assert.equal(puts.length,1);assert.equal(puts[0].version,baseline.version);
 assert.deepEqual(puts[0].draft,{...baseline.draft,title:inputTitle,mapUrl:inputMap});
 await expect(title).toHaveValue(inputTitle);await expect(map).toHaveValue(inputMap);
 const canonical={...baseline.draft,title:inputTitle.trim(),mapUrl:new URL(inputMap).href};
 let nativeCurrent;
 if(mode==='canonical-lost-ack'){
  assert.equal(observedFirst.status,200);assert.equal(observedFirst.body.id,createdId);
  assert.equal(observedFirst.body.version,baseline.version+1);assert.deepEqual(observedFirst.body.draft,canonical);
  nativeCurrent=await snapshot(createdId);assert.equal(nativeCurrent.version,baseline.version+1);assert.deepEqual(nativeCurrent.draft,canonical);
  assert.notEqual(JSON.stringify(nativeCurrent.draft),JSON.stringify(puts[0].draft),'native canonical representation must differ from raw attempted draft');
 }else{
  assert.deepEqual(observedFirst,{status:'aborted-before-native'});assert.deepEqual(await snapshot(createdId),baseline);
  // Same actual verified owner, native second editor chooses genuinely
  // different canonical values. Exactly the next version, NOT just v+2.
  const competing={...baseline.draft,title:'Fictional separately confirmed title',venue:'Fictional separately confirmed venue'};
  const actual=await worker.fetch(origin+'/api/invitations/'+createdId,{method:'PUT',headers:{origin,cookie:ownerCookie,'content-type':'application/json','x-invitation-context':encodeURIComponent(empty.ownerId)},body:JSON.stringify({version:baseline.version,draft:competing})});
  assert.equal(actual.status,200,await actual.clone().text());const current=await actual.json();
  assert.equal(current.version,baseline.version+1);assert.deepEqual(current.draft,competing);
  nativeCurrent=await snapshot(createdId);assert.equal(nativeCurrent.version,baseline.version+1);assert.deepEqual(nativeCurrent.draft,competing);
 }
 // No automatic retry or extra commit before the deliberate retry.
 assert.equal(puts.length,1);
 const response=page.waitForResponse(match('/api/invitations/'+createdId,'PUT'));
 await retry.click();const actual=await response;
 assert.equal(actual.status(),409);assert.equal(observedRetry.status,409);
 const conflict=await actual.json();assert.deepEqual(conflict,observedRetry.body);
 assert.equal(conflict.error,'version_conflict');assert.equal(conflict.id,createdId);assert.equal(conflict.version,baseline.version+1);
 assert.deepEqual(conflict.draft,nativeCurrent.draft);assert.deepEqual(await snapshot(createdId),nativeCurrent);
 assert.deepEqual(puts,[puts[0],puts[0]]);
 // Capture actual terminal UI before asserting desired behavior so a native
 // red reports the precise mistaken conflict, not a generic timeout.
 await expect(saveState).toHaveText(/^(Saved|Resolve conflict)$/);
 const terminal=await saveState.textContent();
 t.diagnostic('Actual native canonical retry observation '+JSON.stringify({mode,rawTitle:puts[0].draft.title,rawMap:puts[0].draft.mapUrl,serverTitle:nativeCurrent.draft.title,serverMap:nativeCurrent.draft.mapUrl,firstStatus:observedFirst.status,retryStatus:observedRetry.status,baselineVersion:baseline.version,serverVersion:nativeCurrent.version,terminal,saveAttempts:puts.length}));
 assert.deepEqual(await snapshot(createdId),nativeCurrent);assert.equal(puts.length,2);assert.equal(creates.length,1);assert.equal(await count(),1);assert.deepEqual(previewReads,[]);
 assert.deepEqual(await rowCounts(),unrelatedBefore);assert.deepEqual(outside,[]);assert.deepEqual(unexpected,[]);assert.deepEqual(errors,[]);
 if(mode==='canonical-lost-ack'){
  assert.equal(terminal,'Saved','Identical canonical server revision after a lost committed ACK must be acknowledged, not a false conflict');
  await expect(saveState).toHaveAttribute('data-save-status','saved');
  await expect(versionText).toContainText('Saved draft version '+nativeCurrent.version);
  await expect(retry).toBeHidden();
  await page.goto(origin+'/app/?invitation='+createdId,{waitUntil:'domcontentloaded'});
  await expect(title).toHaveValue(canonical.title);await expect(map).toHaveValue(canonical.mapUrl);
  await expect(saveState).toHaveText('Saved');await expect(versionText).toContainText('Saved draft version '+nativeCurrent.version);
 }else{
  assert.equal(terminal,'Resolve conflict','Genuinely divergent canonical next revision stays a conflict');
  await expect(title).toHaveValue(inputTitle);await expect(map).toHaveValue(inputMap);
 }
 assert.deepEqual(await snapshot(createdId),nativeCurrent);assert.equal(puts.length,2);assert.equal(creates.length,1);assert.equal(await count(),1);assert.deepEqual(previewReads,[]);
 assert.deepEqual(await rowCounts(),unrelatedBefore);assert.deepEqual(outside,[]);assert.deepEqual(unexpected,[]);assert.deepEqual(errors,[]);
 t.diagnostic('One actual native committed revision only; no false acknowledgement of divergent next version, no payment/guest/publication/real data or physical/hosted claim.');
});
