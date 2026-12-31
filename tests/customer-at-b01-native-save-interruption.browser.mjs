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
// Two isolated browser contexts use one fictional account. Only transport is fault-injected.
// No physical second device, hosted account, provider, commerce or production operation.
test('AT-B01 ordinary save interruption, tab-scoped recovery and separate signed-in browser context', {timeout:120000},async t=>{
 let worker,origin,mf,browser;
 let releaseAck,observeAck,releaseFail,observeFail;
 const waitRelease=new Promise(r=>{releaseAck=r;}),ackSeen=new Promise(r=>{observeAck=r;}),failGate=new Promise(r=>{releaseFail=r;}),failSeen=new Promise(r=>{observeFail=r;});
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
  releaseAck();releaseFail();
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
 const email='native-at-b01-owner@example.invalid',password='Fixture-'+randomBytes(16).toString('hex');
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
    if(puts.length===1){observeFail();await failGate;return route.abort('failed');}
    if(puts.length===2){const actual=await route.fetch({maxRedirects:0,maxRetries:0});const body=await actual.json();observeAck({status:actual.status(),body});await waitRelease;return route.fulfill({response:actual});}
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
 const form=page.locator('#draft-form'),title=form.locator('[name=title]'),wording='Fictional title after explicit save recovery';
 const saveState=page.locator('#save-state'),versionText=page.locator('#editor-draft-version');
 await expect(form).toBeVisible();await expect(saveState).toHaveText('Saved');
 const excluded=['payment_orders','payment_captures','entitlements','publication_jobs','publication_live','preview_grants','media'];
 const rowCounts=async()=>Promise.all(excluded.map(async table=>Number((await db.prepare('SELECT count(*) n FROM '+table).first()).n)));
 const unrelatedBefore=await rowCounts();assert.deepEqual(unrelatedBefore,excluded.map(()=>0));
 // The first PUT is stopped before the real Worker. Keep the actual
 // local server snapshot known while the browser waits, then fail network.
 await title.fill(wording);
 await expect(saveState).toHaveText('Unsaved changes');
 await expect(saveState).toHaveAttribute('data-save-status','unsaved');
 await expect(versionText).toContainText('Saved draft version '+baseline.version);
 await failSeen;
 await expect(saveState).toHaveText('Saving…');
 await expect(saveState).toHaveAttribute('data-save-status','saving');
 assert.deepEqual(await snapshot(createdId),baseline);
 assert.equal(puts.length,1);assert.deepEqual(puts[0],{version:baseline.version,draft:{...baseline.draft,title:wording}});
 releaseFail();
 const retry=page.locator('#draft-save-retry');
 await expect(retry).toBeVisible();
 await expect(saveState).toHaveText('Not saved');await expect(saveState).toHaveAttribute('data-save-status','error');
 await expect(versionText).toContainText('Saved draft version '+baseline.version);
 await expect(title).toHaveValue(wording);
 await expect(page.getByText(/Your edits are still in this tab\./)).toBeVisible();
 assert.deepEqual(await snapshot(createdId),baseline);
 // Explicitly cancel the browser's navigation warning; the dirty tab must
 // remain intact. A separate context gets the last confirmed server version.
 const dialogSeen=page.waitForEvent('dialog',{timeout:5000});
 const reload=page.reload({timeout:5000}).catch(e=>e);
 const dialog=await dialogSeen;assert.equal(dialog.type(),'beforeunload');await dialog.dismiss();await reload;
 await expect(title).toHaveValue(wording);await expect(saveState).toHaveText('Not saved');
 const second=await context(),other=await second.newPage();
 const listed=await signIn(other);assert.equal(listed.ownerId,empty.ownerId);assert.equal(listed.invitations.length,1);
 await other.goto(origin+'/app/?invitation='+createdId,{waitUntil:'domcontentloaded'});
 const otherTitle=other.locator('#draft-form [name=title]'),otherState=other.locator('#save-state'),otherVersion=other.locator('#editor-draft-version');
 await expect(otherTitle).toHaveValue(baseline.draft.title);
 await expect(otherState).toHaveText('Saved');await expect(otherVersion).toContainText('Saved draft version '+baseline.version);
 assert.deepEqual(await snapshot(createdId),baseline);assert.equal(puts.length,1); // no automatic retry
 // Original tab explicitly retries. Local D1 commits exactly one new revision;
 // hold the real response to prove the UI cannot claim it before receipt.
 const response=page.waitForResponse(match('/api/invitations/'+createdId,'PUT'));
 await retry.click();
 const held=await ackSeen;assert.equal(held.status,200);const expected={...baseline.draft,title:wording};
 assert.deepEqual(puts,[{version:baseline.version,draft:expected},{version:baseline.version,draft:expected}]);
 const committed=await snapshot(createdId);assert.equal(committed.version,baseline.version+1);assert.deepEqual(committed.draft,expected);
 await expect(saveState).toHaveText('Saving…');await expect(versionText).toContainText('Saved draft version '+baseline.version);
 await expect(title).toHaveValue(wording);await expect(otherTitle).toHaveValue(baseline.draft.title);
 releaseAck();const actual=await response;assert.equal(actual.status(),200);assert.deepEqual(await actual.json(),held.body);
 await expect(saveState).toHaveText('Saved');await expect(saveState).toHaveAttribute('data-save-status','saved');
 await expect(versionText).toContainText('Saved draft version '+committed.version);
 // Both independent browser contexts reopen the same verified fictional account
 // and exact server revision. This is not a physical second device.
 await page.goto(origin+'/app/?invitation='+createdId,{waitUntil:'domcontentloaded'});await expect(title).toHaveValue(wording);await expect(saveState).toHaveText('Saved');
 await other.reload({waitUntil:'domcontentloaded'});await expect(otherTitle).toHaveValue(wording);await expect(otherState).toHaveText('Saved');
 await expect(otherVersion).toContainText('Saved draft version '+committed.version);
 await expect(versionText).toContainText('Saved draft version '+committed.version);
 assert.deepEqual(await snapshot(createdId),committed);assert.equal(puts.length,2);assert.equal(creates.length,1);assert.equal(await count(),1);assert.deepEqual(previewReads,[]);
 assert.deepEqual(await rowCounts(),unrelatedBefore);assert.deepEqual(outside,[]);assert.deepEqual(unexpected,[]);assert.deepEqual(errors,[]);
 t.diagnostic(JSON.stringify({initialVersion:baseline.version,failedVersion:baseline.version,confirmedVersion:committed.version,saveAttempts:puts.length,independentContexts:contexts.size,confirmedTitle:wording,dirtyTabNavigationCancelled:true,unrelatedRows:unrelatedBefore}));
});
