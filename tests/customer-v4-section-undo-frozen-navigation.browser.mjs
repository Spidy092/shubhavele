import test from 'node:test';
import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import {readFile,stat} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {resolve,sep} from 'node:path';
import {build} from 'esbuild';
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
import {chromium,expect} from '@playwright/test';
import {readAuthEmail} from '../workers/application/auth-email.mjs';

// REQ-018 local-only: actual V4 navigation-enabled owned draft, same-tab
// delete/Undo and immutable existing preview bundle; no storage retention,
// published guest site, actual photo, payment or production activation.
const root=fileURLToPath(new URL('../',import.meta.url)),origin='https://localhost:8788',dist=resolve(process.env.CUSTOMER_NATIVE_DIST||resolve(root,'dist'));
const V4={schema:1,template:4,renderer:4};
test('native V4 current private navigation and same-tab section Undo preserve existing frozen revision and unrelated edits',{timeout:120000},async t=>{
 const bindings={APP_ORIGIN:origin,APP_ENV:'development',AUTH_LOCAL_DEV:'true',AUTH_EMAIL_MODE:'capture',
  BETTER_AUTH_SECRET:randomBytes(36).toString('hex'),AUTH_EMAIL_OUTBOX_KEY:randomBytes(36).toString('hex'),
  INVITATION_NAVIGATION_RELEASE:JSON.stringify({version:4,approvalRef:'fixture-navigation-only',effectiveAt:1,templates:['naadu']}),
  SHARED_PREVIEW_POLICY:JSON.stringify({scope:'preview',recipientVerification:'verified-email',ownerCounts:true,pendingReserves:true,replacements:false,clock:'issuance',replenish:false})};
 const {outputFiles}=await build({entryPoints:[resolve(root,'workers/application/index.mjs')],bundle:true,write:false,platform:'browser',format:'esm',conditions:['workerd','worker','module'],external:['node:*','cloudflare:*']});
 const outgoing=[];let runtime,browser,context;
 t.after(async()=>{try{if(context){await Promise.all(context.pages().map(p=>p.close()));await context.unrouteAll({behavior:'wait'});await context.close();}}
 finally{try{await browser?.close();}finally{await runtime?.dispose();assert.deepEqual(outgoing,[]);}}});
 const worker=(name,env)=>({name,compatibilityDate:'2026-12-10',compatibilityFlags:['nodejs_compat'],modules:[{type:'ESModule',path:'app.mjs',contents:outputFiles[0].text}],bindings:env,
  d1Databases:{DB:'fictional-v4-undo'},r2Buckets:{DRAFTS:'private',PUBLISHED_HTML:'live',PUBLIC_ASSETS:'assets'},outboundService:'deny'});
 runtime=new Miniflare(convertV4MiniflareOptions({cf:false,workers:[worker('app',bindings),worker('off',{...bindings,INVITATION_NAVIGATION_RELEASE:''}),
 {name:'deny',compatibilityDate:'2026-12-10',modules:true,script:'export default {fetch(r,e){return e.RECORD.fetch(r)}}',serviceBindings:{RECORD(r){outgoing.push(new URL(r.url).hostname);return new Response(null,{status:502})}}}
 ]}));
 const app=await runtime.getWorker('app'),off=await runtime.getWorker('off'),db=await runtime.getD1Database('DB','app'),drafts=await runtime.getR2Bucket('DRAFTS','app');
 for(const name of ['0001_auth.sql','0002_invitations.sql','0003_payments.sql','0004_publication.sql','0005_hosting.sql','0006_commerce.sql']){
  const sql=await readFile(resolve(root,'workers/application/migrations',name),'utf8');
  await db.batch(sql.replace(/^\s*--.*$/gm,'').split(';').map(x=>x.trim()).filter(Boolean).map(x=>db.prepare(x)));
 }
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
 const A=await json(post('/api/invitations',{templateId:'naadu'},owner.cookie),201);
 const B=await json(post('/api/invitations',{templateId:'naadu'},owner.cookie),201);
 assert.deepEqual(A.draft._versions,V4);assert.deepEqual(B.draft._versions,V4);
 const api='/api/invitations/'+A.id,bApi='/api/invitations/'+B.id,previewPath='/preview/'+A.id+'/',bPreview='/preview/'+B.id+'/';
 const item=(id,title,text)=>({id,type:'text',enabled:true,title,text}),original=[
  item('first-neighbor','First detail','Fictional first wording'),
  item('recoverable-text','Recoverable programme note','Fictional recoverable wording'),
  item('last-neighbor','Last detail','Fictional last wording'),
  item('unrelated','Unrelated detail','Fictional unrelated original wording')
 ];
 const initial=await json(app.fetch(origin+api,{method:'PUT',headers:{origin,cookie:owner.cookie,'content-type':'application/json'},
  body:JSON.stringify({version:A.version,draft:{...A.draft,title:'Fictional V4 invitation',sections:original}})}));
 const secondary=await json(app.fetch(origin+bApi,{method:'PUT',headers:{origin,cookie:owner.cookie,'content-type':'application/json'},
  body:JSON.stringify({version:B.version,draft:{...B.draft,title:'Fictional second private invitation'}})}));
 assert.deepEqual(initial.draft._versions,V4);assert.deepEqual(secondary.draft._versions,V4);
 const ownedRow=()=>db.prepare('SELECT * FROM invitations WHERE id=? AND owner_id=?').bind(A.id,owner.id).first();
 const initialRow=await ownedRow(),expectedTarget=initial.draft.sections[1];
 const secondaryRow=()=>db.prepare('SELECT * FROM invitations WHERE id=? AND owner_id=?').bind(B.id,owner.id).first();
 const secondaryBefore=await secondaryRow();assert.equal(secondaryBefore.draft_version,secondary.version);assert.deepEqual(JSON.parse(secondaryBefore.draft),secondary.draft);
 const get=(path,who=owner,which=app)=>which.fetch(origin+path,{headers:{origin,...(who?{cookie:who.cookie,'x-invitation-context':encodeURIComponent(who.id)}:{})}});
 const readDetail=()=>json(get(api));
 const currentHtml=async(which=app)=>{const r=await get(previewPath,owner,which);assert.equal(r.status,200);assert.match(r.headers.get('content-type'),/text\/html/);assert.match(r.headers.get('cache-control'),/private.*no-store/);return r.text();};
 const navIds=html=>{
  const nav=html.match(/<nav class="guest-nav" aria-label="Invitation sections">[\s\S]*?<\/nav>/)?.[0];assert.ok(nav,'V4 private navigation required');
  return [...nav.matchAll(/href="#guest-section-([A-Za-z0-9_-]+)"/g)].map(m=>m[1]);
 };
 const assertNav=(html,ids)=>{
  assert.deepEqual(navIds(html),ids);
  for(const id of ids){assert.equal((html.match(new RegExp('id="guest-section-'+id+'"','g'))||[]).length,1,id);
   assert.equal((html.match(new RegExp('href="#guest-section-'+id+'"','g'))||[]).length,1,id);}
 };
 const beforeHtml=await currentHtml();assertNav(beforeHtml,original.map(x=>x.id));
 assert.equal(await currentHtml(off),beforeHtml,'release-off still renders exact previously pinned V4');
 // Actual compiled owner editor. Native current preview bytes below are
 // fetched from the existing owner route; no fake renderer or data returned.
 browser=await chromium.launch({headless:true,...(process.env.LOCAL_CHROMIUM||process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE?{executablePath:process.env.LOCAL_CHROMIUM||process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE}:{}),args:['--no-sandbox','--disable-dev-shm-usage','--mute-audio']});
 context=await browser.newContext({viewport:{width:390,height:844},reducedMotion:'reduce',serviceWorkers:'block'});
 const pos=owner.cookie.indexOf('=');await context.addCookies([{name:owner.cookie.slice(0,pos),value:owner.cookie.slice(pos+1),url:origin,httpOnly:true,secure:true,sameSite:'Lax'}]);
 const unexpected=[],outside=[],errors=[],writes=[],cardReads=[],detailReads=[];
 const reads=new Set(['/api/templates','/api/invitations','/api/save-date/capabilities',...([api,bApi].flatMap(p=>[p,p+'/previews',p+'/orders',p+'/publication']))]);
 await context.route('**/*',async route=>{
  const req=route.request(),u=new URL(req.url()),method=req.method(),p=u.pathname;
  if(u.origin!==origin){outside.push(u.origin);return route.abort();}
  if(['image','media'].includes(req.resourceType())||/\.(?:mp3|wav|ogg|m4a|webm|mp4)$/i.test(p))return route.abort();
  if(p.startsWith('/api/')||p.startsWith('/preview/')){
   const allow=(method==='GET'&&(reads.has(p)||p.startsWith('/api/auth/')||[previewPath,bPreview].includes(p)))||
    (method==='PUT'&&p===api&&!u.search)||(method==='POST'&&p===api+'/previews'&&!u.search);
   if(!allow){unexpected.push(method+' '+p);return route.abort();}
   const headers=new Headers(await req.allHeaders());headers.set('origin',origin);
   const response=await app.fetch(req.url(),{method,headers,body:method==='GET'?undefined:req.postDataBuffer(),redirect:'manual'});
   const raw=Buffer.from(await response.arrayBuffer());if(method!=='GET')writes.push({method,p,status:response.status,body:req.postDataJSON()});
   if(method==='GET'&&p==='/api/invitations'&&response.status===200){
    assert.equal(headers.get('x-invitation-list-view'),'cards-v1');assert.equal(headers.get('x-invitation-context'),encodeURIComponent(owner.id));
    const marked=JSON.parse(raw);assert.equal(marked.view,'cards-v1');assert.equal(marked.ownerId,owner.id);assert.ok(Array.isArray(marked.invitations));
    assert.ok(marked.invitations.every(x=>Object.keys(x).sort().join(',')==='draftTemplateId,formalCandidate,id,templateId,title,updatedAt,version'&&!Object.hasOwn(x,'draft')));
    cardReads.push(marked);
   }
   if(method==='GET'&&[api,bApi].includes(p)&&response.status===200){const detail=JSON.parse(raw);assert.equal(detail.id,p===api?A.id:B.id);assert.deepEqual(detail.draft._versions,V4);assert.ok(Array.isArray(detail.draft.sections));detailReads.push(detail.id);}
   return route.fulfill({status:response.status,headers:Object.fromEntries(response.headers),body:raw});
  }
  let file=resolve(dist,'.'+decodeURIComponent(p));if(!file.startsWith(dist+sep))return route.abort();
  try{if((await stat(file)).isDirectory())file=resolve(file,'index.html');return route.fulfill({path:file});}catch{return route.fulfill({status:404,body:'Not present in compiled fixture'});}
 });
 const page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));page.setDefaultTimeout(20000);
 const entry=origin+'/app/?invitation='+A.id,undo=page.locator('#undo-section-delete'),section=id=>page.locator('#section-list > [data-section="'+id+'"]');
 const open=async()=>{await page.goto(entry);await expect(page.getByLabel('Invitation title')).toHaveValue(initial.draft.title);await expect(page.locator('#save-state')).toHaveText('Saved');};
 await open();await expect(page.locator('#share-preview')).toBeVisible();
 const freezeResponse=page.waitForResponse(r=>new URL(r.url()).pathname===api+'/previews'&&r.request().method()==='POST');
 await page.locator('#share-preview button[type=submit]').click();const grantResponse=await freezeResponse;assert.equal(grantResponse.status(),201);
 const grant=await grantResponse.json(),frozen=await db.prepare('SELECT * FROM revisions WHERE invitation_id=? AND draft_version=?').bind(A.id,initial.version).first();
 assert.ok(frozen);assert.deepEqual(JSON.parse(frozen.snapshot)._versions,V4);
 const grantRow=await db.prepare('SELECT * FROM preview_grants WHERE id=?').bind(grant.id).first();assert.equal(grantRow.revision_id,frozen.id);
 const frozenObject=await drafts.get(grantRow.html_key);assert.ok(frozenObject);const frozenHtml=await frozenObject.text();assertNav(frozenHtml,original.map(x=>x.id));
 // Native R2 inventory and complete object metadata are frozen after the
 // deliberate preview. No new object, changed headers, or derivative copy.
 const draftObjects=async()=>{const list=await drafts.list();assert.equal(list.truncated,false);
  return Promise.all(list.objects.map(x=>x.key).sort().map(async key=>{const o=await drafts.head(key);assert.ok(o);return {key,size:o.size,etag:o.etag,version:o.version,uploaded:o.uploaded?.toISOString(),httpMetadata:o.httpMetadata??null,customMetadata:o.customMetadata??null};}));};
 const frozenDraftObjects=await draftObjects();assert.ok(frozenDraftObjects.some(o=>o.key===grantRow.html_key));
 const assertFrozen=async()=>{
  assert.deepEqual(await db.prepare('SELECT * FROM revisions WHERE id=?').bind(frozen.id).first(),frozen);
  assert.deepEqual(await db.prepare('SELECT * FROM preview_grants WHERE id=?').bind(grant.id).first(),grantRow);
  assert.equal(await (await drafts.get(grantRow.html_key)).text(),frozenHtml);
  assert.deepEqual(await draftObjects(),frozenDraftObjects);assert.deepEqual(await secondaryRow(),secondaryBefore);
 };
 let version=initial.version;
 const ack=async action=>{
  const waiting=page.waitForResponse(r=>new URL(r.url()).pathname===api&&r.request().method()==='PUT');
  await action();const response=await waiting;assert.equal(response.status(),200);const value=await response.json();
  assert.equal(value.id,A.id);assert.equal(value.version,++version);assert.deepEqual(value.draft._versions,V4);
  await expect(page.locator('#save-state')).toHaveText('Saved');
  const persisted=await ownedRow();assert.equal(persisted.draft_version,version);assert.deepEqual(JSON.parse(persisted.draft),value.draft);
  return value;
 };
 const deletion=async id=>{page.once('dialog',d=>d.accept());return ack(()=>section(id).locator('[data-action="section-remove"]').click());};
 // Deliberate cancellation is no mutation.
 page.once('dialog',d=>d.dismiss());await section('recoverable-text').locator('[data-action="section-remove"]').click();
 await expect(section('recoverable-text')).toBeVisible();assert.equal((await ownedRow()).draft,initialRow.draft);
 assert.equal(writes.filter(w=>w.method==='PUT').length,0);
 const deleted=await deletion('recoverable-text');
 await expect(section('recoverable-text')).toHaveCount(0);await expect(undo).toBeVisible();await expect(undo).toBeFocused();
 assert.deepEqual(deleted.draft.sections.map(x=>x.id),['first-neighbor','last-neighbor','unrelated']);
 const deletedHtml=await currentHtml();assertNav(deletedHtml,['first-neighbor','last-neighbor','unrelated']);
 assert.doesNotMatch(deletedHtml,/guest-section-recoverable-text|Fictional recoverable wording/);await assertFrozen();
 // Deliberate later, unrelated edit and move. Undo must not restore an older
 // whole snapshot; it reinserts near the surviving original neighbors.
 const edited=await ack(()=>section('unrelated').locator('[data-field="text"]').fill('Fictional later unrelated wording'));
 assert.equal(edited.draft.sections.find(x=>x.id==='unrelated').text,'Fictional later unrelated wording');
 const moved=await ack(()=>section('unrelated').locator('[data-action="section-up"]').click());
 assert.deepEqual(moved.draft.sections.map(x=>x.id),['first-neighbor','unrelated','last-neighbor']);
 await expect(undo).toBeVisible();const restored=await ack(()=>undo.click());
 const restoredIds=['first-neighbor','unrelated','recoverable-text','last-neighbor'];
 assert.deepEqual(restored.draft.sections.map(x=>x.id),restoredIds);
 assert.deepEqual(restored.draft.sections[2],expectedTarget);
 assert.equal(restored.draft.sections[1].text,'Fictional later unrelated wording');
 await expect(section('recoverable-text').locator('[data-field="title"]')).toBeFocused();await expect(undo).toBeHidden();
 const restoredHtml=await currentHtml();assertNav(restoredHtml,restoredIds);
 assert.match(restoredHtml,/Fictional recoverable wording/);assert.match(restoredHtml,/Fictional later unrelated wording/);assertNav(frozenHtml,original.map(x=>x.id));assert.doesNotMatch(frozenHtml,/Fictional later unrelated wording/);
 await assertFrozen();
 // Same-tab recovery never becomes durable trash. Confirm another ordinary
 // deletion, reload the page, and do not manufacture a restored section.
 await deletion('recoverable-text');await expect(undo).toBeVisible();await page.reload();
 await expect(page.getByLabel('Invitation title')).toHaveValue(initial.draft.title);await expect(section('first-neighbor')).toBeVisible();
 await expect(section('recoverable-text')).toHaveCount(0);await expect(undo).toBeHidden();
 assertNav(await currentHtml(),['first-neighbor','unrelated','last-neighbor']);
 // Another confirmed deletion then actual invitation selection and return:
 // prior tab undo record is not an invitation-level or cross-draft restore.
 await deletion('first-neighbor');await expect(undo).toBeVisible();
 await page.locator('#invite-list button[data-id="'+B.id+'"]').click();await expect(page.getByLabel('Invitation title')).toHaveValue(secondary.draft.title);await expect(undo).toBeHidden();
 await page.locator('#invite-list button[data-id="'+A.id+'"]').click();await expect(page.getByLabel('Invitation title')).toHaveValue(initial.draft.title);
 await expect(section('first-neighbor')).toHaveCount(0);await expect(section('recoverable-text')).toHaveCount(0);await expect(undo).toBeHidden();
 const final=await readDetail();assert.equal(final.version,version);assert.deepEqual(final.draft.sections.map(x=>x.id),['unrelated','last-neighbor']);
 assertNav(await currentHtml(),['unrelated','last-neighbor']);await assertFrozen();
 assert.deepEqual(await json(get(api,owner,off)),final);assert.equal(await currentHtml(off),await currentHtml());
 const foreign=await get(previewPath,other);assert.equal(foreign.status,404);await foreign.body?.cancel();
 const anonymous=await get(previewPath,null);assert.equal(anonymous.status,401);await anonymous.body?.cancel();
 for(const table of ['media','payment_orders','payment_captures','entitlements','publication_jobs','publication_live'])assert.equal((await db.prepare('SELECT count(*) n FROM '+table).first()).n,0,table);
 assert.equal((await db.prepare('SELECT count(*) n FROM invitations').first()).n,2);
 assert.deepEqual(await secondaryRow(),secondaryBefore);assert.deepEqual(await draftObjects(),frozenDraftObjects);
 for(const name of ['PUBLISHED_HTML','PUBLIC_ASSETS']){const bucket=await runtime.getR2Bucket(name,'app');const listing=await bucket.list();assert.equal(listing.truncated,false);assert.deepEqual(listing.objects,[]);}
 assert.ok(cardReads.length>=1&&cardReads.some(v=>v.invitations.some(c=>c.id===A.id)&&v.invitations.some(c=>c.id===B.id)));assert.ok(detailReads.includes(A.id)&&detailReads.includes(B.id));
 assert.equal((await db.prepare('SELECT count(*) n FROM revisions').first()).n,1);
 assert.equal((await db.prepare('SELECT count(*) n FROM preview_grants').first()).n,1);
 assert.equal(writes.filter(w=>w.method==='POST').length,1);assert.equal(writes.filter(w=>w.method==='PUT').length,6);
 assert.ok(writes.every(w=>[200,201].includes(w.status)));assert.equal((await ownedRow()).public_id,initialRow.public_id);
 assert.deepEqual(errors,[]);assert.deepEqual(unexpected,[]);assert.deepEqual(outside,[]);assert.deepEqual(outgoing,[]);
 t.diagnostic('Actual native V4 current private preview and navigation deletion/Undo, unrelated earlier acknowledgement + move retained, immutable existing owner preview R2 keys/metadata and revision unchanged, separate B exact row unchanged, native compact cards plus full selected detail, no stale Undo on reload/selection. Text-only local fixture; no real publication, deletion retention, D10, or formal REQ-018 acceptance claim.');
});
