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
import {INVITATION_TEMPLATES} from '../workers/shared/invitations.mjs';

const root=fileURLToPath(new URL('../',import.meta.url)),dist=path.join(root,'dist');
// Actual existing ordinary local app and Worker, no mocked sessions/receipts.
// One disposable fictional account; no authority fault injection, no commerce.
// D02 reviewed occasion scope is distinct from independent design/rights approval.
// New Year catalogue presence is observed but not exercised as a launch design.
// No public delivery/publishing, media, or physical-device acceptance claimed.
test('ordinary native catalogue owner journey for implemented launch categories', {timeout:240000},async t=>{
 let worker,origin,mf,browser;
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
 const email='fictional-template-matrix-owner@example.invalid',password='Fixture-'+randomBytes(16).toString('hex');
 const signup=await worker.fetch(origin+'/api/auth/sign-up/email',{method:'POST',headers:{origin,'content-type':'application/json'},body:JSON.stringify({name:'Fictional Customer',email,password})});assert.equal(signup.status,200);await signup.body?.cancel();
 const mail=await readAuthEmail(bindings,await db.prepare("SELECT * FROM auth_email_outbox WHERE purpose='verify'").first());assert.equal(mail.email,email);
 const verified=await worker.fetch(mail.url,{redirect:'manual'});assert.ok([302,303].includes(verified.status));await verified.body?.cancel();
 const count=async()=>Number((await db.prepare('SELECT count(*) n FROM invitations').first()).n);
 assert.equal(await count(),0);
 assert.ok(process.env.LOCAL_CHROMIUM,'Use designated existing Chromium');
 browser=await chromium.launch({executablePath:process.env.LOCAL_CHROMIUM,headless:true,args:['--no-sandbox','--disable-dev-shm-usage','--mute-audio']});
 const outside=[],unexpected=[],errors=[],creates=[],puts=[],previewReads=[];let createdId=null,allowPreview=false;
 async function context(){
  const ctx=await browser.newContext({viewport:{width:390,height:844},serviceWorkers:'block',reducedMotion:'reduce'});
  contexts.add(ctx);
  await ctx.route('**/*',async route=>{
   const req=route.request(),u=new URL(req.url()),p=u.pathname;
   if(u.origin!==origin){outside.push(u.origin);return route.abort();}
   if(['image','media'].includes(req.resourceType())||/^\/(art|brand|audio|music)\//.test(p))return route.abort();
   if(p.startsWith('/i/')||/\.(?:ics|mp3|wav|ogg|m4a)$/i.test(p)||(/^\/api\//.test(p)&&/\/(?:uploads|media|assets|scene-assets|qr|calendar)(?:\/|$)/.test(p))){unexpected.push(req.method()+' '+p);return route.abort();}
   if(req.method()==='POST'&&p==='/api/auth/sign-in/email')return route.continue();
   if(req.method()==='POST'&&p==='/api/invitations/create-intent'){creates.push(req.postDataJSON());return route.continue();}
   if(req.method()==='PUT'&&createdId&&p==='/api/invitations/'+createdId){
    puts.push(req.postDataJSON());
    return route.continue();
   }
   if(!['GET','HEAD'].includes(req.method())){unexpected.push(req.method()+' '+p);return route.abort();}
   if(p.startsWith('/preview/')){previewReads.push(p);if(!allowPreview||p!=='/preview/'+createdId+'/'){unexpected.push('GET '+p);return route.abort();}}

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
  const flags={sharedPreviewsEnabled:catalogue.sharedPreviewsEnabled,checkoutEnabled:catalogue.checkoutEnabled,paymentCheckEnabled:catalogue.paymentCheckEnabled,sandboxPrice:catalogue.sandboxPrice,resumeOnly:catalogue.resumeOnly??false};
  t.diagnostic('Actual ordinary catalogue flags: '+JSON.stringify(flags));
  assert.deepEqual(flags,{sharedPreviewsEnabled:false,checkoutEnabled:false,paymentCheckEnabled:false,sandboxPrice:null,resumeOnly:false});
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

 const selector=page.locator('#template-select'),form=page.locator('#draft-form'),title=form.locator('[name=title]');
 const status=page.locator('#save-state'),version=page.locator('#editor-draft-version'),preview=page.locator('#private-preview');
 const labels={wedding:'Wedding',birthday:'Birthday',housewarming:'Housewarming','baby-shower':'Baby shower','new-year':'New Year'};
 const registry=Object.values(INVITATION_TEMPLATES);
 const declared=await selector.locator('optgroup option').evaluateAll(options=>options.map(o=>({id:o.value,name:o.textContent,group:o.parentElement.label})));
 assert.deepEqual(declared.map(x=>x.id).sort(),registry.map(x=>x.id).sort());
 for(const x of declared){const r=INVITATION_TEMPLATES[x.id];assert.equal(x.name,r.name);assert.equal(x.group,labels[r.category]);}
 t.diagnostic('Actual catalogue groups verified: '+JSON.stringify(Object.fromEntries([...new Set(declared.map(x=>x.group))].map(g=>[g,declared.filter(x=>x.group===g).length]))));
 const chosen=registry.filter(x=>x.category!=='new-year');
 const before=await count();
 const excluded=['payment_orders','payment_captures','entitlements','publication_jobs','publication_live','preview_grants','media'];
 const rowCounts=async()=>Promise.all(excluded.map(async table=>Number((await db.prepare('SELECT count(*) n FROM '+table).first()).n)));
 const unrelated=await rowCounts();assert.deepEqual(unrelated,excluded.map(()=>0));
 const saved=[];
 for(const design of chosen){
  await expect(selector).toBeEnabled();
  await selector.selectOption(design.id);await expect(selector).toHaveValue(design.id);
  const createResponse=page.waitForResponse(match('/api/invitations/create-intent','POST'));
  await page.locator('#create-submit').click();const created=await createResponse;assert.equal(created.status(),201);
  const row=await created.json();createdId=row.id;assert.ok(createdId);assert.equal(row.draft.templateId,design.id);
  assert.equal(creates.at(-1).templateId,design.id);assert.equal(creates.at(-1).expectedOwnerId,empty.ownerId);
  const baseline=await snapshot(createdId);assert.equal(baseline.owner,empty.ownerId);assert.equal(baseline.templateId,design.id);assert.deepEqual(baseline.draft,row.draft);
  await expect(form).toBeVisible();await expect(page.locator('#chosen-template')).toHaveText(['housewarming','baby-shower'].includes(design.category)?design.name+' · '+labels[design.category]:design.name);
  await expect(status).toHaveText('Saved');
  assert.equal(await form.locator('input[name*=rsvp i], input[name*=attendance i]').count(),0);
  const wording='Fictional celebration for '+design.name;
  const response=page.waitForResponse(match('/api/invitations/'+createdId,'PUT'));
  await title.fill(wording);await page.locator('#draft-save-primary').click();
  const ack=await response;assert.equal(ack.status(),200);const body=await ack.json();
  const committed=await snapshot(createdId);assert.equal(committed.version,baseline.version+1);assert.deepEqual(committed.draft,{...baseline.draft,title:wording});assert.equal(body.version,committed.version);
  await expect(status).toHaveText('Saved');await expect(version).toContainText('Saved draft version '+committed.version);
  await page.goto(origin+'/app/?invitation='+createdId,{waitUntil:'domcontentloaded'});await expect(title).toHaveValue(wording);await expect(status).toHaveText('Saved');
  await expect(page.locator('#chosen-template')).toHaveText(['housewarming','baby-shower'].includes(design.category)?design.name+' · '+labels[design.category]:design.name);await expect(version).toContainText('Saved draft version '+committed.version);
  allowPreview=true;
  const previewResponse=first.waitForEvent('response',{predicate:match('/preview/'+createdId+'/')});
  const opened=first.waitForEvent('page');await preview.click();const tab=await opened;tab.on('pageerror',e=>errors.push(e.message));
  const native=await previewResponse;assert.equal(native.status(),200);await tab.waitForLoadState('domcontentloaded');
  await expect(tab.locator('h1')).toHaveText(wording);await expect(tab.locator('html')).toHaveAttribute('data-template',design.id);
  assert.equal(await tab.locator('audio,video').count(),0);assert.equal(await tab.locator('input[name*=rsvp i],input[name*=attendance i]').count(),0);
  assert.ok(await tab.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await tab.close();allowPreview=false;assert.deepEqual(await snapshot(createdId),committed);
  saved.push({id:createdId,design:design.id,version:committed.version,title:wording});
  t.diagnostic('Actual native ordinary catalogue/save/reopen/private preview '+design.id+' PASS');
  await page.goto(origin+'/app/',{waitUntil:'domcontentloaded'});
 }
 assert.equal(await count(),before+chosen.length);assert.equal(new Set(saved.map(x=>x.id)).size,chosen.length);
 assert.equal(creates.length,chosen.length);assert.equal(puts.length,chosen.length);
 assert.equal(previewReads.length,chosen.length);
 assert.deepEqual(await rowCounts(),unrelated);assert.deepEqual(outside,[]);assert.deepEqual(unexpected,[]);assert.deepEqual(errors,[]);
 t.diagnostic('Exact owner workflow matrix '+JSON.stringify({designs:saved.map(x=>x.design),drafts:saved.length,saves:puts.length,privatePreviews:previewReads.length,otherRows:unrelated}));
});
