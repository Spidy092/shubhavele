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
 {name:'mobile-engineering',viewport:{width:390,height:844},cpu:4,latency:150,download:200000,upload:93750},
];
const routes=['dashboard-editor'];
const targets={lcp:2500,cls:0.1,eventLatency:200};
const types={'.html':'text/html; charset=utf-8','.js':'text/javascript','.mjs':'text/javascript','.css':'text/css','.woff2':'font/woff2','.woff':'font/woff'};

// Actual native #399 local fixture pattern; seed/setup outside all measured
// windows. Real loopback HTTP, actual local Worker and static bytes; no
// production identity, data, service, payment, guest or authority operation.
test('D23 actual product stylesheet stabilizes ordinary mobile dashboard startup',{timeout:480000},async t=>{
 let worker,origin,mf,browser,createdId=null,secondaryId=null,setup=true,secondSeed=false;
 const contexts=new Set(),outbound=[],outside=[],unexpected=[],errors=[],creates=[],puts=[],samples=[];
 const apiAllowed=new Set(['/api/auth/capabilities','/api/auth/get-session','/api/auth/operator-capabilities','/api/save-date/capabilities','/api/templates','/api/invitations']);
 const server=createServer(async(req,res)=>{
  try{
   const u=new URL(req.url,origin),p=u.pathname,m=req.method;
   const detail=createdId?'/api/invitations/'+createdId:'';
   const permittedDetails=[createdId,secondaryId].filter(Boolean).map(id=>'/api/invitations/'+id);
   const ownRead=permittedDetails.some(d=>[d,d+'/orders',d+'/publication',d+'/previews'].includes(p));
   const ownPreview=[createdId,secondaryId].filter(Boolean).some(id=>p==='/preview/'+id+'/');
   const setupWrite=(setup&&((m==='POST'&&['/api/auth/sign-in/email','/api/invitations/create-intent'].includes(p))||(m==='PUT'&&p===detail)))||(secondSeed&&m==='POST'&&p==='/api/invitations/create-intent');
   if((m==='GET'&&(apiAllowed.has(p)||ownRead||ownPreview))||setupWrite){
    const chunks=[];for await(const c of req)chunks.push(c);
    const r=await worker.fetch(u.href,{method:m,headers:Object.fromEntries(Object.entries(req.headers).filter(([k])=>k!=='host')),...(m==='GET'?{}:{body:Buffer.concat(chunks)}),redirect:'manual'});
    const h=Object.fromEntries(r.headers);delete h['set-cookie'];const cookies=r.headers.getSetCookie();if(cookies.length)h['set-cookie']=cookies;
    const bytes=Buffer.from(await r.arrayBuffer());
    // Observe the actual successful native create receipt before returning it.
    // This allows only the newly created fictional ID on the next detail GET.
    if((setup||secondSeed)&&m==='POST'&&p==='/api/invitations/create-intent'&&r.status===201){const receipt=JSON.parse(bytes.toString('utf8'));assert.ok(receipt.id);if(secondSeed){assert.equal(secondaryId,null);assert.notEqual(receipt.id,createdId);secondaryId=receipt.id;}else{assert.equal(createdId,null);createdId=receipt.id;}}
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
 const snapshot=async(id=createdId)=>{const row=await db.prepare('SELECT id,owner_id,template_id,draft_version,draft FROM invitations WHERE id=?').bind(id).first();assert.ok(row);return {id:row.id,owner:row.owner_id,templateId:row.template_id,version:row.draft_version,draft:JSON.parse(row.draft)};};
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
   if(['image','media'].includes(req.resourceType())||/^\/(art|brand|audio|music)\//.test(p)){blocked.push(p);return route.abort();}
   if(m!=='GET'){
    if(setup&&m==='POST'&&p==='/api/auth/sign-in/email')return route.continue();
    if((setup||secondSeed)&&m==='POST'&&p==='/api/invitations/create-intent'){creates.push(req.postDataJSON());if((setup&&creates.length===1)||(secondSeed&&creates.length===2))return route.continue();}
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
 const emptyCookies={cookies:(await seed.cookies()).filter(c=>c.domain==='127.0.0.1'),origins:[]};
 for(const width of [390,320,1440]){
  const c=await context({width,height:844},emptyCookies,[]),p=await c.newPage();
  try{
   await p.addInitScript(()=>{window.emptyShifts=[];new PerformanceObserver(list=>{for(const e of list.getEntries())if(!e.hadRecentInput)window.emptyShifts.push({startTime:e.startTime,value:e.value});}).observe({type:'layout-shift',buffered:true});});
   const cdp=await c.newCDPSession(p);await cdp.send('Network.enable');await cdp.send('Network.setCacheDisabled',{cacheDisabled:true});if(width!==1440){await cdp.send('Emulation.setCPUThrottlingRate',{rate:4});await cdp.send('Network.emulateNetworkConditions',{offline:false,latency:150,downloadThroughput:200000,uploadThroughput:93750});}
   await p.goto(origin+'/app/',{waitUntil:'domcontentloaded'});await expect(p.locator('#invite-list')).toContainText('No invitations yet.',{timeout:45000});
   await p.evaluate(async()=>{await document.fonts.ready;await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));});await p.waitForTimeout(500);
   const geometry=await p.evaluate(()=>({list:document.querySelector('.customer-saved').getBoundingClientRect().height,reserve:getComputedStyle(document.querySelector('.customer-saved')).minBlockSize,templatesY:document.getElementById('templates').getBoundingClientRect().y,shifts:window.emptyShifts,overflow:document.documentElement.scrollWidth>innerWidth}));
   const cls=sampledCls(geometry.shifts);t.diagnostic('D23_EMPTY '+JSON.stringify({width,geometry,cls}));
   if(width===390)assert.ok(cls<=.1,'actual empty list sampled CLS '+cls);assert.equal(geometry.reserve,'auto');assert.equal(geometry.overflow,false);
   await expect(p.locator('#draft-form')).toBeHidden();assert.equal(await count('invitations'),0);
  }finally{await closeCtx(c);}
 }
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
 for(const profile of profiles)for(const routeName of routes)for(let run=1;run<=3;run++){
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
   const result={route:routeName,run,profile,chromium:browser.version(),visibleMs,afterActionMs,clickToVisibleMs:afterActionMs!==null&&raw.observed?.click!=null?afterActionMs-raw.observed.click:null,lcp,cls,eventLatency:interaction?.duration??null,clickProcessingMs:interaction?interaction.processingEnd-interaction.processingStart:null,pre,raw,responses,blocked};
   t.diagnostic('D23_RUN '+JSON.stringify(result));samples.push(result);assert.ok(Number.isFinite(cls)&&cls<=targets.cls,'actual pre-input sampled CLS '+cls+' exceeds .1');
   assert.equal(await page.locator('#studio-boot').isHidden(),true);
   assert.equal(await page.locator('.customer-saved').evaluate(e=>getComputedStyle(e).minBlockSize),'auto','no post-resolution list size reserve');
   assert.ok(raw.navigation.some(e=>e.transferSize>0));assert.ok(responses.every(e=>!e.cache&&!e.worker));
   if(routeName!=='private-preview'){for(const suffix of ['.js','.css'])assert.ok(raw.resources.some(e=>e.path.endsWith(suffix)&&e.transferSize>0));}
   assert.deepEqual(await snapshot(),persisted);assert.equal(await count('invitations'),1);assert.equal(await count('payment_orders'),0);assert.equal(await count('publication_live'),0);
   assert.deepEqual(outside,[]);assert.deepEqual(unexpected,[]);assert.deepEqual(errors,[]);
  }finally{await closeCtx(ctx);}
 }
 // The conditional list reservation must not leave blank space in an actual
 // failure state, suppress the retry, change focus, or remain after recovery.
 {
  const c=await context({width:390,height:844},cookieState,[]),p=await c.newPage();p.on('pageerror',e=>errors.push(e.message));let failOnce=true;
  await p.route('**/api/invitations',async route=>{if(failOnce&&route.request().method()==='GET'){failOnce=false;return route.fulfill({status:503,contentType:'application/json',body:JSON.stringify({error:'Fictional test list unavailable'})});}return route.fallback();});
  try{
   await p.goto(origin+'/app/',{waitUntil:'domcontentloaded'});const retry=p.locator('#invite-list-retry');
   await expect(retry).toBeVisible({timeout:45000});await expect(p.locator('#invite-list-feedback')).toContainText('Could not check saved invitations');
   assert.equal(await p.locator('.customer-saved').evaluate(e=>getComputedStyle(e).minBlockSize),'auto');
   await retry.press('Enter');await expect(p.locator('#invite-list button[data-id="'+createdId+'"]')).toBeFocused();await expect(retry).toBeHidden();
   assert.equal(await p.locator('.customer-saved').evaluate(e=>getComputedStyle(e).minBlockSize),'auto');assert.deepEqual(await snapshot(),persisted);
   t.diagnostic('D23_FAILURE actual initial 503 then native retry focus and exact owner draft recovered');
  }finally{await closeCtx(c);}
 }
 // No reserve or access changes after actual signed-out and local guest entry.
 for(const variant of ['signed-out','guest']){
  const c=await context({width:320,height:844},null,[]),p=await c.newPage();p.on('pageerror',e=>errors.push(e.message));
  try{
   await p.goto(origin+'/app/'+(variant==='guest'?'?template=naadu':''),{waitUntil:'domcontentloaded'});
   await expect(p.locator(variant==='guest'?'#guest-workspace':'#auth')).toBeVisible({timeout:45000});
   await expect(p.locator('#workspace')).toBeHidden();await expect(p.locator('#studio-boot')).toBeHidden();
   assert.notEqual(await p.locator('#studio-main').evaluate(e=>getComputedStyle(e).minBlockSize),'844px');
   assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
   t.diagnostic('D23_ENTRY '+variant+' untouched resolved branch at 320px');
  }finally{await closeCtx(c);}
 }
 // An actual second ordinary draft is created outside the measured windows.
 // No database writes are injected and no extra editor save is permitted.
 {
  const c=await context({width:390,height:844},cookieState,[]),p=await c.newPage();p.on('pageerror',e=>errors.push(e.message));
  try{
   await p.goto(origin+'/app/',{waitUntil:'domcontentloaded'});await expect(p.locator('#invite-list button[data-id="'+createdId+'"]')).toBeVisible();
   await p.locator('#template-select').selectOption('classic-ivory');secondSeed=true;
   const creation=p.waitForResponse(match('/api/invitations/create-intent','POST'));await p.locator('#create-submit').click();const actual=await creation;assert.equal(actual.status(),201);
   const row=await actual.json();assert.equal(row.id,secondaryId);assert.equal(row.draft.templateId,'classic-ivory');
   await expect(p.locator('#draft-form')).toBeVisible();await expect(p.locator('#save-state')).toHaveText('Saved');
   assert.equal(await count('invitations'),2);assert.deepEqual(await snapshot(),persisted);
  }finally{secondSeed=false;await closeCtx(c);}
 }
 const second=await snapshot(secondaryId);assert.equal(second.owner,persisted.owner);
 for(const width of [320,390,1440]){
  const c=await context({width,height:844},cookieState,[]),p=await c.newPage();p.on('pageerror',e=>errors.push(e.message));
  try{
   await p.goto(origin+'/app/',{waitUntil:'domcontentloaded'});const buttons=p.locator('#invite-list button[data-id]');
   await expect(buttons).toHaveCount(2);await expect(buttons.first()).toBeVisible();await expect(buttons.last()).toBeVisible();
   assert.deepEqual((await buttons.evaluateAll(nodes=>nodes.map(n=>n.dataset.id))).sort(),[createdId,secondaryId].sort());
   assert.equal(await p.locator('.customer-saved').evaluate(e=>getComputedStyle(e).minBlockSize),'auto');
   assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
   const original=buttons.and(p.locator('[data-id="'+createdId+'"]'));
   await original.press('Enter');await expect(p.locator('#draft-form [name=title]')).toHaveValue(wording);
   await expect(p.locator('#editor-draft-version')).toContainText('Saved draft version '+persisted.version);
   assert.deepEqual(await snapshot(),persisted);assert.deepEqual(await snapshot(secondaryId),second);
   t.diagnostic('D23_MULTI actual two ordinary records, no resolved reserve, keyboard original exact version at '+width);
  }finally{await closeCtx(c);}
 }
 assert.equal(samples.length,3);assert.equal(creates.length,2);assert.equal(puts.length,1);
 assert.equal(await count('invitations'),2);assert.equal(await count('payment_orders'),0);assert.equal(await count('publication_live'),0);
 for(const profile of profiles)for(const route of routes){
  const runs=samples.filter(s=>s.profile.name===profile.name&&s.route===route);assert.equal(runs.length,3);
  const summarize=(field,target=null)=>{const values=runs.map(x=>x[field]).filter(Number.isFinite).sort((a,b)=>a-b);return {n:values.length,median:values.length===3?values[1]:null,worst:values.length?values.at(-1):null,target:profile.name==='mobile-engineering'?target:null,comparison:profile.name==='mobile-engineering'&&target!==null&&values.length===3?(values[1]<=target&&values[2]<=target?'median-and-worst-within':'outside'):'not-complete-or-control'};};
  t.diagnostic('D23_SUMMARY '+JSON.stringify({profile:profile.name,route,lcp:summarize('lcp',targets.lcp),cls:summarize('cls',targets.cls),eventTimingProxy:summarize('eventLatency',targets.eventLatency),visible:summarize('visibleMs'),clickToVisible:summarize('clickToVisibleMs'),clickProcessing:summarize('clickProcessingMs')}));
 }
});
