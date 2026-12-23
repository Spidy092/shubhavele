import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomUUID } from 'node:crypto';
import { build } from 'esbuild';
import { Miniflare, convertV4MiniflareOptions } from 'miniflare';
import { chromium, expect } from '@playwright/test';
import { currentTemplatePins } from '../workers/application/template-version.mjs';

const root=fileURLToPath(new URL('../',import.meta.url));
const dist=path.join(root,'dist');
const types={'.html':'text/html; charset=utf-8','.css':'text/css','.js':'text/javascript','.woff2':'font/woff2','.webp':'image/webp','.svg':'image/svg+xml'};
const owner='synthetic-a01-owner';
const fakeAssets='https://assets.at-a01.invalid';

test('AT-A01 Nam Mane: housewarming wording, no attendance, and hidden optional content survive reopening and publication', {timeout:90000},async t=>{
 const server=http.createServer();let mf,browser;
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 const origin='http://127.0.0.1:'+server.address().port;
 const external=[],blocked=[],writes=[];
 t.after(async()=>{await browser?.close();await mf?.dispose();await new Promise(resolve=>{server.close(resolve);server.closeAllConnections();});});
 const {outputFiles}=await build({
  stdin:{resolveDir:root,contents:`
   import { createApp } from './workers/application/index.mjs';
   const app=createApp({getIdentity:async r=>r.headers.get('cookie')==='at-a01=${owner}'?
    {id:'${owner}',email:'owner@example.invalid',name:'Synthetic owner',emailVerified:true,membershipEmailVerified:true}:null});
   export default {async fetch(r,env,ctx) {
    if(new URL(r.url).pathname==='/__fixture/tick'){
     const pending=[];await app.scheduled({},env,{waitUntil(p){pending.push(p)}});await Promise.all(pending);return Response.json({ok:true});
    }
    return app.fetch(r,env,ctx);
   }};`},
  bundle:true,write:false,platform:'browser',format:'esm',
  conditions:['workerd','worker','module'],external:['node:*','cloudflare:*'],
 });
 mf=new Miniflare(convertV4MiniflareOptions({cf:false,workers:[
  {name:'a01-application',compatibilityDate:'2026-12-01',compatibilityFlags:['nodejs_compat'],
   bindings:{APP_ORIGIN:origin,APP_ENV:'development',MAX_UPLOAD_BYTES:'500000',MAX_IMAGE_DIMENSION:'1000',MAX_IMAGES_PER_INVITATION:'3',PUBLIC_ASSET_ORIGIN:fakeAssets},
   modules:[{type:'ESModule',path:'at-a01.mjs',contents:outputFiles[0].text}],outboundService:'a01-deny',
   d1Databases:{DB:'a01-test-db'},r2Buckets:{DRAFTS:'a01-drafts',PUBLISHED_HTML:'a01-live',PUBLIC_ASSETS:'a01-assets'}},
  {name:'a01-delivery',compatibilityDate:'2026-12-01',modules:[{type:'ESModule',path:'delivery.mjs',contents:await fs.readFile(path.join(root,'workers/delivery/index.mjs'),'utf8')}],
   outboundService:'a01-deny',r2Buckets:{PUBLISHED_HTML:'a01-live'}},
  {name:'a01-deny',compatibilityDate:'2026-12-01',modules:true,script:'export default { fetch(r, env) {return env.RECORD.fetch(r)} }',
   serviceBindings:{RECORD(request){external.push(new URL(request.url).hostname);return new Response(null,{status:502});}}},
 ]}));
 const app=await mf.getWorker('a01-application'),delivery=await mf.getWorker('a01-delivery');
 const db=await mf.getD1Database('DB','a01-application'), assets=await mf.getR2Bucket('PUBLIC_ASSETS','a01-application');
 const liveBucket=await mf.getR2Bucket('PUBLISHED_HTML','a01-application');
 const dir=path.join(root,'workers/application/migrations');
 for(const file of (await fs.readdir(dir)).sort()) {
  const sql=(await fs.readFile(path.join(dir,file),'utf8')).replace(/^\s*--.*$/gm,'');
  await db.batch(sql.split(';').map(s=>s.trim()).filter(Boolean).map(s=>db.prepare(s)));
 }
 const native=(pathname,{method='GET',json,actor=owner}={})=>app.fetch(origin+pathname,{method,redirect:'manual',
  headers:{...(actor?{cookie:'at-a01='+actor}:{}),...(['GET','HEAD'].includes(method)?{}:{origin}),'Content-Type':'application/json'},
  ...(json?{body:JSON.stringify(json)}:{})});
 async function out(response,status){assert.equal(response.status,status,await response.clone().text());return response.json();}
 let detail='';
 const read=()=>native(detail).then(r=>out(r,200));
 const tick=async()=>assert.deepEqual(await out(await app.fetch(origin+'/__fixture/tick'),200),{ok:true});
 server.on('request',async (req,res)=>{
  try {
   const url=new URL(req.url,origin),name=url.pathname;
   if(url.origin!==origin)return res.writeHead(404).end();
   if(name==='/api/auth/capabilities'||name==='/api/auth/get-session'){
    if(req.method!=='GET'){blocked.push(req.method+' '+name);return res.writeHead(405).end();}
    const data=name.endsWith('/capabilities')?{google:false,password:true}:req.headers.cookie==='at-a01='+owner?
      {user:{id:owner,email:'owner@example.invalid',emailVerified:true},session:{}}:null;
    return res.writeHead(200,{'Content-Type':'application/json','Cache-Control':'no-store'}).end(JSON.stringify(data));
   }
   if(name.startsWith('/api/')||name.startsWith('/preview/')||name.startsWith('/i/')){
    if(!['GET','HEAD'].includes(req.method)){
     if(!((req.method==='PUT'&&name===detail)||(req.method==='POST'&&(name==='/api/invitations'||(detail&&name===detail+'/publish'))))){
      blocked.push(req.method+' '+name);return res.writeHead(405).end();
     }
     writes.push(req.method+' '+name);
    }
    const chunks=[];for await(const chunk of req)chunks.push(chunk);
    const worker=name.startsWith('/i/')?delivery:app;
    const response=await worker.fetch(url,{method:req.method,headers:req.headers,redirect:'manual',...(chunks.length?{body:Buffer.concat(chunks)}:{})});
    return res.writeHead(response.status,Object.fromEntries(response.headers)).end(Buffer.from(await response.arrayBuffer()));
   }
   const file=path.resolve(dist,'.'+decodeURIComponent(name)+(name.endsWith('/')?'index.html':''));
   if(!file.startsWith(dist+path.sep))return res.writeHead(404).end();
   const bytes=await fs.readFile(file);
   return res.writeHead(200,{'Content-Type':types[path.extname(file)]||'application/octet-stream'}).end(bytes);
  }catch(e){if(e.code!=='ENOENT')blocked.push(e.name+': '+e.message);return res.writeHead(e.code==='ENOENT'?404:500).end();}
 });
 browser=await chromium.launch({executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE,args:['--no-sandbox','--disable-dev-shm-usage',
  '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE localhost, EXCLUDE 127.0.0.1']});
 const ownerContext=await browser.newContext({viewport:{width:390,height:844},reducedMotion:'reduce'});
 const guestContext=await browser.newContext({viewport:{width:390,height:844},reducedMotion:'reduce'});
 const unknown=[],guestAssetReads=[];
 const routeRequests=context=>context.route('**/*',async route=>{
  const u=new URL(route.request().url());
  if(u.origin===origin||u.protocol==='about:')return route.continue();
  if(context===guestContext&&u.origin===fakeAssets) {
   const key=decodeURIComponent(u.pathname.slice(1));
   guestAssetReads.push(key);
   const object=await assets.get(key);
   return route.fulfill(object?{status:200,contentType:'image/png',body:Buffer.from(await object.arrayBuffer())}:{status:404,body:''});
  }
  unknown.push(u.origin);return route.abort();
 });
 await routeRequests(ownerContext);await routeRequests(guestContext);
 await ownerContext.addCookies([{name:'at-a01',value:owner,url:origin}]);
 const catalogue=await guestContext.newPage();
 await catalogue.goto(origin+'/#collection');
 const collection=catalogue.locator('#collection');
 await collection.getByRole('button',{name:'Housewarming',exact:true}).click();
 const card=collection.locator('article').filter({has:catalogue.getByRole('heading',{name:'Nam Mane',exact:true})});
 await expect(card).toBeVisible();
 await expect(card.getByText('Housewarming',{exact:true})).toBeVisible();
 await expect(card.locator('a[href^="/app/?template="]')).toHaveCount(0);
 await card.getByRole('link',{name:/Open demo/}).click();
 await expect(catalogue).toHaveURL(origin+'/invitations/nam-mane/');
 const opener=catalogue.getByRole('button',{name:'Open the Invitation',exact:true});
 if(await opener.isVisible())await opener.click();
 await expect(catalogue.locator('.nm-cover')).toBeHidden({timeout:12000});
 const noAttendance='[data-rsvp],[data-rsvp-row],[data-rsvp-attend],[data-rsvp-guests],[data-nm-attendance],input[name="meal"]';
 await expect(catalogue.locator(noAttendance)).toHaveCount(0);
 await expect(catalogue.getByRole('heading',{name:'Find Our Home',exact:true})).toBeVisible();
 const wish=catalogue.locator('[data-wish-form]');
 await expect(catalogue.getByRole('heading',{name:'House Blessings',exact:true})).toBeVisible();
 const wishText='Synthetic local-only house blessing A01';
 await wish.getByLabel('Your name').fill('Synthetic demo visitor');
 await wish.getByLabel('Your blessing for the home').fill(wishText);
 const writesBeforeWish=writes.length;
 await wish.getByRole('button',{name:'Add a house blessing (demo)',exact:true}).click();
 await expect(wish.locator('[data-wish-status]')).toContainText('demo only');
 await expect(catalogue.getByText(wishText,{exact:true})).toBeVisible();
 await catalogue.reload();
 await expect(catalogue.getByText(wishText,{exact:true})).toHaveCount(0);
 assert.equal(writes.length,writesBeforeWish);

 const page=await ownerContext.newPage();
 await page.goto(origin+'/app/?template=nam-mane');
 const chooser=page.locator('#template-select');
 await expect(chooser).toHaveValue('nam-mane');
 const templates=await out(await native('/api/templates'),200);
 assert.equal(templates.templates.find(t=>t.id==='nam-mane').category,'housewarming');
 assert.equal(templates.sectionTypes.includes('rsvp'),false);
 const createReply=page.waitForResponse(r=>r.url()===origin+'/api/invitations'&&r.request().method()==='POST');
 await page.getByRole('button',{name:'Create a draft',exact:true}).click();
 const resp=await createReply;
 assert.equal(resp.status(),201,await resp.text());
 const added=await resp.json();
 detail='/api/invitations/'+added.id;
 const preview='/preview/'+added.id+'/';
 assert.equal(added.templateId,'nam-mane');
 assert.equal(added.draft.title,'');
 assert.equal(added.draft.celebrants,'');
 await expect(page.getByRole('heading',{name:'Edit invitation',exact:true})).toBeVisible({timeout:12000});
 await expect(page.locator('#owner-ceremony-panel')).toBeHidden();
 await expect(page.locator(noAttendance)).toHaveCount(0);
 const form=page.locator('#draft-form');
 await expect(form.locator('input[name*="bride"],input[name*="groom"]')).toHaveCount(0);
 const formField=name=>form.locator('[name="'+name+'"]');
 const ownerWording=async()=>({
  context:await page.locator('#chosen-template').textContent(),
  people:await formField('celebrants').evaluate(input=>input.labels[0].textContent.trim()),
 });
 const initialWording=await ownerWording();
 const title='Synthetic new-home invitation A01';
 const hosts='Synthetic A01 hosts · ನಮ್ಮ ಮನೆ';
 const venue='Synthetic A01 new home';
 const optional='Optional visitor note A01';
 const message='Please join us for lunch after the housewarming. Synthetic note A01.';
 await formField('title').fill(title);
 await formField('celebrants').fill(hosts);
 await formField('eventDate').fill('2028-07-20');
 await formField('eventTime').fill('11:00');
 await formField('venue').fill(venue);
 const optionalType=page.locator('#add-section [name="type"]');
 assert.ok(!(await optionalType.locator('option').allTextContents()).some(x=>/rsvp|attendance|guest count/i.test(x)));
 await optionalType.selectOption('note');
 await page.getByRole('button',{name:'Add section',exact:true}).click();
 const section=page.locator('#section-list > [data-section]');
 await expect(section).toHaveCount(1);
 await section.locator('[data-field="title"]').fill(optional);
 await section.locator('[data-field="text"]').fill(message);
 const saveState=page.locator('#save-state');
 async function save(){
  await form.getByRole('button',{name:'Save changes',exact:true}).click();
  await expect(saveState).toHaveText('Saved',{timeout:12000});
 }
 await save();
 const shown=await read(), note=shown.draft.sections[0];
 assert.equal(note.enabled,true);
 assert.equal(note.title,optional);
 assert.equal(note.text,message);
 const shownPreview=await native(preview);
 assert.equal(shownPreview.status,200);
 const before=await shownPreview.text();
 assert.ok(before.includes(optional)&&before.includes(venue));
 await section.getByLabel('Show this section').uncheck();
 await save();
 const hidden=await read();
 assert.deepEqual(hidden.draft.sections[0],{...note,enabled:false});

 // Fixture-only: synthetic paid permission for the exact saved hidden revision; no provider/checkout.
 const revisionId=randomUUID(), orderId='shv_'+randomUUID().replaceAll('-',''),now=Date.now();
 const snapshot={...hidden.draft,_versions:currentTemplatePins('nam-mane')};
 await db.batch([
  db.prepare('INSERT INTO revisions(id,invitation_id,draft_version,snapshot,created_at) VALUES (?,?,?,?,?)').bind(revisionId,added.id,hidden.version,JSON.stringify(snapshot),now),
  db.prepare("INSERT INTO payment_orders(id,invitation_id,revision_id,amount_paisa,currency,provider,idempotency_key,state,created_at,expires_at,paid_at) VALUES (?,?,?,100,'INR','cashfree_sandbox',?,'paid',?,?,?)").bind(orderId,added.id,revisionId,'synthetic-a01-order',now,now+3600000,now),
  db.prepare('INSERT INTO entitlements(invitation_id,order_id,granted_at) VALUES (?,?,?)').bind(added.id,orderId,now),
 ]);
 await page.goto(origin+'/app/?invitation='+added.id);
 await expect(formField('title')).toHaveValue(title);
 await expect(formField('celebrants')).toHaveValue(hosts);
 await expect(formField('venue')).toHaveValue(venue);
 const reopened=await ownerWording();
 assert.deepEqual(reopened,initialWording);
 await expect(section.locator('[data-field="title"]')).toHaveValue(optional);
 await expect(section.locator('[data-field="text"]')).toHaveValue(message);
 await expect(section.getByLabel('Show this section')).not.toBeChecked();
 const previewPage=await ownerContext.newPage();
 const prow=await previewPage.goto(origin+preview);
 assert.equal(prow.status(),200);
 await expect(previewPage.getByRole('heading',{name:'Event details',exact:true})).toBeVisible();
 await expect(previewPage.getByRole('heading',{name:optional,exact:true})).toHaveCount(0);
 await expect(previewPage.getByText(venue,{exact:true})).toBeVisible();
 await expect(previewPage.locator('form')).toHaveCount(0);
 await expect(previewPage.locator(noAttendance)).toHaveCount(0);

 async function publish(button,generation){
  const awaited=page.waitForResponse(r=>r.url()===origin+detail+'/publish'&&r.request().method()==='POST');
  await page.getByRole('button',{name:button,exact:true}).click();
  const queued=await awaited;
  assert.equal(queued.status(),202,await queued.text());
  assert.equal((await queued.json()).generation,generation);
  await tick();
  await page.locator('#refresh-publication').click();
  const live=await out(await native(detail+'/publication'),200);
  assert.equal(live.liveGeneration,generation);
  await expect(page.getByRole('link',{name:'Open permanent invitation',exact:true})).toHaveAttribute('href',new URL(live.url,origin).href);
  return live.url;
 }
 const link=await publish('Publish invitation',1);
 const gp=await guestContext.newPage();
 assert.equal((await gp.goto(origin+link)).status(),200);
 await expect(gp.locator('html')).toHaveAttribute('data-template','nam-mane');
 await expect(gp.getByRole('heading',{name:title,exact:true})).toBeVisible();
 await expect(gp.getByRole('heading',{name:'Event details',exact:true})).toBeVisible();
 await expect(gp.getByText(venue,{exact:true})).toBeVisible();
 await expect(gp.getByText(hosts,{exact:true})).toBeVisible();
 await expect(gp.getByText(optional,{exact:true})).toHaveCount(0);
 await expect(gp.locator('form')).toHaveCount(0);
 await expect(gp.locator(noAttendance)).toHaveCount(0);
 await expect(gp.getByText('Ananya & Kiran',{exact:false})).toHaveCount(0);
 await expect(gp.getByText('House Blessings',{exact:true})).toHaveCount(0);

 await section.getByLabel('Show this section').check();
 await save();
 assert.deepEqual((await read()).draft.sections[0],note);
 await expect(gp.getByText(optional,{exact:true})).toHaveCount(0);
 const same=await publish('Republish saved changes',2);
 assert.equal(same,link);
 assert.equal((await gp.goto(origin+same)).status(),200);
 await expect(gp.getByRole('heading',{name:optional,exact:true})).toBeVisible();
 await expect(gp.getByText(message,{exact:true})).toBeVisible();
 await expect(gp.getByRole('heading',{name:'Event details',exact:true})).toBeVisible();
 await expect(gp.locator('form')).toHaveCount(0);
 await expect(gp.locator(noAttendance)).toHaveCount(0);
 await expect.poll(()=>gp.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
 assert.equal((await db.prepare('SELECT count(*) AS n FROM payment_captures').first()).n,0);
 assert.equal(writes.filter(w=>w.endsWith('/publish')).length,2);
 assert.deepEqual(blocked,[]);assert.deepEqual(external,[]);assert.deepEqual(unknown,[]);
 assert.deepEqual(reopened,{context:'Nam Mane · Housewarming',people:'Housewarming host names (optional)'});
 await chooser.selectOption('naadu');
 const another=page.waitForResponse(r=>r.url()===origin+'/api/invitations'&&r.request().method()==='POST');
 await page.getByRole('button',{name:'Create a draft',exact:true}).click();
 const second=await another;assert.equal(second.status(),201);
 await expect(page.locator('#chosen-template')).toHaveText('Naadu');
 await expect(page.getByLabel('Who are we celebrating?',{exact:true})).toBeVisible();
 await expect(page.getByLabel('Housewarming host names (optional)',{exact:true})).toHaveCount(0);
 t.diagnostic(JSON.stringify({category:'housewarming',template:'nam-mane',ownerWording:reopened,
  hiddenReopened:true,detailsRetained:true,guestFormCount:await gp.locator('form').count(),
  draftVersions:[shown.version,hidden.version,(await read()).version],sameSignedOutLink:link===same,
  demoWishTransient:true,providerCalls:external.length}));
});
