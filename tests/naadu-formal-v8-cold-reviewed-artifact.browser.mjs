import test from 'node:test';
import assert from 'node:assert/strict';
import {randomBytes,createHash} from 'node:crypto';
import {readFile,stat} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {resolve,sep} from 'node:path';
import {build} from 'esbuild';
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
import {chromium,expect} from '@playwright/test';
import {readAuthEmail} from '../workers/application/auth-email.mjs';
import {NAADU_FORMAL_V8_PINS,NAADU_FORMAL_V8_MANIFEST,emptyNaaduFormalV8Draft} from '../workers/shared/naadu-formal-v8.mjs';
import {formalNaaduLocalReleaseEnabled} from '../workers/application/template-version.mjs';
import {prepareReviewedNaaduFormalSnapshot} from '../workers/application/formal-invitation-review.mjs';
import {commitReviewedNaaduFormalRevision} from '../workers/application/formal-invitation-freeze.mjs';
import {prepareInvitationRender} from '../workers/application/naadu-formal-render-dispatch.mjs';

// NONSHIPPING reviewed V8 artifact -> independent cold native Delivery R2.
// No publication queue, entitlement, media, provider, audio or deployment.
const root=fileURLToPath(new URL('../',import.meta.url));
const origin='https://localhost:8788',guestOrigin='https://guest.fixture.invalid',dist=resolve(process.env.CUSTOMER_NATIVE_DIST||resolve(root,'dist'));
const formalRelease=JSON.stringify({version:8,approvalRef:'fixture-formal-only',effectiveAt:1,templates:['naadu']});
const navigationRelease=JSON.stringify({version:4,approvalRef:'fixture-navigation-only',effectiveAt:1,templates:['naadu']});
const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
const firstTitle='Fictional V8 first reviewed invitation',laterTitle='Fictional V8 corrected reviewed invitation';
const wording='Fictional host wording',hostName='Fictional inviting family',hidden='Fictional hidden private note';
const formalBinding={kind:'formal-invitation',version:1,sectionId:'formal-one',parties:[{name:hostName,role:'Host',honorific:'Mx'}],functionIds:['function-one','function-two']};
test('actual local reviewed V8 saved editor and private preview to independent cold scriptless guest artifact parity',{timeout:180000},async t=>{
 const bindings={APP_ORIGIN:origin,APP_ENV:'development',AUTH_LOCAL_DEV:'true',AUTH_EMAIL_MODE:'capture',
  BETTER_AUTH_SECRET:randomBytes(36).toString('hex'),AUTH_EMAIL_OUTBOX_KEY:randomBytes(36).toString('hex'),
  INVITATION_NAVIGATION_RELEASE:navigationRelease,INVITATION_FORMAL_NAADU_RELEASE:formalRelease,
  MAX_UPLOAD_BYTES:'1048576',MAX_IMAGE_DIMENSION:'2048',MAX_IMAGES_PER_INVITATION:'8'};
 const {outputFiles}=await build({entryPoints:[resolve(root,'workers/application/index.mjs')],bundle:true,write:false,
  platform:'browser',format:'esm',conditions:['workerd','worker','module'],external:['node:*','cloudflare:*']});
 const outgoing=[];let runtime,cold,browser,ctx,guestCtx;
 t.after(async()=>{
  try{if(ctx){await Promise.all(ctx.pages().map(p=>p.close()));await ctx.unrouteAll({behavior:'wait'});await ctx.close();}}
  finally{try{await guestCtx?.close();await browser?.close();}finally{await runtime?.dispose();await cold?.dispose();assert.deepEqual(outgoing,[]);}}
 });
 runtime=new Miniflare(convertV4MiniflareOptions({workers:[
  {name:'formal',compatibilityDate:'2026-12-10',compatibilityFlags:['nodejs_compat'],modules:[{type:'ESModule',path:'app.mjs',contents:outputFiles[0].text}],
   bindings,d1Databases:{DB:'v8-media-local'},r2Buckets:{DRAFTS:'v8-media-private',PUBLISHED_HTML:'v8-media-unused-live',PUBLIC_ASSETS:'v8-media-unused-assets'},outboundService:'deny'},
  {name:'deny',compatibilityDate:'2026-12-10',modules:true,script:'export default {fetch(req,env){return env.DENY.fetch(req)}}',
   serviceBindings:{DENY(req){outgoing.push(new URL(req.url).hostname);return new Response(null,{status:502});}}}
 ]}));
 const on=await runtime.getWorker('formal'),db=await runtime.getD1Database('DB','formal'),bucket=await runtime.getR2Bucket('DRAFTS','formal');
 for(const name of ['0001_auth.sql','0002_invitations.sql','0003_payments.sql','0004_publication.sql','0005_hosting.sql','0006_commerce.sql']){
  const sql=await readFile(resolve(root,'workers/application/migrations',name),'utf8');
  await db.batch(sql.replace(/^\s*--.*$/gm,'').split(';').map(x=>x.trim()).filter(Boolean).map(x=>db.prepare(x)));
 }
 const reviewSql=await readFile(resolve(root,'workers/application/optional-migrations/formal-invitation-review/0001.sql'),'utf8');
 await db.batch(reviewSql.split(/^-- @statement\s*$/m).slice(1).map(x=>x.replace(/^\s*--.*$/gm,'').trim()).filter(Boolean).map(x=>db.prepare(x)));
 const json=async(r,status)=>{assert.equal(r.status,status,await r.clone().text());return r.json();};
 const send=(path,{method='GET',cookie='',data}={})=>on.fetch(origin+path,{method,redirect:'manual',
  headers:{origin,...(cookie?{cookie}:{}),...(data===undefined?{}:{'content-type':'application/json'})},
  ...(data===undefined?{}:{body:JSON.stringify(data)})});
 const account=async tag=>{
  const email='fictional-v8-media-'+tag+'@example.invalid',password='Fictional-'+randomBytes(20).toString('hex');
  await json(await send('/api/auth/sign-up/email',{method:'POST',data:{name:'Fictional '+tag,email,password}}),200);
  const captured=await db.prepare("SELECT * FROM auth_email_outbox WHERE purpose='verify' ORDER BY created_at DESC LIMIT 1").first();
  const mail=await readAuthEmail(bindings,captured);assert.equal(mail.email,email);assert.equal(new URL(mail.url).origin,origin);
  const verified=await on.fetch(mail.url,{redirect:'manual'});assert.ok([302,303].includes(verified.status));await verified.body?.cancel();
  const signed=await send('/api/auth/sign-in/email',{method:'POST',data:{email,password}});
  const cookie=signed.headers.getSetCookie().find(x=>x.startsWith('__Secure-better-auth.session_token=')).split(';')[0];await json(signed,200);
  const user=(await json(await send('/api/auth/get-session',{cookie}),200)).user;assert.equal(user.emailVerified,true);
  return {cookie,id:user.id};
 };

 const host=await account('host'),cookie=host.cookie,own=(path,options={})=>send(path,{...options,cookie});
 const blank=await json(await own('/api/invitations',{method:'POST',data:{templateId:'naadu'}}),201);
 assert.deepEqual(blank.draft,emptyNaaduFormalV8Draft());
 const id=blank.id,api='/api/invitations/'+id,preview='/preview/'+id+'/',review=api+'/formal-review';
 const initial={...blank.draft,title:'Fictional V8 initial draft',description:'Fictional invitation detail',venue:'Fictional public venue',
  sections:[{id:'formal-one',type:'text',title:'Formal wording',text:wording,enabled:true},
   {id:'hidden-note',type:'text',enabled:false,title:'Hidden private heading',text:hidden},
   {id:'guest-note',type:'note',enabled:true,title:'Guest note',text:'Fictional visible note'}],
  ceremonies:[{id:'function-one',enabled:true,title:'Fictional first function',date:'2028-02-29',time:'00:30',timeZone:'Asia/Kolkata',venue:'Fictional first function hall'},
   {id:'function-two',enabled:true,title:'Fictional second function',date:'2028-03-01',time:'12:15',timeZone:'Asia/Kolkata',venue:'Fictional second function hall'}],
  formalBindings:[formalBinding]};
 let saved=await json(await own(api,{method:'PUT',data:{version:blank.version,draft:initial}}),200);
 const savedRow=()=>db.prepare('SELECT * FROM invitations WHERE id=? AND owner_id=?').bind(id,host.id).first();
 const count=async table=>(await db.prepare('SELECT count(*) n FROM '+table).first()).n;
 const assertSaved=async value=>{
  assert.deepEqual(value.draft._versions,NAADU_FORMAL_V8_PINS);assert.deepEqual(value.draft.formalBindings,[formalBinding]);assert.equal(value.draft._formalReview,undefined);
  const detail=await json(await own(api),200),row=await savedRow();
  assert.deepEqual(detail.formalManifest,NAADU_FORMAL_V8_MANIFEST);assert.equal(detail.version,value.version);assert.deepEqual(detail.draft,value.draft);
  assert.equal(row.draft_version,value.version);assert.equal(row.draft,JSON.stringify(value.draft));return row;
 };
 await assertSaved(saved);
 browser=await chromium.launch({headless:true,...(process.env.LOCAL_CHROMIUM||process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE?{executablePath:process.env.LOCAL_CHROMIUM||process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE}:{}),args:['--no-sandbox','--disable-dev-shm-usage','--mute-audio']});
 ctx=await browser.newContext({viewport:{width:390,height:844},reducedMotion:'reduce',serviceWorkers:'block'});
 const pos=cookie.indexOf('=');await ctx.addCookies([{name:cookie.slice(0,pos),value:cookie.slice(pos+1),url:origin,httpOnly:true,secure:true,sameSite:'Lax'}]);
 const errors=[],unexpected=[],outside=[],writes=[],reviewPosts=[];
 await ctx.route('**/*',async route=>{
  const req=route.request(),u=new URL(req.url()),method=req.method(),p=u.pathname;
  if(u.origin!==origin){outside.push(u.origin);return route.abort();}
  if(['image','media'].includes(req.resourceType())||/\.(?:mp3|wav|ogg|m4a|webm|mp4)$/i.test(p))return route.abort();
  if(p.startsWith('/api/')||p.startsWith('/preview/')){
   if(p.startsWith('/preview/')&&(p!==preview||u.search||method!=='GET')){unexpected.push(method+' '+p);return route.abort();}
   if(p.startsWith('/api/')&&method==='GET'&&!(p.startsWith('/api/auth/')||p==='/api/templates'||p==='/api/invitations'||(p==='/api/save-date/capabilities'&&!u.search)||[api,api+'/previews',api+'/orders',api+'/publication',review].includes(p))){unexpected.push(method+' '+p);return route.abort();}
   if(method!=='GET'&&!(method==='PUT'&&p===api)&&!(method==='POST'&&p===review)){unexpected.push(method+' '+p);return route.abort();}
   const headers=new Headers(await req.allHeaders());headers.set('origin',origin);
   const response=await on.fetch(req.url(),{method,headers,body:req.postDataBuffer()||undefined,redirect:'manual'});
   const body=Buffer.from(await response.arrayBuffer());
   if(method==='PUT'||method==='POST')writes.push({p,method,status:response.status});
   if(method==='POST'&&p===review)reviewPosts.push(req.postDataJSON());
   return route.fulfill({status:response.status,headers:Object.fromEntries(response.headers),body});
  }
  let file=resolve(dist,'.'+decodeURIComponent(p));if(!file.startsWith(dist+sep))return route.abort();
  try{if((await stat(file)).isDirectory())file=resolve(file,'index.html');return route.fulfill({path:file});}catch{return route.fulfill({status:404,body:'Not present in compiled fixture'});}
 });
 const page=await ctx.newPage();page.on('pageerror',e=>errors.push(e.message));page.setDefaultTimeout(20000);
 await page.goto(origin+'/app/?invitation='+id);
 await expect(page.locator('#draft-form')).toBeVisible();await expect(page.locator('#formal-review-panel')).toBeVisible();
 await expect(page.locator('[data-formal-editor="formal-one"]')).toBeVisible();
 const changeTitle=async title=>{
  const waiting=page.waitForResponse(r=>new URL(r.url()).pathname===api&&r.request().method()==='PUT');
  await page.locator('#draft-form [name="title"]').fill(title);
  const response=await waiting;assert.equal(response.status(),200);const value=await response.json();
  assert.equal(value.id,id);assert.equal(value.version,saved.version+1);assert.equal(value.draft.title,title);
  await expect(page.locator('#save-state')).toHaveText('Saved');await assertSaved(value);saved=value;
 };
 const facts=[wording,hostName,'Fictional first function','Fictional second function','Fictional first function hall','Fictional second function hall','Asia/Kolkata'];
 const assertVisible=async p=>{
  await expect(p.locator('.hero h1')).toHaveText(saved.draft.title);
  const block=p.locator('#guest-section-formal-one');await expect(block).toBeVisible();
  for(const fact of facts)await expect(block).toContainText(fact);
  await expect(p.locator('#guest-section-guest-note')).toContainText('Fictional visible note');
  await expect(p.locator('#guest-section-hidden-note')).toHaveCount(0);await expect(p.getByText(hidden,{exact:true})).toHaveCount(0);
  assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  return block.innerText();
 };
 await changeTitle(firstTitle);
 await page.reload();await expect(page.locator('#draft-form [name="title"]')).toHaveValue(firstTitle);await assertSaved(saved);
 const popupPromise=page.waitForEvent('popup');await page.locator('#private-preview').click();
 const popup=await popupPromise;popup.on('pageerror',e=>errors.push(e.message));await popup.waitForURL(origin+preview);
 const privateFacts=await assertVisible(popup);await expect(popup.locator('.notice').first()).toContainText('Invitation preview');await popup.close();
 // Exact review receipt and immutable revision via existing authorized local
 // helper; route stays unavailable to checkout/publication. No actual entitlement.
 const nativeEnv={...bindings,DB:db},trusted={localReviewEnabled:true};
 const freezeReviewed=async()=>{
  const version=saved.version,check=page.locator('#formal-review-check'),record=page.locator('#formal-review-record');
  await expect(check).toBeEnabled();const waiting=page.waitForResponse(r=>new URL(r.url()).pathname===review&&r.request().method()==='GET'&&new URL(r.url()).searchParams.get('draftVersion')===String(version));
  await check.click();const checked=await waiting;assert.equal(checked.status(),200);assert.deepEqual(await checked.json(),{state:'needs-review',draftVersion:version});
  await expect(record).toBeEnabled();const posted=page.waitForResponse(r=>new URL(r.url()).pathname===review&&r.request().method()==='POST');
  await record.click();const response=await posted;assert.equal(response.status(),200);
  const receipt=await response.json();assert.equal(receipt.state,'review-recorded');assert.equal(receipt.draftVersion,version);
  const row=await assertSaved(saved),input={actorId:host.id,invitationId:id,expectedDraftVersion:version};
  assert.equal(formalNaaduLocalReleaseEnabled(nativeEnv,new Request(origin+api),row.created_at),true);
  const prep=await prepareReviewedNaaduFormalSnapshot(nativeEnv,input,trusted);assert.equal(prep.state,'reviewed');assert.equal(prep.observedDraftJson,row.draft);
  const committed=await commitReviewedNaaduFormalRevision(nativeEnv,{...input,expectedSnapshotJson:JSON.stringify(prep.snapshot)},trusted);
  assert.equal(committed.state,'frozen');assert.equal(committed.replayed,false);
  const immutable=await db.prepare('SELECT * FROM revisions WHERE id=? AND invitation_id=?').bind(committed.revision.id,id).first();
  assert.deepEqual(immutable,committed.revision);assert.equal(immutable.draft_version,version);
  const render=async()=>{
   const stored=await prepareInvitationRender(JSON.parse(immutable.snapshot),{projectId:id,draftVersion:version,mode:'frozen',formalEnabled:true,formalManifest:NAADU_FORMAL_V8_MANIFEST});
   return stored.render({mediaUrl:()=>{throw Error('Unexpected media lookup');}});
  };
  const html=await render();
  assert.ok(html.includes(saved.draft.title)&&!html.includes(hidden)&&!html.includes(receipt.receiptId)&&!html.includes(id)&&!html.includes(host.id)&&!html.includes(immutable.id)&&!html.includes('_formalReview')&&!html.includes('Invitation preview'));
  assert.doesNotMatch(html,/<(?:img|audio|video|script|iframe)\b/i);
  return {immutable,html,render,version,title:saved.draft.title};
 };
 const first=await freezeReviewed();
 await changeTitle(laterTitle);
 const stale=await own(review+'?draftVersion='+first.version);assert.equal(stale.status,409);await stale.body?.cancel();
 assert.deepEqual(await json(await own(review+'?draftVersion='+saved.version),200),{state:'needs-review',draftVersion:saved.version});
 assert.equal((await prepareReviewedNaaduFormalSnapshot(nativeEnv,{actorId:host.id,invitationId:id,expectedDraftVersion:saved.version},trusted)).state,'needs-review');
 const secondPopupPromise=page.waitForEvent('popup');await page.locator('#private-preview').click();
 const secondPopup=await secondPopupPromise;secondPopup.on('pageerror',e=>errors.push(e.message));await secondPopup.waitForURL(origin+preview);
 const laterPrivateFacts=await assertVisible(secondPopup);await secondPopup.close();assert.equal(laterPrivateFacts,privateFacts);
 const later=await freezeReviewed();
 assert.notEqual(sha(first.html),sha(later.html));assert.ok(!first.html.includes(laterTitle)&&!later.html.includes(firstTitle));
 assert.deepEqual(await db.prepare('SELECT * FROM revisions WHERE id=?').bind(first.immutable.id).first(),first.immutable);assert.equal(await first.render(),first.html);
 assert.deepEqual(reviewPosts,[{draftVersion:first.version},{draftVersion:later.version}]);
 for(const table of ['payment_orders','payment_captures','entitlements','publication_jobs','publication_live','preview_grants','media'])assert.equal(await count(table),0,table);
 assert.equal(await count('formal_invitation_reviews'),2);assert.equal(await count('revisions'),2);
 assert.deepEqual((await db.prepare('PRAGMA foreign_key_check').all()).results,[]);
 assert.deepEqual(errors,[]);assert.deepEqual(outside,[]);assert.deepEqual(unexpected,[]);assert.ok(writes.every(x=>[200,201].includes(x.status)));
 // Dispose the complete app and DB before guest delivery. Transfer only exact
 // reviewed HTML bytes into disposable cold fixture R2. No queue/paid path, no
 // provider, new real permission or product deployment; this is artifact proof.
 await Promise.all(ctx.pages().map(p=>p.close()));await ctx.unrouteAll({behavior:'wait'});await ctx.close();ctx=null;await runtime.dispose();runtime=null;
 cold=new Miniflare(convertV4MiniflareOptions({workers:[
  {name:'cold-delivery',compatibilityDate:'2026-12-10',modules:[{type:'ESModule',path:'delivery.mjs',contents:await readFile(resolve(root,'workers/delivery/index.mjs'),'utf8')}],r2Buckets:{PUBLISHED_HTML:'cold-v8-synthetic'},outboundService:'cold-deny'},
  {name:'cold-deny',compatibilityDate:'2026-12-10',modules:true,script:'export default {fetch(req,env){return env.DENY.fetch(req)}}',serviceBindings:{DENY(req){outgoing.push(new URL(req.url).hostname);return new Response(null,{status:502});}}}
 ]}));
 const guest=await cold.getWorker('cold-delivery'),live=await cold.getR2Bucket('PUBLISHED_HTML','cold-delivery');
 const publicId='v8-synthetic-reviewed-artifact-01',url=guestOrigin+'/i/'+publicId,objectKey='live/'+publicId+'/index.html';
 const expiresAt=String(Date.now()+3600000);
 const seed=(artifact,generation)=>live.put(objectKey,artifact.html,{httpMetadata:{contentType:'text/html; charset=utf-8'},customMetadata:{kind:'live',publicId,generation:String(generation),expiresAt}});
 await seed(first,1);
 const initialGuest=await guest.fetch(url);assert.equal(initialGuest.status,200);const firstTag=initialGuest.headers.get('etag');assert.ok(firstTag);assert.equal(await initialGuest.text(),first.html);
 const guestReads=[];guestCtx=await browser.newContext({javaScriptEnabled:false,viewport:{width:390,height:844},serviceWorkers:'block',reducedMotion:'reduce'});
 assert.deepEqual(await guestCtx.cookies(),[]);
 await guestCtx.route('**/*',async route=>{
  const req=route.request();
  if(req.url()!==url||req.method()!=='GET'||req.resourceType()!=='document'){guestReads.push('unexpected '+req.method()+' '+req.url());return route.abort();}
  const headers=new Headers(await req.allHeaders());assert.ok(!headers.has('cookie')&&!headers.has('authorization'));
  const response=await guest.fetch(req.url(),{method:'GET',headers});guestReads.push(response.status);
  return route.fulfill({status:response.status,headers:Object.fromEntries(response.headers),body:Buffer.from(await response.arrayBuffer())});
 });
 const guestPage=await guestCtx.newPage();
 const coldFacts=async artifact=>{
  await guestPage.goto(url);await expect(guestPage.locator('.hero h1')).toHaveText(artifact.title);
  const block=guestPage.locator('#guest-section-formal-one');await expect(block).toBeVisible();
  for(const fact of facts)await expect(block).toContainText(fact);
  assert.equal(await block.innerText(),privateFacts);
  await expect(guestPage.locator('#guest-section-guest-note')).toContainText('Fictional visible note');
  await expect(guestPage.locator('#guest-section-hidden-note,.notice')).toHaveCount(0);
  assert.equal(await guestPage.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
 };
 await coldFacts(first);await guestPage.setViewportSize({width:1440,height:900});await coldFacts(first);
 const unchanged=await guest.fetch(url);assert.equal(await unchanged.text(),first.html);
 await seed(later,2);const updated=await guest.fetch(url,{headers:{'if-none-match':firstTag}});assert.equal(updated.status,200);assert.notEqual(updated.headers.get('etag'),firstTag);assert.equal(await updated.text(),later.html);
 await coldFacts(later);assert.equal(guestPage.url(),url);
 assert.ok(guestReads.length>=3&&guestReads.every(status=>status===200||status===304),JSON.stringify(guestReads));
 assert.deepEqual(await guestCtx.cookies(),[]);assert.deepEqual(outgoing,[]);
 t.diagnostic('Reviewed V8 local private text/programme/host parity via exact immutable native revision and cold actual Delivery R2 guest read. No queue, entitlement, media, production or D18 release acceptance.');
});
