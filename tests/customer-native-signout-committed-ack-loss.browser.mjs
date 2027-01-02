import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {randomBytes} from 'node:crypto';
import {createServer} from 'node:http';
import {build} from 'esbuild';
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
import {chromium} from 'playwright';
import {expect} from '@playwright/test';
import {readAuthEmail} from '../workers/application/auth-email.mjs';
import {verifyCustomerWorkspaceArtifact} from '../src/lib/customer-workspace-static-build.mjs';

// Fictional native owner only. Real Better Auth sign-out succeeds in native
// disposable D1; only the transport acknowledgement is withheld. No provider,
// actual customer, external auth, authorization change, or product write.
const root=fileURLToPath(new URL('../',import.meta.url)),dist=path.resolve(process.env.CUSTOMER_NATIVE_DIST||path.join(root,'dist'));
const staticTypes={'.html':'text/html; charset=utf-8','.js':'application/javascript','.mjs':'application/javascript','.css':'text/css','.woff2':'font/woff2','.woff':'font/woff'};
const signoutPath='/api/auth/sign-out';
const migrations=['0001_auth.sql','0002_invitations.sql','0003_payments.sql','0004_publication.sql','0005_hosting.sql','0006_commerce.sql'];

test('Actual Customer sign-out committed ACK loss clears the revoked private scope; ordinary controls and durable rows unchanged',{timeout:120000},async t=>{
 // Same genuine packaged artifact contract as ordinary current deployment
 // preparation, not raw file overlay or substitute browser interface.
 const artifact=await verifyCustomerWorkspaceArtifact(pathToFileURL(dist));
 t.diagnostic('SIGNOUT_ARTIFACT '+JSON.stringify(artifact));
 let origin,mf,browser,worker,fixtureId=null,mode=null;
 const contexts=new Set(),outside=[],outbound=[],unexpected=[],errors=[],attempts=[],reads=[];
 const usedModes=new Set();
 const readPaths=new Set(['/api/auth/capabilities','/api/auth/get-session','/api/auth/operator-capabilities','/api/templates','/api/save-date/capabilities','/api/invitations']);
 const server=createServer(async(req,res)=>{
  try{
   const u=new URL(req.url,origin),p=u.pathname,method=req.method;
   const isRead=method==='GET'&&(readPaths.has(p)||fixtureId&&[
    '/api/invitations/'+fixtureId,'/api/invitations/'+fixtureId+'/orders','/api/invitations/'+fixtureId+'/publication','/api/invitations/'+fixtureId+'/previews'
   ].includes(p));
   const isSignout=method==='POST'&&p===signoutPath&&!u.search&&['precommit','normal','committed-ack-lost'].includes(mode)&&!usedModes.has(mode);
   if(isRead||isSignout){
    // Only the first deliberate sign-out per fixture mode can reach native
    // transport. Mark synchronously before the first awaited body read.
    if(isSignout)usedModes.add(mode);
    const chunks=[];for await(const c of req)chunks.push(c);
    const raw=Buffer.concat(chunks),currentMode=mode;
    let attempt;
    if(isSignout){
     attempt={mode:currentMode,request:JSON.parse(raw.toString('utf8')),nativeStatus:null,transport:null};
     attempts.push(attempt);
     // Negative control rejects transport before native sign-out. No session
     // mutation from this fixture: existing native identity remains current.
     if(currentMode==='precommit'){
      attempt.transport='precommit-503';res.writeHead(503,{'content-type':'application/json','cache-control':'no-store'});
      res.end(JSON.stringify({error:'fictional_signout_transport_unavailable'}));return;
     }
    }
    const native=await worker.fetch(u.href,{method,redirect:'manual',
     headers:Object.fromEntries(Object.entries(req.headers).filter(([k])=>k!=='host')),...(method==='GET'?{}:{body:raw})});
    const bytes=Buffer.from(await native.arrayBuffer()),headers=Object.fromEntries(native.headers);
    const cookies=native.headers.getSetCookie();delete headers['set-cookie'];if(cookies.length)headers['set-cookie']=cookies;
    if(attempt){
     attempt.nativeStatus=native.status;attempt.nativeSuccess=native.status===200;
     attempt.hadSetCookie=cookies.length>0;
     if(currentMode==='committed-ack-lost'){
      // The native sign-out completed. The browser page route's real
      // route.fetch receives these exact status/body bytes, then aborts
      // the original browser request. Do not let that intermediate fetch
      // change its shared cookie jar by forwarding native Set-Cookie.
      // Native Set-Cookie presence is recorded above before stripping.
      delete headers['set-cookie'];
      attempt.transport='native-response-held-for-intercept';
     }else attempt.transport='native-response-delivered';
    }else reads.push({mode:currentMode,path:p===('/api/invitations/'+fixtureId)?'owned-detail':p,status:native.status});
    headers['cache-control']='no-store';delete headers['content-length'];headers['content-length']=bytes.length;
    res.writeHead(native.status,headers);res.end(bytes);return;
   }
   // Exact decorative request observed by previous ordinary native fixture.
   // Deny its bytes if Chromium reaches transport before image interception.
   if(method==='GET'&&p==='/art/wedding.webp'&&!u.search){res.writeHead(404,{'cache-control':'no-store','content-length':'0'});res.end();return;}
   if(method!=='GET'||(p!=='/app/'&&!/^\/app\/[A-Za-z0-9._-]+\.(?:js|css)$/.test(p)&&!/^\/_astro\/[A-Za-z0-9._-]+\.(?:js|css|woff2?)$/.test(p))){
    unexpected.push(method+' '+p.replace(/\/api\/invitations\/[a-f0-9-]+/,'/api/invitations/<fictional>'));res.writeHead(404);res.end();return;
   }
   const f=path.resolve(dist,'.'+p+(p.endsWith('/')?'index.html':''));
   if(!f.startsWith(dist+path.sep)||!staticTypes[path.extname(f)])throw Error('Outside compiled Customer fixture');
   const bytes=await fs.readFile(f);res.writeHead(200,{'content-type':staticTypes[path.extname(f)],'cache-control':'no-store','content-length':bytes.length});res.end(bytes);
  }catch(e){unexpected.push('Native sign-out HTTP fixture failure '+e.name);if(!res.headersSent)res.writeHead(404);res.end();}
 });
 t.after(async()=>{
  const failures=[];const close=async fn=>{try{await fn()}catch(e){failures.push(e)}};
  for(const ctx of contexts)await close(()=>ctx.close());if(browser)await close(()=>browser.close());
  if(server.listening)await close(()=>new Promise((yes,no)=>{server.closeAllConnections();server.close(e=>e?no(e):yes())}));
  if(mf)await close(()=>mf.dispose());
  for(const record of [outside,outbound,unexpected,errors])await close(()=>assert.deepEqual(record,[]));
  if(failures.length)throw new AggregateError(failures,'Native sign-out cleanup/egress');
 });
 await new Promise((yes,no)=>{server.once('error',no);server.listen(0,'127.0.0.1',yes)});
 origin='http://127.0.0.1:'+server.address().port;
 const bindings={APP_ORIGIN:origin,APP_ENV:'development',AUTH_LOCAL_DEV:'true',AUTH_EMAIL_MODE:'capture',
  BETTER_AUTH_SECRET:randomBytes(32).toString('hex'),AUTH_EMAIL_OUTBOX_KEY:randomBytes(32).toString('hex')};
 const {outputFiles}=await build({entryPoints:[path.join(root,'workers/application/index.mjs')],bundle:true,write:false,platform:'browser',format:'esm',conditions:['workerd','worker','module'],external:['node:*','cloudflare:*']});
 mf=new Miniflare(convertV4MiniflareOptions({workers:[{name:'app',modules:true,script:outputFiles[0].text,compatibilityDate:'2026-12-10',compatibilityFlags:['nodejs_compat'],
  d1Databases:['DB'],r2Buckets:['DRAFTS','PUBLISHED_HTML','PUBLIC_ASSETS'],bindings,outboundService:'deny'},
 {name:'deny',modules:true,compatibilityDate:'2026-12-10',script:'export default{fetch(req,env){return env.RECORD.fetch(req)}}',serviceBindings:{RECORD(req){outbound.push(new URL(req.url).hostname);return new Response(null,{status:502})}}}]}));
 worker=await mf.getWorker('app');const db=await mf.getD1Database('DB','app');
 for(const name of migrations){
  const sql=(await fs.readFile(path.join(root,'workers/application/migrations',name),'utf8')).replace(/^\s*--.*$/gm,'');
  await db.batch(sql.split(/;(?=\s*(?:CREATE|INSERT|ALTER|$))/).map(x=>x.trim()).filter(Boolean).map(x=>db.prepare(x)));
 }
 const call=(p,{cookie,method='GET',data,headers={}}={})=>worker.fetch(origin+p,{method,redirect:'manual',
  headers:{origin,...(cookie?{cookie}:{}),...(data===undefined?{}:{'content-type':'application/json'}),...headers},
  ...(data===undefined?{}:{body:JSON.stringify(data)})});
 const json=async(value,status)=>{const r=await value;assert.equal(r.status,status,await r.clone().text());return r.json()};
 const email='fictional-signout-owner@example.invalid',password='Fictional-'+randomBytes(20).toString('hex');
 await json(call('/api/auth/sign-up/email',{method:'POST',data:{name:'Fictional Customer',email,password}}),200);
 const rows=(await db.prepare("SELECT * FROM auth_email_outbox WHERE purpose='verify'").all()).results;assert.equal(rows.length,1);
 const mail=await readAuthEmail(bindings,rows[0]);assert.equal(mail.email,email);
 const verified=await worker.fetch(mail.url,{redirect:'manual'});assert.ok([302,303].includes(verified.status));await verified.body?.cancel();
 const session=async cookie=>json(call('/api/auth/get-session?disableCookieCache=true',{cookie}),200);
 async function login(){
  const r=await call('/api/auth/sign-in/email',{method:'POST',data:{email,password}});
  const cookie=r.headers.getSetCookie().find(h=>/^(?:__Secure-)?better-auth.session_token=/.test(h)).split(';')[0];await json(r,200);
  const actual=await session(cookie);assert.equal(actual.user.emailVerified,true);assert.equal(actual.session.userId,actual.user.id);
  return {id:actual.user.id,sessionId:actual.session.id,cookie};
 }
 const pre=await login();
 const created=await json(call('/api/invitations',{cookie:pre.cookie,method:'POST',data:{templateId:'naadu'}}),201);
 fixtureId=created.id;const detailPath='/api/invitations/'+fixtureId;
 const message='Fictional private wording for this disposable account only';
 const saved=await json(call(detailPath,{cookie:pre.cookie,method:'PUT',headers:{'x-invitation-context':encodeURIComponent(pre.id)},
  data:{version:created.version,draft:{...created.draft,title:'Fictional sign-out draft',description:message,celebrants:'Fictional names'}}}),200);
 const normal=await login(),lost=await login();
 assert.equal(normal.id,pre.id);assert.equal(lost.id,pre.id);assert.equal(new Set([pre.sessionId,normal.sessionId,lost.sessionId]).size,3);
 const tableNames=['invitations','revisions','media','preview_grants','reconciliation_cooldowns','payment_orders','payment_captures','entitlements','publication_jobs','publication_live'];
 const snapshot=async()=>Promise.all(tableNames.map(async table=>(await db.prepare('SELECT * FROM '+table+' ORDER BY rowid').all()).results));
 const before=await snapshot();assert.deepEqual(before.map(x=>x.length),[1,0,0,0,0,0,0,0,0,0]);assert.deepEqual(JSON.parse(before[0][0].draft),saved.draft);
 const nativeSessionRow=id=>db.prepare('SELECT id,userId FROM session WHERE id=?').bind(id).first();
 for(const who of [pre,normal,lost])assert.deepEqual(await nativeSessionRow(who.sessionId),{id:who.sessionId,userId:who.id});
 await expectNativeCurrent(pre);
 async function expectNativeCurrent(who){
  const current=await session(who.cookie);assert.equal(current.user.id,who.id);assert.equal(current.session.id,who.sessionId);assert.equal(current.user.emailVerified,true);
  const detail=await json(call(detailPath,{cookie:who.cookie,headers:{'x-invitation-context':encodeURIComponent(who.id)}}),200);assert.deepEqual(detail.draft,saved.draft);assert.equal(detail.version,saved.version);
 }
 async function expectNativeRevoked(who){
  assert.equal(await nativeSessionRow(who.sessionId),null,'actual sign-out deletes exact session');
  const revoked=await session(who.cookie);assert.equal(revoked?.user??null,null,'old native cookie cannot resolve any account');assert.equal(revoked?.session??null,null);
  assert.deepEqual(await json(call(detailPath,{cookie:who.cookie,headers:{'x-invitation-context':encodeURIComponent(who.id)}}),401),{error:'sign_in_required'});
 }
 browser=await chromium.launch({executablePath:process.env.LOCAL_CHROMIUM||process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE||undefined,headless:true,args:['--no-sandbox','--disable-dev-shm-usage','--mute-audio']});
 const entry=origin+'/app/?invitation='+fixtureId,match=(r,p,m='GET')=>new URL(r.url()).pathname===p&&r.request().method()===m;
 async function open(who,label){
  mode=label;
  const ctx=await browser.newContext({viewport:{width:390,height:844},serviceWorkers:'block',reducedMotion:'reduce'});contexts.add(ctx);
  const eq=who.cookie.indexOf('=');await ctx.addCookies([{name:who.cookie.slice(0,eq),value:who.cookie.slice(eq+1),url:origin,httpOnly:true,sameSite:'Lax'}]);
  await ctx.route('**/*',async route=>{
   const req=route.request(),u=new URL(req.url());
   if(u.origin!==origin){outside.push(u.origin);return route.abort();}
   if(['image','media'].includes(req.resourceType())||/^\/(art|brand|audio|music)\//.test(u.pathname)||u.pathname==='/favicon.ico')return route.abort();
   if(req.method()!=='GET'&&!(req.method()==='POST'&&u.pathname===signoutPath&&!u.search)){unexpected.push(req.method()+' '+u.pathname);return route.abort();}
   return route.continue();
  });
  const page=await ctx.newPage();page.on('pageerror',e=>errors.push(e.message));page.setDefaultTimeout(15000);
  await page.goto(entry,{waitUntil:'domcontentloaded'});
  const title=page.locator('#draft-form [name=title]'),card=page.locator('#invite-list button[data-id="'+fixtureId+'"]');
  await expect(page.locator('#workspace')).toBeVisible();await expect(title).toBeVisible();await expect(title).toHaveValue(saved.draft.title);
  await expect(page.locator('#draft-form [name=description]')).toHaveValue(message);await expect(card).toHaveAttribute('aria-current','true');
  await expect(page.locator('#save-state')).toHaveText('Saved');await expect(page.locator('#sign-out')).toBeEnabled();
  return {ctx,page,title,card,button:page.locator('#sign-out')};
 }
 const close=async x=>{await x.ctx.close();contexts.delete(x.ctx);mode=null};
 const checkPrivateRetained=async x=>{
  await expect(x.page.locator('#workspace')).toBeVisible();await expect(x.title).toBeVisible();await expect(x.title).toHaveValue(saved.draft.title);
  await expect(x.card).toHaveAttribute('aria-current','true');await expect(x.page.locator('#save-state')).toHaveText('Saved');
 };
 const checkSignedOut=async x=>{
  await expect(x.page.locator('#auth-form [name=email]')).toBeVisible();await expect(x.page.locator('#workspace')).toBeHidden();
  await expect(x.page.locator('#editor')).toBeHidden();await expect(x.page.locator('#sign-out')).toBeHidden();
 };
 // Precommit rejection: actual native session is still valid and saved
 // Customer view remains usable. Corrected revalidation may be in flight,
 // so wait for same owner UI rather than test-only synthetic timing.
 const pc=await open(pre,'precommit');
 try{
  const req=pc.page.waitForResponse(r=>match(r,signoutPath,'POST'));
  await pc.button.click();assert.equal((await req).status(),503);
  await expect(pc.button).toBeEnabled();await checkPrivateRetained(pc);
  await expectNativeCurrent(pre);assert.equal(attempts.length,1);assert.equal(attempts[0].nativeStatus,null);
 }finally{await close(pc)}
 // Normal actual owner sign-out: native ACK and cookie-clear delivered.
 const nc=await open(normal,'normal');
 try{
  const req=nc.page.waitForResponse(r=>match(r,signoutPath,'POST'));
  await nc.button.click();assert.equal((await req).status(),200);
  await checkSignedOut(nc);await expectNativeRevoked(normal);
  assert.equal(attempts.length,2);assert.equal(attempts[1].nativeStatus,200);assert.equal(attempts[1].transport,'native-response-delivered');
 }finally{await close(nc)}
 // Causal lane: real current owner, same saved detail, actual native sign-out
 // success and deleted session, original browser response alone aborted by its
 // page route after receiving the real native upstream response.
 // Never issue another POST, focus event, reload, navigation or synthetic
 // logout/session mutation after the deliberate click.
 const lc=await open(lost,'committed-ack-lost');let observed;
 const intercept={entered:0,upstreamStatus:null,aborted:false,requestFailures:0,error:null};
 let routeResolve,routeReject;
 const routeDone=new Promise((resolve,reject)=>{routeResolve=resolve;routeReject=reject});
 const recordFailed=r=>{if(new URL(r.url()).pathname===signoutPath&&r.method()==='POST')intercept.requestFailures++};
 lc.page.on('requestfailed',recordFailed);
 await lc.page.route(origin+signoutPath,async route=>{
  intercept.entered++;
  try{
   assert.equal(intercept.entered,1,'duplicate browser POST never reaches native sign-out');
   assert.equal(route.request().method(),'POST');
   // Actual upstream HTTP handler, which has itself awaited native Workerd
   // sign-out. Neither retry nor redirect is allowed on this fixture route.
   const response=await route.fetch({maxRedirects:0,maxRetries:0,timeout:15000});
   intercept.upstreamStatus=response.status();assert.equal(intercept.upstreamStatus,200);
   assert.equal(attempts.length,3);assert.equal(attempts[2].nativeStatus,200);
   assert.equal(attempts[2].transport,'native-response-held-for-intercept');
   await route.abort('failed');intercept.aborted=true;attempts[2].transport='committed-response-dropped';
   routeResolve();
  }catch(e){intercept.error=e.name;routeReject(e);try{await route.abort('failed')}catch{/* cleanup */}}
 });
 let routeTimer;const boundedRoute=new Promise((resolve,reject)=>{routeTimer=setTimeout(()=>reject(Error('Actual sign-out route.fetch/abort did not complete')),16000)});
 try{
  const beforeClickSessionReads=reads.filter(r=>r.mode==='committed-ack-lost'&&r.path==='/api/auth/get-session').length;
  // The route completion latch is authoritative fixture evidence. Chromium's
  // requestfailed event is recorded diagnostically, not awaited as the sole
  // outcome oracle (socket-close behavior varied on the prior native runner).
  await Promise.all([lc.button.click(),Promise.race([routeDone,boundedRoute])]);
  assert.equal(intercept.entered,1);assert.equal(intercept.upstreamStatus,200);assert.equal(intercept.aborted,true);
  assert.equal(attempts.length,3);assert.equal(attempts[2].nativeStatus,200);assert.equal(attempts[2].nativeSuccess,true);
  assert.equal(attempts[2].transport,'committed-response-dropped');
  await expectNativeRevoked(lost);
  // Bounded independent read-only observation: current buggy source settles
  // with a generic request error and private content remains. Corrected
  // code may complete a real native session check and clear scope instead.
  const scene=()=>lc.page.evaluate(()=>{
   const workspace=document.getElementById('workspace'),account=document.getElementById('account'),editor=document.getElementById('editor'),
    auth=document.getElementById('auth'),signout=document.getElementById('sign-out'),title=document.querySelector('#draft-form [name=title]'),
    error=document.getElementById('studio-error');
   const visible=node=>Boolean(node&&node.getClientRects().length&&getComputedStyle(node).visibility==='visible'&&!node.closest('[hidden],[inert],[aria-hidden="true"]'));
   return {workspaceVisible:visible(workspace),editorVisible:visible(editor),accountVisible:visible(account),authVisible:visible(auth),
    signoutVisible:visible(signout),signoutDisabled:signout.disabled,privateTitleVisible:visible(title)&&title.value.length>0,titleCleared:title.value==='',
    cards:workspace.querySelectorAll('#invite-list button[data-id]').length,errorVisible:visible(error),scopeRetryVisible:visible(document.getElementById('customer-scope-retry'))};
  });
  const start=Date.now();
  do{observed=await scene();if(observed.authVisible&&!observed.workspaceVisible&&observed.titleCleared&&observed.cards===0)break;
   await lc.page.waitForTimeout(100);
  }while(Date.now()-start<8000);
  t.diagnostic('SIGNOUT_ACK_LOSS_NATIVE '+JSON.stringify({nativeStatus:attempts[2].nativeStatus,revokedSession:true,observed,
    browserNativeSessionReadsAfterClick:reads.filter(r=>r.mode==='committed-ack-lost'&&r.path==='/api/auth/get-session').length-beforeClickSessionReads}));
  assert.equal(attempts.length,3); // no automatic sign-out replay
 }finally{
  clearTimeout(routeTimer);lc.page.off('requestfailed',recordFailed);
  t.diagnostic('SIGNOUT_INTERCEPT_FIXTURE '+JSON.stringify({intercept,attempts:attempts.map(x=>({mode:x.mode,nativeStatus:x.nativeStatus,transport:x.transport,hadSetCookie:x.hadSetCookie??null}))}));
  await close(lc);
 }
 // Independent data, other-session and egress controls before the one
 // candidate causal visual verdict, so even red preserves meaningful proof.
 assert.deepEqual(await snapshot(),before);await expectNativeCurrent(pre);
 assert.deepEqual(await nativeSessionRow(pre.sessionId),{id:pre.sessionId,userId:pre.id});
 assert.equal(await nativeSessionRow(normal.sessionId),null);assert.equal(await nativeSessionRow(lost.sessionId),null);
 for(const name of ['DRAFTS','PUBLISHED_HTML','PUBLIC_ASSETS']){const bucket=await mf.getR2Bucket(name,'app');const objects=await bucket.list();assert.equal(objects.truncated,false);assert.deepEqual(objects.objects,[])}
 assert.deepEqual(attempts.map(x=>[x.mode,x.nativeStatus,x.transport]),[
  ['precommit',null,'precommit-503'],['normal',200,'native-response-delivered'],['committed-ack-lost',200,'committed-response-dropped']]);
 assert.ok(attempts.every(x=>Object.keys(x.request).length===0));
 assert.deepEqual(errors,[]);assert.deepEqual(unexpected,[]);assert.deepEqual(outside,[]);assert.deepEqual(outbound,[]);
 assert.ok(observed?.authVisible&&!observed.workspaceVisible&&!observed.editorVisible&&!observed.accountVisible&&
   !observed.privateTitleVisible&&observed.titleCleared&&observed.cards===0&&!observed.signoutVisible,
  'committed native sign-out with lost acknowledgement must not retain revoked private content; existing native account recovery can prove signed out');
});
