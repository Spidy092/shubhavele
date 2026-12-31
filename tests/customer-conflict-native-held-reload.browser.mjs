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
// Actual existing ordinary local app and Worker, no mocked sessions/receipts.
// One disposable fictional account; no authority fault injection, no commerce.
test('REQ031 ordinary conflict saved-version reload announces pending native read and preserves exact text', {timeout:120000},async t=>{
 let worker,origin,mf,browser;
 let releaseRead,observeRead;
 const waitRelease=new Promise(r=>{releaseRead=r;}),readSeen=new Promise(r=>{observeRead=r;});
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
  releaseRead();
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
 const email='held-conflict-owner@example.invalid',password='Fixture-'+randomBytes(16).toString('hex');
 const signup=await worker.fetch(origin+'/api/auth/sign-up/email',{method:'POST',headers:{origin,'content-type':'application/json'},body:JSON.stringify({name:'Fictional Customer',email,password})});assert.equal(signup.status,200);await signup.body?.cancel();
 const mail=await readAuthEmail(bindings,await db.prepare("SELECT * FROM auth_email_outbox WHERE purpose='verify'").first());assert.equal(mail.email,email);
 const verified=await worker.fetch(mail.url,{redirect:'manual'});assert.ok([302,303].includes(verified.status));await verified.body?.cancel();
 const count=async()=>Number((await db.prepare('SELECT count(*) n FROM invitations').first()).n);
 assert.equal(await count(),0);
 assert.ok(process.env.LOCAL_CHROMIUM,'Use designated existing Chromium');
 browser=await chromium.launch({executablePath:process.env.LOCAL_CHROMIUM,headless:true,args:['--no-sandbox','--disable-dev-shm-usage','--mute-audio']});
 const outside=[],unexpected=[],errors=[],creates=[],puts=[],heldReads=[];let createdId=null,holdReload=false;
 async function context(label){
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
    puts.push({label,body:req.postDataJSON()});
    if(puts.length<=2)return route.continue();
   }
   if(label==='losing'&&holdReload&&req.method()==='GET'&&p==='/api/invitations/'+createdId){
    holdReload=false;heldReads.push(p);
    const actual=await route.fetch({maxRedirects:0,maxRetries:0});const body=await actual.json();
    observeRead({status:actual.status(),body});await waitRelease;return route.fulfill({response:actual});
   }
   if(!['GET','HEAD'].includes(req.method())){unexpected.push(req.method()+' '+p);return route.abort();}
   if(p.startsWith('/preview/')){unexpected.push('GET '+p);return route.abort();}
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
  t.diagnostic('Actual ordinary catalogue held flags: '+JSON.stringify(heldFlags));
  assert.deepEqual(heldFlags,{sharedPreviewsEnabled:false,checkoutEnabled:false,paymentCheckEnabled:false,sandboxPrice:null,resumeOnly:false});
  const design=(Array.isArray(catalogue.templates)?catalogue.templates:Object.entries(catalogue.templates).map(([id,meta])=>({...meta,id}))).find(item=>item.id==='naadu');assert.ok(design);assert.equal(design.category,'wedding');}
  await expect(page.locator('#auth-form [name=email]')).toBeVisible();await page.locator('#auth-form [name=email]').fill(email);await page.locator('#auth-form [name=password]').fill(password);
  const login=page.waitForResponse(match('/api/auth/sign-in/email','POST')),list=page.waitForResponse(match('/api/invitations'));
  await page.locator('#auth-submit').click();assert.equal((await login).status(),200);
  const listed=await list;assert.equal(listed.status(),200);const body=await listed.json();assert.ok(body.ownerId);assert.equal(await listed.request().headerValue('x-invitation-context'),encodeURIComponent(body.ownerId));
  await expect(page.locator('#workspace')).toBeVisible();return body;
 }
 const losing=await context('losing'),page=await losing.newPage();
 const empty=await signIn(page);assert.deepEqual(empty.invitations,[]);
 await page.locator('#template-select').selectOption('naadu');
 const createResponse=page.waitForResponse(match('/api/invitations/create-intent','POST'));
 await page.locator('#create-submit').click();const created=await createResponse;assert.equal(created.status(),201);
 const row=await created.json();createdId=row.id;assert.ok(createdId);assert.equal(creates.length,1);
 assert.equal(creates[0].expectedOwnerId,empty.ownerId);
 const baseline=await snapshot(createdId);assert.equal(baseline.owner,empty.ownerId);assert.equal(baseline.templateId,'naadu');assert.equal(baseline.version,row.version);assert.deepEqual(baseline.draft,row.draft);
 const form=page.locator('#draft-form'),title=form.locator('[name=title]'),description=form.locator('[name=description]'),save=page.getByRole('button',{name:'Save changes',exact:true});
 await expect(form).toBeVisible();await expect(page.locator('#save-state')).toHaveText('Saved');
 const winning=await context('winning'),other=await winning.newPage();
 const otherList=await signIn(other);assert.equal(otherList.ownerId,empty.ownerId);assert.equal(otherList.invitations.length,1);
 await other.goto(origin+'/app/?invitation='+createdId,{waitUntil:'domcontentloaded'});
 const otherForm=other.locator('#draft-form'),otherTitle=otherForm.locator('[name=title]'),otherDescription=otherForm.locator('[name=description]');
 await expect(otherForm).toBeVisible();await expect(otherTitle).toHaveValue(String(baseline.draft.title??''));
 const savedTitle='Fictional latest saved title',savedMessage='Fictional unrelated newest invitation message',losingTitle='Fictional text retained from old tab';
 const winnerResponse=other.waitForResponse(match('/api/invitations/'+createdId,'PUT'));
 await otherTitle.fill(savedTitle);await otherDescription.fill(savedMessage);
 await other.getByRole('button',{name:'Save changes',exact:true}).click();
 const winner=await winnerResponse;assert.equal(winner.status(),200);
 await expect(other.locator('#save-state')).toHaveText('Saved');const winningStored=await snapshot(createdId);
 assert.equal(winningStored.version,baseline.version+1);assert.deepEqual(winningStored.draft,{...baseline.draft,title:savedTitle,description:savedMessage});
 assert.equal(puts.length,1);assert.deepEqual(puts[0],{label:'winning',body:{version:baseline.version,draft:winningStored.draft}});
 const beforeConflict=page.waitForResponse(match('/api/invitations/'+createdId,'PUT'));
 await title.fill(losingTitle);await save.click();
 const rejected=await beforeConflict;assert.equal(rejected.status(),409);
 const conflict=page.locator('#conflict'),field=page.locator('#conflict-field'),mine=page.locator('#conflict-my-text'),savedText=page.locator('#conflict-saved-text'),keep=page.locator('#conflict-keep-text'),reload=conflict.getByRole('button',{name:'Use saved version',exact:true});
 await expect(conflict).toBeVisible();await expect(page.locator('#save-state')).toHaveText('Resolve conflict');
 await field.selectOption('title');await expect(mine).toHaveValue(losingTitle);await expect(savedText).toHaveValue(savedTitle);await keep.check();
 await expect(title).toHaveValue(losingTitle);assert.equal(puts.length,2);
 assert.deepEqual(puts[1],{label:'losing',body:{version:baseline.version,draft:{...baseline.draft,title:losingTitle}}});
 assert.deepEqual(await snapshot(createdId),winningStored);
 const excluded=['payment_orders','payment_captures','entitlements','publication_jobs','publication_live','preview_grants','media'];
 const counts=async()=>Promise.all(excluded.map(async table=>Number((await db.prepare('SELECT count(*) n FROM '+table).first()).n)));
 const unrelatedBefore=await counts();assert.deepEqual(unrelatedBefore,excluded.map(()=>0));
 const visibleStatuses=()=>page.evaluate(()=>{
   const nodes=[...document.querySelectorAll('#studio-status,#studio-error,#save-state,#conflict [role="status"],#conflict [aria-live]')];
   return nodes.filter(el=>!el.closest('[hidden]')&&el.getClientRects().length>0&&getComputedStyle(el).visibility!=='hidden').map(el=>({id:el.id,text:el.textContent.trim()}));
  });
  const isReadingCue=x=>/\b(?:loading|checking|reading|retrieving)\b/i.test(x.text)&&/\bsaved\s+(?:draft|version)\b/i.test(x.text);
  const preReload=await visibleStatuses();
  page.once('dialog',async dialog=>{assert.match(dialog.message(),/Discard the unsaved edits.*reload the saved draft.*selected text will be kept/i);await dialog.accept();});
 holdReload=true;const selectedRead=page.waitForResponse(match('/api/invitations/'+createdId));
 await reload.click();
 try{
  const held=await readSeen;assert.equal(held.status,200);
  const remote=held.body.invitation??held.body;assert.equal(remote.id,createdId);assert.equal(remote.version,winningStored.version);assert.deepEqual(remote.draft,winningStored.draft);
  // Observe only the actual pending interval, without changing clocks or
  // prescribing a deadline. An ordinary read is still outstanding.
  await expect(conflict).toBeVisible();await expect(title).toHaveValue(losingTitle);await expect(mine).toHaveValue(losingTitle);
  await expect(savedText).toHaveValue(savedTitle);await expect(keep).toBeChecked();
  assert.equal(heldReads.length,1);assert.equal(puts.length,2);assert.deepEqual(await snapshot(createdId),winningStored);
  const pending=await visibleStatuses();
  t.diagnostic('Actual pending saved-version read visible status: '+JSON.stringify(pending));
  releaseRead();const delivered=await selectedRead;assert.equal(delivered.status(),200);assert.deepEqual(await delivered.json(),held.body);
  await expect(conflict).toBeHidden();await expect(page.locator('#save-state')).toHaveText('Saved');
  await expect(title).toHaveValue(savedTitle);await expect(description).toHaveValue(savedMessage);
  await expect(page.locator('#editor-draft-version')).toContainText('Saved draft version '+winningStored.version);
  await expect(page.locator('#conflict-retained')).toBeVisible();await expect(page.locator('#conflict-retained-text')).toHaveValue(losingTitle);await expect(page.locator('#conflict-retained-text')).toHaveAttribute('readonly','');
   const settled=await visibleStatuses();
  assert.deepEqual(await snapshot(createdId),winningStored);assert.deepEqual(await counts(),unrelatedBefore);
  assert.equal(heldReads.length,1);assert.equal(puts.length,2);assert.equal(creates.length,1);assert.equal(await count(),1);
  assert.deepEqual(outside,[]);assert.deepEqual(unexpected,[]);assert.deepEqual(errors,[]);
  // Assert the causal UX oracle after successful release so an absent status
  // cannot mask the otherwise unchanged actual read/recovery evidence.
  assert.ok(pending.some(x=>isReadingCue(x)&&!preReload.some(y=>y.id===x.id&&y.text===x.text)), 'Pending conflict reload must newly and visibly announce that the saved draft/version is being read');
   assert.ok(!settled.some(isReadingCue), 'Finished conflict reload must clear any pending reading cue');
 }finally{releaseRead();}
 t.diagnostic('Actual ordinary same-owner conflict held reload, retained text and exact unrelated latest saved value, no extra writes.');
});
