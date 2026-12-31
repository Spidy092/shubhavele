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
const profiles=[
 {name:'mobile-near-thumbnails',viewport:{width:390,height:844},cpu:4,latency:150,download:200000,upload:93750},
];
const routes=['dashboard-editor'];
// Synthetic neutral 506px PNG payloads, padded to actual asset length (metadata
// only). No original artwork bytes, sound or other media are retrieved.
const neutral=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAfoAAAH6CAIAAABgdxkeAAAFgklEQVR42u3UMREAMAgAsVL/GmHACCLYuETCDx9d+QC47ksAYPcA2D0Adg+A3QNg9wDYPQB2D4DdA9g9AHYPgN0DYPcA2D0Adg+A3QNg9wDYPYDdA2D3ANg9AHYPgN0DYPcA2D0Adg+A3QPYPQB2D4DdA2D3ANg9AHYPgN0DYPcA2D2A3QNg9wDYPQB2D4DdA2D3ANg9AHYPgN0D2D0Adg+A3QNg9wDYPQB2D4DdA2D3ANg9gN0DYPcA2D0Adg+A3QNg9wDYPQB2D4DdA9g9AHYPgN0DYPcA2D0Adg+A3QNg9wDYPYDdA2D3ANg9AHYPgN0DYPcA2D0Adg+A3QPYPQB2D4DdA2D3ANg9AHYPgN0DYPcAdg+A3QNg9wDYPQB2D4DdA2D3ANg9AHYPYPcA2D0Adg+A3QNg9wDYPQB2D4DdA2D3AHYPgN0DYPcA2D0Adg+A3QNg9wDYPQB2D2D3ANg9AHYPgN0DYPcA2D0Adg+A3QNg9wB2D4DdA2D3ANg9AHYPgN0DYPcA2D0Adg9g9wDYPQB2D4DdA2D3ANg9AHYPgN0DYPcAdg+A3QNg9wDYPQB2D4DdA2D3ANg9AHYPYPcA2D0Adg+A3QNg9wDYPQB2D4DdA2D3AHYPgN0DYPcA2D0Adg+A3QNg9wDYPQB2D2D3ANg9AHYPgN0DYPcA2D0Adg+A3QPYPQB2D4DdA2D3ANg9AHYPgN0DYPcA2D2A3QNg9wDYPQB2D4DdA2D3ANg9AHYPgN0D2D0Adg+A3QNg9wDYPQB2D4DdA2D3ANg9gN0DYPcA2D0Adg+A3QNg9wDYPQB2D4DdA9g9AHYPgN0DYPcA2D0Adg+A3QNg9wDYPYDdA2D3ANg9AHYPgN0DYPcA2D0Adg+A3QPYPQB2D4DdA2D3ANg9AHYPgN0DYPcA2D2A3QNg9wDYPQB2D4DdA2D3ANg9AHYPgN0D2D0Adg+A3QNg9wDYPQB2D4DdA2D3AHYvAYDdA2D3ANg9AHYPgN0DYPcA2D0Adg9g9wDYPQB2D4DdA2D3ANg9AHYPgN0DYPcAdg+A3QNg9wDYPQB2D4DdA2D3ANg9AHYPYPcA2D0Adg+A3QNg9wDYPQB2D4DdA2D3AHYPgN0DYPcA2D0Adg+A3QNg9wDYPQB2D2D3ANg9AHYPgN0DYPcA2D0Adg+A3QNg9wB2D4DdA2D3ANg9AHYPgN0DYPcA2D0Adg9g9wDYPQB2D4DdA2D3ANg9AHYPgN0DYPcAdg+A3QNg9wDYPQB2D4DdA2D3ANg9AHYPYPcA2D0Adg+A3QNg9wDYPQB2D4DdA9g9AHYPgN0DYPcA2D0Adg+A3QNg9wDYPYDdA2D3ANg9AHYPgN0DYPcA2D0Adg+A3QPYPQB2D4DdA2D3ANg9AHYPgN0DYPcA2D2A3QNg9wDYPQB2D4DdA2D3ANg9AHYPgN0D2D0Adg+A3QNg9wDYPQB2D4DdA2D3ANg9gN0DYPcA2D0Adg+A3QNg9wDYPQB2D4DdA9g9AHYPgN0DYPcA2D0Adg+A3QNg9wDYPYDdA2D3ANg9AHYPgN0DYPcA2D0Adg+A3QPYPQB2D4DdA2D3ANg9AHYPgN0DYPcA2D2A3QNg9wDYPQB2D4DdA2D3ANg9AHYPYPcA2D0Adg+A3QNg9wDYPQB2D4DdA2D3AHYPgN0DYPcA2D0Adg+A3QNg9wDYPQB2D2D3ANg9AHYPgN0DYPcA2D0Adg+A3QNg9wB2D4DdA2D3ANg9AHYPgN0DYPcA2D0Adg9g9wDYPQB2D4DdA2D3ANg9AHYPgN0DYPcAdg+A3QNg9wDYPQB2D4DdA2D3ANg9AHYPYPcA2D0Adg+A3QNg9wDYPQB2D4DdA2D3AHYPgN0DYPcA2D0Adg+A3QOwMZjhBpQXe597AAAAAElFTkSuQmCC','base64');
const targets={lcp:2500,cls:0.1,eventLatency:200};
const types={'.html':'text/html; charset=utf-8','.js':'text/javascript','.mjs':'text/javascript','.css':'text/css','.woff2':'font/woff2','.woff':'font/woff'};

// Actual native #399 local fixture pattern; seed/setup outside all measured
// windows. Real loopback HTTP, actual local Worker and static bytes; no
// production identity, data, service, payment, guest or authority operation.
test('D23 actual nearby artwork scheduling preserves ordinary owner dashboard workflow',{timeout:480000},async t=>{
 let worker,origin,mf,browser,createdId=null,setup=true;
 const contexts=new Set(),outbound=[],outside=[],unexpected=[],errors=[],creates=[],puts=[],samples=[];
 const apiAllowed=new Set(['/api/auth/capabilities','/api/auth/get-session','/api/auth/operator-capabilities','/api/save-date/capabilities','/api/templates','/api/invitations']);
 const server=createServer(async(req,res)=>{
  try{
   const u=new URL(req.url,origin),p=u.pathname,m=req.method;
   if(m==='GET'&&/^\/art\/[a-z0-9-]+\.webp$/i.test(p)){
    const f=path.resolve(dist,'.'+p);assert.ok(f.startsWith(dist+path.sep));const size=(await fs.stat(f)).size;
    const bytes=Buffer.alloc(Math.max(size,neutral.length));neutral.copy(bytes);res.writeHead(200,{'content-type':'image/png','cache-control':'no-store','content-length':bytes.length});res.end(bytes);return;
   }
   const detail=createdId?'/api/invitations/'+createdId:'';
   const ownRead=detail&&[detail,detail+'/orders',detail+'/publication',detail+'/previews'].includes(p);
   const ownPreview=createdId&&p==='/preview/'+createdId+'/';
   const setupWrite=setup&&((m==='POST'&&['/api/auth/sign-in/email','/api/invitations/create-intent'].includes(p))||(m==='PUT'&&p===detail));
   if((m==='GET'&&(apiAllowed.has(p)||ownRead||ownPreview))||setupWrite){
    const chunks=[];for await(const c of req)chunks.push(c);
    const r=await worker.fetch(u.href,{method:m,headers:Object.fromEntries(Object.entries(req.headers).filter(([k])=>k!=='host')),...(m==='GET'?{}:{body:Buffer.concat(chunks)}),redirect:'manual'});
    const h=Object.fromEntries(r.headers);delete h['set-cookie'];const cookies=r.headers.getSetCookie();if(cookies.length)h['set-cookie']=cookies;
    const bytes=Buffer.from(await r.arrayBuffer());
    // Observe the actual successful native create receipt before returning it.
    // This allows only the newly created fictional ID on the next detail GET.
    if(setup&&m==='POST'&&p==='/api/invitations/create-intent'&&r.status===201){const receipt=JSON.parse(bytes.toString('utf8'));assert.ok(receipt.id);assert.equal(createdId,null);createdId=receipt.id;}
    h['cache-control']='no-store';res.writeHead(r.status,h);res.end(bytes);return;
   }
   if(m!=='GET'||(p!=='/'&&p!=='/app/'&&!/^\/app\/[A-Za-z0-9._-]+\.(?:js|css)$/.test(p)&&!/^\/_astro\/[A-Za-z0-9._-]+\.(?:js|css|woff2?)$/.test(p))){unexpected.push(m+' '+p);res.writeHead(404);res.end();return;}
   const f=path.resolve(dist,'.'+p+(p.endsWith('/')?'index.html':''));
   if(!f.startsWith(dist+path.sep)||!types[path.extname(f)])throw Error('Outside static fixture');
   const bytes=await fs.readFile(f);res.writeHead(200,{'content-type':types[path.extname(f)],'cache-control':'no-store','content-length':bytes.length});res.end(bytes);
  }catch(error){unexpected.push('HTTP fixture response failed');if(!res.headersSent)res.writeHead(404);res.end();}
 });
 t.after(async()=>{
  const failures=[];const close=async f=>{try{await f();}catch(e){failures.push(e);}};
  for(const ctx of contexts)await close(()=>ctx.close());if(browser)await close(()=>browser.close());
  if(server.listening)await close(()=>new Promise((r,j)=>{server.closeAllConnections();server.close(e=>e?j(e):r());}));
  if(mf)await close(()=>mf.dispose());
  for(const a of [outbound,outside,unexpected,errors])await close(()=>assert.deepEqual(a,[]));
  if(failures.length)throw new AggregateError(failures,'Native lab cleanup/egress');
 });
 await new Promise((r,j)=>{server.once('error',j);server.listen(0,'127.0.0.1',r);});origin='http://127.0.0.1:'+server.address().port;
 const bindings={APP_ORIGIN:origin,APP_ENV:'development',AUTH_LOCAL_DEV:'true',AUTH_EMAIL_MODE:'capture',BETTER_AUTH_SECRET:randomBytes(32).toString('hex'),AUTH_EMAIL_OUTBOX_KEY:randomBytes(32).toString('hex')};
 const {outputFiles}=await build({stdin:{contents:"import {createApp} from './workers/application/index.mjs';export default createApp();",resolveDir:root},bundle:true,write:false,platform:'browser',format:'esm',conditions:['workerd','worker','module'],external:['node:*','cloudflare:*']});
 mf=new Miniflare(convertV4MiniflareOptions({workers:[{name:'app',modules:true,script:outputFiles[0].text,compatibilityDate:'2026-12-10',compatibilityFlags:['nodejs_compat'],d1Databases:['DB'],r2Buckets:['DRAFTS','PUBLISHED_HTML','PUBLIC_ASSETS'],bindings,outboundService:'deny'},{name:'deny',modules:true,compatibilityDate:'2026-12-10',script:'export default{fetch(req,env){return env.RECORD.fetch(req)}}',serviceBindings:{RECORD(req){outbound.push(new URL(req.url).hostname);return new Response(null,{status:502});}}}]}));
 worker=await mf.getWorker('app');const db=await mf.getD1Database('DB','app');
 for(const name of ['0001_auth.sql','0002_invitations.sql','0003_payments.sql','0004_publication.sql','0005_hosting.sql','0006_commerce.sql']){
  const sql=(await fs.readFile(path.join(root,'workers/application/migrations',name),'utf8')).replace(/^\s*--.*$/gm,'');
  await db.batch(sql.split(/;(?=\s*(?:CREATE|INSERT|ALTER|$))/).map(x=>x.trim()).filter(Boolean).map(x=>db.prepare(x)));
 }
 const email='fictional-lab-roster@example.invalid',password='Fixture-'+randomBytes(16).toString('hex');
 const signup=await worker.fetch(origin+'/api/auth/sign-up/email',{method:'POST',headers:{origin,'content-type':'application/json'},body:JSON.stringify({name:'Fictional Customer',email,password})});assert.equal(signup.status,200);await signup.body?.cancel();
 const mail=await readAuthEmail(bindings,await db.prepare("SELECT * FROM auth_email_outbox WHERE purpose='verify'").first());assert.equal(mail.email,email);
 const verified=await worker.fetch(mail.url,{redirect:'manual'});assert.ok([302,303].includes(verified.status));await verified.body?.cancel();
 const snapshot=async()=>{const row=await db.prepare('SELECT id,owner_id,template_id,draft_version,draft FROM invitations WHERE id=?').bind(createdId).first();assert.ok(row);return {id:row.id,owner:row.owner_id,templateId:row.template_id,version:row.draft_version,draft:JSON.parse(row.draft)};};
 const count=async table=>Number((await db.prepare('SELECT count(*) n FROM '+table).first()).n);
 assert.equal(await count('invitations'),0);
 assert.ok(process.env.LOCAL_CHROMIUM);
 browser=await chromium.launch({executablePath:process.env.LOCAL_CHROMIUM,headless:true,args:['--no-sandbox','--disable-dev-shm-usage','--mute-audio']});
 const closeCtx=async ctx=>{await ctx.close();contexts.delete(ctx);};
 async function context(viewport,storageState,blocked){
  const ctx=await browser.newContext({viewport,serviceWorkers:'block',reducedMotion:'reduce',...(storageState?{storageState}:{})});contexts.add(ctx);
  await ctx.route('**/*',async route=>{
   const req=route.request(),u=new URL(req.url()),p=u.pathname,m=req.method();
   if(u.origin!==origin){outside.push(u.origin);return route.abort();}
   if(req.resourceType()==='image'&&/^\/art\/[a-z0-9-]+\.webp$/i.test(p))return route.continue();
   if(['image','media'].includes(req.resourceType())||/^\/(art|brand|audio|music)\//.test(p)){blocked.push(p);return route.abort();}
   if(m!=='GET'){
    if(setup&&m==='POST'&&p==='/api/auth/sign-in/email')return route.continue();
    if(setup&&m==='POST'&&p==='/api/invitations/create-intent'){creates.push(req.postDataJSON());if(creates.length===1)return route.continue();}
    if(setup&&m==='PUT'&&createdId&&p==='/api/invitations/'+createdId){puts.push(req.postDataJSON());if(puts.length===1)return route.continue();}
    unexpected.push(m+' '+p);return route.abort();
   }
   return route.continue();
  });return ctx;
 }
 const match=(p,m='GET')=>r=>new URL(r.url()).pathname===p&&r.request().method()===m;
 const seed=await context(profiles[0].viewport,null,[]),seedPage=await seed.newPage();seedPage.on('pageerror',e=>errors.push(e.message));
 const cat=seedPage.waitForResponse(match('/api/templates'));await seedPage.goto(origin+'/app/');const catRes=await cat;assert.equal(catRes.status(),200);
 const catalogue=await catRes.json();assert.equal(catalogue.invitationCreateIntentVersion,1);
 assert.deepEqual({share:catalogue.sharedPreviewsEnabled,checkout:catalogue.checkoutEnabled,paymentCheck:catalogue.paymentCheckEnabled,price:catalogue.sandboxPrice},{share:false,checkout:false,paymentCheck:false,price:null});
 await expect(seedPage.locator('#auth-form [name=email]')).toBeVisible();await seedPage.locator('#auth-form [name=email]').fill(email);await seedPage.locator('#auth-form [name=password]').fill(password);
 const login=seedPage.waitForResponse(match('/api/auth/sign-in/email','POST')),initialList=seedPage.waitForResponse(match('/api/invitations'));
 await seedPage.locator('#auth-submit').click();assert.equal((await login).status(),200);const list=await initialList;assert.equal(list.status(),200);const empty=await list.json();assert.deepEqual(empty.invitations,[]);
 await expect(seedPage.locator('#workspace')).toBeVisible();
 await seedPage.locator('#template-select').selectOption('naadu');const creation=seedPage.waitForResponse(match('/api/invitations/create-intent','POST'));
 await seedPage.locator('#create-submit').click();const created=await creation;assert.equal(created.status(),201);const row=await created.json();assert.equal(row.id,createdId);assert.equal(row.draft.templateId,'naadu');assert.equal(await count('invitations'),1);
 const baseline=await snapshot();assert.equal(baseline.owner,empty.ownerId);assert.equal(baseline.id,createdId);assert.deepEqual(baseline.draft,row.draft);
 const wording='Fictional Naadu family celebration';
 await expect(seedPage.locator('#draft-form')).toBeVisible();await expect(seedPage.locator('#save-state')).toHaveText('Saved');
 const save=seedPage.waitForResponse(match('/api/invitations/'+createdId,'PUT'));await seedPage.locator('#draft-form [name=title]').fill(wording);await seedPage.getByRole('button',{name:'Save changes',exact:true}).click();
 const ack=await save;assert.equal(ack.status(),200);const saved=await ack.json();
 const persisted=await snapshot();assert.equal(persisted.version,baseline.version+1);assert.equal(saved.version,persisted.version);assert.deepEqual(persisted.draft,{...baseline.draft,title:wording});assert.deepEqual(saved.draft,persisted.draft);
 await expect(seedPage.locator('#save-state')).toHaveText('Saved');
 const preview=seedPage.locator('#private-preview');const previewPath='/preview/'+createdId+'/';await expect(preview).toHaveAttribute('href',previewPath);
 const cookieState={cookies:(await seed.cookies()).filter(c=>c.domain==='127.0.0.1'),origins:[]};assert.ok(cookieState.cookies.length>0,'Actual local native session cookie created by normal sign-in');
 await closeCtx(seed);setup=false;
 assert.equal(creates.length,1);assert.equal(puts.length,1);assert.equal(await count('payment_orders'),0);assert.equal(await count('publication_live'),0);
 t.diagnostic('D23_SETUP local native verified signup, normal login, one draft create and one acknowledged save outside timing; saved version '+persisted.version+'; no commerce rows. No session or record identifiers logged.');

 function sampledCls(shifts){
  if(shifts===null)return null;
  let max=0,sum=0,start=-Infinity,last=-Infinity;
  for(const s of shifts.filter(e=>!e.hadRecentInput)){if(s.startTime-last>=1000||s.startTime-start>=5000){sum=0;start=s.startTime;}sum+=s.value;max=Math.max(max,sum);last=s.startTime;}return max;
 }
 for(let run=1;run<=3;run++)for(const profile of profiles)for(const routeName of routes){
  const blocked=[],responses=[];
  const ctx=await context(profile.viewport,routeName==='catalogue'?null:cookieState,blocked);
  try{
   await ctx.addInitScript(()=>{
    const raw={lcp:[],shifts:[],events:[],click:null,supported:PerformanceObserver.supportedEntryTypes};
    window.labRaw=raw;
    const observe=(type,receive,options={})=>{if(raw.supported.includes(type))new PerformanceObserver(list=>list.getEntries().forEach(receive)).observe({type,buffered:true,...options});};
    observe('largest-contentful-paint',e=>raw.lcp.push({startTime:e.startTime,renderTime:e.renderTime,loadTime:e.loadTime,size:e.size,tag:e.element?.tagName??null}));
    observe('layout-shift',e=>raw.shifts.push({startTime:e.startTime,value:e.value,hadRecentInput:e.hadRecentInput,sources:e.sources.map(s=>({id:s.node?.id??'',tag:s.node?.nodeName??'',previousY:s.previousRect.y,currentY:s.currentRect.y,previousHeight:s.previousRect.height,currentHeight:s.currentRect.height}))}));
    observe('event',e=>raw.events.push({name:e.name,startTime:e.startTime,duration:e.duration,processingStart:e.processingStart,processingEnd:e.processingEnd,interactionId:e.interactionId}),{durationThreshold:16});
    addEventListener('click',e=>{if(e.isTrusted&&(e.target.closest('#invite-list button')||e.target.closest('[data-filter="birthday"]')))raw.click=performance.now();},true);
   });
   const page=await ctx.newPage();page.on('pageerror',e=>errors.push(e.message));
   const cdp=await ctx.newCDPSession(page);await cdp.send('Network.enable');await cdp.send('Network.setCacheDisabled',{cacheDisabled:true});await cdp.send('Emulation.setCPUThrottlingRate',{rate:profile.cpu});await cdp.send('Network.emulateNetworkConditions',{offline:false,latency:profile.latency,downloadThroughput:profile.download,uploadThroughput:profile.upload});
   const priorities=[];cdp.on('Network.requestWillBeSent',e=>{const u=new URL(e.request.url);if(u.origin===origin&&u.pathname.startsWith('/art/'))priorities.push({path:u.pathname,priority:e.request.initialPriority,at:e.timestamp});});
   cdp.on('Network.responseReceived',e=>{const u=new URL(e.response.url);if(u.origin===origin)responses.push({path:u.pathname.replace(createdId,'<saved-draft>'),status:e.response.status,cache:e.response.fromDiskCache,worker:e.response.fromServiceWorker});});
   // Preview route is a separate cold direct navigation to the genuine href
   // obtained above. Throttling is active before its first document request.
   const target=routeName==='catalogue'?'/':routeName==='dashboard-editor'?'/app/':previewPath;
   const doc=await page.goto(origin+target,{waitUntil:'domcontentloaded'});assert.equal(doc.status(),200);
   let action=null,afterActionMs=null;
   if(routeName==='catalogue'){
    await expect(page.locator('#collection').getByRole('link',{name:'Customize Naadu',exact:true})).toHaveAttribute('href','/app/?template=naadu');
    action=page.locator('#collection button[data-filter="birthday"]');await expect(action).toBeVisible({timeout:45000});await expect(action).toHaveAttribute('aria-pressed','false');
   }else if(routeName==='dashboard-editor'){
    await expect(page.locator('#workspace')).toBeVisible({timeout:45000});action=page.locator('#invite-list button[data-id="'+createdId+'"]');await expect(action).toBeVisible({timeout:45000});
    await expect(page.locator('#draft-form')).toBeHidden();
   }else{
    await expect(page.locator('body')).toContainText(wording);assert.equal(new URL(page.url()).pathname,previewPath);
   }
   const visibleMs=await page.evaluate(()=>performance.now());
   await page.evaluate(async()=>{await document.fonts.ready;await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));});
   await page.waitForTimeout(500);
   const pre=await page.evaluate(()=>({at:performance.now(),observed:window.labRaw?{lcp:[...window.labRaw.lcp],shifts:[...window.labRaw.shifts],supported:window.labRaw.supported}:null}));
   // After the measured initial window, prove a far-off existing catalogue
   // tile can load the same synthetic artwork on deliberate scrolling.
   const shelf=page.locator('#customer-design-options button').last();
   if(profile.name==='mobile-near-thumbnails'){
    const img=shelf.locator('img');assert.ok(await img.count(),'original tile box preserved');assert.equal(await img.getAttribute('src'),null,'far-off existing design does not request its artwork before approach');
    await shelf.scrollIntoViewIfNeeded();await expect.poll(()=>img.evaluate(e=>e.complete&&e.naturalWidth>0),{timeout:45000}).toBe(true);
    await expect(shelf).toBeVisible();await expect(shelf).toHaveAccessibleName('Midnight Groove');
    await shelf.press('Enter');await expect(page.locator('#template-select')).toHaveValue('midnight-groove');
    await expect(shelf).toHaveAttribute('aria-pressed','true');await page.locator('#invite-list-title').scrollIntoViewIfNeeded();
   }
   if(action){
    await action.click();
    if(routeName==='catalogue'){await expect(action).toHaveAttribute('aria-pressed','true');assert.ok(await page.locator('#collection article[data-category="birthday"]:visible').count()>0);await expect(page.locator('#collection article:not([data-category="birthday"]):visible')).toHaveCount(0);}
    else{
     await expect(page.locator('#draft-form [name=title]')).toHaveValue(wording);await expect(page.locator('#draft-form')).toBeVisible();await expect(page.locator('#save-state')).toHaveText('Saved');
     await expect(page.locator('#editor-draft-version')).toContainText('Saved draft version '+persisted.version);await expect(page.locator('#private-preview')).toHaveAttribute('href',previewPath);
    }
    afterActionMs=await page.evaluate(()=>performance.now());
    await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));await page.waitForTimeout(100);
   }
   const raw=await page.evaluate(id=>({observed:window.labRaw??null,
    navigation:performance.getEntriesByType('navigation').map(e=>({responseStart:e.responseStart,responseEnd:e.responseEnd,domContentLoadedEventEnd:e.domContentLoadedEventEnd,transferSize:e.transferSize})),
    resources:performance.getEntriesByType('resource').map(e=>({path:new URL(e.name).pathname.replace(id,'<saved-draft>'),initiatorType:e.initiatorType,startTime:e.startTime,responseStart:e.responseStart,responseEnd:e.responseEnd,duration:e.duration,transferSize:e.transferSize,encodedBodySize:e.encodedBodySize}))}),createdId);
   const interaction=raw.observed?.events.filter(e=>e.name==='click'&&e.interactionId>0).at(-1)??null;
   const lcp=pre.observed?.lcp.at(-1)?.startTime??null,cls=pre.observed?.supported.includes('layout-shift')?sampledCls(pre.observed.shifts):null;
   const result={route:routeName,run,profile,chromium:browser.version(),visibleMs,afterActionMs,clickToVisibleMs:afterActionMs!==null&&raw.observed?.click!=null?afterActionMs-raw.observed.click:null,lcp,cls,eventLatency:interaction?.duration??null,clickProcessingMs:interaction?interaction.processingEnd-interaction.processingStart:null,pre,raw,responses,blocked,priorities};
   t.diagnostic('D23_RUN '+JSON.stringify(result));samples.push(result);
   assert.ok(raw.navigation.some(e=>e.transferSize>0));assert.ok(responses.every(e=>!e.cache&&!e.worker));
   if(routeName!=='private-preview'){for(const suffix of ['.js','.css'])assert.ok(raw.resources.some(e=>e.path.endsWith(suffix)&&e.transferSize>0));}
   assert.deepEqual(await snapshot(),persisted);assert.equal(await count('invitations'),1);assert.equal(await count('payment_orders'),0);assert.equal(await count('publication_live'),0);
   assert.deepEqual(outside,[]);assert.deepEqual(unexpected,[]);assert.deepEqual(errors,[]);
  }finally{await closeCtx(ctx);}
 }
 // Native fallback when IntersectionObserver is unavailable: preserve
 // the existing immediate URL assignment and browser lazy-loading semantics.
 {
  const c=await context({width:390,height:844},cookieState,[]),p=await c.newPage();
  p.on('pageerror',e=>errors.push(e.message));
  try{
   await p.addInitScript(()=>Object.defineProperty(window,'IntersectionObserver',{value:undefined,configurable:true}));
   await p.goto(origin+'/app/',{waitUntil:'domcontentloaded'});
   await expect(p.locator('#invite-list button[data-id="'+createdId+'"]')).toBeVisible();
   const last=p.locator('#customer-design-options button').last(),image=last.locator('img');
   await expect(last).toHaveAccessibleName('Midnight Groove');await expect(image).toHaveAttribute('src',/^\/art\/.+\.webp$/);
   await expect(image).toHaveAttribute('loading','lazy');
   await last.scrollIntoViewIfNeeded();await expect.poll(()=>image.evaluate(e=>e.complete&&e.naturalWidth>0),{timeout:45000}).toBe(true);
   await last.press('Enter');await expect(p.locator('#template-select')).toHaveValue('midnight-groove');
   assert.deepEqual(await snapshot(),persisted);assert.equal(await count('invitations'),1);
   t.diagnostic('D23_NO_OBSERVER native existing lazy URL fallback, visible artwork and exact owner state');
  }finally{await closeCtx(c);}
 }
 assert.equal(samples.length,3);assert.equal(creates.length,1);assert.equal(puts.length,1);
 for(const profile of profiles)for(const route of routes){
  const runs=samples.filter(s=>s.profile.name===profile.name&&s.route===route);assert.equal(runs.length,3);
  const summarize=(field,target=null)=>{const values=runs.map(x=>x[field]).filter(Number.isFinite).sort((a,b)=>a-b);return {n:values.length,median:values.length===3?values[1]:null,worst:values.length?values.at(-1):null,target:profile.name.startsWith('mobile-')?target:null,comparison:profile.name.startsWith('mobile-')&&target!==null&&values.length===3?(values[1]<=target&&values[2]<=target?'median-and-worst-within':'outside'):'not-complete-or-control'};};
  t.diagnostic('D23_SUMMARY '+JSON.stringify({profile:profile.name,route,lcp:summarize('lcp',targets.lcp),cls:summarize('cls',targets.cls),eventTimingProxy:summarize('eventLatency',targets.eventLatency),visible:summarize('visibleMs'),clickToVisible:summarize('clickToVisibleMs'),clickProcessing:summarize('clickProcessingMs')}));
 }
});
