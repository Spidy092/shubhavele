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

// Fictional native owner only. Hold an actual ordinary sign-out request
// before native commit and then its real successful response. No lost-ACK
// replay or repeated previously verified aborted response. No provider,
// actual customer, external auth, authorization change, or product write.
const root=fileURLToPath(new URL('../',import.meta.url)),dist=path.resolve(process.env.CUSTOMER_NATIVE_DIST||path.join(root,'dist'));
const staticTypes={'.html':'text/html; charset=utf-8','.js':'application/javascript','.mjs':'application/javascript','.css':'text/css','.woff2':'font/woff2','.woff':'font/woff'};
const signoutPath='/api/auth/sign-out';
const migrations=['0001_auth.sql','0002_invitations.sql','0003_payments.sql','0004_publication.sql','0005_hosting.sql','0006_commerce.sql'];

test('Actual pending Customer sign-out conceals the private scope before and through native commit',{timeout:120000},async t=>{
 // Same genuine packaged artifact contract as ordinary current deployment
 // preparation, not raw file overlay or substitute browser interface.
 const artifact=await verifyCustomerWorkspaceArtifact(pathToFileURL(dist));
 t.diagnostic('SIGNOUT_ARTIFACT '+JSON.stringify(artifact));
 let origin,mf,browser,worker,fixtureId=null,mode=null;
 const contexts=new Set(),outside=[],outbound=[],unexpected=[],errors=[],attempts=[],reads=[];
 const usedModes=new Set(),usedSaveModes=new Set(),gates=new Set();
 const failedSaves=[];let activeGate=null;
 const deferred=()=>{let resolve;const promise=new Promise(r=>resolve=r);return {promise,resolve}};
 const failedSaveGate={entered:deferred(),release:deferred()};
 const bounded=async(p,label)=>{let timer;try{return await Promise.race([p,new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('Timed out: '+label)),15000)})])}finally{clearTimeout(timer)}};
 const readPaths=new Set(['/api/auth/capabilities','/api/auth/get-session','/api/auth/operator-capabilities','/api/templates','/api/save-date/capabilities','/api/invitations']);
 const server=createServer(async(req,res)=>{
  try{
   const u=new URL(req.url,origin),p=u.pathname,method=req.method;
   const isRead=method==='GET'&&(!u.search||(p==='/api/auth/get-session'&&u.search==='?disableCookieCache=true'))&&(readPaths.has(p)||fixtureId&&[
    '/api/invitations/'+fixtureId,'/api/invitations/'+fixtureId+'/orders','/api/invitations/'+fixtureId+'/publication','/api/invitations/'+fixtureId+'/previews'
   ].includes(p));
   const currentMode=mode;
   const isSignout=method==='POST'&&p===signoutPath&&!u.search&&['held-precommit-reject','held-native-success'].includes(currentMode)&&!usedModes.has(currentMode);
   const failedSave=method==='PUT'&&p===('/api/invitations/'+fixtureId)&&!u.search&&currentMode==='failed-save'&&!usedSaveModes.has(currentMode);
   if(isRead||isSignout||failedSave){
    // One-shot fixture transport, mark synchronously before any body read.
    if(isSignout)usedModes.add(currentMode);
    if(failedSave)usedSaveModes.add(currentMode);
    const chunks=[];for await(const c of req)chunks.push(c);
    const raw=Buffer.concat(chunks);let attempt,gate;
    if(failedSave){
     const input=JSON.parse(raw.toString('utf8'));failedSaves.push({version:input.version,title:input.draft?.title});
     // Keep the one real browser save attempt pending until sign-out has
     // actually entered ensureSaved; auto-save timing cannot cause a second
     // independent retry in this negative fixture.
     failedSaveGate.entered.resolve();await failedSaveGate.release.promise;
     res.writeHead(503,{'content-type':'application/json','cache-control':'no-store'});res.end(JSON.stringify({error:'fictional_save_transport_unavailable'}));return;
    }
    if(isSignout){
     gate=activeGate;assert.equal(gate?.mode,currentMode);
     attempt={mode:currentMode,request:JSON.parse(raw.toString('utf8')),nativeStatus:null,transport:'held-before-native'};
     attempts.push(attempt);gate.entered.resolve();await gate.before.promise;
     if(currentMode==='held-precommit-reject'){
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
     attempt.hadSetCookie=cookies.length>0;attempt.transport='held-after-native';
     gate.committed.resolve();await gate.after.promise;
     attempt.transport='native-response-delivered';
    }else{
     const session=p==='/api/auth/get-session'&&native.status===200?JSON.parse(bytes.toString('utf8')):null;
     reads.push({mode:currentMode,path:p===('/api/invitations/'+fixtureId)?'owned-detail':p,status:native.status,
      ...(p==='/api/auth/get-session'?{sessionPresent:Boolean(session?.user?.id),verified:session?.user?.emailVerified===true}:{})});
    }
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
  failedSaveGate.release.resolve();for(const gate of gates){gate.before.resolve();gate.after.resolve()}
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
 const rejected=await login(),pending=await login();
 assert.equal(rejected.id,pre.id);assert.equal(pending.id,pre.id);assert.equal(new Set([pre.sessionId,rejected.sessionId,pending.sessionId]).size,3);
 const tableNames=['invitations','revisions','media','preview_grants','reconciliation_cooldowns','payment_orders','payment_captures','entitlements','publication_jobs','publication_live'];
 const snapshot=async()=>Promise.all(tableNames.map(async table=>(await db.prepare('SELECT * FROM '+table+' ORDER BY rowid').all()).results));
 const before=await snapshot();assert.deepEqual(before.map(x=>x.length),[1,0,0,0,0,0,0,0,0,0]);assert.deepEqual(JSON.parse(before[0][0].draft),saved.draft);
 const nativeSessionRow=id=>db.prepare('SELECT id,userId FROM session WHERE id=?').bind(id).first();
 for(const who of [pre,rejected,pending])assert.deepEqual(await nativeSessionRow(who.sessionId),{id:who.sessionId,userId:who.id});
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
   if(req.method()!=='GET'&&!(req.method()==='POST'&&u.pathname===signoutPath&&!u.search)&&
    !(label==='failed-save'&&req.method()==='PUT'&&u.pathname===detailPath&&!u.search)){unexpected.push(req.method()+' '+u.pathname);return route.abort();}
   return route.continue();
  });
  const page=await ctx.newPage();page.on('pageerror',e=>errors.push(e.message));page.setDefaultTimeout(15000);
  await page.goto(entry,{waitUntil:'domcontentloaded'});
  const title=page.locator('#draft-form [name=title]'),card=page.locator('#invite-list button[data-id="'+fixtureId+'"]');
  await expect(page.locator('#workspace')).toBeVisible();await expect(title).toBeVisible();await expect(title).toHaveValue(saved.draft.title);
  await expect(page.locator('#draft-form [name=description]')).toHaveValue(message);await expect(card).toHaveAttribute('aria-current','true');
  await expect(page.locator('#save-state')).toHaveText('Saved');await expect(page.locator('#sign-out')).toBeEnabled();
  await page.locator('#show-account').click();await expect(page.locator('#account')).toBeVisible();await expect(page.locator('#account-email')).toHaveText(email);
  await expect(page.locator('#workspace')).toBeVisible();
  return {ctx,page,title,card,button:page.locator('#sign-out')};
 }
 const close=async x=>{await x.ctx.close();contexts.delete(x.ctx);mode=null};
 const checkPrivateRetained=async x=>{
  await expect(x.page.locator('#workspace')).toBeVisible();await expect(x.title).toBeVisible();await expect(x.title).toHaveValue(saved.draft.title);
  await expect(x.card).toHaveAttribute('aria-current','true');await expect(x.page.locator('#save-state')).toHaveText('Saved');
  await expect(x.page.locator('#account')).toBeVisible();await expect(x.page.locator('#account-email')).toHaveText(email);
 };
 const checkSignedOut=async x=>{
  await expect(x.page.locator('#auth-form [name=email]')).toBeVisible();await expect(x.page.locator('#workspace')).toBeHidden();
  await expect(x.page.locator('#editor')).toBeHidden();await expect(x.page.locator('#sign-out')).toBeHidden();
 };
 const observations=[];
 const scene=x=>x.page.evaluate(()=>{
  const workspace=document.getElementById('workspace'),account=document.getElementById('account'),editor=document.getElementById('editor'),
   auth=document.getElementById('auth'),signout=document.getElementById('sign-out'),title=document.querySelector('#draft-form [name=title]');
  const visible=node=>Boolean(node&&node.getClientRects().length&&getComputedStyle(node).visibility==='visible'&&!node.closest('[hidden],[inert],[aria-hidden="true"]'));
  // Hidden attribute or the existing inert/aria/visibility scope mask all
  // conceal the private region; mere off-screen position is not protection.
  const concealed=node=>Boolean(node&&(node.hidden||(node.inert&&node.getAttribute('aria-hidden')==='true'&&getComputedStyle(node).visibility==='hidden')));
  return {workspaceVisible:visible(workspace),accountVisible:visible(account),editorVisible:visible(editor),authVisible:visible(auth),
   workspaceConcealed:concealed(workspace),accountConcealed:concealed(account),privateTitleVisible:visible(title)&&title.value.length>0,
   titleCleared:title.value==='',signoutVisible:visible(signout),signoutDisabled:signout.disabled,cards:workspace.querySelectorAll('#invite-list button[data-id]').length};
 });
 const concealed=x=>x.workspaceConcealed&&x.accountConcealed&&!x.workspaceVisible&&!x.accountVisible&&!x.editorVisible&&!x.privateTitleVisible;
 function gate(label){assert.equal(activeGate,null);const g={mode:label,entered:deferred(),before:deferred(),committed:deferred(),after:deferred()};activeGate=g;gates.add(g);return g;}
 function release(g){g.before.resolve();g.after.resolve();gates.delete(g);if(activeGate===g)activeGate=null;}
 async function record(label,x){const value=await scene(x);observations.push({label,value});return value;}
 async function lifecycle(label,x,type){
  // Deterministic lifecycle event on a truly visible document. No fake
  // visibility property, layout mutation or physical-background claim.
  assert.equal(await x.page.evaluate(()=>document.visibilityState),'visible');
  const beforeCount=reads.filter(r=>r.mode===mode&&r.path==='/api/auth/get-session').length;
  const response=x.page.waitForResponse(r=>match(r,'/api/auth/get-session'),{timeout:3000}).catch(()=>null);
  await x.page.evaluate(type=>{if(type==='focus')window.dispatchEvent(new Event('focus'));else document.dispatchEvent(new Event('visibilitychange'));},type);
  const result=await response;if(result){assert.ok([200,401].includes(result.status()));await result.finished();}
  await x.page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
  // If an implementation deliberately suppresses same-owner checks while
  // sign-out is pending, no extra GET is required. If it read, record actual
  // native receipt and sample only after the response settles.
  const sessionReads=reads.filter(r=>r.mode===mode&&r.path==='/api/auth/get-session').slice(beforeCount);
  assert.ok(result||sessionReads.length===0,'a real native lifecycle read must settle before the pending-scope observation');
  const value=await record(label,x);observations.at(-1).nativeSessionReads=sessionReads;
  return value;
 }
 // Distinct failed-save control: sign-out's existing ensureSaved check must
 // fail before sending or concealing anything. One browser PUT is rejected
 // before native transport, no durable row or session is changed.
 const fsCase=await open(pre,'failed-save');
 try{
  const saveWait=fsCase.page.waitForResponse(r=>match(r,detailPath,'PUT'));
  const staged='Fictional unsaved sign-out title';
  await fsCase.title.fill(staged);await fsCase.button.click();await bounded(failedSaveGate.entered.promise,'one pending save before sign-out');
  await expect(fsCase.button).toBeDisabled();failedSaveGate.release.resolve();assert.equal((await saveWait).status(),503);
  await expect(fsCase.button).toBeEnabled();await expect(fsCase.title).toHaveValue(staged);
  await expect(fsCase.page.locator('#workspace')).toBeVisible();await expect(fsCase.page.locator('#account')).toBeVisible();
  await expect(fsCase.page.locator('#save-state')).toHaveText('Not saved');
  assert.equal(attempts.length,0);assert.deepEqual(failedSaves,[{version:saved.version,title:staged}]);
  await expectNativeCurrent(pre);
 }finally{failedSaveGate.release.resolve();await close(fsCase)}
 // Known precommit rejection remains distinct: current native session is
 // valid throughout the held POST, and the successful existing account
 // recheck after 503 restores exactly the prior private presentation.
 const pc=await open(rejected,'held-precommit-reject'),pg=gate('held-precommit-reject');
 try{
  const response=pc.page.waitForResponse(r=>match(r,signoutPath,'POST'),{timeout:40000});
  await pc.button.click();await bounded(pg.entered.promise,'actual sign-out request held before native');
  assert.equal(attempts.length,1);assert.equal(attempts[0].nativeStatus,null);
  await expectNativeCurrent(rejected);await record('precommit rejection held',pc);
  pg.before.resolve();assert.equal((await response).status(),503);
  await expect(pc.button).toBeEnabled();await checkPrivateRetained(pc);await expectNativeCurrent(rejected);
  assert.equal(attempts.length,1);assert.equal(attempts[0].nativeStatus,null);
 }finally{release(pg);await close(pc)}
 // Primary new causal case: one actual native sign-out, held BEFORE commit
 // and AFTER the genuine native200 response. Do not drop or replay its ACK.
 const sc=await open(pending,'held-native-success'),sg=gate('held-native-success');let pendingMaskEvidence;
 try{
  // Passive attribute observation catches a transient scope unmask between
  // the explicit geometry/visibility samples. No DOM/state/layout mutation.
  await sc.page.evaluate(()=>{
   const workspace=document.getElementById('workspace'),account=document.getElementById('account');
   const concealed=n=>n.hidden||(n.inert&&n.getAttribute('aria-hidden')==='true'&&n.style.visibility==='hidden');
   const evidence={states:[],concealSeen:false,reexposures:0};
   const record=()=>{const hidden=concealed(workspace)&&concealed(account);
    if(evidence.concealSeen&&!hidden)evidence.reexposures++;if(hidden)evidence.concealSeen=true;
    if(evidence.states.length<80)evidence.states.push({workspace:concealed(workspace),account:concealed(account)});
   };
   const observer=new MutationObserver(record);
   for(const n of [workspace,account])observer.observe(n,{attributes:true,attributeFilter:['hidden','inert','aria-hidden','style']});
   record();window.pendingSignoutMaskObservation={evidence,stop(){observer.disconnect();record();return evidence}};
  });
  const response=sc.page.waitForResponse(r=>match(r,signoutPath,'POST'),{timeout:40000});
  await sc.button.click();await bounded(sg.entered.promise,'actual sign-out pending before native commit');
  assert.equal(attempts.length,2);assert.equal(attempts[1].nativeStatus,null);
  await expectNativeCurrent(pending);await record('success before native commit',sc);
  await lifecycle('focus while current native session valid and sign-out pending',sc,'focus');
  await lifecycle('visible lifecycle while current native session valid and sign-out pending',sc,'visibilitychange');
  await expectNativeCurrent(pending);
  sg.before.resolve();await bounded(sg.committed.promise,'actual native sign-out committed and response held');
  assert.equal(attempts[1].nativeStatus,200);assert.equal(attempts[1].nativeSuccess,true);
  assert.equal(attempts[1].transport,'held-after-native');await expectNativeRevoked(pending);
  await record('native session revoked while browser response held',sc);
  await lifecycle('focus while native session revoked and ACK held',sc,'focus');
  await lifecycle('visible lifecycle while native session revoked and ACK held',sc,'visibilitychange');
  await expectNativeRevoked(pending);assert.equal(attempts.length,2);
  pendingMaskEvidence=await sc.page.evaluate(()=>window.pendingSignoutMaskObservation.stop());
  sg.after.resolve();assert.equal((await response).status(),200);
  await checkSignedOut(sc);await expectNativeRevoked(pending);
  assert.equal(attempts[1].transport,'native-response-delivered');
 }finally{release(sg);await close(sc)}
 // Complete independent data, session, transport and egress controls BEFORE
 // applying the candidate visual verdict. No lost-ACK result in this test.
 assert.deepEqual(await snapshot(),before);await expectNativeCurrent(pre);await expectNativeCurrent(rejected);await expectNativeRevoked(pending);
 assert.equal(await nativeSessionRow(pending.sessionId),null);
 assert.deepEqual(await nativeSessionRow(rejected.sessionId),{id:rejected.sessionId,userId:rejected.id});
 assert.deepEqual(await nativeSessionRow(pre.sessionId),{id:pre.sessionId,userId:pre.id});
 for(const name of ['DRAFTS','PUBLISHED_HTML','PUBLIC_ASSETS']){const bucket=await mf.getR2Bucket(name,'app');const objects=await bucket.list();assert.equal(objects.truncated,false);assert.deepEqual(objects.objects,[])}
 assert.deepEqual(attempts.map(x=>[x.mode,x.nativeStatus,x.transport]),[
  ['held-precommit-reject',null,'precommit-503'],['held-native-success',200,'native-response-delivered']]);
 assert.ok(attempts.every(x=>Object.keys(x.request).length===0));assert.equal(failedSaves.length,1);
 assert.deepEqual(errors,[]);assert.deepEqual(unexpected,[]);assert.deepEqual(outside,[]);assert.deepEqual(outbound,[]);
 t.diagnostic('NATIVE_PENDING_SIGNOUT '+JSON.stringify({observations,pendingMaskEvidence,verifiedIndependentControls:true,
  nativeAttempts:attempts.map(x=>({mode:x.mode,nativeStatus:x.nativeStatus,transport:x.transport}))}));
 assert.equal(observations.length,7);
 assert.ok(observations.every(x=>concealed(x.value))&&pendingMaskEvidence?.concealSeen===true&&pendingMaskEvidence.reexposures===0,
  'private Customer workspace and account must remain concealed throughout the actual pending sign-out, including native lifecycle checks');
});
