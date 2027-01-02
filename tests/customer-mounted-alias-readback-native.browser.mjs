import test from 'node:test';
import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import {readFile,readdir,stat} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {resolve,sep} from 'node:path';
import {build} from 'esbuild';
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
import {chromium,expect} from '@playwright/test';
import {readAuthEmail} from '../workers/application/auth-email.mjs';
import {configureAliasNamespace} from '../workers/application/hosting-alias-ledger.mjs';
import {platformSubdomainRehearsalNamespace,reserveLocalPlatformSubdomain,retireLocalPlatformSubdomain} from '../tools/rehearsal/platform-subdomain-reservation.mjs';

const root=fileURLToPath(new URL('../',import.meta.url)),origin='https://localhost:8788',base='fictional-platform-'+ 'b'.repeat(44)+'.test',version='fictional-owner-readback-v1';
const namespace=platformSubdomainRehearsalNamespace(base),unavailable={state:'unavailable'};

const dist=resolve(process.env.CUSTOMER_NATIVE_ALIAS_DIST||resolve(root,'dist'));
assert.ok(process.env.CUSTOMER_NATIVE_ALIAS_DEFAULT_DIST,'separately compiled default artifact required');
const defaultDist=resolve(process.env.CUSTOMER_NATIVE_ALIAS_DEFAULT_DIST);assert.notEqual(defaultDist,dist);
const deferred=()=>{let resolve;const promise=new Promise(r=>resolve=r);return {promise,resolve};};
test('actual mounted owner synthetic alias readback, native enlarged text and stale scope clearing',{timeout:180000},async t=>{
 const bindings={APP_ORIGIN:origin,APP_ENV:'development',AUTH_LOCAL_DEV:'true',AUTH_EMAIL_MODE:'capture',
  BETTER_AUTH_SECRET:randomBytes(36).toString('hex'),AUTH_EMAIL_OUTBOX_KEY:randomBytes(36).toString('hex'),
  TEST_CUSTOMER_ALIAS_READBACK_LOCAL:'local-v1',TEST_PLATFORM_SUBDOMAIN_RESERVATION_D1:'enabled',
  TEST_PLATFORM_SUBDOMAIN_BASE_HOST:base,TEST_PLATFORM_SUBDOMAIN_POLICY_VERSION:version};
 // Actual reviewed ordinary application entry, no fixture HTTP wrapper.
 const {outputFiles}=await build({entryPoints:[resolve(root,'workers/application/index.mjs')],bundle:true,write:false,platform:'browser',format:'esm',
  conditions:['workerd','worker','module'],external:['node:*','cloudflare:*']});
 const outgoing=[];let runtime,browser,normalBrowser,context,normalContext,aliasHold=null,pubHold=null;
 t.after(async()=>{aliasHold?.release.resolve();pubHold?.release.resolve();
  try{await context?.close();await normalContext?.close();}finally{try{await browser?.close();await normalBrowser?.close();}finally{await runtime?.dispose();assert.deepEqual(outgoing,[]);}}});
 const worker=(name,env)=>({name,compatibilityDate:'2026-12-10',compatibilityFlags:['nodejs_compat'],modules:[{type:'ESModule',path:'app.mjs',contents:outputFiles[0].text}],
  bindings:env,d1Databases:{DB:'fictional-customer-alias'},r2Buckets:{DRAFTS:'private',PUBLISHED_HTML:'live',PUBLIC_ASSETS:'assets'},outboundService:'deny'});
 runtime=new Miniflare(convertV4MiniflareOptions({cf:false,workers:[worker('alias-app',bindings),worker('alias-off',{...bindings,TEST_CUSTOMER_ALIAS_READBACK_LOCAL:''}),
 {name:'deny',compatibilityDate:'2026-12-10',modules:true,script:'export default {fetch(r,e){return e.RECORD.fetch(r)}}',serviceBindings:{RECORD(r){outgoing.push(new URL(r.url).hostname);return new Response(null,{status:502})}}}
 ]}));
 const db=await runtime.getD1Database('DB','alias-app'),app=await runtime.getWorker('alias-app'),off=await runtime.getWorker('alias-off');
 for(const name of (await readdir(resolve(root,'workers/application/migrations'))).filter(f=>f.endsWith('.sql')).sort()){
  const sql=await readFile(resolve(root,'workers/application/migrations',name),'utf8');
  await db.batch(sql.replace(/^\s*--.*$/gm,'').split(/;(?=\s*(?:CREATE|INSERT|ALTER|$))/).map(x=>x.trim()).filter(Boolean).map(x=>db.prepare(x)));
 }
 const ledgerSql=(await readFile(resolve(root,'tools/rehearsal/hosting-alias.sql'),'utf8')).replace(/^\s*--.*$/gm,'');
 await db.batch(ledgerSql.split(';').map(s=>s.trim()).filter(Boolean).map(s=>db.prepare(s)));
 const policy={namespace,version,syntax:'lowercase-ascii-label',retirement:'hold-no-reuse',rename:'disabled',minLength:3,maxLength:63,
  reserved:['fixture-admin','fixture-app','fixture-www','fixture-api']};
 assert.deepEqual(await configureAliasNamespace(db,policy),{status:'configured'});
 const json=async(response,status=200)=>{const r=await response;assert.equal(r.status,status,await r.clone().text());return r.json();};
 const post=(path,data,cookie)=>app.fetch(origin+path,{method:'POST',redirect:'manual',headers:{origin,'content-type':'application/json',...(cookie?{cookie}:{})},body:JSON.stringify(data)});
 async function signIn(email,password){
  const signed=await post('/api/auth/sign-in/email',{email,password});
  const cookie=signed.headers.getSetCookie().find(x=>/^(?:__Secure-)?better-auth\.session_token=/.test(x)).split(';')[0];await json(signed,200);
  const native=await json(app.fetch(origin+'/api/auth/get-session?disableCookieCache=true',{headers:{cookie}}));
  assert.equal(native.user.emailVerified,true);assert.equal(native.session.userId,native.user.id);
  return {id:native.user.id,sessionId:native.session.id,email,password,cookie};
 }
 async function account(label){
  const email='fictional-alias-'+label+'@example.invalid',password='Fictional-'+randomBytes(20).toString('hex');
  const previous=new Set((await db.prepare("SELECT id FROM auth_email_outbox WHERE purpose='verify'").all()).results.map(x=>x.id));
  await json(post('/api/auth/sign-up/email',{name:'Fictional '+label,email,password}));
  const rows=(await db.prepare("SELECT * FROM auth_email_outbox WHERE purpose='verify'").all()).results.filter(x=>!previous.has(x.id));assert.equal(rows.length,1);
  const mail=await readAuthEmail(bindings,rows[0]);assert.equal(mail.email,email);
  const verify=await app.fetch(mail.url,{redirect:'manual'});assert.ok([302,303].includes(verify.status));await verify.body?.cancel();
  return signIn(email,password);
 }

 const owner=await account('owner'),other=await account('other');
 const makeDraft=async(who,title)=>{
  const made=await json(post('/api/invitations',{templateId:'naadu'},who.cookie),201),path='/api/invitations/'+made.id;
  const saved=await json(app.fetch(origin+path,{method:'PUT',headers:{origin,cookie:who.cookie,'content-type':'application/json'},body:JSON.stringify({version:made.version,draft:{...made.draft,title}})}));
  return {id:made.id,path,title,version:saved.version};
 };
 const A=await makeDraft(owner,'Fictional reservation invitation'),C=await makeDraft(owner,'Fictional separate owner invitation'),B=await makeDraft(other,'Fictional other account invitation');
 const ledgerEnv={...bindings,DB:db},bindingId=crypto.randomUUID(),hostname='a'.repeat(63)+'.'+base;
 assert.equal(base.split('.')[0].length,63); // two max-length synthetic labels, valid .test namespace
 const claim=await reserveLocalPlatformSubdomain(ledgerEnv,owner.id,{invitationId:A.id,hostname,operationId:bindingId});
 assert.equal(claim.status,'recorded');
 const aliasPath=A.path+'/alias-readback',pubPath=A.path+'/publication',expected={contract:'local-customer-alias-readback/v1',state:'reserved',hostname,mappingVersion:1};
 const get=(path,who=owner,which=app)=>which.fetch(origin+path,{headers:{origin,cookie:who.cookie,'x-invitation-context':encodeURIComponent(who.id)}});
 assert.deepEqual(await json(get(aliasPath)),expected);assert.equal((await get(aliasPath,owner,off)).status,404);
 assert.deepEqual(await json(get(aliasPath,other)),unavailable);
 const ownDetail=await json(get(A.path));assert.equal(ownDetail.aliasReadback,undefined);assert.ok(!JSON.stringify(ownDetail).includes(hostname));
 const tables=['invitations','revisions','media','payment_orders','payment_captures','entitlements','preview_grants','publication_jobs','publication_live','rehearsal_alias_policy','rehearsal_alias_event'];
 const snapshot=()=>Promise.all(tables.map(table=>db.prepare('SELECT * FROM '+table+' ORDER BY rowid').all().then(x=>x.results)));
 const before=await snapshot(),entry=origin+'/app/?invitation='+A.id;
 const requests=[],aliasReads=[],pubReads=[],moduleRequests=[],errors=[],outside=[],unexpected=[];
 let staticDist=defaultDist,failPublicationAOnce=false;
 const exactApi=new Set(['/api/templates','/api/invitations','/api/save-date/capabilities',...([A,C,B].flatMap(inv=>[inv.path,inv.path+'/orders',inv.path+'/previews',inv.path+'/publication',inv.path+'/alias-readback']))]);
 const routeHandler=async route=>{
  const req=route.request(),u=new URL(req.url()),method=req.method(),p=u.pathname;
  if(u.origin!==origin){outside.push(u.origin);return route.abort();}
  if(['image','media'].includes(req.resourceType())||/\.(?:mp3|wav|ogg|m4a|webm|mp4)$/i.test(p))return route.abort();
  if(p.startsWith('/api/')){
   if(method!=='GET'||(!exactApi.has(p)&&!p.startsWith('/api/auth/'))){unexpected.push(method+' '+p);return route.abort();}
   const headers=new Headers(await req.allHeaders());headers.set('origin',origin);
   const response=await app.fetch(req.url(),{method,headers,redirect:'manual'});
   const raw=Buffer.from(await response.arrayBuffer());let aliasCompleted=null,pubCompleted=null;requests.push({p,method,status:response.status});
   if(p.endsWith('/alias-readback')){
    const value=JSON.parse(raw);aliasReads.push({p,status:response.status,value});
    const h=aliasHold;if(h&&p===aliasPath&&!h.taken){h.taken=true;h.value=value;h.ready.resolve();await h.release.promise;aliasCompleted=h;}
   }
   if(p.endsWith('/publication')){
    const value=JSON.parse(raw);pubReads.push({p,status:response.status,value});
    if(p===pubPath&&failPublicationAOnce){failPublicationAOnce=false;assert.equal(response.status,200);return route.abort('failed');}
    const h=pubHold;if(h&&p===pubPath&&!h.taken){h.taken=true;h.value=value;h.ready.resolve();await h.release.promise;pubCompleted=h;}
   }
   try{return await route.fulfill({status:response.status,headers:Object.fromEntries(response.headers),body:raw});}
   finally{aliasCompleted?.done.resolve();pubCompleted?.done.resolve();}
  }
  if(method!=='GET'||p.startsWith('/i/')||p.startsWith('/preview/')||p.startsWith('/share-preview/')){unexpected.push(method+' '+p);return route.abort();}
  if(p==='/app/customer-alias-readback.js')moduleRequests.push({defaultBuild:staticDist===defaultDist});
  let file=resolve(staticDist,'.'+decodeURIComponent(p));if(!file.startsWith(staticDist+sep))return route.abort();
  try{if((await stat(file)).isDirectory())file=resolve(file,'index.html');return route.fulfill({path:file});}catch{return route.fulfill({status:404,body:'Not in compiled fixture'});}
 };
 const makeBrowser=font=>chromium.launch({headless:true,...(process.env.LOCAL_CHROMIUM||process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE?{executablePath:process.env.LOCAL_CHROMIUM||process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE}:{}),
  args:['--no-sandbox','--disable-dev-shm-usage','--mute-audio','--blink-settings=defaultFontSize='+font+',minimumFontSize='+(font===32?32:0)]});
 const addCookie=(target,who)=>{const pos=who.cookie.indexOf('=');return target.addCookies([{name:who.cookie.slice(0,pos),value:who.cookie.slice(pos+1),url:origin,httpOnly:true,secure:true,sameSite:'Lax'}]);};
 const contextOptions={viewport:{width:390,height:844},reducedMotion:'reduce',serviceWorkers:'block'};
 const nativeBlank=async(target,expected)=>{const probe=await target.newPage();try{
  await probe.goto('about:blank');const observed=await probe.evaluate(()=>({root:getComputedStyle(document.documentElement).fontSize,body:getComputedStyle(document.body).fontSize}));
  assert.deepEqual(observed,{root:expected+'px',body:expected+'px'});return observed;
 }finally{await probe.close();}};
 const loadedFont=page=>page.evaluate(async()=>{await document.fonts.ready;return {root:getComputedStyle(document.documentElement).fontSize,body:getComputedStyle(document.body).fontSize,fonts:document.fonts.status,zoom:getComputedStyle(document.documentElement).zoom};});
 normalBrowser=await makeBrowser(16);normalContext=await normalBrowser.newContext(contextOptions);const normalNative=await nativeBlank(normalContext,16);
 await addCookie(normalContext,owner);await normalContext.route('**/*',routeHandler);
 const normal=await normalContext.newPage();normal.on('pageerror',e=>errors.push(e.message));
 const opened=async(page,title=A.title)=>{await page.goto(entry);await expect(page.getByLabel('Invitation title')).toHaveValue(title);await expect(page.locator('#save-state')).toHaveAttribute('data-save-status','saved');};
 await opened(normal);await normal.waitForLoadState('networkidle');
 await expect(normal.locator('#customer-alias-readback')).toHaveCount(0);
 assert.deepEqual(moduleRequests,[]);assert.deepEqual(aliasReads,[]);assert.deepEqual(await snapshot(),before);
 staticDist=dist;await opened(normal);
 const normalPanel=normal.locator('#customer-alias-readback'),normalName=normal.locator('#customer-alias-readback-hostname');
 await expect(normalPanel).toBeVisible();await expect(normal.locator('#customer-alias-readback-result')).toBeHidden();assert.deepEqual(aliasReads,[]);
 await normalPanel.getByRole('button',{name:'Check test reservation'}).click();await expect(normalName).toHaveText(hostname);
 const glyph=locator=>locator.evaluate(node=>{const t=[...node.childNodes].find(n=>n.nodeType===Node.TEXT_NODE&&n.textContent.trim());if(!t)throw Error('Missing hostname text');const i=t.textContent.search(/\S/),range=document.createRange();range.setStart(t,i);range.setEnd(t,i+1);const b=range.getBoundingClientRect();return {glyph:t.textContent[i],width:b.width,height:b.height,css:getComputedStyle(node).fontSize};});
 const normalLoaded=await loadedFont(normal);assert.equal(normalLoaded.fonts,'loaded');assert.ok(parseFloat(normalLoaded.root)>0&&parseFloat(normalLoaded.body)>0);
 const normalGlyph=await glyph(normalName);assert.ok(normalGlyph.glyph==='a'&&normalGlyph.width>0&&normalGlyph.height>0);
 await normalContext.close();normalContext=null;await normalBrowser.close();normalBrowser=null;
 browser=await makeBrowser(32);context=await browser.newContext(contextOptions);const enlargedNative=await nativeBlank(context,32);await addCookie(context,owner);await context.route('**/*',routeHandler);
 const page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));page.setDefaultTimeout(20000);
 // Actual native unpaid publication read is received and deliberately dropped
 // once, producing the existing visible Check publishing status action. No
 // fabricated paid state, order, link or entitlement. This enables a real
 // independent publication refresh while native alias acknowledgement is held.
 failPublicationAOnce=true;await opened(page);
 const panel=page.locator('#customer-alias-readback'),check=panel.getByRole('button',{name:'Check test reservation',exact:true}),
 result=page.locator('#customer-alias-readback-result'),name=page.locator('#customer-alias-readback-hostname'),
 status=page.locator('#customer-alias-readback-status'),notice=page.locator('#customer-alias-readback-notice'),refresh=page.locator('#refresh-publication');
 await expect(panel).toBeVisible();await expect(check).toBeEnabled();await expect(refresh).toBeVisible();
 assert.equal(aliasReads.length,1);await expect(result).toBeHidden();
 const waitGate=async h=>{let timer;try{await Promise.race([h.ready.promise,new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('Held native response not reached')),15000);})]);}finally{clearTimeout(timer);}};
 const held=()=>({ready:deferred(),release:deferred(),done:deferred(),taken:false,value:null});
 const settleHeld=async h=>{await waitGate({ready:h.done});await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));};
 const noLink=async()=>{
  await expect(panel.locator('a,[href],[download]')).toHaveCount(0);await expect(panel.getByRole('button')).toHaveCount(1);
  await expect(page.locator('#publication-link li')).toHaveCount(0);
 };
 // Scope 1: same invitation, same owner, fresh native publication check.
 aliasHold=held();const oldAlias=aliasHold;pubHold=held();const newPub=pubHold;
 try{
  await check.click();await waitGate(oldAlias);assert.deepEqual(oldAlias.value,expected);
  await refresh.click();await waitGate(newPub);assert.equal(newPub.value.state,'not-published');
  await expect(panel).toBeHidden();await expect(name).toHaveText('');
  newPub.release.resolve();await expect(panel).toBeVisible();await expect(result).toBeHidden();
 }finally{newPub.release.resolve();pubHold=null;oldAlias.release.resolve();aliasHold=null;}
 await settleHeld(oldAlias);await expect(check).toBeEnabled();await expect(result).toBeHidden();await expect(name).toHaveText('');
 await check.focus();await page.keyboard.press('Enter');await expect(name).toHaveText(hostname);
 await expect(notice).toHaveText('Reserved test name; it is not a guest link.');await noLink();
 const enlargedLoaded=await loadedFont(page);assert.equal(enlargedLoaded.fonts,'loaded');assert.ok(parseFloat(enlargedLoaded.root)>0&&parseFloat(enlargedLoaded.body)>0);
 const largeGlyph=await glyph(name),ratio={width:largeGlyph.width/normalGlyph.width,height:largeGlyph.height/normalGlyph.height};
 assert.ok(largeGlyph.glyph===normalGlyph.glyph&&largeGlyph.height>=32&&ratio.width>=1.9&&ratio.width<=2.1&&ratio.height>=1.9&&ratio.height<=2.1,JSON.stringify({normalGlyph,largeGlyph,ratio}));
 for(const width of [320,390,1440]){
  await page.setViewportSize({width,height:844});
  await name.scrollIntoViewIfNeeded();await loadedFont(page);
  const geometry=await name.evaluate(node=>{
   const card=node.closest('#customer-alias-readback'),dd=node.getBoundingClientRect(),cr=card.getBoundingClientRect(),range=document.createRange();range.selectNodeContents(node);
   const box=b=>({left:b.left,right:b.right,top:b.top,bottom:b.bottom,width:b.width,height:b.height});
   const fragments=[...range.getClientRects()].map(box).filter(b=>b.width>0&&b.height>0);
   const siblings=[...card.querySelectorAll('h3,p,button,dt,dd')].filter(n=>n!==node&&!n.contains(node)&&!node.contains(n)&&n.getClientRects().length&&getComputedStyle(n).visibility==='visible').map(n=>({tag:n.tagName,id:n.id,...box(n.getBoundingClientRect())}));
   const overlap=(a,b)=>Math.min(a.right,b.right)-Math.max(a.left,b.left)>1&&Math.min(a.bottom,b.bottom)-Math.max(a.top,b.top)>1;
   const fragmentOverlap=fragments.some((a,i)=>fragments.slice(i+1).some(b=>overlap(a,b)));
   const siblingOverlap=fragments.flatMap(a=>siblings.filter(b=>overlap(a,b)).map(b=>b.tag+'#'+b.id));
   return {dd:box(dd),card:box(cr),scroll:document.documentElement.scrollWidth,viewport:innerWidth,viewportHeight:innerHeight,
    ddScrollWidth:node.scrollWidth,ddClientWidth:node.clientWidth,fragments,fragmentOverlap,siblingOverlap};
  });
  const {dd,card,viewport,viewportHeight,fragments}=geometry;
  assert.ok(fragments.length>0&&geometry.scroll<=viewport+1&&geometry.ddScrollWidth<=geometry.ddClientWidth+1&&
   fragments.every(b=>b.left>=Math.max(0,dd.left,card.left)-1&&b.right<=Math.min(viewport,dd.right,card.right)+1&&
    b.top>=Math.max(dd.top,card.top)-1&&b.bottom<=Math.min(dd.bottom,card.bottom)+1)&&
   !geometry.fragmentOverlap&&geometry.siblingOverlap.length===0,JSON.stringify(geometry));
  const top=Math.min(...fragments.map(b=>b.top)),bottom=Math.max(...fragments.map(b=>b.bottom));
  if(bottom-top<=viewportHeight-2)assert.ok(top>=-1&&bottom<=viewportHeight+1,JSON.stringify(geometry));
 }
 await page.setViewportSize({width:390,height:844});
 // Scope 2: same actual owner selects a different saved invitation.
 aliasHold=held();const oldSelection=aliasHold;
 try{await check.click();await waitGate(oldSelection);assert.deepEqual(oldSelection.value,expected);
  await page.locator('#invite-list button[data-id="'+C.id+'"]').click();await expect(page.getByLabel('Invitation title')).toHaveValue(C.title);
  await expect(panel).toBeVisible();await expect(name).toHaveText('');
 }finally{oldSelection.release.resolve();aliasHold=null;}
 await settleHeld(oldSelection);await expect(check).toBeEnabled();await expect(result).toBeHidden();
 await check.click();await expect(status).toContainText('No current test reservation could be confirmed');assert.deepEqual(aliasReads.at(-1).value,unavailable);await noLink();
 await page.locator('#invite-list button[data-id="'+A.id+'"]').click();await expect(page.getByLabel('Invitation title')).toHaveValue(A.title);await expect(panel).toBeVisible();
 await check.click();await expect(name).toHaveText(hostname);
 // Scope 3: a different actual verified account while old native read awaits
 // delivery. Previous private text must not be repainted for new account.
 aliasHold=held();const oldAccount=aliasHold;
 try{await check.click();await waitGate(oldAccount);assert.deepEqual(oldAccount.value,expected);
  await context.clearCookies();await addCookie(context,other);
  const otherScope=page.waitForResponse(r=>new URL(r.url()).pathname==='/api/auth/get-session'&&r.status()===200);
  await page.evaluate(()=>window.dispatchEvent(new Event('focus')));const observed=await otherScope;assert.equal((await observed.json()).user.id,other.id);
  await expect(panel).toBeHidden();await expect(name).toHaveText('');await expect(page.locator('#account-email')).toHaveText(other.email);
 }finally{oldAccount.release.resolve();aliasHold=null;}
 await settleHeld(oldAccount);await expect(panel).toBeHidden();await expect(name).toHaveText('');assert.deepEqual(await snapshot(),before);
 // Existing trusted isolated fixture retires its own synthetic mapping.
 // No Customer action/route may do so; current text appears only on fresh check.
 const retireOp=crypto.randomUUID();const retired=await retireLocalPlatformSubdomain(ledgerEnv,owner.id,{invitationId:A.id,bindingId,expectedMappingVersion:1,operationId:retireOp});
 assert.equal(retired.status,'recorded');const afterRetire=await snapshot();
 await context.clearCookies();await addCookie(context,owner);await opened(page);await expect(panel).toBeVisible();await expect(result).toBeHidden();
 await check.click();await expect(name).toHaveText(hostname);await expect(page.locator('#customer-alias-readback-version')).toHaveText('2');await expect(notice).toHaveText('Retired test name; it cannot be reused in this fixture.');
 assert.deepEqual(aliasReads.at(-1).value,{...expected,state:'retired',mappingVersion:2});await noLink();
 assert.deepEqual(afterRetire.slice(0,-1),before.slice(0,-1));assert.equal(afterRetire.at(-1).length,2);assert.deepEqual(await snapshot(),afterRetire);
 for(const name of ['DRAFTS','PUBLISHED_HTML','PUBLIC_ASSETS'])assert.deepEqual((await (await runtime.getR2Bucket(name,'alias-app')).list()).objects,[]);
 assert.ok(moduleRequests.some(x=>!x.defaultBuild));assert.equal(moduleRequests.some(x=>x.defaultBuild),false);
 assert.deepEqual(outgoing,[]);assert.deepEqual(outside,[]);assert.deepEqual(unexpected,[]);assert.deepEqual(errors,[]);
 t.diagnostic('Actual current verified owner synthetic .test alias readback, default build no module, native held responses across publication/selection/account scope, exact single-glyph normal/enlarged metrics '+JSON.stringify({normalNative,enlargedNative,normalLoaded,enlargedLoaded,normalGlyph,largeGlyph,ratio})+'. Existing absent guest link unchanged; no claim/rename/DNS/payment/production or live-link verification.');
});
