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
test('Current ordinary Customer catalogue, one created draft, confirmed save, fresh profile and private preview', {timeout:120000},async t=>{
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
 const email='continuous-owner@example.invalid',password='Fixture-'+randomBytes(16).toString('hex');
 const signup=await worker.fetch(origin+'/api/auth/sign-up/email',{method:'POST',headers:{origin,'content-type':'application/json'},body:JSON.stringify({name:'Fictional Customer',email,password})});assert.equal(signup.status,200);await signup.body?.cancel();
 const mail=await readAuthEmail(bindings,await db.prepare("SELECT * FROM auth_email_outbox WHERE purpose='verify'").first());assert.equal(mail.email,email);
 const verified=await worker.fetch(mail.url,{redirect:'manual'});assert.ok([302,303].includes(verified.status));await verified.body?.cancel();
 const count=async()=>Number((await db.prepare('SELECT count(*) n FROM invitations').first()).n);
 assert.equal(await count(),0);
 assert.ok(process.env.LOCAL_CHROMIUM,'Use designated existing Chromium');
 browser=await chromium.launch({executablePath:process.env.LOCAL_CHROMIUM,headless:true,args:['--no-sandbox','--disable-dev-shm-usage','--mute-audio']});
 const outside=[],unexpected=[],errors=[],creates=[],puts=[];let createdId=null;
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
   if(req.method()==='PUT'&&createdId&&p==='/api/invitations/'+createdId){puts.push(req.postDataJSON());if(puts.length===1)return route.continue();}
   if(!['GET','HEAD'].includes(req.method())){unexpected.push(req.method()+' '+p);return route.abort();}
   if(p.startsWith('/preview/')&&p!=='/preview/'+createdId+'/'){unexpected.push('GET '+p);return route.abort();}
   return route.continue();
  });
  return ctx;
 }
 const snapshot=async id=>{const row=await db.prepare('SELECT id,owner_id,template_id,draft_version,draft FROM invitations WHERE id=?').bind(id).first();assert.ok(row);return {id:row.id,owner:row.owner_id,templateId:row.template_id,version:row.draft_version,draft:JSON.parse(row.draft)};};
 const match=(p,m='GET')=>r=>new URL(r.url()).pathname===p&&r.request().method()===m;
 async function signIn(page,{fromCatalogue=false}={}){
  page.on('pageerror',e=>errors.push(e.message));
  if(fromCatalogue){
   const home=await page.goto(origin+'/');assert.equal(home.status(),200);
   const choice=page.locator('#collection').getByRole('link',{name:'Customize Naadu',exact:true});await expect(choice).toBeVisible();await expect(choice).toHaveAttribute('href','/app/?template=naadu');
    const signInLink=page.locator('a.account-entry');await expect(signInLink).toHaveAccessibleName('Sign in');await expect(signInLink).toHaveAttribute('href','/app/');
   const actualCatalogue=page.waitForResponse(match('/api/templates'));
   await signInLink.click();await expect(page).toHaveURL(origin+'/app/');
   await assertCatalogue(await actualCatalogue);
  }else{const actualCatalogue=page.waitForResponse(match('/api/templates'));await page.goto(origin+'/app/');await assertCatalogue(await actualCatalogue);}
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
 const first=await context(),page=await first.newPage();
 const empty=await signIn(page,{fromCatalogue:true});assert.deepEqual(empty.invitations,[]);await expect(page.getByText('No invitations yet.',{exact:true})).toBeVisible();
 t.diagnostic('Actual ordinary catalogue and fictional browser sign-in; no saved drafts');
 await page.locator('#template-select').selectOption('naadu');await expect(page.locator('#template-select')).toHaveValue('naadu');
 const createResponse=page.waitForResponse(match('/api/invitations/create-intent','POST'));
 await page.locator('#create-submit').click();const created=await createResponse;assert.equal(created.status(),201);const row=await created.json();createdId=row.id;assert.ok(createdId);assert.equal(row.draft.templateId,'naadu');assert.equal(creates.length,1);assert.equal(creates[0].templateId,'naadu');assert.equal(creates[0].expectedOwnerId,empty.ownerId);assert.equal(await count(),1);
 const baseline=await snapshot(createdId);assert.equal(baseline.owner,empty.ownerId);assert.equal(baseline.templateId,'naadu');assert.equal(baseline.version,row.version);assert.deepEqual(baseline.draft,row.draft);
 const form=page.locator('#draft-form'),title=form.locator('[name=title]'),wording='Fictional Naadu family celebration';
 await expect(form).toBeVisible();await expect(title).toHaveValue(String(row.draft.title??''));await expect(page.locator('#save-state')).toHaveText('Saved');
 const save=page.waitForResponse(match('/api/invitations/'+createdId,'PUT'));
 await title.fill(wording);await page.getByRole('button',{name:'Save changes',exact:true}).click();const ack=await save;assert.equal(ack.status(),200);const saved=await ack.json();
 await expect(page.locator('#save-state')).toHaveText('Saved');await expect(page.locator('#editor-draft-version')).toContainText('Saved draft version '+(baseline.version+1));
 const persisted=await snapshot(createdId);assert.equal(saved.id,createdId);assert.equal(persisted.version,baseline.version+1);assert.equal(saved.version,persisted.version);assert.deepEqual(persisted.draft,saved.draft);assert.equal(persisted.draft.title,wording);assert.deepEqual(persisted.draft,{...baseline.draft,title:wording});assert.equal(puts.length,1);assert.equal(await count(),1);
 t.diagnostic('Exactly one actual create and one confirmed owned save, version '+persisted.version);
 await first.close();contexts.delete(first);
 const fresh=await context(),reopened=await fresh.newPage();assert.equal((await fresh.cookies()).length,0);
 const listed=await signIn(reopened);assert.equal(listed.ownerId,empty.ownerId);assert.equal(listed.invitations.length,1);assert.equal(listed.invitations[0].id,createdId);assert.equal(listed.invitations[0].version,persisted.version);assert.deepEqual(listed.invitations[0].draft,persisted.draft);
 // Observe the application's existing automatic current-owned readbacks;
 // never request a held action or fabricate a result.
 const heldReads=Promise.all([reopened.waitForResponse(match('/api/invitations/'+createdId+'/orders')),reopened.waitForResponse(match('/api/invitations/'+createdId+'/publication'))]);
 const detail=await Promise.all([reopened.waitForResponse(match('/api/invitations/'+createdId)),reopened.locator('#invite-list button[data-id="'+createdId+'"]').click()]);assert.equal(detail[0].status(),200);const readback=await detail[0].json();assert.equal(readback.id,createdId);assert.equal(readback.version,persisted.version);assert.deepEqual(readback.draft,persisted.draft);
 const [ordersResponse,publicationResponse]=await heldReads;
 assert.equal(ordersResponse.status(),200);assert.deepEqual(await ordersResponse.json(),{order:null});
 assert.equal(publicationResponse.status(),200);const publication=await publicationResponse.json();
 const heldPublication={state:publication.state,entitled:publication.entitled,publicId:publication.publicId,publicPath:publication.publicPath,url:publication.url,liveGeneration:publication.liveGeneration,pending:publication.pending};
 t.diagnostic('Actual current-owned held publication: '+JSON.stringify(heldPublication));
 assert.deepEqual(heldPublication,{state:'not-published',entitled:false,publicId:null,publicPath:null,url:null,liveGeneration:0,pending:null});
 const reopenedTitle=reopened.locator('#draft-form [name=title]');await expect(reopenedTitle).toHaveValue(wording);await expect(reopened.locator('#editor-draft-version')).toContainText('Saved draft version '+persisted.version);
 const previewLink=reopened.locator('#private-preview');await expect(previewLink).toHaveAttribute('href','/preview/'+createdId+'/');
 const previewResponse=new Promise(resolve=>fresh.on('response',r=>{if(match('/preview/'+createdId+'/')(r))resolve(r);}));
 const popupPromise=reopened.waitForEvent('popup');await previewLink.click();const popup=await popupPromise;const response=await previewResponse;assert.equal(response.status(),200);await popup.waitForLoadState('domcontentloaded');await expect(popup.locator('body')).toContainText(wording);assert.equal(new URL(popup.url()).pathname,'/preview/'+createdId+'/');
 await popup.close();await reopened.bringToFront();await expect(reopenedTitle).toHaveValue(wording);await expect(reopened.locator('#editor-draft-version')).toContainText('Saved draft version '+persisted.version);
 // Navigate via the existing in-editor section link, without invoking any held control.
 const sharing=reopened.getByRole('link',{name:'Sharing status',exact:true});await expect(sharing).toHaveAttribute('href','#sharing-title');await sharing.click();
 await expect(reopened.locator('#sharing-title')).toBeVisible();
 await expect(reopened.locator('#share-disabled')).toBeVisible();await expect(reopened.locator('#share-disabled')).toHaveText('Shareable previews aren’t enabled here yet.');
 await expect(reopened.locator('#checkout-disabled')).toBeVisible();await expect(reopened.locator('#checkout-disabled')).toHaveText('Checkout isn’t enabled here yet.');
 for(const id of ['share-preview','checkout','checkout-provider','publish','refresh-payment','refresh-publication','review-publication-correction','publication-correction'])await expect(reopened.locator('#'+id)).toBeHidden();
 for(const id of ['preview-list','publication-link'])await expect(reopened.locator('#'+id+' > *')).toHaveCount(0);
 await expect(reopenedTitle).toHaveValue(wording);await expect(reopened.locator('#editor-draft-version')).toContainText('Saved draft version '+persisted.version);
 t.diagnostic('Actual Sharing status: preview sharing and checkout unavailable, no held action or public link exposed; saved draft retained');
 assert.deepEqual(await snapshot(createdId),persisted);assert.equal(await count(),1);assert.equal(creates.length,1);assert.equal(puts.length,1);
 assert.equal(Number((await db.prepare('SELECT count(*) n FROM payment_orders').first()).n),0);assert.equal(Number((await db.prepare('SELECT count(*) n FROM publication_live').first()).n),0);
 assert.deepEqual(outside,[]);assert.deepEqual(unexpected,[]);assert.deepEqual(errors,[]);
 t.diagnostic('Fresh local browser sign-in and saved-list reopen same exact ID/version; genuine private preview then return, no lost edits or extra writes');
});
