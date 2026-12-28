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
test('Native ordinary section undo remains truthful after a deleted slot is refilled', {timeout:120000},async t=>{
 let worker,origin,mf,browser;
 const outbound=[],contexts=new Set();
 const types={'.html':'text/html; charset=utf-8','.js':'text/javascript','.mjs':'text/javascript','.css':'text/css','.woff2':'font/woff2','.woff':'font/woff'};
 const server=createServer(async(req,res)=>{
  try{
   const u=new URL(req.url,origin);
   if(u.pathname.startsWith('/api/')){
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
 const email='undo-capacity-owner@example.invalid',password='Fixture-'+randomBytes(16).toString('hex');
 const signup=await worker.fetch(origin+'/api/auth/sign-up/email',{method:'POST',headers:{origin,'content-type':'application/json'},body:JSON.stringify({name:'Fictional Customer',email,password})});assert.equal(signup.status,200);await signup.body?.cancel();
 const mail=await readAuthEmail(bindings,await db.prepare("SELECT * FROM auth_email_outbox WHERE purpose='verify'").first());assert.equal(mail.email,email);
 const verified=await worker.fetch(mail.url,{redirect:'manual'});assert.ok([302,303].includes(verified.status));await verified.body?.cancel();
 const count=async()=>Number((await db.prepare('SELECT count(*) n FROM invitations').first()).n);
 assert.equal(await count(),0);
 assert.ok(process.env.LOCAL_CHROMIUM,'Use designated existing Chromium');
 browser=await chromium.launch({executablePath:process.env.LOCAL_CHROMIUM,headless:true,args:['--no-sandbox','--disable-dev-shm-usage','--mute-audio']});

 // Seed 32 disposable text sections through the actual authenticated native API,
 // as in the existing native section-pointer fixture. Browser login is separate.
 const post=(url,data,cookie)=>worker.fetch(origin+url,{method:'POST',redirect:'manual',headers:{origin,'content-type':'application/json',...(cookie?{cookie}:{})},body:JSON.stringify(data)});
 const json=async(response,status)=>{assert.equal(response.status,status,await response.clone().text());return response.json();};
 const signed=await post('/api/auth/sign-in/email',{email,password});
 assert.equal(signed.status,200);
 const cookie=signed.headers.getSetCookie().find(h=>h.includes('better-auth.session_token=')).split(';')[0];await signed.body?.cancel();
 const session=await json(await worker.fetch(origin+'/api/auth/get-session',{headers:{cookie}}),200);
 assert.equal(session.user.emailVerified,true);assert.equal(session.user.email,email);
 const created=await json(await post('/api/invitations',{templateId:'classic-ivory'},cookie),201);
 const api='/api/invitations/'+created.id;
 const seed=Array.from({length:32},(_,i)=>({id:'section-'+(i+1),type:'text',enabled:i!==1,title:'Fictional section '+(i+1),text:'Fictional wording '+(i+1)}));
 const saved=await json(await worker.fetch(origin+api,{method:'PUT',headers:{origin,cookie,'content-type':'application/json'},body:JSON.stringify({version:created.version,draft:{...created.draft,title:'Fictional full text draft',sections:seed}})}),200);
 const snapshot=async()=>{const row=await db.prepare('SELECT owner_id,template_id,draft_version AS version,draft FROM invitations WHERE id=?').bind(created.id).first();assert.equal(row.owner_id,session.user.id);assert.equal(row.template_id,'classic-ivory');return {version:row.version,draft:JSON.parse(row.draft)};};
 const original=await snapshot();assert.equal(original.version,saved.version);assert.deepEqual(original.draft,saved.draft);assert.deepEqual(original.draft.sections.map(s=>s.id),seed.map(s=>s.id));assert.equal(original.draft.sections.length,32);
 const outside=[],unexpected=[],errors=[],puts=[];
 const ctx=await browser.newContext({viewport:{width:390,height:844},serviceWorkers:'block',reducedMotion:'reduce'});contexts.add(ctx);
 await ctx.route('**/*',async route=>{
  const req=route.request(),u=new URL(req.url()),p=u.pathname;
  if(u.origin!==origin){outside.push(u.origin);return route.abort();}
  if(['image','media'].includes(req.resourceType())||/^\/(art|brand|audio|music)\//.test(p))return route.abort();
  if(p.startsWith('/i/')||p.startsWith('/preview/')||/\.(?:ics|mp3|wav|ogg|m4a)$/i.test(p)||(/^\/api\//.test(p)&&/\/(?:uploads|media|assets|scene-assets|qr|calendar)(?:\/|$)/.test(p))){unexpected.push(req.method()+' '+p);return route.abort();}
  if(req.method()==='POST'&&p==='/api/auth/sign-in/email')return route.continue();
  if(req.method()==='PUT'&&p===api){puts.push(req.postDataJSON());if(puts.length<=4)return route.continue();}
  if(!['GET','HEAD'].includes(req.method())){unexpected.push(req.method()+' '+p);return route.abort();}
  return route.continue();
 });
 const page=await ctx.newPage();page.on('pageerror',e=>errors.push(e.message));
 const match=(p,m='GET')=>r=>new URL(r.url()).pathname===p&&r.request().method()===m;
 const catalogue=page.waitForResponse(match('/api/templates'));await page.goto(origin+'/app/');assert.equal((await catalogue).status(),200);
 await expect(page.locator('#auth-form [name=email]')).toBeVisible();
 await page.locator('#auth-form [name=email]').fill(email);await page.locator('#auth-form [name=password]').fill(password);
 const login=page.waitForResponse(match('/api/auth/sign-in/email','POST')),listed=page.waitForResponse(match('/api/invitations'));
 await page.locator('#auth-submit').click();assert.equal((await login).status(),200);
 const listResponse=await listed;assert.equal(listResponse.status(),200);const body=await listResponse.json();assert.equal(body.ownerId,session.user.id);assert.equal(body.invitations.length,1);assert.equal(body.invitations[0].id,created.id);
 const opened=page.waitForResponse(match(api));await page.getByRole('button',{name:'Fictional full text draft',exact:true}).click();assert.equal((await opened).status(),200);
 const cards=page.locator('#section-list > [data-section]'),undo=page.getByRole('button',{name:'Undo section deletion',exact:true}),status=page.locator('#section-undo-status');
 const removedId=seed[1].id,removed=cards.locator('xpath=self::*[@data-section="'+removedId+'"]');
 const assertVersion=async version=>{await expect(page.locator('#save-state')).toHaveText('Saved');await expect(page.locator('#editor-draft-version')).toContainText('Saved draft version '+version);};
 await expect(cards).toHaveCount(32);await assertVersion(original.version);await expect(undo).toBeHidden();
 let revision=original.version;
 const ack=async action=>{const pending=page.waitForResponse(match(api,'PUT'));await action();const response=await pending;assert.equal(response.status(),200);const accepted=await response.json();revision++;assert.equal(accepted.version,revision);await assertVersion(revision);const read=await snapshot();assert.equal(read.version,revision);assert.deepEqual(read.draft,accepted.draft);return read;};
 const remove=async()=>{page.once('dialog',d=>d.accept());return ack(()=>removed.locator('[data-action="section-remove"]').press('Enter'));};
 const without=original.draft.sections.filter(s=>s.id!==removedId);
 // Control: below the cap, the exact existing Undo and focus/action still work.
 const deleted=await remove();await expect(cards).toHaveCount(31);assert.deepEqual(deleted.draft,{...original.draft,sections:without});
 await expect(undo).toBeVisible();await expect(undo).toBeEnabled();await expect(undo).toBeFocused();
 await expect(status).toContainText('You can undo it in this tab');
 const restored=await ack(()=>undo.press('Enter'));await expect(cards).toHaveCount(32);await expect(undo).toBeHidden();
 assert.deepEqual(restored.draft,original.draft);await expect(removed.locator('[data-field="title"]')).toBeFocused();
 const deletedAgain=await remove();assert.deepEqual(deletedAgain.draft,deleted.draft);await expect(cards).toHaveCount(31);await expect(undo).toBeEnabled();
 await page.locator('#add-section [name="type"]').selectOption('text');
 const refilled=await ack(()=>page.getByRole('button',{name:'Add section',exact:true}).click());await expect(cards).toHaveCount(32);
 const newSection=refilled.draft.sections.at(-1);assert.equal(newSection.type,'text');assert.notEqual(newSection.id,removedId);assert.ok(!without.some(s=>s.id===newSection.id));assert.deepEqual(refilled.draft,{...original.draft,sections:[...without,newSection]});
 await expect(undo).toBeVisible();
 const receipt={count:await cards.count(),disabled:await undo.isDisabled(),status:await status.innerText(),acknowledgedRevision:revision,putCount:puts.length};
 t.diagnostic(JSON.stringify(receipt));
 // Negative baseline must show the actual contradictory enabled/advertised Undo
 // after verified refill; do not activate a disabled/held control or force clicks.
 assert.equal(puts.length,4);
 assert.deepEqual(await snapshot(),refilled);assert.equal(await count(),1);
 assert.equal(Number((await db.prepare('SELECT count(*) n FROM payment_orders').first()).n),0);assert.equal(Number((await db.prepare('SELECT count(*) n FROM publication_live').first()).n),0);
 assert.deepEqual(outside,[]);assert.deepEqual(unexpected,[]);assert.deepEqual(errors,[]);
 await expect(undo).toBeDisabled();
 await expect(status).toHaveText('Undo is unavailable because this draft already has 32 sections. Deleting another section replaces the last deletion you can undo.');
 await expect(undo).toHaveAccessibleDescription(await status.innerText());
 assert.deepEqual(await snapshot(),refilled);assert.equal(puts.length,4);
});
