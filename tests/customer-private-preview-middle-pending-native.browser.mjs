import assert from 'node:assert/strict';
import {test} from 'node:test';
import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {verifyCustomerWorkspaceArtifact} from '../src/lib/customer-workspace-static-build.mjs';
import {randomBytes} from 'node:crypto';
import {createServer} from 'node:http';
import {build} from 'esbuild';
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
import {chromium} from 'playwright';
import {expect} from '@playwright/test';
import {readAuthEmail} from '../workers/application/auth-email.mjs';

const root=fileURLToPath(new URL('../',import.meta.url)),dist=path.resolve(process.env.CUSTOMER_NATIVE_DIST||path.join(root,'dist'));
// Actual existing ordinary local app and Worker, no mocked sessions/receipts.
// One disposable fictional account; no authority fault injection, no commerce.
test('REQ022/028 actual ordinary private preview obeys save confirmation on native middle-button activation', {timeout:120000},async t=>{
 const artifact=await verifyCustomerWorkspaceArtifact(pathToFileURL(dist));
 t.diagnostic('MIDDLE_PREVIEW_ARTIFACT '+JSON.stringify(artifact));
 let worker,origin,mf,browser,invitationId=null,phase='setup';
 let releaseSave,observeSave;
 const waitRelease=new Promise(r=>{releaseSave=r;}),saveSeen=new Promise(r=>{observeSave=r;});
 const writes=[],previewReads=[],previewStarts=[],unexpected=[],outside=[],errors=[];
 let allowSave=false,saveForwarded=false,expectedWrite=null;const usedPreviewPhases=new Set();
 const readPaths=new Set(['/api/auth/capabilities','/api/auth/get-session','/api/auth/operator-capabilities','/api/templates','/api/save-date/capabilities','/api/invitations']);
 const outbound=[],contexts=new Set();
 const types={'.html':'text/html; charset=utf-8','.js':'text/javascript','.mjs':'text/javascript','.css':'text/css','.woff2':'font/woff2','.woff':'font/woff'};
 const server=createServer(async(req,res)=>{
  try{
   const u=new URL(req.url,origin);
   const p=u.pathname,m=req.method,detail=invitationId?'/api/invitations/'+invitationId:null,preview=invitationId?'/preview/'+invitationId+'/':null;
   const isPreview=m==='GET'&&p===preview&&!u.search&&['clean','pending','confirmed'].includes(phase)&&!usedPreviewPhases.has(phase);
   const isRead=m==='GET'&&(!u.search||(p==='/api/auth/get-session'&&u.search==='?disableCookieCache=true'))&&(readPaths.has(p)||detail&&[detail,detail+'/orders',detail+'/publication',detail+'/previews'].includes(p));
   const isSave=m==='PUT'&&p===detail&&!u.search&&allowSave&&!saveForwarded;
   if(isSave){allowSave=false;saveForwarded=true;}
   if(isPreview){usedPreviewPhases.add(phase);previewStarts.push(phase);}
   if(isRead||isSave||isPreview){
    const chunks=[];for await(const c of req)chunks.push(c);
    const bytes=Buffer.concat(chunks);
    const thisPhase=phase;
    if(isSave){const input=JSON.parse(bytes.toString('utf8'));assert.deepEqual(input,expectedWrite);writes.push({input,status:null});observeSave();await waitRelease;}
    const r=await worker.fetch(u.href,{method:req.method,headers:Object.fromEntries(Object.entries(req.headers).filter(([k])=>k!=='host')),...(['GET','HEAD'].includes(req.method)?{}:{body:bytes}),redirect:'manual'});
    const h=Object.fromEntries(r.headers);delete h['set-cookie'];const cookies=r.headers.getSetCookie();if(cookies.length)h['set-cookie']=cookies;
    const result=Buffer.from(await r.arrayBuffer());
    if(isSave){writes[0].status=r.status;writes[0].receipt=JSON.parse(result.toString('utf8'));}
    if(isPreview)previewReads.push({phase:thisPhase,status:r.status});
    delete h['content-length'];delete h['content-encoding'];h['cache-control']='no-store';
    res.writeHead(r.status,h);res.end(result);return;
   }
   if(u.pathname.startsWith('/api/')||u.pathname.startsWith('/preview/')){unexpected.push(m+' '+p.replace(/[-a-f0-9]{36}/g,'<fictional>'));res.writeHead(404);res.end();return;}
   if(m==='GET'&&(/^\/(art|brand|audio|music)\//.test(p)||/\.(?:webp|png|jpe?g|gif|svg|ico|mp3|wav|ogg|m4a|mp4|webm)$/i.test(p))){res.writeHead(404);res.end();return;}
   const f=path.resolve(dist,'.'+u.pathname+(u.pathname.endsWith('/')?'index.html':''));
   if(!f.startsWith(dist+path.sep)||!types[path.extname(f)]||!['GET','HEAD'].includes(req.method))throw Error('Outside static fixture');
   const bytes=await fs.readFile(f);res.writeHead(200,{'content-type':types[path.extname(f)],'cache-control':'no-store'});res.end(req.method==='HEAD'?undefined:bytes);
  }catch(e){unexpected.push('native HTTP fixture '+e.name);if(!res.headersSent)res.writeHead(404);res.end();}
 });
 // Match the merged local fixture teardown ordering: browser resources before
 // the disposable runtime, including partial setup, with every error retained.
 t.after(async()=>{
  releaseSave();
  const cleanupErrors=[];
  const cleanup=async action=>{try{await action();}catch(error){cleanupErrors.push(error);}};
  for(const ctx of contexts)await cleanup(()=>ctx.close());
  if(browser)await cleanup(()=>browser.close());
  if(server.listening)await cleanup(()=>new Promise((resolve,reject)=>{server.closeAllConnections();server.close(error=>error?reject(error):resolve());}));
  if(mf)await cleanup(()=>mf.dispose());
  for(const list of [outbound,outside,unexpected,errors])await cleanup(()=>assert.deepEqual(list,[]));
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
 const email='fictional-middle-preview-owner@example.invalid',password='Fixture-'+randomBytes(16).toString('hex');
 const call=(p,{cookie,method='GET',data,headers={}}={})=>worker.fetch(origin+p,{method,redirect:'manual',
  headers:{origin,...(cookie?{cookie}:{}),...(data===undefined?{}:{'content-type':'application/json'}),...headers},...(data===undefined?{}:{body:JSON.stringify(data)})});
 const json=async(value,status)=>{const r=await value;assert.equal(r.status,status,await r.clone().text());return r.json()};
 await json(call('/api/auth/sign-up/email',{method:'POST',data:{name:'Fictional preview Customer',email,password}}),200);
 const mail=await readAuthEmail(bindings,await db.prepare("SELECT * FROM auth_email_outbox WHERE purpose='verify'").first());assert.equal(mail.email,email);
 const verified=await worker.fetch(mail.url,{redirect:'manual'});assert.ok([302,303].includes(verified.status));await verified.body?.cancel();
 const signIn=await call('/api/auth/sign-in/email',{method:'POST',data:{email,password}});
 const cookie=signIn.headers.getSetCookie().find(x=>/^(?:__Secure-)?better-auth\.session_token=/.test(x)).split(';')[0];await json(signIn,200);
 const identity=await json(call('/api/auth/get-session?disableCookieCache=true',{cookie}),200);
 assert.equal(identity.user.emailVerified,true);assert.equal(identity.session.userId,identity.user.id);
 const owner=identity.user.id;
 const created=await json(call('/api/invitations',{cookie,method:'POST',data:{templateId:'naadu'}}),201);
 invitationId=created.id;const pathDetail='/api/invitations/'+invitationId,previewPath='/preview/'+invitationId+'/';
 const originalTitle='Fictional confirmed original wording',updatedTitle='Fictional newly typed wording';
 const baseline=await json(call(pathDetail,{cookie,method:'PUT',headers:{'x-invitation-context':encodeURIComponent(owner)},data:{version:created.version,draft:{...created.draft,title:originalTitle}}}),200);
 const nativeDetail=()=>json(call(pathDetail,{cookie,headers:{'x-invitation-context':encodeURIComponent(owner)}}),200);
 const checkDraft=async expected=>{
  const native=await nativeDetail(),row=await db.prepare('SELECT owner_id,draft_version,draft FROM invitations WHERE id=?').bind(invitationId).first();
  assert.equal(row.owner_id,owner);assert.equal(row.draft_version,expected.version);assert.deepEqual(JSON.parse(row.draft),expected.draft);
  assert.equal(native.version,expected.version);assert.deepEqual(native.draft,expected.draft);
 };
 const counts=async()=>Promise.all(['invitations','revisions','media','preview_grants','payment_orders','payment_captures','entitlements','publication_jobs','publication_live'].map(async table=>Number((await db.prepare('SELECT count(*) n FROM '+table).first()).n)));
 const initialCounts=await counts();assert.deepEqual(initialCounts,[1,0,0,0,0,0,0,0,0]);
 await checkDraft(baseline);
 browser=await chromium.launch({executablePath:process.env.LOCAL_CHROMIUM||process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE||undefined,headless:true,args:['--no-sandbox','--disable-dev-shm-usage','--mute-audio']});
 const ctx=await browser.newContext({viewport:{width:390,height:844},serviceWorkers:'block',reducedMotion:'reduce'});contexts.add(ctx);
 const eq=cookie.indexOf('=');await ctx.addCookies([{name:cookie.slice(0,eq),value:cookie.slice(eq+1),url:origin,httpOnly:true,sameSite:'Lax'}]);
 await ctx.route('**/*',async route=>{
  const req=route.request(),u=new URL(req.url()),p=u.pathname,m=req.method();
  if(u.origin!==origin){outside.push(u.origin);return route.abort();}
  if(['image','media'].includes(req.resourceType())||/^\/(art|brand|audio|music)\//.test(p)||u.pathname==='/favicon.ico')return route.abort();
  if(m!=='GET'&&!(m==='PUT'&&p===pathDetail&&!u.search&&allowSave&&!saveForwarded)){
   unexpected.push(m+' '+p.replace(/[-a-f0-9]{36}/g,'<fictional>'));return route.abort();
  }
  return route.continue();
 });
 const page=await ctx.newPage();page.on('pageerror',e=>errors.push(e.message));page.setDefaultTimeout(15000);
 const linked=page.locator('#private-preview'),title=page.locator('#draft-form [name=title]'),version=page.locator('#editor-draft-version'),saveState=page.locator('#save-state');
 await page.goto(origin+'/app/?invitation='+invitationId,{waitUntil:'domcontentloaded'});
 await expect(page.locator('#editor')).toBeVisible();await expect(title).toHaveValue(originalTitle);
 await expect(saveState).toHaveText('Saved');await expect(linked).toHaveAttribute('href',previewPath);
 await expect(version).toContainText('Saved draft version '+baseline.version);
 const popups=[];ctx.on('page',popup=>{popups.push(popup);popup.on('pageerror',e=>errors.push(e.message))});
 const nap=ms=>page.waitForTimeout(ms);
 const until=async(pred,ms=4000)=>{const start=Date.now();do{if(pred())return true;await nap(50)}while(Date.now()-start<ms);return pred()};
 // Actual native clean middle-button control proves the browser in use
 // supports alternate activation; no test-only dispatched click or DOM mutation.
 phase='clean';await linked.click({button:'middle'});
 if(!await until(()=>previewReads.some(x=>x.phase==='clean')&&popups.length===1,6000)){
  t.diagnostic('Middle-button clean control did not open native preview on this browser: '+JSON.stringify({reads:previewReads,opened:popups.length}));
  assert.deepEqual(writes,[]);await checkDraft(baseline);assert.deepEqual(await counts(),initialCounts);
  t.skip('Actual clean middle-click not observed; this browser does not establish the alternate-activation regression');
  return;
 }
 const clean=popups[0];await clean.waitForLoadState('domcontentloaded');await expect(clean.locator('h1')).toHaveText(originalTitle);
 assert.deepEqual(previewReads,[{phase:'clean',status:200}]);await clean.close();
 await expect(page.locator('#editor')).toBeVisible();await expect(title).toHaveValue(originalTitle);await expect(saveState).toHaveText('Saved');
 // One genuine deliberate save; pause only transport before native D1
 // dispatch so the server still serves the exact previous confirmed revision.
 phase='pending';expectedWrite={version:baseline.version,draft:{...baseline.draft,title:updatedTitle}};allowSave=true;
 await title.fill(updatedTitle);const saveResponse=page.waitForResponse(r=>new URL(r.url()).pathname===pathDetail&&r.request().method()==='PUT');
 await page.locator('#draft-save-primary').click();let saveTimer;try{await Promise.race([saveSeen,new Promise((_,reject)=>{saveTimer=setTimeout(()=>reject(Error('Actual deliberate save not observed')),10000)})]);}finally{clearTimeout(saveTimer);}
 assert.equal(writes.length,1);assert.deepEqual(writes[0].input,expectedWrite);assert.equal(writes[0].status,null);
 await expect(saveState).not.toHaveText('Saved');await expect(version).toContainText('Saved draft version '+baseline.version);
 await expect(title).toHaveValue(updatedTitle);await checkDraft(baseline);
 const firstCount=popups.length;assert.equal(firstCount,1);
 let earlyRead=false,earlyTitle=null;
 try{
  await linked.click({button:'middle'});
  // The native clean control completed on the same local worker. Observe a
  // full 4 s before releasing the one PUT; no native old preview may render.
  await until(()=>previewStarts.includes('pending'),4000);
  earlyRead=previewStarts.includes('pending');
  if(earlyRead)assert.equal(await until(()=>previewReads.some(x=>x.phase==='pending'),4000),true,'Native preview arrival must have a completed result before releasing save');
  if(earlyRead){
   assert.equal(await until(()=>popups.length>firstCount,4000),true);
   const stale=popups.at(-1);await stale.waitForLoadState('domcontentloaded');
   earlyTitle=await stale.locator('h1').textContent();assert.equal(earlyTitle,originalTitle);
   assert.deepEqual(previewReads.filter(x=>x.phase==='pending'),[{phase:'pending',status:200}]);
   await stale.close();
  }
  assert.equal(writes[0].status,null);await checkDraft(baseline);assert.deepEqual(await counts(),initialCounts);
  await expect(title).toHaveValue(updatedTitle);await expect(version).toContainText('Saved draft version '+baseline.version);
 }finally{phase='confirmed';releaseSave()}
 const response=await saveResponse;assert.equal(response.status(),200);
 const actual=await response.json();assert.equal(actual.version,baseline.version+1);assert.deepEqual(actual.draft,expectedWrite.draft);
 await checkDraft(actual);
 // Corrected alternate activation may reuse the normal pending blank, or
 // same-tab fallback when window.open is blocked. Also allow a refused
 // pending activation followed by one explicit normal click. Never issue
 // another deliberate preview while an original one may still navigate.
 let finalPopup=popups.filter(p=>!p.isClosed()).at(-1);
 if(finalPopup&&finalPopup!==page){
  assert.equal(await until(()=>previewStarts.includes('confirmed')||finalPopup.isClosed(),6000),true,'Existing preview wait must either navigate after acknowledgement or close');
 }
 // A blocked-popup fallback may navigate the original page after the ACK;
 // give a settled wait an opportunity to start its actual native read.
 if(!previewStarts.includes('confirmed'))await until(()=>previewStarts.includes('confirmed')||page.url()===origin+previewPath,1500);
 if(!previewStarts.includes('confirmed')){
  await expect(saveState).toHaveText('Saved');await expect(version).toContainText('Saved draft version '+actual.version);
  await expect(linked).not.toHaveAttribute('aria-busy','true');
  // Recheck the native read once the existing preview wait has settled.
  if(!previewStarts.includes('confirmed')){
   await linked.click();
   assert.equal(await until(()=>previewStarts.includes('confirmed'),6000),true,'Explicit confirmed preview did not request its native route');
  }
 }
 assert.equal(await until(()=>previewReads.some(r=>r.phase==='confirmed'),6000),true);
 if(page.url()===origin+previewPath||!popups.some(p=>!p.isClosed())){
  await page.waitForURL(origin+previewPath);finalPopup=page;
 }else{
  finalPopup=popups.filter(p=>!p.isClosed()).at(-1);assert.ok(finalPopup);
  await finalPopup.waitForURL(origin+previewPath);
 }
 await finalPopup.waitForLoadState('domcontentloaded');await expect(finalPopup.locator('h1')).toHaveText(updatedTitle);
 assert.deepEqual(previewReads.filter(r=>r.phase==='confirmed'),[{phase:'confirmed',status:200}]);
 if(finalPopup!==page)await finalPopup.close();
 assert.equal(writes.length,1);assert.equal(writes[0].status,200);assert.deepEqual(writes[0].receipt,actual);
 await page.goto(origin+'/app/?invitation='+invitationId,{waitUntil:'domcontentloaded'});await expect(page.locator('#editor')).toBeVisible();await expect(title).toHaveValue(updatedTitle);
 await expect(saveState).toHaveText('Saved');await checkDraft(actual);assert.deepEqual(await counts(),initialCounts);
 for(const b of ['DRAFTS','PUBLISHED_HTML','PUBLIC_ASSETS']){const bucket=await mf.getR2Bucket(b,'app');assert.deepEqual((await bucket.list()).objects,[])}
 assert.deepEqual(errors,[]);assert.deepEqual(unexpected,[]);assert.deepEqual(outside,[]);assert.deepEqual(outbound,[]);
 t.diagnostic('MIDDLE_PREVIEW_NATIVE '+JSON.stringify({cleanNative:true,earlyRead,earlyTitleWasPrior:earlyTitle===originalTitle,previewStarts,previewReads,nativeSaveCount:writes.length,confirmedVersion:actual.version}));
 assert.equal(previewStarts.includes('pending'),earlyRead,'No late pending preview request may escape observation');
 assert.equal(earlyRead,false,'Native middle-button private preview must not render the previous confirmed wording while the deliberate save is still pending.');
});
