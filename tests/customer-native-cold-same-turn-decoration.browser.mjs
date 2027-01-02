import assert from 'node:assert/strict';
import {test} from 'node:test';
import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {randomBytes,createHash} from 'node:crypto';
import {deflateSync} from 'node:zlib';
import {createServer} from 'node:http';
import {build} from 'esbuild';
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
import {chromium} from 'playwright';
import {expect} from '@playwright/test';
import {readAuthEmail} from '../workers/application/auth-email.mjs';

// New D23 AT-F06 local engineering scope: real native editor interaction
// through ordinary HTTP and native Workerd, not a replay of the old read-only
// roster. Fictional populated drafts, generated private geometric cover,
// no external media/actual accounts/provider/publication or field INP claim.
const root=fileURLToPath(new URL('../',import.meta.url)),dist=path.resolve(process.env.CUSTOMER_EDITOR_SAVE_PERF_DIST||path.join(root,'dist'));
const profiles=[
 {name:'mobile-engineering',viewport:{width:390,height:844},cpu:4,latency:150,download:200000,upload:93750},
 {name:'desktop-unthrottled-control',viewport:{width:1440,height:900},cpu:1,latency:0,download:-1,upload:-1}
];
const targets={lcp:2500,cls:0.1,eventLatency:200};
const types={'.html':'text/html; charset=utf-8','.js':'text/javascript','.mjs':'text/javascript','.css':'text/css','.woff2':'font/woff2','.woff':'font/woff'};
const sha=x=>createHash('sha256').update(x).digest('hex');
// Original geometric synthetic RGB pixels; lawful fixture only, no photo.
function crc32(bytes){let crc=0xffffffff;for(const byte of bytes){crc^=byte;for(let i=0;i<8;i++)crc=(crc>>>1)^((crc&1)?0xedb88320:0);}return (crc^0xffffffff)>>>0;}
function coverPng(){
 const width=640,height=420,ihdr=Buffer.alloc(13);ihdr.writeUInt32BE(width,0);ihdr.writeUInt32BE(height,4);ihdr[8]=8;ihdr[9]=2;
 const chunk=(name,data)=>{const label=Buffer.from(name),all=Buffer.concat([label,data]),n=Buffer.alloc(4),c=Buffer.alloc(4);n.writeUInt32BE(data.length);c.writeUInt32BE(crc32(all));return Buffer.concat([n,all,c]);};
 const raw=Buffer.alloc(height*(1+width*3));
 for(let y=0;y<height;y++)for(let x=0;x<width;x++){
  const i=y*(1+width*3)+1+x*3;raw[i]=(x+3*y)%256;raw[i+1]=(3*x+y)%256;raw[i+2]=((x>>>2)^(y>>>2))%256;
 }
 return Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),chunk('IHDR',ihdr),chunk('IDAT',deflateSync(raw)),chunk('IEND',Buffer.alloc(0))]);
}
const titleBase='Fictional family celebration — ಕನ್ನಡ ಹೆಸರು · समारोह · Wedding invitation';
const story='Fictional programme and welcoming message. ಕುಟುಂಬದ ಸಂಭ್ರಮ. परिवार का उत्सव. Please join us for the fictional ceremony. ';
function draftContent(baseline,n,asset){
 return {...baseline,title:titleBase+' '+n,celebrants:'Fictional names — ಅನನ್ಯ · आरव',description:story.repeat(4).trim(),
  eventDate:'2030-01-02',eventTime:'09:30',venue:'Fictional garden hall',address:'Fictional address, Bengaluru',
  mapUrl:'https://example.invalid/fictional-map',coverImageAssetId:asset,coverImageAlt:'Fictional geometric cover',
  sections:Array.from({length:8},(_,i)=>({id:'fixture-text-'+(i+1),type:i===7?'note':'text',enabled:i!==6,
    title:'Fictional section '+(i+1),text:story.repeat(3).trim()})),
  ceremonies:[{id:'fictional-one',enabled:true,title:'Fictional first ceremony',date:'2030-01-02',time:'09:30',timeZone:'Asia/Kolkata',venue:'Fictional hall'},
   {id:'fictional-two',enabled:true,title:'Fictional second ceremony',date:'2030-01-03',time:'17:30',timeZone:'Asia/Kolkata',venue:'Fictional courtyard'}]};
}
function sampledCls(shifts){
 if(shifts===null)return null;let max=0,sum=0,start=-Infinity,last=-Infinity;
 for(const s of shifts.filter(e=>!e.hadRecentInput)){if(s.startTime-last>=1000||s.startTime-start>=5000){sum=0;start=s.startTime;}sum+=s.value;max=Math.max(max,sum);last=s.startTime;}return max;
}
test('Cold selected editor remains at focus target through existing loaded chooser same-turn list decoration',{timeout:180000},async t=>{
 let worker,origin,mf,browser,setup=true,measurement=null;
 const contexts=new Set(),outbound=[],outside=[],unexpected=[],errors=[],samples=[],nativeWrites=[],fixtures=[],ownedMedia=new Set(),serverBlocked=[];
 const apiAllowed=new Set(['/api/auth/capabilities','/api/auth/get-session','/api/auth/operator-capabilities','/api/save-date/capabilities','/api/templates','/api/invitations']);
 const missingId='f2030000-0000-4000-8000-000000000001',missingPath='/api/invitations/'+missingId;
 const ownDetail=p=>p===missingPath||fixtures.some(x=>[x.api,x.api+'/orders',x.api+'/publication',x.api+'/previews'].includes(p));
 const mediaPath=p=>ownedMedia.has(p);
 const recordedPath=p=>p.replace(/\/api\/invitations\/[a-f0-9-]+(?=\/|$)/,'/api/invitations/<fictional-draft>').replace(/\/uploads\/[a-f0-9-]+$/,'/uploads/<generated-image>');
 const server=createServer(async(req,res)=>{
  try{
   const u=new URL(req.url,origin),p=u.pathname,m=req.method;
   // Exact observed decorative catalogue request in first native run.
   // Browser route remains abort-only. Complementary server deny covers
   // a local request reaching transport before interception; no filesystem
   // artwork read, no substitute bytes, no external/provider traffic.
   if(m==='GET'&&p==='/art/wedding.webp'&&!u.search){
    serverBlocked.push({path:p,profile:measurement?.profile??null,run:measurement?.run??null});
    res.writeHead(404,{'cache-control':'no-store','content-length':'0'});res.end();return;
   }
   const setupLogin=setup&&m==='POST'&&p==='/api/auth/sign-in/email';
   const measuredPut=m==='PUT'&&measurement?.allowWrite===true&&p===measurement.fixture.api&&!u.search;
   if((m==='GET'&&(apiAllowed.has(p)||ownDetail(p)||mediaPath(p)))||setupLogin||measuredPut){
    const chunks=[];for await(const chunk of req)chunks.push(chunk);
    const body=Buffer.concat(chunks);
    let write=null;
    if(measuredPut){
     const value=JSON.parse(body.toString('utf8'));write={run:measurement.run,profile:measurement.profile,version:value.version,draft:value.draft,started:performance.now(),status:null};
     nativeWrites.push(write);
     // Exactly one authorized PUT per active timed interaction. Additional
     // autosaves are not ignored or retried; test records unexpected route.
     measurement.allowWrite=false;
    }
    const r=await worker.fetch(u.href,{method:m,headers:Object.fromEntries(Object.entries(req.headers).filter(([k])=>k!=='host')),...(m==='GET'?{}:{body}),redirect:'manual'});
    const h=Object.fromEntries(r.headers);delete h['set-cookie'];const cookies=r.headers.getSetCookie();if(cookies.length)h['set-cookie']=cookies;
    const bytes=Buffer.from(await r.arrayBuffer());h['cache-control']='no-store';delete h['content-length'];h['content-length']=bytes.length;
    if(write){const ack=JSON.parse(bytes.toString('utf8'));write.status=r.status;write.ackVersion=ack.version;write.elapsedMs=performance.now()-write.started;}
    res.writeHead(r.status,h);res.end(bytes);return;
   }
   if(m!=='GET'||(p!=='/app/'&&!/^\/app\/[A-Za-z0-9._-]+\.(?:js|css)$/.test(p)&&!/^\/_astro\/[A-Za-z0-9._-]+\.(?:js|css|woff2?)$/.test(p))){
    unexpected.push(m+' '+recordedPath(p));res.writeHead(404);res.end();return;
   }
   const f=path.resolve(dist,'.'+p+(p.endsWith('/')?'index.html':''));
   if(!f.startsWith(dist+path.sep)||!types[path.extname(f)])throw Error('Outside static fixture');
   const bytes=await fs.readFile(f);res.writeHead(200,{'content-type':types[path.extname(f)],'cache-control':'no-store','content-length':bytes.length});res.end(bytes);
  }catch{unexpected.push('HTTP fixture response failed');if(!res.headersSent)res.writeHead(404);res.end();}
 });
 t.after(async()=>{
  const failures=[];const close=async f=>{try{await f();}catch(e){failures.push(e);}};
  for(const ctx of contexts)await close(()=>ctx.close());if(browser)await close(()=>browser.close());
  if(server.listening)await close(()=>new Promise((r,j)=>{server.closeAllConnections();server.close(e=>e?j(e):r());}));
  if(mf)await close(()=>mf.dispose());
  for(const a of [outbound,outside,unexpected,errors])await close(()=>assert.deepEqual(a,[]));
  if(failures.length)throw new AggregateError(failures,'Native editor save lab cleanup/egress');
 });
 await new Promise((r,j)=>{server.once('error',j);server.listen(0,'127.0.0.1',r);});origin='http://127.0.0.1:'+server.address().port;
 const bindings={APP_ORIGIN:origin,APP_ENV:'development',AUTH_LOCAL_DEV:'true',AUTH_EMAIL_MODE:'capture',
  BETTER_AUTH_SECRET:randomBytes(32).toString('hex'),AUTH_EMAIL_OUTBOX_KEY:randomBytes(32).toString('hex'),
  MAX_UPLOAD_BYTES:'1048576',MAX_IMAGE_DIMENSION:'2048',MAX_IMAGES_PER_INVITATION:'4'};
 const {outputFiles}=await build({stdin:{contents:"import {createApp} from './workers/application/index.mjs';export default createApp();",resolveDir:root},bundle:true,write:false,platform:'browser',format:'esm',conditions:['workerd','worker','module'],external:['node:*','cloudflare:*']});
 mf=new Miniflare(convertV4MiniflareOptions({workers:[{name:'app',modules:true,script:outputFiles[0].text,compatibilityDate:'2026-12-10',compatibilityFlags:['nodejs_compat'],d1Databases:['DB'],r2Buckets:['DRAFTS','PUBLISHED_HTML','PUBLIC_ASSETS'],bindings,outboundService:'deny'},{name:'deny',modules:true,compatibilityDate:'2026-12-10',script:'export default{fetch(req,env){return env.RECORD.fetch(req)}}',serviceBindings:{RECORD(req){outbound.push(new URL(req.url).hostname);return new Response(null,{status:502});}}}]}));
 worker=await mf.getWorker('app');const db=await mf.getD1Database('DB','app');
 for(const name of ['0001_auth.sql','0002_invitations.sql','0003_payments.sql','0004_publication.sql','0005_hosting.sql','0006_commerce.sql']){
  const sql=(await fs.readFile(path.join(root,'workers/application/migrations',name),'utf8')).replace(/^\s*--.*$/gm,'');
  await db.batch(sql.split(/;(?=\s*(?:CREATE|INSERT|ALTER|$))/).map(x=>x.trim()).filter(Boolean).map(x=>db.prepare(x)));
 }
 const email='fictional-editor-save-lab@example.invalid',password='Fixture-'+randomBytes(16).toString('hex');
 const signup=await worker.fetch(origin+'/api/auth/sign-up/email',{method:'POST',headers:{origin,'content-type':'application/json'},body:JSON.stringify({name:'Fictional Customer',email,password})});assert.equal(signup.status,200);await signup.body?.cancel();
 const mail=await readAuthEmail(bindings,await db.prepare("SELECT * FROM auth_email_outbox WHERE purpose='verify'").first());assert.equal(mail.email,email);
 const verified=await worker.fetch(mail.url,{redirect:'manual'});assert.ok([302,303].includes(verified.status));await verified.body?.cancel();
 const count=async table=>Number((await db.prepare('SELECT count(*) n FROM '+table).first()).n);
 const snapshot=async id=>{const row=await db.prepare('SELECT id,owner_id,template_id,draft_version,draft FROM invitations WHERE id=?').bind(id).first();assert.ok(row);return {id:row.id,owner:row.owner_id,templateId:row.template_id,version:row.draft_version,draft:JSON.parse(row.draft)};};
 const json=async(r,status)=>{assert.equal(r.status,status,await r.clone().text());return r.json();};
 assert.equal(await count('invitations'),0);
 assert.ok(process.env.LOCAL_CHROMIUM||process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE,'existing pinned Chromium executable required');
 browser=await chromium.launch({executablePath:process.env.LOCAL_CHROMIUM||process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE,headless:true,args:['--no-sandbox','--disable-dev-shm-usage','--mute-audio']});
 const closeCtx=async ctx=>{await ctx.close();contexts.delete(ctx);};
 async function context(viewport,storageState,blocked){
  const ctx=await browser.newContext({viewport,serviceWorkers:'block',reducedMotion:'reduce',...(storageState?{storageState}:{})});contexts.add(ctx);
  await ctx.route('**/*',async route=>{
   const req=route.request(),u=new URL(req.url()),p=u.pathname,m=req.method();
   if(u.origin!==origin){outside.push(u.origin);return route.abort();}
   if(['image','media'].includes(req.resourceType())||/^\/(art|brand|audio|music)\//.test(p)){
    // Only the exact generated private image from this fictional fixture
    // is permitted. No repository/artwork/audio/video or external assets.
    if(m==='GET'&&mediaPath(p)&&!u.search)return route.continue();
    blocked.push(recordedPath(p));return route.abort();
   }
   if(m==='GET')return route.continue();
   if(setup&&m==='POST'&&p==='/api/auth/sign-in/email')return route.continue();
   if(m==='PUT'&&measurement?.allowWrite&&p===measurement.fixture.api&&!u.search)return route.continue();
   unexpected.push(m+' '+recordedPath(p));return route.abort();
  });return ctx;
 }
 const match=(p,m='GET')=>r=>new URL(r.url()).pathname===p&&r.request().method()===m;
 // Same existing normal browser sign-in path, setup only, not timed.
 const seed=await context(profiles[0].viewport,null,[]),seedPage=await seed.newPage();seedPage.on('pageerror',e=>errors.push(e.message));
 const cat=seedPage.waitForResponse(match('/api/templates'));await seedPage.goto(origin+'/app/');const catRes=await cat;assert.equal(catRes.status(),200);const catalogue=await catRes.json();
 assert.deepEqual({share:catalogue.sharedPreviewsEnabled,checkout:catalogue.checkoutEnabled,paymentCheck:catalogue.paymentCheckEnabled,price:catalogue.sandboxPrice},{share:false,checkout:false,paymentCheck:false,price:null});
 await expect(seedPage.locator('#auth-form [name=email]')).toBeVisible();await seedPage.locator('#auth-form [name=email]').fill(email);await seedPage.locator('#auth-form [name=password]').fill(password);
 const login=seedPage.waitForResponse(match('/api/auth/sign-in/email','POST')),initialList=seedPage.waitForResponse(match('/api/invitations'));
 await seedPage.locator('#auth-submit').click();assert.equal((await login).status(),200);const listRes=await initialList;assert.equal(listRes.status(),200);const empty=await listRes.json();assert.deepEqual(empty.invitations,[]);
 await expect(seedPage.locator('#workspace')).toBeVisible();
 const cookieState={cookies:(await seed.cookies()).filter(c=>c.domain==='127.0.0.1'),origins:[]};assert.ok(cookieState.cookies.length>0);
 const cookie=cookieState.cookies.map(c=>c.name+'='+c.value).join(';');await closeCtx(seed);setup=false;
 const nativeSession=await json(await worker.fetch(origin+'/api/auth/get-session?disableCookieCache=true',{headers:{cookie}}),200);
 assert.equal(nativeSession.user.emailVerified,true);assert.equal(nativeSession.session.userId,nativeSession.user.id);assert.equal(nativeSession.user.id,empty.ownerId);
 // Native authorized ordinary creation/upload/save outside timing; no direct
 // mutable D1 fixture insertion. All ten populated drafts exist throughout
 // every sample so the dashboard/list population is consistent.
 const png=coverPng();assert.ok(png.length<1048576);const pngHash=sha(png);
 const own=(p,m='GET',body,contentType='application/json')=>worker.fetch(origin+p,{method:m,redirect:'manual',
  headers:{origin,cookie,...(body===undefined?{}:{'content-type':contentType})},...(body===undefined?{}:{body:contentType==='application/json'?JSON.stringify(body):body})});
 for(let n=1;n<=10;n++){
  const created=await json(await own('/api/invitations','POST',{templateId:'naadu'}),201);
  const api='/api/invitations/'+created.id;
  const media=await json(await own(api+'/uploads','POST',png,'image/png'),201);
  assert.equal(media.width,640);assert.equal(media.height,420);assert.equal(media.url,api+'/uploads/'+media.id);ownedMedia.add(media.url);
  const saved=await json(await own(api,'PUT',{version:created.version,draft:draftContent(created.draft,n,media.id)}),200);
  const row=await snapshot(created.id);assert.equal(row.owner,empty.ownerId);assert.equal(row.version,created.version+1);assert.deepEqual(row.draft,saved.draft);
  assert.equal(row.draft.coverImageAssetId,media.id);assert.equal(row.draft.sections.length,8);assert.equal(row.draft.ceremonies.length,2);
  const asset=await db.prepare('SELECT bytes,width,height,sha256 FROM media WHERE id=? AND invitation_id=?').bind(media.id,created.id).first();
  assert.deepEqual(asset,{bytes:png.length,width:640,height:420,sha256:pngHash});
  fixtures.push({id:created.id,api,baseline:row});
 }
 assert.equal(await count('invitations'),10);assert.equal(await count('media'),10);
 const unchanged=await Promise.all(['payment_orders','payment_captures','entitlements','publication_jobs','publication_live','preview_grants','revisions'].map(count));
 assert.deepEqual(unchanged,[0,0,0,0,0,0,0]);
 t.diagnostic('D23_SAVE_SETUP native own verified login and ten populated Naadu V1 drafts; one generated geometric 640x420 private cover each, eight text sections and two functions each; image bytes='+png.length+'; no commerce, frozen preview or publication.');


 const deferred=()=>{let resolve,reject;const promise=new Promise((yes,no)=>{resolve=yes;reject=no;});return {promise,resolve,reject};};
 const bounded=async(p,label)=>{let timeout;try{return await Promise.race([p,new Promise((_,reject)=>{timeout=setTimeout(()=>reject(Error('Timed out: '+label)),15000);})]);}finally{clearTimeout(timeout);}};
 let observations=[];
 // Every held response comes from the real same-origin native Worker first.
 // Only delay delivery to Chromium, never synthesize data or alter the status.
 async function holdRead(page,p){
  const arrived=deferred(),release=deferred(),done=deferred();let entered=false;
  await page.route(origin+p,async route=>{
   try{
    assert.equal(route.request().method(),'GET');assert.equal(route.request().url(),origin+p);assert.equal(entered,false);
    entered=true;const response=await route.fetch({maxRedirects:0,timeout:15000});const payload=await response.json();
    arrived.resolve({status:response.status(),payload});await release.promise;await route.fulfill({response});
   }catch(e){arrived.reject(e);errors.push('held native GET '+recordedPath(p)+': '+e.message);try{await route.abort();}catch{/* cleanup */}}
   finally{done.resolve();}
  });
  return {arrived:()=>bounded(arrived.promise,p),release:async()=>{release.resolve();if(entered)await bounded(done.promise,p+' delivery');},entered:()=>entered};
 }
 async function scenario(label,url,body,storage=cookieState){
  const ctx=await context(profiles[0].viewport,storage,[]),held=[];
  try{
   const page=await ctx.newPage();page.on('pageerror',e=>errors.push(e.message));page.setDefaultTimeout(15000);
   const hold=async p=>{const h=await holdRead(page,p);held.push(h);return h;};
   const go=()=>page.goto(origin+url,{waitUntil:'domcontentloaded'});
   const scene=()=>page.evaluate(()=>({
    workspaceHidden:document.getElementById('workspace').hidden,
    bootHidden:document.getElementById('studio-boot').hidden,
    editorHidden:document.getElementById('editor').hidden,
    focus:document.activeElement?.id??null
   }));
   await body({ctx,page,hold,go,scene});
   t.diagnostic('COLD_DEEPLINK '+JSON.stringify({label,observations}));
   observations=[];
  }finally{for(const h of held)await h.release();await closeCtx(ctx);}
 }
 const selected=fixtures[0],nativeRows=await Promise.all(fixtures.map(x=>snapshot(x.id)));
 const exactReady=async page=>{
  const card=page.locator('#invite-list button[data-id="'+selected.id+'"]');
  await expect(card).toBeVisible();await expect(card).toHaveAttribute('aria-current','true');
  await expect(page.locator('#workspace')).toBeVisible();await expect(page.locator('#studio-boot')).toBeHidden();
  const title=page.locator('#draft-form [name=title]');await expect(title).toBeVisible();await expect(title).toHaveValue(selected.baseline.draft.title);
  await expect(page.locator('#save-state')).toHaveText('Saved');
 };
 // Unlike the earlier late-chunk hold, the real compiled chooser is
 // already initialized. Release only a native owned detail during normal
 // same-turn list replacement/decorate/scroll, with secondary receipts held.
 const profile=profiles[0],ctx=await context(profile.viewport,cookieState,[]);
 const held=[];let visualVerdict=null;
 const fullRows=async table=>(await db.prepare('SELECT * FROM '+table+' ORDER BY id').all()).results;
 const fullInvitations=await fullRows('invitations'),fullMedia=await fullRows('media');
 try{
  await ctx.addInitScript(()=>{
   const evidence={mutations:[],frames:[],scrolls:[],shifts:[],focus:[],errors:[]};
   window.coldDecorationEvidence=evidence;
   let list=null,workspace=null,editor=null,heading=null,observer=null,stopAt=null;
   const safe=id=>['invite-list','workspace','editor','editor-title','templates','customer-designs','draft-form'].includes(id)?id:null;
   const cardShapes=()=>{
    const cards=[...list.querySelectorAll('button[data-id]')];
    return {rows:cards.length,images:cards.filter(c=>c.querySelector('img')).length,
     selected:cards.findIndex(c=>c.getAttribute('aria-current')==='true'),
     cards:cards.map(c=>({i:c.querySelectorAll('img').length,t:c.querySelector('.draft-title')?.textContent?.length??0}))};
   };
   const rect=r=>r?{x:r.x,y:r.y,width:r.width,height:r.height}:null;
   const shape=id=>{
    const n=document.getElementById(id);if(!n)return null;
    const r=n.getBoundingClientRect();
    return {top:r.top,docTop:r.top+scrollY,height:r.height,width:r.width,hidden:n.hidden};
   };
   const frame=()=>{
    // At most 40 visible frames; do not force layout inside the mutation
    // observer, nor monkeypatch scroll, focus, selectors, timers or DOM.
    if(!editor||editor.hidden||workspace.hidden){if(stopAt===null)requestAnimationFrame(frame);return;}
    if(stopAt===null)stopAt=performance.now()+1500;
    if(evidence.frames.length<40)evidence.frames.push({at:performance.now(),scrollY,active:safe(document.activeElement?.id),
     marginTop:Number.parseFloat(getComputedStyle(editor).scrollMarginTop),scrollMax:document.scrollingElement.scrollHeight-document.scrollingElement.clientHeight,
     editor:shape('editor'),heading:shape('editor-title'),templates:shape('templates'),shelf:shape('customer-designs'),savedList:shape('invite-list'),
     cards:[...list.querySelectorAll('button[data-id]')].map(c=>({height:c.getBoundingClientRect().height,
      width:c.getBoundingClientRect().width,images:c.querySelectorAll('img').length,titleWidth:c.querySelector('.draft-title')?.getBoundingClientRect().width??null}))});
    if(evidence.frames.length<40&&performance.now()<stopAt)requestAnimationFrame(frame);
   };
   const begin=()=>{
    list=document.getElementById('invite-list');workspace=document.getElementById('workspace');
    editor=document.getElementById('editor');heading=document.getElementById('editor-title');
    if(!list||!workspace||!editor||!heading){evidence.errors.push('missing exact nodes');return;}
    observer=new MutationObserver(records=>{
     // count only the exact DOM changes and resulting card shapes; no user
     // content/IDs, no geometry read or mutation in this callback.
     const delta={listChildren:0,addedImages:0,removedImages:0,workspaceHidden:workspace.hidden,editorHidden:editor.hidden};
     for(const r of records){
      if(r.target===list&&r.type==='childList')delta.listChildren++;
      for(const n of r.addedNodes){if(n instanceof Element)delta.addedImages+=(n.matches('img')?1:n.querySelectorAll('img').length);}
      for(const n of r.removedNodes){if(n instanceof Element)delta.removedImages+=(n.matches('img')?1:n.querySelectorAll('img').length);}
     }
     if(evidence.mutations.length<120)evidence.mutations.push({at:performance.now(),delta,...cardShapes()});
    });
    observer.observe(list,{subtree:true,childList:true});observer.observe(workspace,{attributes:true,attributeFilter:['hidden']});
    observer.observe(editor,{attributes:true,attributeFilter:['hidden']});requestAnimationFrame(frame);
   };
   // The HTML is parsed before native owned reads begin; no DOMContentLoaded
   // dependency on the child module under test, no candidate code injected.
   if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',begin,{once:true});else begin();
   addEventListener('scroll',()=>{if(evidence.scrolls.length<80)evidence.scrolls.push({at:performance.now(),y:scrollY});},{passive:true});
   addEventListener('focusin',e=>{const id=safe(e.target?.id);if(id&&evidence.focus.length<20)evidence.focus.push({at:performance.now(),id});},{passive:true,capture:true});
   if(PerformanceObserver.supportedEntryTypes.includes('layout-shift')){
    new PerformanceObserver(l=>{for(const e of l.getEntries()){
     evidence.shifts.push({at:e.startTime,value:e.value,recent:e.hadRecentInput,sources:(e.sources??[]).map(s=>({
      id:safe(s.node?.id),area:safe(s.node?.closest?.('section[id],form[id]')?.id),
      old:rect(s.previousRect),next:rect(s.currentRect)}))});
    }}).observe({type:'layout-shift',buffered:true});
   }
  });
  const page=await ctx.newPage();page.on('pageerror',e=>errors.push(e.message));page.setDefaultTimeout(45000);
  const cdp=await ctx.newCDPSession(page);await cdp.send('Network.enable');await cdp.send('Network.setCacheDisabled',{cacheDisabled:true});
  await cdp.send('Emulation.setCPUThrottlingRate',{rate:profile.cpu});
  await cdp.send('Network.emulateNetworkConditions',{offline:false,latency:profile.latency,downloadThroughput:profile.download,uploadThroughput:profile.upload});
  const hold=async p=>{const h=await holdRead(page,p);held.push(h);return h;};
  const detail=await hold(selected.api),pub=await hold(selected.api+'/publication'),order=await hold(selected.api+'/orders');
  await page.goto(origin+'/app/?invitation='+selected.id,{waitUntil:'domcontentloaded'});
  const native=await detail.arrived();assert.equal(native.status,200);
  const nativeDetail=native.payload.invitation??native.payload;assert.equal(nativeDetail.id,selected.id);assert.equal(nativeDetail.draft.title,selected.baseline.draft.title);
  await expect(page.locator('#customer-design-search')).toBeAttached();
  await expect.poll(()=>page.evaluate(()=>{
   const cards=[...document.querySelectorAll('#invite-list button[data-id]')];
   return document.getElementById('workspace').hidden&&cards.length===10&&cards.every(c=>c.querySelector('img'));
  }),{timeout:10000,message:'actual normally initialized decoration while primary detail remains held'}).toBe(true);
  // Existing native selection and actual existing decorated cards are ready,
  // but workspace is still hidden awaiting the held primary owned detail.
  const before=await page.evaluate(()=>{
   const select=document.getElementById('template-select');
   const cards=[...document.querySelectorAll('#invite-list button[data-id]')];
   return {at:performance.now(),workspaceHidden:document.getElementById('workspace').hidden,editorHidden:document.getElementById('editor').hidden,
    chooserTiles:document.querySelectorAll('#customer-designs .customer-options button').length,rows:cards.length,images:cards.filter(c=>c.querySelector('img')).length,
    select:{value:select.value,disabled:select.disabled,options:[...select.options].map(n=>({value:n.value,text:n.text,disabled:n.matches(':disabled'),group:n.closest('optgroup')?.label??null}))}};
  });
  assert.equal(before.workspaceHidden,true);assert.equal(before.editorHidden,true);assert.ok(before.chooserTiles>0);
  assert.equal(before.rows,10);assert.equal(before.images,10,'normally initialized real decorator already attached on existing list');
  assert.equal(before.select.disabled,false);
  const releaseStart=await page.evaluate(()=>performance.now());
  await detail.release();
  const [p,o]=await Promise.all([pub.arrived(),order.arrived()]);assert.equal(p.status,200);assert.equal(o.status,200);assert.equal(o.payload.order,null);
  await exactReady(page);await expect(page.locator('#editor-title')).toBeFocused();
  // A bounded, read-only observation window; no browser input or simulated
  // animation, no replay of the previous held-chunk experiment.
  await page.waitForTimeout(1650);
  const after=await page.evaluate(()=>{
   const select=document.getElementById('template-select');
   const editor=document.getElementById('editor'),editorTop=editor.getBoundingClientRect().top;
   return {at:performance.now(),scrollY,focus:document.activeElement?.id,editorTop,
    editorDocTop:editorTop+scrollY,marginTop:Number.parseFloat(getComputedStyle(editor).scrollMarginTop),scrollMax:document.scrollingElement.scrollHeight-document.scrollingElement.clientHeight,
    select:{value:select.value,disabled:select.disabled,options:[...select.options].map(n=>({value:n.value,text:n.text,disabled:n.matches(':disabled'),group:n.closest('optgroup')?.label??null}))},
    enabledTiles:[...document.querySelectorAll('#customer-designs .customer-options button')].filter(n=>!n.matches(':disabled')).map(n=>n.value),
    evidence:window.coldDecorationEvidence};
  });
  assert.deepEqual(after.evidence.errors,[]);assert.deepEqual(after.select,before.select);
  assert.deepEqual(after.enabledTiles,before.select.options.filter(n=>n.value&&!n.disabled).map(n=>n.value));
  assert.equal(after.focus,'editor-title');
  const focusAt=after.evidence.focus.find(x=>x.id==='editor-title'&&x.at>=releaseStart)?.at;
  assert.ok(Number.isFinite(focusAt),'actual focus event recorded after detail release');
  const frames=after.evidence.frames.filter(x=>x.at>=focusAt);
  assert.ok(frames.length>=2,'actual visible frame geometry before controlled judgment');
  const focused=frames.filter(x=>x.active==='editor-title');
  assert.ok(focused.length>=2,'actual focused selected editor geometry');
  const first=focused[0],last=focused.at(-1);
  const shifts=after.evidence.shifts.filter(x=>!x.recent&&x.at>=releaseStart);
  const editorShifts=shifts.flatMap(x=>x.sources.filter(y=>y.id==='editor').map(y=>({at:x.at,value:x.value,old:y.old,next:y.next})));
  const maxEditorShift=editorShifts.reduce((m,x)=>Math.max(m,x.old?.height>0&&x.next?.height>0?Math.abs(x.next.y-x.old.y):0),0);
  const rebuilt=after.evidence.mutations.filter(x=>x.at>=releaseStart&&x.delta.listChildren>0);
  const decorated=after.evidence.mutations.filter(x=>x.at>=releaseStart&&x.delta.addedImages>0);
  const position=(top,docTop,marginTop,scrollMax)=>{
   const idealScroll=docTop-marginTop,clampedScroll=Math.max(0,Math.min(scrollMax,idealScroll));
   return {top,docTop,marginTop,scrollMax,idealScroll,clampedScroll,expectedTop:docTop-clampedScroll,
    errorPx:top-(docTop-clampedScroll),unclamped:idealScroll>=0&&idealScroll<=scrollMax};
  };
  const nativePositions=focused.map(x=>position(x.editor.top,x.editor.docTop,x.marginTop,x.scrollMax));
  nativePositions.push(position(after.editorTop,after.editorDocTop,after.marginTop,after.scrollMax));
  assert.ok(nativePositions.every(x=>Object.values(x).every(v=>typeof v==='boolean'||Number.isFinite(v))),'finite actual viewport geometry');
  // The selected editor has substantial preceding and following content.
  // Confirm actual scroll range rather than assigning a hardcoded 8px target.
  assert.ok(nativePositions.every(x=>x.unclamped),'existing editor target attainable, not a viewport scroll limit');
  visualVerdict={ok:nativePositions.every(x=>Math.abs(x.errorPx)<=2),nativePositions};
  t.diagnostic('SAME_TURN_DECORATION '+JSON.stringify({profile,before,releaseStart,focusAt,after,first,last,maxEditorShift,rebuilt,decorated,visualVerdict}));
  assert.ok(rebuilt.length>0,'actual same-turn full list rebuild after owned detail');
  assert.ok(decorated.length>0,'actual real pre-existing observer decoration after held detail');
  assert.ok(first.editor.height>0&&first.heading.height>0&&last.editor.height>0);
  // Actual full DOM positions after recorded native focus are the visual
  // verdict. Clipped layout-shift rectangles are diagnostic only, and do
  // not determine actual full-node displacement. Release secondary reads
  // and independently preserve scope/storage evidence before visual verdict.
  await pub.release();await order.release();await exactReady(page);
 }finally{
  for(const h of held)await h.release();await closeCtx(ctx);
 }
 assert.deepEqual(await Promise.all(fixtures.map(x=>snapshot(x.id))),nativeRows);assert.deepEqual(nativeWrites,[]);
 assert.equal(await count('invitations'),10);assert.equal(await count('media'),10);
 assert.deepEqual(await Promise.all(['payment_orders','payment_captures','entitlements','publication_jobs','publication_live','preview_grants','revisions'].map(count)),unchanged);
 assert.deepEqual(await fullRows('invitations'),fullInvitations);assert.deepEqual(await fullRows('media'),fullMedia);
 assert.deepEqual(outbound,[]);assert.deepEqual(outside,[]);assert.deepEqual(unexpected,[]);assert.deepEqual(errors,[]);
 assert.ok(visualVerdict?.ok,'initial automatically focused editor must remain at its computed existing scroll margin, measured by full focused DOM bounds under attainable native scroll range');
});
