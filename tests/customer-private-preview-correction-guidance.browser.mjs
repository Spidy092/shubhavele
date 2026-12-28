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
test('Ordinary private-preview field correction instruction no longer persists after acknowledged valid save', {timeout:120000},async t=>{
 let worker,origin,mf,browser,releaseAck,observeAck;
 const waitRelease=new Promise(r=>{releaseAck=r;}),ackSeen=new Promise(r=>{observeAck=r;});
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
  releaseAck();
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
 const email='preview-correction-guidance-owner@example.invalid',password='Fixture-'+randomBytes(16).toString('hex');
 const signup=await worker.fetch(origin+'/api/auth/sign-up/email',{method:'POST',headers:{origin,'content-type':'application/json'},body:JSON.stringify({name:'Fictional Customer',email,password})});assert.equal(signup.status,200);await signup.body?.cancel();
 const mail=await readAuthEmail(bindings,await db.prepare("SELECT * FROM auth_email_outbox WHERE purpose='verify'").first());assert.equal(mail.email,email);
 const verified=await worker.fetch(mail.url,{redirect:'manual'});assert.ok([302,303].includes(verified.status));await verified.body?.cancel();
 const count=async()=>Number((await db.prepare('SELECT count(*) n FROM invitations').first()).n);
 assert.equal(await count(),0);
 assert.ok(process.env.LOCAL_CHROMIUM,'Use designated existing Chromium');
 browser=await chromium.launch({executablePath:process.env.LOCAL_CHROMIUM,headless:true,args:['--no-sandbox','--disable-dev-shm-usage','--mute-audio']});
 const outside=[],unexpected=[],errors=[],creates=[],puts=[],previewRequests=[];let createdId=null;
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
     const actual=await route.fetch({maxRedirects:0,maxRetries:0});
     const body=await actual.json();observeAck({status:actual.status(),body});
     await waitRelease;return route.fulfill({response:actual});
    }
   }
   if(!['GET','HEAD'].includes(req.method())){unexpected.push(req.method()+' '+p);return route.abort();}
   if(p.startsWith('/preview/')){previewRequests.push(p);return route.abort();}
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

 const form=page.locator('#draft-form'),title=form.locator('[name=title]'),date=form.locator('[name=eventDate]'),link=page.locator('#private-preview'),feedback=page.locator('#private-preview-feedback'),wording='Fictional corrected invitation date';
 const oldMessage='Preview didn’t open. Correct the highlighted field before trying again.';
 await expect(form).toBeVisible();await expect(page.locator('#save-state')).toHaveText('Saved');
 await expect(link).toHaveAttribute('href','/preview/'+createdId+'/');
 // Current existing ordinary invalid-date correction, before any preview action.
 await date.fill('10000-01-01');await expect(date).toHaveValue('10000-01-01');await expect(date).toHaveAttribute('aria-invalid','true');
 const associated=await date.getAttribute('aria-describedby');assert.ok(associated);
 await expect(page.locator('#'+associated)).toBeVisible();await expect(page.locator('#'+associated)).toContainText(/date.*four-digit.*9999/i);
 await title.fill(wording);await expect(page.locator('#save-state')).toHaveText('Not saved');
 assert.equal(puts.length,0);assert.deepEqual(await snapshot(createdId),baseline);
 const openedPages=[];first.on('page',p=>openedPages.push(p));
 await link.press('Enter');await expect(date).toBeFocused();
 await expect(feedback).toBeVisible();await expect(feedback).toHaveText(oldMessage);
 const refused={feedback:await feedback.textContent(),visible:await feedback.isVisible(),dateFocused:await date.evaluate(e=>e===document.activeElement),popupEvents:openedPages.length,previewRequests:previewRequests.length,putCount:puts.length};
 t.diagnostic('PREVIEW_CORRECTION_REFUSED '+JSON.stringify(refused));
 assert.equal(refused.popupEvents,0);assert.equal(refused.previewRequests,0);assert.equal(refused.putCount,0);assert.deepEqual(await snapshot(createdId),baseline);
 // One exact ordinary correction CAS; no second activation of preview.
 const ack=page.waitForResponse(match('/api/invitations/'+createdId,'PUT'));
 await date.fill('2028-02-29');await expect(date).not.toHaveAttribute('aria-invalid','true');await expect(page.locator('#'+associated)).toBeHidden();
 await page.getByRole('button',{name:'Save changes',exact:true}).click();
 let heldTimer,held;
 try{held=await Promise.race([ackSeen,new Promise((_,reject)=>{heldTimer=setTimeout(()=>reject(Error('Native correction ACK not observed')),10000);})]);}
 finally{clearTimeout(heldTimer);}
 assert.equal(held.status,200);assert.equal(held.body.version,baseline.version+1);
 const heldRow=await snapshot(createdId);assert.equal(heldRow.version,baseline.version+1);
 assert.deepEqual(held.body.draft,heldRow.draft);assert.deepEqual(heldRow.draft,{...baseline.draft,title:wording,eventDate:'2028-02-29'});
 await expect(page.locator('#save-state')).toHaveText('Saving…');
 await expect(page.locator('#editor-draft-version')).toContainText('Saved draft version '+baseline.version);
 await expect(feedback).toBeVisible();await expect(feedback).toHaveText(oldMessage);
 assert.equal(puts.length,1);assert.equal(openedPages.length,0);assert.equal(previewRequests.length,0);
 t.diagnostic('PREVIEW_CORRECTION_ACK_HELD '+JSON.stringify({feedback:await feedback.textContent(),visible:await feedback.isVisible(),save:await page.locator('#save-state').textContent(),committedVersion:heldRow.version,putCount:puts.length,popupEvents:openedPages.length,previewRequests:previewRequests.length}));
 releaseAck();
 const savedResponse=await ack;assert.equal(savedResponse.status(),200);const saved=await savedResponse.json();assert.deepEqual(saved,held.body);
 await expect(page.locator('#save-state')).toHaveText('Saved');await expect(page.locator('#editor-draft-version')).toContainText('Saved draft version '+(baseline.version+1));
 const persisted=await snapshot(createdId);assert.equal(persisted.version,baseline.version+1);assert.equal(saved.version,persisted.version);
 assert.deepEqual(saved.draft,persisted.draft);assert.deepEqual(persisted.draft,{...baseline.draft,title:wording,eventDate:'2028-02-29'});assert.equal(puts.length,1);
 await expect(title).toHaveValue(wording);await expect(date).toHaveValue('2028-02-29');await expect(date).not.toHaveAttribute('aria-invalid','true');
 await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
 const corrected={feedback:await feedback.textContent(),visible:await feedback.isVisible(),saved:await page.locator('#save-state').textContent(),savedVersion:persisted.version,dateInvalid:await date.getAttribute('aria-invalid'),dateNoticeVisible:await page.locator('#'+associated).isVisible(),popupEvents:openedPages.length,previewRequests:previewRequests.length,putCount:puts.length};
 t.diagnostic('PREVIEW_CORRECTION_ACKNOWLEDGED '+JSON.stringify(corrected));
 assert.equal(await count(),1);assert.equal(creates.length,1);assert.equal(puts.length,1);assert.equal(openedPages.length,0);assert.deepEqual(previewRequests,[]);
 assert.equal(Number((await db.prepare('SELECT count(*) n FROM payment_orders').first()).n),0);assert.equal(Number((await db.prepare('SELECT count(*) n FROM publication_live').first()).n),0);
 assert.deepEqual(outside,[]);assert.deepEqual(unexpected,[]);assert.deepEqual(errors,[]);
 // Inspect only this prior preview instruction after the genuine current save.
 // Do not require any particular new copy or actually open a preview.
 assert.equal(corrected.visible&&corrected.feedback===oldMessage,false,'Prior preview field-correction instruction must not remain visible after acknowledged valid repair');
});
