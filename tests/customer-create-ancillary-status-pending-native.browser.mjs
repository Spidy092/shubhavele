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

// One disposable fictional ordinary Customer creation. The existing own
// empty publication-status GET is read-only; no publishing, checkout, provider,
// real account/media, protected operator action or external requests.
test('native confirmed ordinary draft creation settles despite an unrelated held empty status read',{timeout:90000},async t=>{
 const artifact=await verifyCustomerWorkspaceArtifact(pathToFileURL(dist));t.diagnostic('CREATE_COMPLETION_ARTIFACT '+JSON.stringify(artifact));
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
 const email='held-create-status-fictional@example.invalid',password='Fictional-'+randomBytes(20).toString('hex');
 await json(await post('/api/auth/sign-up/email',{name:'Fictional owner',email,password}),200);
 const mail=await readAuthEmail(bindings,await db.prepare("SELECT * FROM auth_email_outbox WHERE purpose='verify'").first());
 assert.equal(mail.email,email);
 const verified=await app.fetch(mail.url,{redirect:'manual'});assert.ok([302,303].includes(verified.status));await verified.body?.cancel();
 const signed=await post('/api/auth/sign-in/email',{email,password});
 const cookie=signed.headers.getSetCookie().find(h=>h.startsWith('__Secure-better-auth.session_token=')).split(';')[0];
 await json(signed,200);
 const nativeSession=await json(await app.fetch(origin+'/api/auth/get-session?disableCookieCache=true',{method:'GET',headers:{origin,cookie}}),200);
 assert.equal(nativeSession.user.emailVerified,true);assert.equal(nativeSession.session.userId,nativeSession.user.id);const owner=nativeSession.user.id;
 // No seeded invitation, so the only product write is the real normal
 // Customer create-intent action. The actual fixture account exists locally.
 const tables=['invitations','revisions','media','preview_grants','payment_orders','payment_captures','entitlements','publication_jobs','publication_live'];
 const counts=async()=>Promise.all(tables.map(async table=>Number((await db.prepare('SELECT count(*) n FROM '+table).first()).n)));
 assert.deepEqual(await counts(),tables.map(()=>0));
 let created=null,detail=null;
 const checkRows=async()=>{
  assert.deepEqual(await counts(),[created?1:0,0,0,0,0,0,0,0,0]);
  if(created){
   const rows=(await db.prepare('SELECT id,owner_id,template_id,draft_version,draft FROM invitations').all()).results;
   assert.equal(rows.length,1);assert.equal(rows[0].id,created.id);assert.equal(rows[0].owner_id,owner);assert.equal(rows[0].template_id,'naadu');
   assert.equal(rows[0].draft_version,created.version);assert.deepEqual(JSON.parse(rows[0].draft),created.draft);
   const value=await json(await app.fetch(origin+detail,{method:'GET',headers:{origin,cookie,'x-invitation-context':encodeURIComponent(owner)}}),200);
   assert.equal(value.id,created.id);assert.equal(value.version,created.version);assert.deepEqual(value.draft,created.draft);
  }
  for(const name of ['DRAFTS','PUBLIC_ASSETS','PUBLISHED_HTML']){const bucket=await runtime.getR2Bucket(name,'app-fixture');const objects=await bucket.list();assert.equal(objects.truncated,false);assert.deepEqual(objects.objects,[]);}
 };
 await checkRows();
 browser=await chromium.launch({headless:true,executablePath:process.env.LOCAL_CHROMIUM||process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE||undefined,args:['--no-sandbox','--disable-dev-shm-usage','--mute-audio']});
 ctx=await browser.newContext({viewport:{width:390,height:844},reducedMotion:'reduce',serviceWorkers:'block'});
 const at=cookie.indexOf('=');await ctx.addCookies([{name:cookie.slice(0,at),value:cookie.slice(at+1),url:origin,httpOnly:true,secure:true,sameSite:'Lax'}]);
 function deferred(){let resolve;const promise=new Promise(r=>{resolve=r;});return {resolve,promise};}
 const entered=deferred(),held=deferred(),settled=deferred();releaseHeld=()=>held.resolve();
 const creates=[],detailReads=[],statusReads=[],readOrder=[];
 let createUsed=false,statusHeld=false,statusDelivered=false;
 const readBase=new Set(['/api/auth/capabilities','/api/auth/get-session','/api/auth/operator-capabilities','/api/save-date/capabilities','/api/templates','/api/invitations']);
 const redact=p=>p.replace(/[-a-f0-9]{36}/g,'<fictional>');
 const bounded=async(p,label,ms=15000)=>{let timer;try{return await Promise.race([p,new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('Timed out: '+label)),ms)})]);}finally{clearTimeout(timer);}};
 const page=await ctx.newPage();page.on('pageerror',e=>errors.push(e.message));page.setDefaultTimeout(15000);
 await ctx.route('**/*',async route=>{
  const req=route.request(),u=new URL(req.url()),p=u.pathname,m=req.method();
  if(u.origin!==origin){outside.push(u.origin);return route.abort();}
  if(['image','media'].includes(req.resourceType())||/^\/(art|brand|audio|music)\//.test(p)||p==='/favicon.ico')return route.abort();
  const create=m==='POST'&&p==='/api/invitations/create-intent'&&!u.search&&!createUsed;
  const exactReadQuery=!u.search||p==='/api/auth/get-session'&&u.search==='?disableCookieCache=true';
  const read=m==='GET'&&exactReadQuery&&(readBase.has(p)||detail&&[detail,detail+'/publication',detail+'/orders',detail+'/previews'].includes(p));
  if(create||read){
   // Only one deliberate normal create. Read-only ancillary endpoints are
   // the same normal default ordinary native UI reads as the prior fixture.
   if(create)createUsed=true;
   try{
    const h=new Headers(await req.allHeaders());h.set('origin',origin);
    if(create){
     const input=req.postDataJSON();assert.deepEqual(Object.keys(input).sort(),['createIntentId','expectedOwnerId','templateId']);
     assert.equal(input.expectedOwnerId,owner);assert.equal(input.templateId,'naadu');
     assert.match(input.createIntentId,/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/);
    }
    const response=await app.fetch(req.url(),{method:m,headers:h,...(create?{body:req.postDataBuffer()}:{}),redirect:'manual'});
    const body=Buffer.from(await response.arrayBuffer()),headers=Object.fromEntries(response.headers);
    delete headers['content-length'];delete headers['content-encoding'];headers['cache-control']='no-store';
    if(create){
     const payload=req.postDataJSON(),actual=JSON.parse(body.toString('utf8'));
     assert.equal(response.status,201);assert.equal(actual.createIntentId,payload.createIntentId);assert.equal(actual.templateId,'naadu');
     assert.ok(actual.id);created=actual;detail='/api/invitations/'+actual.id;creates.push({payload,status:response.status,id:actual.id});
    }else if(p==='/api/templates'){
     assert.equal(response.status,200);const catalogue=JSON.parse(body.toString('utf8'));
     assert.equal(catalogue.invitationCreateIntentVersion,1);
     assert.equal(catalogue.sharedPreviewsEnabled,false);assert.equal(catalogue.checkoutEnabled,false);assert.equal(catalogue.paymentCheckEnabled,false);
    }else if(detail&&p===detail){
     assert.equal(response.status,200);assert.equal(h.get('x-invitation-context'),encodeURIComponent(owner));
     const actual=JSON.parse(body.toString('utf8'));assert.equal(actual.id,created.id);assert.equal(actual.version,created.version);assert.deepEqual(actual.draft,created.draft);
     detailReads.push({status:response.status});readOrder.push('owned-detail');
    }else if(detail&&p===detail+'/publication'){
     assert.equal(response.status,200);const actual=JSON.parse(body.toString('utf8'));
     assert.equal(actual.state,'not-published');assert.equal(actual.entitled,false);assert.equal(actual.publicPath,null);assert.equal(actual.url,null);assert.equal(actual.pending,null);assert.equal(actual.liveGeneration,0);
     statusReads.push({status:response.status,value:actual});readOrder.push('empty-status');
     if(!statusHeld){
      // Only delay delivery of the genuine existing empty native status
      // response. No alternate route, status fabrication or provider.
      statusHeld=true;entered.resolve();await held.promise;
      try{await route.fulfill({status:response.status,headers,body});statusDelivered=true;settled.resolve('delivered');}
      catch{settled.resolve('browser-read-ended');}
      return;
     }
    }else if(detail&&p===detail+'/orders'){
     assert.equal(response.status,200);assert.equal(JSON.parse(body.toString('utf8')).order,null);readOrder.push('empty-orders');
    }
    return route.fulfill({status:response.status,headers,body});
   }catch(e){unexpected.push('Native create route fixture '+e.name);try{await route.abort()}catch{}return;}
  }
  // No other method/API path, guest link, publication or provider action.
  if(p.startsWith('/api/')||p.startsWith('/preview/')||p.startsWith('/i/')||m!=='GET'){
   unexpected.push(m+' '+redact(p));return route.abort();
  }
  if(p!=='/app/'&&!/^\/app\/[A-Za-z0-9._-]+\.(?:js|css)$/.test(p)&&!/^\/_astro\/[A-Za-z0-9._-]+\.(?:js|css|woff2?)$/.test(p)){
   unexpected.push(m+' '+redact(p));return route.abort();
  }
  try{let f=path.resolve(dist,'.'+p);assert.ok(f.startsWith(dist+path.sep));if((await stat(f)).isDirectory())f=path.resolve(f,'index.html');return route.fulfill({path:f,headers:{'cache-control':'no-store'}});}
  catch(e){unexpected.push('Compiled asset missing '+redact(p));return route.abort();}
 });
 const selector=page.locator('#template-select'),submit=page.locator('#create-submit'),note=page.locator('#create-intent-feedback'),title=page.locator('#draft-form [name=title]'),version=page.locator('#editor-draft-version');
 const pending=()=>page.evaluate(()=>Object.entries(sessionStorage).filter(([k])=>k.startsWith('shv:invitation-create-intent:v1:')).map(([,v])=>JSON.parse(v)));
 const verifyEditor=async()=>{
  await expect(page.locator('#editor')).toBeVisible();await expect(title).toHaveValue(created.draft.title);
  await expect(version).toContainText('Saved draft version '+created.version);
  await expect(page.locator('#save-state')).toHaveText('Saved');
  await expect(page.locator('#invite-list button[data-id="'+created.id+'"]')).toHaveAttribute('aria-current','true');
 };
 const currentScene=async()=>{
  const intent=await pending();
  return {submitEnabled:await submit.isEnabled(),selectorEnabled:await selector.isEnabled(),label:await submit.textContent(),
   feedbackVisible:await note.isVisible(),intent: intent.map(x=>({matches:created&&x.intentId===creates[0].payload.createIntentId,templateId:x.templateId})),
   editorVisible:await page.locator('#editor').isVisible(),publishVisible:await page.locator('#publish').isVisible(),
   checkoutVisible:await page.locator('#checkout').isVisible(),permanentLinks:await page.locator('#publication-link a').count()};
 };
 const sceneDone=x=>x.submitEnabled&&x.selectorEnabled&&x.label==='Create a draft'&&x.intent.length===0;
 await page.goto(origin+'/app/',{waitUntil:'domcontentloaded'});
 await expect(page.locator('#workspace')).toBeVisible();await expect(page.getByText('No invitations yet.',{exact:true})).toBeVisible();
 await expect(submit).toBeEnabled();await expect(submit).toHaveText('Create a draft');assert.deepEqual(await pending(),[]);
 await selector.selectOption('naadu');await submit.click();await bounded(entered.promise,'actual native empty status read held after own detail');
 assert.equal(creates.length,1);assert.equal(detailReads.length,1);assert.equal(readOrder.indexOf('owned-detail')<readOrder.indexOf('empty-status'),true);
 await verifyEditor();await checkRows();assert.equal(statusReads.length,1);assert.equal(statusDelivered,false);
 // Existing ordinary known-own detail/list reads use a 10 s deadline.
 // Give a full bounded 12 s for completion without requiring a successful
 // ancillary response. This is a causal held-read test, not a latency claim.
 let observed,observedBeforeStatusDelivery=false;const start=Date.now();
 try{
  do{observed=await currentScene();if(sceneDone(observed))break;await page.waitForTimeout(100);}
  while(Date.now()-start<12000);
  assert.equal(statusDelivered,false);observedBeforeStatusDelivery=true;await verifyEditor();await checkRows();
  assert.equal(observed.editorVisible,true);assert.equal(observed.publishVisible,false);assert.equal(observed.checkoutVisible,false);assert.equal(observed.permanentLinks,0);
  assert.equal(creates.length,1);
 }finally{held.resolve()}
 const terminal=await bounded(settled.promise,'original held native status route settles');
 assert.ok(['delivered','browser-read-ended'].includes(terminal));
 // No second Create or any other write needed. Original confirmed editor
 // remains unchanged after the actual response settles (or read ends).
 await expect(submit).toBeEnabled();await expect(submit).toHaveText('Create a draft');await expect(selector).toBeEnabled();
 assert.deepEqual(await pending(),[]);await verifyEditor();await checkRows();assert.equal(creates.length,1);
 const after=await currentScene();assert.ok(sceneDone(after));assert.equal(after.publishVisible,false);assert.equal(after.checkoutVisible,false);assert.equal(after.permanentLinks,0);
 assert.deepEqual(errors,[]);assert.deepEqual(outside,[]);assert.deepEqual(unexpected,[]);assert.deepEqual(outbound,[]);
 t.diagnostic('CREATE_COMPLETION_NATIVE '+JSON.stringify({oneNativeCreate:creates.length,detailReads:detailReads.length,emptyStatusReads:statusReads.length,
  observedBeforeStatusDelivery,observed,after,statusTerminal:terminal}));
 assert.ok(sceneDone(observed),'An already confirmed, mounted ordinary draft should release its creation UI and exact retry intent independently of an unrelated empty status read.');
});
