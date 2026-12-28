import assert from 'node:assert/strict';
import {test} from 'node:test';
import {stat} from 'node:fs/promises';
import {resolve,sep} from 'node:path';
import {chromium} from 'playwright';
import {expect} from '@playwright/test';

// Existing actual compiled Customer dashboard with fictional intercepted GETs
// only. No session creation, data mutation, actual account or provider.
const origin='http://127.0.0.1:4322',template='classic-ivory';
const owner={id:'fictional-saved-list-owner',email:'saved-list@example.invalid',emailVerified:true};
const make=(id,title)=>({id,title,templateId:template,version:3,draft:{templateId:template,title,description:'Fictional retained wording',sections:[],ceremonies:[]}});
const a=make('a1111111-1111-4111-8111-111111111111','Fictional current saved invitation');
const b=make('b2222222-2222-4222-8222-222222222222','Fictional second saved invitation');
const good=make('c3333333-3333-4333-8333-333333333333','Fictional older saved invitation');
const stale=make('d4444444-4444-4444-8444-444444444444','Fictional obsolete late page');
const cursor='1700000000000:'+b.id;
const dist=resolve(process.env.CUSTOMER_NATIVE_DIST||'dist');
function deferred(){let release;const promise=new Promise(r=>{release=r;});return {release,promise};}

test('Ordinary saved-invitations older-page read recovers explicitly without replacing current selection or accepting late old page',{timeout:90000},async t=>{
 assert.ok(process.env.LOCAL_CHROMIUM,'Use designated existing Chromium');
 const browser=await chromium.launch({executablePath:process.env.LOCAL_CHROMIUM,headless:true,args:['--no-sandbox','--disable-dev-shm-usage','--mute-audio']});
 const ctx=await browser.newContext({viewport:{width:390,height:844},serviceWorkers:'block',reducedMotion:'reduce',timezoneId:'Asia/Kolkata'});
 const arrived=deferred(),held=deferred(),lateAttempted=deferred(),oldTerminal=deferred();
 t.after(async()=>{held.release();try{await ctx.close();}finally{await browser.close();}});
 const page=await ctx.newPage(),outside=[],writes=[],unexpected=[],errors=[],lists=[],details=[];
 page.on('pageerror',e=>errors.push(e.message));
 let olderAttempts=0,oldRequest=null;
 // Record the first intercepted request's actual browser terminal event
 // before it may be aborted. A route.fulfill resolution is not a response.
 page.on('requestfailed',request=>{if(request===oldRequest)oldTerminal.release({kind:'requestfailed',error:request.failure()?.errorText});});
 page.on('response',response=>{if(response.request()===oldRequest)oldTerminal.release({kind:'response',response});});
 await ctx.route('**/*',async route=>{
  const req=route.request(),u=new URL(req.url()),p=u.pathname;
  const json=(body,status=200)=>route.fulfill({status,contentType:'application/json',body:JSON.stringify(body)});
  if(u.origin!==origin){outside.push(u.origin);return route.abort();}
  if(!['GET','HEAD'].includes(req.method())){writes.push(req.method()+' '+p);return route.abort();}
  if(p.startsWith('/preview/')||p.startsWith('/i/')||(/^\/api\//.test(p)&&/\/(?:uploads|media|assets|scene-assets|qr)(?:\/|$)/.test(p))){unexpected.push(req.method()+' '+p);return route.abort();}
  if(['image','media'].includes(req.resourceType())||/^\/(art|brand|audio|music)\//.test(p))return route.abort();
  if(p==='/api/auth/capabilities')return json({password:true,google:false});
  if(p==='/api/auth/get-session')return json({user:owner});
  if(p==='/api/auth/operator-capabilities'||p==='/api/save-date/capabilities')return json({},404);
  if(p==='/api/templates')return json({invitationCreateIntentVersion:1,templates:[{id:template,name:'Classic Ivory'}],checkoutEnabled:false,sharedPreviewsEnabled:false});
  if(p==='/api/invitations'){
   assert.equal(req.headers()['x-invitation-context'],encodeURIComponent(owner.id));
   const before=u.searchParams.get('before');lists.push(before);
   if(before===null){assert.equal(u.search,'');return json({ownerId:owner.id,invitations:[a,b],pageCursor:null,nextCursor:cursor});}
   assert.equal(before,cursor);assert.equal([...u.searchParams.keys()].length,1);olderAttempts++;
   if(olderAttempts===1){
    oldRequest=req;arrived.release();await held.promise;lateAttempted.release();
    try{await json({ownerId:owner.id,invitations:[stale],pageCursor:cursor,nextCursor:null});}
    catch{/* The actual browser terminal event, not a route exception, proves settlement. */}
    return;
   }
   if(olderAttempts===2)return json({ownerId:owner.id,invitations:[good],pageCursor:cursor,nextCursor:null});
   unexpected.push('Unexpected older-page read');return json({},503);
  }
  const base='/api/invitations/'+a.id;
  if(p===base){details.push(p);return json(a);}
  if(p===base+'/orders')return json({order:null});
  if(p===base+'/publication')return json({state:'not-published',entitled:false,url:null,pending:null});
  if(p===base+'/previews')return json({previews:[]});
  if(p.startsWith('/api/')){unexpected.push('GET '+p);return json({},404);}
  if(p!=='/app/'&&!/^\/app\/[A-Za-z0-9._-]+\.(?:js|css)$/.test(p)&&!/^\/_astro\/[A-Za-z0-9._-]+\.(?:js|css|woff2?|svg)$/.test(p)){unexpected.push('static '+p);return route.abort();}
  try{let f=resolve(dist,'.'+decodeURIComponent(p));assert.ok(f.startsWith(dist+sep));if((await stat(f)).isDirectory())f=resolve(f,'index.html');return route.fulfill({path:f});}
  catch{return route.fulfill({status:404,body:''});}
 });
 try{
  await page.goto(origin+'/app/');
  const list=page.locator('#invite-list'),more=page.locator('#invite-list-more'),refresh=page.locator('#invite-list-refresh'),note=page.locator('#invite-list-feedback'),title=page.locator('#draft-form [name=title]');
  const row=x=>list.getByRole('button',{name:x.title,exact:true});
  await expect(row(a)).toBeVisible();await expect(row(b)).toBeVisible();
  await row(a).click();await expect(title).toHaveValue(a.title);await expect(row(a)).toHaveAttribute('aria-current','true');
  await expect(more).toBeEnabled();await expect(more).toHaveText('Load older saved drafts');
  assert.deepEqual(lists,[null]);assert.deepEqual(details,['/api/invitations/'+a.id]);
  await more.focus();await more.press('Enter');await arrived.promise;
  await expect(more).toBeDisabled();await expect(list).toHaveAttribute('aria-busy','true');
  // Same ordinary 10s read bound as already-reviewed account-history UX.
  // Do not finish, retry or advance a fake clock during this wait.
  await page.waitForTimeout(10500);
  await expect(row(a)).toBeVisible();await expect(row(b)).toBeVisible();await expect(row(a)).toHaveAttribute('aria-current','true');
  await expect(title).toHaveValue(a.title);await expect(row(good)).toHaveCount(0);await expect(row(stale)).toHaveCount(0);
  assert.deepEqual(lists,[null,cursor]);assert.deepEqual(details,['/api/invitations/'+a.id]);
  assert.deepEqual(writes,[]);assert.deepEqual(outside,[]);assert.deepEqual(unexpected,[]);assert.deepEqual(errors,[]);
  const status={note:await note.textContent(),more:await more.textContent(),moreEnabled:await more.isEnabled(),refreshEnabled:await refresh.isEnabled(),busy:await list.getAttribute('aria-busy'),requests:lists.map(x=>x===null?'first':'older')};
  t.diagnostic('Actual retained saved list after held older read: '+JSON.stringify(status));
  // If baseline lacks recovery, stop here with retained raw diagnostics;
  // finally unblocks fixture only. No fabricated successful retry.
  assert.equal(status.moreEnabled,true,'Existing older-page Retry must become actionable after bounded read');
  assert.equal(status.more,'Retry loading older drafts');
  assert.equal(status.busy,null);assert.equal(status.refreshEnabled,true);
  assert.equal(status.note,'Could not check older drafts. Retry loading older drafts; previously checked drafts are still here.');
  // One deliberate same-cursor read only after visible recovery.
  await more.focus();await more.press('Enter');await expect(row(good)).toBeVisible();await expect(more).toBeHidden();
  assert.deepEqual(lists,[null,cursor,cursor]);
  t.diagnostic('Actual explicit same-cursor retry returned current older row; original terminal observation next.');
  held.release();await lateAttempted.promise;const old=await oldTerminal.promise;
  let oldOutcome;
  if(old.kind==='response'){assert.equal(await old.response.finished(),null);oldOutcome='response finished';}
  else {assert.equal(old.kind,'requestfailed');assert.ok(old.error);oldOutcome='requestfailed: '+old.error;}
  t.diagnostic('Actual original older read terminal: '+oldOutcome);
  await page.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done))));
  await expect(row(stale)).toHaveCount(0);
  await expect(row(a)).toBeVisible();await expect(row(b)).toBeVisible();await expect(row(good)).toBeVisible();await expect(row(a)).toHaveAttribute('aria-current','true');
  await expect(title).toHaveValue(a.title);await expect(list).not.toHaveAttribute('aria-busy','true');
  assert.deepEqual(lists,[null,cursor,cursor]);assert.deepEqual(details,['/api/invitations/'+a.id]);
  assert.deepEqual(writes,[]);assert.deepEqual(outside,[]);assert.deepEqual(unexpected,[]);assert.deepEqual(errors,[]);
  t.diagnostic('Actual explicit same-cursor retry, current selection retained, late obsolete page ignored ('+oldOutcome+').');
 }finally{held.release();}
});

// Additive real loopback response framing, adapted from the existing ordinary
// account-history streamed-read fixture. All identity/data DTOs fictional and
// intercepted. Only the exact first older-page GET reaches local HTTP.
async function streamedSavedInvitations(t,statusCode){
 const {createServer}=await import('node:http');
 const browser=await chromium.launch({executablePath:process.env.LOCAL_CHROMIUM,headless:true,args:['--no-sandbox','--disable-dev-shm-usage','--mute-audio']});
 const ctx=await browser.newContext({viewport:{width:390,height:844},serviceWorkers:'block',reducedMotion:'reduce',timezoneId:'Asia/Kolkata'});
 const page=await ctx.newPage(),outside=[],writes=[],unexpected=[],errors=[],lists=[],details=[];
 const streamStarted=deferred(),streamClosed=deferred(),oldTerminal=deferred();
 let sessionReads=0,olderAttempts=0,streamReads=0,headersSent=false,serverResponse,oldRequest=null,closed=false,local;
 const server=createServer((req,res)=>{
  const u=new URL(req.url,local);
  if(req.method!=='GET'||u.pathname!=='/api/invitations'||u.searchParams.get('before')!==cursor||[...u.searchParams.keys()].length!==1||streamReads!==0||req.headers['x-invitation-context']!==encodeURIComponent(owner.id)){
   unexpected.push('unexpected loopback '+req.method+' '+u.pathname);res.writeHead(404).end();return;
  }
  streamReads++;serverResponse=res;res.on('close',()=>{closed=true;streamClosed.release();});
  res.writeHead(statusCode,{'content-type':'application/json','cache-control':'no-store'});
  res.flushHeaders();headersSent=res.headersSent;
  if(statusCode===409)res.end(JSON.stringify({error:'invitation_account_changed'}));
  else res.write(statusCode===200?'{"ownerId":':'{"error":');
  streamStarted.release();
 });
 t.after(async()=>{try{await ctx.close();}finally{try{await browser.close();}finally{serverResponse?.destroy();server.closeAllConnections();if(server.listening)await new Promise(done=>server.close(done));}}});
 await new Promise((done,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',done);});
 const address=server.address();assert.ok(address&&typeof address!=='string');local='http://127.0.0.1:'+address.port;
 page.on('pageerror',e=>errors.push(e.message));
 page.on('requestfailed',r=>{if(r===oldRequest)oldTerminal.release({kind:'requestfailed',error:r.failure()?.errorText});});
 page.on('requestfinished',r=>{if(r===oldRequest)oldTerminal.release({kind:'requestfinished',request:r});});
 await ctx.route('**/*',async route=>{
  const req=route.request(),u=new URL(req.url()),p=u.pathname;
  const json=(body,status=200)=>route.fulfill({status,contentType:'application/json',body:JSON.stringify(body)});
  if(u.origin!==local){outside.push(u.origin);return route.abort();}
  if(!['GET','HEAD'].includes(req.method())){writes.push(req.method()+' '+p);return route.abort();}
  if(p.startsWith('/preview/')||p.startsWith('/i/')||(/^\/api\//.test(p)&&/\/(?:uploads|media|assets|scene-assets|qr)(?:\/|$)/.test(p))){unexpected.push(req.method()+' '+p);return route.abort();}
  if(['image','media'].includes(req.resourceType())||/^\/(art|brand|audio|music)\//.test(p))return route.abort();
  if(p==='/api/auth/capabilities')return json({password:true,google:false});
  if(p==='/api/auth/get-session'){sessionReads++;return statusCode!==200&&headersSent?json(null):json({user:owner});}
  if(p==='/api/auth/operator-capabilities'||p==='/api/save-date/capabilities')return json({},404);
  if(p==='/api/templates')return json({invitationCreateIntentVersion:1,templates:[{id:template,name:'Classic Ivory'}],checkoutEnabled:false,sharedPreviewsEnabled:false});
  if(p==='/api/invitations'){
   assert.equal(req.headers()['x-invitation-context'],encodeURIComponent(owner.id));
   const before=u.searchParams.get('before');lists.push(before);
   if(before===null){assert.equal(u.search,'');return json({ownerId:owner.id,invitations:[a,b],pageCursor:null,nextCursor:cursor});}
   assert.equal(before,cursor);assert.equal([...u.searchParams.keys()].length,1);olderAttempts++;
   if(olderAttempts===1){oldRequest=req;return route.continue();}
   if(statusCode===200&&olderAttempts===2)return json({ownerId:owner.id,invitations:[good],pageCursor:cursor,nextCursor:null});
   unexpected.push('Unexpected older-page read');return json({},503);
  }
  const base='/api/invitations/'+a.id;
  if(p===base){details.push(p);return json(a);}
  if(p===base+'/orders')return json({order:null});
  if(p===base+'/publication')return json({state:'not-published',entitled:false,url:null,pending:null});
  if(p===base+'/previews')return json({previews:[]});
  if(p.startsWith('/api/')){unexpected.push('GET '+p);return json({},404);}
  if(p!=='/app/'&&!/^\/app\/[A-Za-z0-9._-]+\.(?:js|css)$/.test(p)&&!/^\/_astro\/[A-Za-z0-9._-]+\.(?:js|css|woff2?|svg)$/.test(p)){unexpected.push('static '+p);return route.abort();}
  try{let f=resolve(dist,'.'+decodeURIComponent(p));assert.ok(f.startsWith(dist+sep));if((await stat(f)).isDirectory())f=resolve(f,'index.html');return route.fulfill({path:f});}
  catch{return route.fulfill({status:404,body:''});}
 });
 await page.goto(local+'/app/');
 const list=page.locator('#invite-list'),more=page.locator('#invite-list-more'),refresh=page.locator('#invite-list-refresh'),note=page.locator('#invite-list-feedback'),title=page.locator('#draft-form [name=title]');
 const row=x=>list.getByRole('button',{name:x.title,exact:true});
 await expect(row(a)).toBeVisible();await expect(row(b)).toBeVisible();
 await row(a).click();await expect(title).toHaveValue(a.title);await expect(row(a)).toHaveAttribute('aria-current','true');
 await expect(more).toBeEnabled();assert.deepEqual(lists,[null]);assert.deepEqual(details,['/api/invitations/'+a.id]);
 const initialSessions=sessionReads;
 const headers=page.waitForResponse(r=>r.request()===oldRequest);
 await more.focus();await more.press('Enter');await streamStarted.promise;
 const observed=await headers;assert.equal(observed.status(),statusCode);
 assert.ok(observed.headers()['content-type'].includes('application/json'));assert.equal(headersSent,true);assert.equal(streamReads,1);
 if(statusCode!==409)assert.equal(serverResponse.writableEnded,false);
 if(statusCode===200){
  await expect(more).toBeDisabled();await expect(list).toHaveAttribute('aria-busy','true');
  await page.waitForTimeout(10500);
  await expect(note).toHaveText('Could not check older drafts. Retry loading older drafts; previously checked drafts are still here.');
  await expect(more).toHaveText('Retry loading older drafts');await expect(more).toBeEnabled();await expect(refresh).toBeEnabled();
  await expect(list).not.toHaveAttribute('aria-busy','true');await expect(row(a)).toBeVisible();await expect(row(b)).toBeVisible();
  await expect(row(a)).toHaveAttribute('aria-current','true');await expect(title).toHaveValue(a.title);
  assert.deepEqual(lists,[null,cursor]);assert.equal(sessionReads,initialSessions);
  const terminal=await oldTerminal.promise;assert.equal(terminal.kind,'requestfailed');assert.ok(terminal.error);
  await streamClosed.promise;assert.equal(closed,true);assert.equal(serverResponse.writableEnded,false);
  await more.focus();await more.press('Enter');await expect(row(good)).toBeVisible();await expect(more).toBeHidden();
  await expect(row(a)).toBeVisible();await expect(row(b)).toBeVisible();await expect(row(a)).toHaveAttribute('aria-current','true');await expect(title).toHaveValue(a.title);
  assert.deepEqual(lists,[null,cursor,cursor]);assert.equal(sessionReads,initialSessions);
  t.diagnostic(JSON.stringify({statusCode,headersSent,bodyEnded:serverResponse.writableEnded,closed,terminal:terminal.error,lists:lists.map(x=>x===null?'first':'older'),initialSessions,sessionReads}));
 }else{
  if(statusCode===409){assert.equal(await observed.finished(),null);assert.equal(serverResponse.writableEnded,true);}
  // Known denial triggers the existing ordinary recheck before the read
  // deadline; the explicitly fictional next session is null in this fixture.
  await expect(page.locator('#auth')).toBeVisible({timeout:5000});
  await expect(page.locator('#workspace')).toBeHidden();
  await expect(row(a)).toHaveCount(0);await expect(row(b)).toHaveCount(0);
  await expect(title).not.toHaveValue(a.title);
  assert.equal(sessionReads,initialSessions+1);assert.deepEqual(lists,[null,cursor]);
  const terminal=await oldTerminal.promise;
  if(statusCode===409){assert.equal(terminal.kind,'requestfinished');const response=await terminal.request.response();assert.ok(response);assert.equal(await response.finished(),null);}
  else{assert.equal(terminal.kind,'requestfailed');assert.ok(terminal.error);await streamClosed.promise;assert.equal(closed,true);assert.equal(serverResponse.writableEnded,false);}
  t.diagnostic(JSON.stringify({statusCode,headersSent,bodyEnded:serverResponse.writableEnded,closed,terminal:terminal.kind,error:terminal.error??null,lists:lists.map(x=>x===null?'first':'older'),initialSessions,sessionReads}));
 }
 assert.deepEqual(details,['/api/invitations/'+a.id]);assert.deepEqual(writes,[]);assert.deepEqual(outside,[]);assert.deepEqual(unexpected,[]);assert.deepEqual(errors,[]);
}
for(const statusCode of [200,401,403,409])test('Additive saved-list '+statusCode+' response framing and existing ordinary recovery',{timeout:90000},async t=>{
 assert.ok(process.env.LOCAL_CHROMIUM,'Use designated existing Chromium');
 await streamedSavedInvitations(t,statusCode);
});
