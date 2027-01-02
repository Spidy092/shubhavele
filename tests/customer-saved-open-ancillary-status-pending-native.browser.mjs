import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import {readFile,stat} from 'node:fs/promises';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {verifyCustomerWorkspaceArtifact} from '../src/lib/customer-workspace-static-build.mjs';
import {test} from 'node:test';
import {build} from 'esbuild';
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
import {readAuthEmail} from '../workers/application/auth-email.mjs';
import {chromium} from 'playwright';
import {expect} from '@playwright/test';
import path from 'node:path';

const origin='https://localhost:8788';
const root=fileURLToPath(new URL('..',import.meta.url));
const dist=path.resolve(process.env.CUSTOMER_NATIVE_DIST||path.join(root,'dist'));

// One disposable fictional ordinary saved Customer draft. The existing own
// empty publication-status GET is read-only; no publishing, checkout, provider,
// real account/media, protected operator action or external requests.
test('native deliberate saved-draft Open releases Reload selected draft after exact own detail mounts despite held empty status',{timeout:90000},async t=>{
 const artifact=await verifyCustomerWorkspaceArtifact(pathToFileURL(dist));t.diagnostic('OPEN_COMPLETION_ARTIFACT '+JSON.stringify(artifact));
 const bindings={APP_ORIGIN:origin,APP_ENV:'development',AUTH_LOCAL_DEV:'true',AUTH_EMAIL_MODE:'capture',
  BETTER_AUTH_SECRET:randomBytes(36).toString('hex'),AUTH_EMAIL_OUTBOX_KEY:randomBytes(36).toString('hex'),MAX_UPLOAD_BYTES:'1048576',MAX_IMAGE_DIMENSION:'2048',MAX_IMAGES_PER_INVITATION:'8'};
 const {outputFiles}=await build({stdin:{contents:"export {default} from './workers/application/index.mjs';",resolveDir:root},
  bundle:true,write:false,platform:'browser',format:'esm',conditions:['workerd','worker','module'],external:['node:*','cloudflare:*']});
 const outbound=[],unexpected=[],outside=[],errors=[];
 let browser,ctx,releaseHeld=()=>{};
 const runtime=new Miniflare(convertV4MiniflareOptions({workers:[
  {name:'app-fixture',compatibilityDate:'2026-12-10',compatibilityFlags:['nodejs_compat'],
   modules:[{type:'ESModule',path:'application.mjs',contents:outputFiles[0].text}],bindings,
   d1Databases:['DB'],r2Buckets:{DRAFTS:'owned',PUBLISHED_HTML:'live',PUBLIC_ASSETS:'assets'},outboundService:'no-egress'},
  {name:'no-egress',compatibilityDate:'2026-12-10',modules:true,
   script:'export default { fetch(request, env) { return env.RECORD.fetch(request); } }',
   serviceBindings:{RECORD(request){outbound.push(new URL(request.url).hostname);return new Response(null,{status:502});}}}
 ]}));
 t.after(async()=>{
  const failures=[],cleanup=async action=>{try{await action();}catch(error){failures.push(error);}};
  releaseHeld();
  if(ctx)await cleanup(()=>ctx.close());
  if(browser)await cleanup(()=>browser.close());
  await cleanup(()=>runtime.dispose());
  for(const list of [outbound,unexpected,outside,errors])await cleanup(()=>assert.deepEqual(list,[]));
  if(failures.length)throw new AggregateError(failures,'Native draft-open fixture cleanup failed');
 });
 const app=await runtime.getWorker('app-fixture'),db=await runtime.getD1Database('DB','app-fixture');
 for(const name of ['0001_auth.sql','0002_invitations.sql','0003_payments.sql','0004_publication.sql','0005_hosting.sql','0006_commerce.sql']){
  const sql=await readFile(new URL('../workers/application/migrations/'+name,import.meta.url),'utf8');
  await db.batch(sql.replace(/^\s*--.*$/gm,'').split(';').map(x=>x.trim()).filter(Boolean).map(x=>db.prepare(x)));
 }
 const post=(url,data,cookie)=>app.fetch(origin+url,{method:'POST',redirect:'manual',headers:{origin,'content-type':'application/json',...(cookie?{cookie}:{})},body:JSON.stringify(data)});
 const json=async(resp,status)=>{assert.equal(resp.status,status,await resp.clone().text());return resp.json()};
 const email='held-open-status-fictional@example.invalid',password='Fictional-'+randomBytes(20).toString('hex');
 await json(await post('/api/auth/sign-up/email',{name:'Fictional owner',email,password}),200);
 const mail=await readAuthEmail(bindings,await db.prepare("SELECT * FROM auth_email_outbox WHERE purpose='verify'").first());
 assert.equal(mail.email,email);
 const verified=await app.fetch(mail.url,{redirect:'manual'});assert.ok([302,303].includes(verified.status));await verified.body?.cancel();
 const signed=await post('/api/auth/sign-in/email',{email,password});
 const cookie=signed.headers.getSetCookie().find(h=>h.startsWith('__Secure-better-auth.session_token=')).split(';')[0];
 await json(signed,200);
 const nativeSession=await json(await app.fetch(origin+'/api/auth/get-session?disableCookieCache=true',{method:'GET',headers:{origin,cookie}}),200);
 assert.equal(nativeSession.user.emailVerified,true);assert.equal(nativeSession.session.userId,nativeSession.user.id);const owner=nativeSession.user.id;
 // Exactly one ordinary fictional saved invitation is seeded before browser
 // testing. No browser or additional native write after fixture setup.
 const blank=await json(await post('/api/invitations',{templateId:'naadu'},cookie),201);
 const detail='/api/invitations/'+blank.id;
 const saved=await json(await app.fetch(origin+detail,{method:'PUT',headers:{origin,cookie,'content-type':'application/json','x-invitation-context':encodeURIComponent(owner)},
  body:JSON.stringify({version:blank.version,draft:{...blank.draft,title:'Fictional saved invitation for delayed status',description:'Fictional previously confirmed draft'}})}),200);
 assert.equal(saved.id,blank.id);assert.equal(saved.version,blank.version+1);
 const tables=['invitations','revisions','media','preview_grants','payment_orders','payment_captures','entitlements','publication_jobs','publication_live'];
 const snapshot=async()=>Promise.all(tables.map(async table=>(await db.prepare('SELECT * FROM '+table+' ORDER BY rowid').all()).results));
 const initial=await snapshot();assert.deepEqual(initial.map(x=>x.length),[1,0,0,0,0,0,0,0,0]);
 assert.equal(initial[0][0].owner_id,owner);assert.equal(initial[0][0].draft_version,saved.version);assert.deepEqual(JSON.parse(initial[0][0].draft),saved.draft);
 const checkRows=async()=>{
  assert.deepEqual(await snapshot(),initial);
  const current=await json(await app.fetch(origin+detail,{method:'GET',headers:{origin,cookie,'x-invitation-context':encodeURIComponent(owner)} }),200);
  assert.equal(current.id,saved.id);assert.equal(current.version,saved.version);assert.deepEqual(current.draft,saved.draft);
  for(const name of ['DRAFTS','PUBLIC_ASSETS','PUBLISHED_HTML']){const bucket=await runtime.getR2Bucket(name,'app-fixture');const objects=await bucket.list();assert.equal(objects.truncated,false);assert.deepEqual(objects.objects,[]);}
 };
 await checkRows();
 browser=await chromium.launch({headless:true,executablePath:process.env.LOCAL_CHROMIUM||process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE||undefined,args:['--no-sandbox','--disable-dev-shm-usage','--mute-audio']});
 ctx=await browser.newContext({viewport:{width:390,height:844},reducedMotion:'reduce',serviceWorkers:'block'});
 const at=cookie.indexOf('=');await ctx.addCookies([{name:cookie.slice(0,at),value:cookie.slice(at+1),url:origin,httpOnly:true,secure:true,sameSite:'Lax'}]);
 function deferred(){let resolve;const promise=new Promise(r=>{resolve=r;});return {resolve,promise};}
 const entered=deferred(),held=deferred(),settled=deferred();releaseHeld=()=>held.resolve();
 const detailReads=[],statusReads=[],readOrder=[],writes=[];
 let statusHeld=false,statusDelivered=false;
 const readBase=new Set(['/api/auth/capabilities','/api/auth/get-session','/api/auth/operator-capabilities','/api/save-date/capabilities','/api/templates','/api/invitations']);
 const redact=p=>p.replace(/[-a-f0-9]{36}/g,'<fictional>');
 const bounded=async(p,label,ms=15000)=>{let timer;try{return await Promise.race([p,new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('Timed out: '+label)),ms)})]);}finally{clearTimeout(timer);}};
 const page=await ctx.newPage();page.on('pageerror',e=>errors.push(e.message));page.setDefaultTimeout(15000);
 await ctx.route('**/*',async route=>{
  const req=route.request(),u=new URL(req.url()),p=u.pathname,m=req.method();
  if(u.origin!==origin){outside.push(u.origin);return route.abort();}
  if(['image','media'].includes(req.resourceType())||/^\/(art|brand|audio|music)\//.test(p)||p==='/favicon.ico')return route.abort();
  if(m!=='GET'){writes.push(m+' '+redact(p));return route.abort();}
  const exactReadQuery=!u.search||p==='/api/auth/get-session'&&u.search==='?disableCookieCache=true';
  const read=exactReadQuery&&(readBase.has(p)||[detail,detail+'/publication',detail+'/orders',detail+'/previews'].includes(p));
  if(read){
   try{
    const h=new Headers(await req.allHeaders());h.set('origin',origin);
    const response=await app.fetch(req.url(),{method:'GET',headers:h,redirect:'manual'});
    const body=Buffer.from(await response.arrayBuffer()),headers=Object.fromEntries(response.headers);
    delete headers['content-length'];delete headers['content-encoding'];headers['cache-control']='no-store';
    if(p==='/api/templates'){
     assert.equal(response.status,200);const catalogue=JSON.parse(body.toString('utf8'));
     assert.equal(catalogue.sharedPreviewsEnabled,false);assert.equal(catalogue.checkoutEnabled,false);assert.equal(catalogue.paymentCheckEnabled,false);
    }else if(p===detail){
     assert.equal(response.status,200);assert.equal(h.get('x-invitation-context'),encodeURIComponent(owner));
     const actual=JSON.parse(body.toString('utf8'));assert.equal(actual.id,saved.id);assert.equal(actual.version,saved.version);assert.deepEqual(actual.draft,saved.draft);
     detailReads.push({status:response.status});readOrder.push('owned-detail');
    }else if(p===detail+'/publication'){
     assert.equal(response.status,200);const actual=JSON.parse(body.toString('utf8'));
     assert.equal(actual.state,'not-published');assert.equal(actual.entitled,false);assert.equal(actual.publicPath,null);assert.equal(actual.url,null);assert.equal(actual.pending,null);assert.equal(actual.liveGeneration,0);
     statusReads.push({status:response.status,value:actual});readOrder.push('empty-status');
     if(!statusHeld){
      // Existing ordinary owner read-only empty status only. Hold genuine
      // native response before the browser receives it, no status substitute.
      statusHeld=true;entered.resolve();await held.promise;
      try{await route.fulfill({status:response.status,headers,body});statusDelivered=true;settled.resolve('delivered');}
      catch{settled.resolve('browser-read-ended');}
      return;
     }
    }else if(p===detail+'/orders'){
     assert.equal(response.status,200);assert.equal(JSON.parse(body.toString('utf8')).order,null);readOrder.push('empty-orders');
    }
    return route.fulfill({status:response.status,headers,body});
   }catch(e){unexpected.push('Native saved-draft route fixture '+e.name);try{await route.abort()}catch{}return;}
  }
  if(p.startsWith('/api/')||p.startsWith('/preview/')||p.startsWith('/i/')){
   unexpected.push(m+' '+redact(p));return route.abort();
  }
  if(p!=='/app/'&&!/^\/app\/[A-Za-z0-9._-]+\.(?:js|css)$/.test(p)&&!/^\/_astro\/[A-Za-z0-9._-]+\.(?:js|css|woff2?)$/.test(p)){
   unexpected.push(m+' '+redact(p));return route.abort();
  }
  try{let f=path.resolve(dist,'.'+p);assert.ok(f.startsWith(dist+path.sep));if((await stat(f)).isDirectory())f=path.resolve(f,'index.html');return route.fulfill({path:f,headers:{'cache-control':'no-store'}});}
  catch(e){unexpected.push('Compiled asset missing '+redact(p));return route.abort();}
 });
 const card=page.locator('#invite-list button[data-id="'+saved.id+'"]'),reopen=page.locator('#invite-reopen'),note=page.locator('#invite-open-feedback');
 const title=page.locator('#draft-form [name=title]'),version=page.locator('#editor-draft-version');
 const verifyEditor=async()=>{
  await expect(page.locator('#editor')).toBeVisible();await expect(title).toHaveValue(saved.draft.title);
  await expect(page.locator('#draft-form [name=description]')).toHaveValue(saved.draft.description);
  await expect(version).toContainText('Saved draft version '+saved.version);await expect(page.locator('#save-state')).toHaveText('Saved');
  await expect(card).toHaveAttribute('aria-current','true');
 };
 const currentScene=async()=>({reloadEnabled:await reopen.isEnabled(),reloadVisible:await reopen.isVisible(),
  feedbackVisible:await note.isVisible(),feedback:await note.textContent(),editorVisible:await page.locator('#editor').isVisible(),
  publishVisible:await page.locator('#publish').isVisible(),checkoutVisible:await page.locator('#checkout').isVisible(),permanentLinks:await page.locator('#publication-link a').count()});
 const sceneDone=x=>x.reloadVisible&&x.reloadEnabled&&!x.feedbackVisible&&x.feedback==='';
 const checkActions=x=>{assert.equal(x.editorVisible,true);assert.equal(x.publishVisible,false);assert.equal(x.checkoutVisible,false);assert.equal(x.permanentLinks,0);};
 const matchDetail=r=>new URL(r.url()).pathname===detail&&r.request().method()==='GET';
 async function reloadSelected(){
  // Deliberate normal user click; never bypass a disabled control. The
  // second exact same owned detail is native and no new write is permitted.
  await expect(reopen).toBeVisible();await expect(reopen).toBeEnabled();const response=page.waitForResponse(matchDetail);
  await reopen.click();assert.equal((await response).status(),200);await verifyEditor();
  await expect(reopen).toBeEnabled();await expect(note).toBeHidden();assert.equal(detailReads.length,2);
  // Await the actual second native read, not merely its UI completion. Both
  // status DTOs are the same empty value; this does not prove stale-value precedence.
  await expect.poll(()=>statusReads.length,{timeout:15000}).toBe(2);await checkRows();
 }
 await page.goto(origin+'/app/',{waitUntil:'domcontentloaded'});await expect(page.locator('#workspace')).toBeVisible();await expect(card).toBeVisible();
 await expect(page.locator('#editor')).toBeHidden();assert.equal(detailReads.length,0);assert.equal(statusReads.length,0);
 // Explicit saved-card activation (not cold deep-link, create or primary
 // detail timeout). Owned detail response is genuine and already complete.
 await card.click();await bounded(entered.promise,'actual empty native status read held after owned draft detail');
 assert.equal(detailReads.length,1);assert.equal(statusReads.length,1);assert.ok(readOrder.indexOf('owned-detail')<readOrder.indexOf('empty-status'));
 await verifyEditor();await checkRows();assert.equal(statusDelivered,false);
 let observed,reloadWhileHeld=false,observedBeforeDelivery=false;const start=Date.now();
 try{
  do{observed=await currentScene();if(sceneDone(observed))break;await page.waitForTimeout(100);}
  while(Date.now()-start<12000);
  assert.equal(statusDelivered,false);observedBeforeDelivery=true;await verifyEditor();await checkRows();checkActions(observed);
  assert.equal(detailReads.length,1);
  if(sceneDone(observed)){
   // Corrected behavior must make the actual second user task usable while
   // the original unrelated status read remains held, without another write.
   await reloadSelected();reloadWhileHeld=true;assert.equal(statusDelivered,false);
  }
 }finally{held.resolve()}
 const terminal=await bounded(settled.promise,'original held native status route settles');assert.ok(['delivered','browser-read-ended'].includes(terminal));
 // Baseline has a genuine disabled Reload until the unrelated response
 // settles. Only now exercise it as a normal control, never force-click.
 if(!reloadWhileHeld){await expect(reopen).toBeEnabled();await expect(note).toBeHidden();await reloadSelected();}
 await verifyEditor();await checkRows();const after=await currentScene();assert.ok(sceneDone(after));checkActions(after);
 assert.equal(detailReads.length,2);assert.equal(statusReads.length,2);assert.deepEqual(writes,[]);
 assert.deepEqual(errors,[]);assert.deepEqual(outside,[]);assert.deepEqual(unexpected,[]);assert.deepEqual(outbound,[]);
 t.diagnostic('SAVED_OPEN_COMPLETION_NATIVE '+JSON.stringify({detailReads:detailReads.length,emptyStatusReads:statusReads.length,
  observedBeforeDelivery,observed,reloadWhileHeld,after,statusTerminal:terminal,nativeWritesDuringBrowser:writes.length}));
 assert.ok(sceneDone(observed)&&reloadWhileHeld,'Reload selected draft must become usable after exact own editor mount, independently of an unrelated empty status response.');
});
