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
import {NAADU_FORMAL_V8_PINS,NAADU_FORMAL_V8_MANIFEST,emptyNaaduFormalV8Draft} from '../workers/shared/naadu-formal-v8.mjs';
import {formalNaaduLocalReleaseEnabled} from '../workers/application/template-version.mjs';
import {prepareReviewedNaaduFormalSnapshot} from '../workers/application/formal-invitation-review.mjs';
import {commitReviewedNaaduFormalRevision} from '../workers/application/formal-invitation-freeze.mjs';
import {prepareInvitationRender} from '../workers/application/naadu-formal-render-dispatch.mjs';
import {getInvitationAssetIds,renderInvitationHtml} from '../workers/shared/invitations.mjs';

// Actual mounted Customer journey against separate immutable engineering-local
// native envs. Only actual verified fictional owner, actual app create/save/
// review, and explicitly controller-approved internal immutable artifact
// helper. No public/checkout/share/guest grant, real payment, media or egress.
const root=fileURLToPath(new URL('../',import.meta.url));
const origin='https://localhost:8788';
const dist=resolve(process.env.CUSTOMER_NATIVE_DIST||resolve(root,'dist'));
const formalRelease=JSON.stringify({version:8,approvalRef:'fixture-formal-only',effectiveAt:1,templates:['naadu']});
const navigationRelease=JSON.stringify({version:4,approvalRef:'fixture-navigation-only',effectiveAt:1,templates:['naadu']});
const title='Fictional Naadu family invitation';
const wording='Fictional family invites you to join the celebration.';
const host='Fictional inviting family',oldVenue='Fictional old ceremony hall',newVenue='Fictional changed ceremony garden';
const ordinaryTitle='An unrelated fictional welcome',ordinaryText='Fictional ordinary message stays independent.';

test('actual local Naadu V8 Customer create edit review and immutable artifact with legacy pins unchanged',{timeout:300000},async t=>{
 const common={APP_ORIGIN:origin,APP_ENV:'development',AUTH_LOCAL_DEV:'true',AUTH_EMAIL_MODE:'capture',
  BETTER_AUTH_SECRET:randomBytes(36).toString('hex'),AUTH_EMAIL_OUTBOX_KEY:randomBytes(36).toString('hex')};
 const navEnv={...common,INVITATION_NAVIGATION_RELEASE:navigationRelease};
 const formalEnv={...navEnv,INVITATION_FORMAL_NAADU_RELEASE:formalRelease};
 const {outputFiles}=await build({entryPoints:[resolve(root,'workers/application/index.mjs')],bundle:true,write:false,
  platform:'browser',format:'esm',conditions:['workerd','worker','module'],external:['node:*','cloudflare:*']});
 const outbound=[];
 const spec=(name,bindings)=>({name,compatibilityDate:'2026-12-10',compatibilityFlags:['nodejs_compat'],
  modules:[{type:'ESModule',path:'application.mjs',contents:outputFiles[0].text}],bindings,
  d1Databases:{DB:'formal-integrated-db'},r2Buckets:{DRAFTS:'formal-integrated-owned',PUBLISHED_HTML:'formal-integrated-live',PUBLIC_ASSETS:'formal-integrated-assets'},outboundService:'deny'});
 const runtime=new Miniflare(convertV4MiniflareOptions({workers:[
  spec('legacy',common),spec('navigation',navEnv),spec('formal',formalEnv),
  {name:'deny',compatibilityDate:'2026-12-10',modules:true,
   script:'export default {fetch(req,env){return env.DENY.fetch(req)}}',
   serviceBindings:{DENY(req){outbound.push(new URL(req.url).hostname);return new Response(null,{status:502});}}}
 ]}));
 t.after(async()=>{await runtime.dispose();assert.deepEqual(outbound,[]);});
 const legacyWorker=await runtime.getWorker('legacy'),navWorker=await runtime.getWorker('navigation'),on=await runtime.getWorker('formal');
 const db=await runtime.getD1Database('DB','formal');
 for(const name of ['0001_auth.sql','0002_invitations.sql','0003_payments.sql','0004_publication.sql','0005_hosting.sql','0006_commerce.sql']){
  const sql=await readFile(resolve(root,'workers/application/migrations',name),'utf8');
  await db.batch(sql.replace(/^\s*--.*$/gm,'').split(';').map(x=>x.trim()).filter(Boolean).map(x=>db.prepare(x)));
 }
 const reviewSql=await readFile(resolve(root,'workers/application/optional-migrations/formal-invitation-review/0001.sql'),'utf8');
 await db.batch(reviewSql.split(/^-- @statement\s*$/m).slice(1).map(x=>x.replace(/^\s*--.*$/gm,'').trim()).filter(Boolean).map(x=>db.prepare(x)));
 const json=async(response,status)=>{assert.equal(response.status,status,await response.clone().text());return response.json();};
 let cookie;
 const send=(worker,path,method='GET',data)=>worker.fetch(origin+path,{method,redirect:'manual',
  headers:{origin,...(cookie?{cookie}:{}),...(data===undefined?{}:{'content-type':'application/json'})},
  ...(data===undefined?{}:{body:JSON.stringify(data)})});
 const email='formal-integrated-fictional@example.invalid',password='Fictional-'+randomBytes(20).toString('hex');
 await json(await send(on,'/api/auth/sign-up/email','POST',{name:'Fictional customer host',email,password}),200);
 const captured=await db.prepare("SELECT * FROM auth_email_outbox WHERE purpose='verify'").first();
 const verification=await readAuthEmail(common,captured);assert.equal(verification.email,email);assert.equal(new URL(verification.url).origin,origin);
 const verified=await on.fetch(verification.url,{redirect:'manual'});assert.ok([302,303].includes(verified.status));await verified.body?.cancel();
 const signed=await send(on,'/api/auth/sign-in/email','POST',{email,password});
 cookie=signed.headers.getSetCookie().find(x=>x.startsWith('__Secure-better-auth.session_token=')).split(';')[0];
 await json(signed,200);
 const owner=(await json(await send(on,'/api/auth/get-session'),200)).user;assert.equal(owner.emailVerified,true);assert.ok(owner.id);
 const api=id=>'/api/invitations/'+id,previewPath=id=>'/preview/'+id+'/';
 const stored=id=>db.prepare('SELECT * FROM invitations WHERE id=? AND owner_id=?').bind(id,owner.id).first();
 const count=async(table)=>(await db.prepare('SELECT count(*) AS n FROM '+table).first()).n;
 const previewHtml=async(worker,id)=>{
  const response=await send(worker,previewPath(id));assert.equal(response.status,200);
  assert.match(response.headers.get('Cache-Control'),/private.*no-store/);
  assert.match(response.headers.get('X-Robots-Tag'),/noindex/);
  const markup=await response.text();assert.doesNotMatch(markup,/<(?:img|audio|video|script)\b/i);return markup;
 };
 // Actual native legacy records created under immutable server configs; no
 // version selected from a browser body. Compare old own preview bytes with
 // the same current bytes when the formal feature is enabled.
 const oldRecords=[];
 for(const [worker,pins,name] of [[legacyWorker,{schema:1,template:1,renderer:1},'V1'],[navWorker,{schema:1,template:4,renderer:4},'V4']]){
  const blank=await json(await send(worker,'/api/invitations','POST',{templateId:'naadu'}),201);
  const done=await json(await send(worker,api(blank.id),'PUT',{version:blank.version,draft:{...blank.draft,title:'Fictional older '+name,description:'Earlier ordinary description',
   sections:[{id:'legacy-note',type:'text',enabled:true,title:'Earlier note',text:'Earlier note text'}]}}),200);
  if(name==='V1')assert.equal(done.draft._versions,undefined);else assert.deepEqual(done.draft._versions,pins);
  const data=await json(await send(on,api(done.id)),200);assert.equal(data.formalManifest,undefined);assert.deepEqual(data.draft,done.draft);
  const html=await previewHtml(worker,done.id);assert.equal(await previewHtml(on,done.id),html);
  // Only V1 has a reviewed Classic Ivory pairing. V4 stays on its own renderer.
  const legacyNotice={href:previewPath(done.id)+'?compare=classic-ivory&v='+done.version,targetName:'Classic Ivory'};
  assert.equal(html,renderInvitationHtml({...done.draft,_versions:pins},{preview:true,ownerComparison:name==='V1'?legacyNotice:undefined}));
  assert.ok(!html.includes('Formal review not established'));
  oldRecords.push({id:done.id,row:await stored(done.id),html});
 }
 const browser=await chromium.launch({headless:true,...(process.env.LOCAL_CHROMIUM?{executablePath:process.env.LOCAL_CHROMIUM}:{})});
 t.after(()=>browser.close());
 const ctx=await browser.newContext({viewport:{width:390,height:844},reducedMotion:'reduce'});
 t.after(()=>ctx.close());
 const pos=cookie.indexOf('=');await ctx.addCookies([{name:cookie.slice(0,pos),value:cookie.slice(pos+1),url:origin,httpOnly:true,secure:true,sameSite:'Lax'}]);
 let invitationId=null;
 const blocked=[],writes=[],reviewRequests=[],created=[],errors=[],nativeReads=[];
 await ctx.route('**/*',async route=>{
  const req=route.request(),u=new URL(req.url()),method=req.method();
  if(u.origin!==origin||['image','media'].includes(req.resourceType())||u.pathname.startsWith('/audio/')){
   blocked.push(method+' '+u.origin+u.pathname);return route.abort();
  }
  if(u.pathname.startsWith('/api/')||u.pathname.startsWith('/preview/')){
   const ownApi=invitationId?api(invitationId):null;
   if(u.pathname.startsWith('/preview/')&&(method!=='GET'||!invitationId||u.pathname!==previewPath(invitationId)||u.search)){
    blocked.push(method+' '+u.pathname);return route.abort();
   }
   if(method!=='GET'&&!(method==='POST'&&u.pathname==='/api/invitations/create-intent')&&
      !(method==='PUT'&&u.pathname===ownApi)&&!(method==='POST'&&ownApi&&u.pathname===ownApi+'/formal-review')){
    blocked.push(method+' '+u.pathname);return route.abort();
   }
   const headers=new Headers(await req.allHeaders());headers.set('origin',origin);
   const response=await on.fetch(req.url(),{method,headers,body:req.postDataBuffer()||undefined,redirect:'manual'});
   const body=Buffer.from(await response.arrayBuffer());
   const status=response.status;
   if(method==='PUT')writes.push({path:u.pathname,status,body:JSON.parse(body)});
   if(method==='POST'&&u.pathname==='/api/invitations/create-intent'){
    const value=JSON.parse(body);created.push({status,request:req.postDataJSON(),receipt:value});
    if(status===201||status===200)invitationId=value.id;
   }
   if(method==='GET'&&(u.pathname==='/api/invitations'||u.pathname===ownApi))
    nativeReads.push({path:u.pathname,status,body:JSON.parse(body),context:headers.get('x-invitation-context')});
   if(ownApi&&u.pathname===ownApi+'/formal-review')
    reviewRequests.push({method,query:u.search,status,request:method==='POST'?req.postDataJSON():null,body:JSON.parse(body)});
   return route.fulfill({status,headers:Object.fromEntries(response.headers),body});
  }
  let file=resolve(dist,'.'+decodeURIComponent(u.pathname));
  if(!file.startsWith(dist+sep))return route.abort();
  try{if((await stat(file)).isDirectory())file=resolve(file,'index.html');return route.fulfill({path:file});}
  catch{return route.fulfill({status:404,body:'Not present in local compiled fixture'});}
 });
 const page=await ctx.newPage();page.on('pageerror',e=>errors.push(e.message));page.setDefaultTimeout(20000);
 // Real mounted editor cannot offer formal editing on either prior legacy pin.
 for(const old of oldRecords){
  await page.goto(origin+'/app/?invitation='+old.id);
  await expect(page.locator('#draft-form')).toBeVisible({timeout:20000});
  assert.equal(await page.locator('#add-section select option[value="formal-invitation"]').count(),0);
  assert.equal(await page.locator('#formal-review-panel').isVisible(),false);
 }
 // Actual existing dashboard create-intent button, not a seeded V8 row or
 // client-supplied manifest. Server receipt must select exact canonical pin.
 await page.goto(origin+'/app/');
 await expect(page.locator('#template-select')).toBeEnabled({timeout:20000});
 await page.locator('#template-select').selectOption('naadu');
 const createResponse=page.waitForResponse(r=>new URL(r.url()).pathname==='/api/invitations/create-intent'&&r.request().method()==='POST');
 await page.locator('#create-submit').click();
 const response=await createResponse;assert.equal(response.status(),201);const blank=await response.json();
 assert.equal(invitationId,blank.id);assert.deepEqual(blank.draft,emptyNaaduFormalV8Draft());
 assert.equal(created.length,1);assert.deepEqual(Object.keys(created[0].request).sort(),['createIntentId','expectedOwnerId','templateId']);
 assert.equal(created[0].request.expectedOwnerId,owner.id);assert.equal(created[0].request.templateId,'naadu');
 const path=api(blank.id),review=path+'/formal-review';
 await expect(page.locator('#draft-form')).toBeVisible({timeout:20000});
 await expect(page.locator('#add-section select option[value="formal-invitation"]')).toHaveCount(1,{timeout:20000});
 await expect(page.locator('#formal-review-panel')).toBeVisible();
 assert.equal(await page.locator('#formal-share-controls').isVisible(),false);
 assert.equal(await page.locator('#formal-permanent-controls').isVisible(),false);
 const initial=await json(await send(on,path),200);assert.deepEqual(initial.formalManifest,NAADU_FORMAL_V8_MANIFEST);
 assert.deepEqual(initial.draft._versions,NAADU_FORMAL_V8_PINS);
 let version=blank.version,draft=structuredClone(blank.draft);
 const ack=async action=>{
  const waiting=page.waitForResponse(r=>new URL(r.url()).pathname===path&&r.request().method()==='PUT');
  await action();
  const response=await waiting;assert.equal(response.status(),200);const value=await response.json();
  assert.equal(value.id,blank.id);assert.equal(value.version,++version);assert.deepEqual(value.draft._versions,NAADU_FORMAL_V8_PINS);
  await expect(page.locator('#save-state')).toHaveText('Saved');
  const actual=await json(await send(on,path),200),row=await stored(blank.id);
  assert.deepEqual(actual.formalManifest,NAADU_FORMAL_V8_MANIFEST);assert.equal(actual.version,version);assert.deepEqual(actual.draft,value.draft);
  assert.equal(row.draft_version,version);assert.equal(row.draft,JSON.stringify(value.draft));
  draft=value.draft;
  assert.deepEqual(getInvitationAssetIds(draft),[]);assert.equal(draft._formalReview,undefined);
  return draft;
 };
 const fields=page.locator('#draft-form');
 await ack(()=>fields.locator('[name="title"]').fill(title));
 const ceremony=id=>page.locator('#owner-ceremony-list [data-ceremony="'+id+'"]');
 await ack(()=>page.locator('#owner-add-ceremony').click());
 assert.equal(draft.ceremonies.length,1);const mainFunction=draft.ceremonies[0].id;
 const field=(id,key)=>ceremony(id).locator('[data-field="'+key+'"]');
 for(const [key,value] of [['title','Fictional canonical ceremony'],['date','2028-02-29'],['timeZone','Asia/Kolkata'],['time','11:10'],['venue',oldVenue]]){
  await ack(()=>field(mainFunction,key).fill(value));assert.equal(draft.ceremonies[0][key],value);
 }
 await ack(()=>page.locator('#owner-add-ceremony').click());
 const removeFunction=draft.ceremonies[1].id;assert.notEqual(removeFunction,mainFunction);
 await ack(()=>field(removeFunction,'title').fill('Fictional separate function'));
 const sections=page.locator('#section-list > [data-section]'),card=id=>page.locator('#section-list > [data-section="'+id+'"]');
 const addSection=async type=>{await page.locator('#add-section select[name="type"]').selectOption(type);await ack(()=>page.getByRole('button',{name:'Add section',exact:true}).click());return draft.sections.at(-1).id;};
 const ordinary=await addSection('text');
 await ack(()=>card(ordinary).locator('[data-field="title"]').fill(ordinaryTitle));
 await ack(()=>card(ordinary).locator('[data-field="text"]').fill(ordinaryText));
 const formal=await addSection('formal-invitation');assert.notEqual(formal,ordinary);
 const panel=id=>page.locator('[data-formal-editor="'+id+'"]');
 await ack(()=>card(formal).locator('[data-field="title"]').fill('Fictional formal wording'));
 await ack(()=>card(formal).locator('[data-field="text"]').fill(wording));
 await panel(formal).getByRole('button',{name:'Add inviting person',exact:true}).click();
 await panel(formal).getByLabel('Name (required)').fill(host);
 await panel(formal).getByLabel('Role (optional)').fill('Host');
 await panel(formal).getByLabel('Honorific (optional)').fill('Mx');
 await ack(()=>panel(formal).getByRole('button',{name:'Add person to draft',exact:true}).click());
 const binding=id=>draft.formalBindings.find(x=>x.sectionId===id),slot=id=>draft.sections.find(x=>x.id===id);
 assert.deepEqual(binding(formal).parties,[{name:host,role:'Host',honorific:'Mx'}]);
 for(const id of [mainFunction,removeFunction])await ack(()=>panel(formal).locator('[data-formal-function="'+id+'"]').check());
 assert.deepEqual(binding(formal).functionIds,[mainFunction,removeFunction]);
 assert.deepEqual(Object.keys(binding(formal)).sort(),['functionIds','kind','parties','sectionId','version']);
 // Independent hidden duplicate, edit via actual component and native save;
 // paired delete/restore while all refs are still valid (no guessed history).
 const originalBinding=structuredClone(binding(formal)),originalSlot=structuredClone(slot(formal));
 await ack(()=>card(formal).getByRole('button',{name:/^Duplicate section/}).click());
 const copy=draft.sections[draft.sections.findIndex(x=>x.id===formal)+1].id;
 assert.notEqual(copy,formal);assert.equal(slot(copy).enabled,false);assert.deepEqual(binding(copy).parties,originalBinding.parties);
 await panel(copy).getByRole('button',{name:'Edit inviting person 1',exact:true}).click();
 await panel(copy).getByLabel('Name (required)').fill('Fictional independently edited copy');
 await ack(()=>panel(copy).getByRole('button',{name:'Apply person changes',exact:true}).click());
 assert.deepEqual(binding(formal),originalBinding);assert.deepEqual(slot(formal),originalSlot);
 await ack(()=>card(copy).getByLabel('Show this section').check());
 assert.equal(slot(copy).enabled,true);
 await ack(()=>card(copy).getByLabel('Show this section').uncheck());
 const savedCopy=structuredClone(slot(copy)),savedBinding=structuredClone(binding(copy)),beforeDelete=draft.sections.map(x=>x.id);
 page.once('dialog',dialog=>dialog.accept());
 await ack(()=>card(copy).locator('[data-action="section-remove"]').click());
 assert.equal(slot(copy),undefined);assert.equal(binding(copy),undefined);
 await ack(()=>page.locator('#undo-section-delete').click());
 assert.deepEqual(slot(copy),savedCopy);assert.deepEqual(binding(copy),savedBinding);assert.deepEqual(draft.sections.map(x=>x.id),beforeDelete);
 // Ordinary actual saved selection after reload, rather than reading hidden
 // blank inputs before native list/detail readiness.
 const reopen=async()=>{
  const expected=structuredClone(draft);
  const [list,detail]=await Promise.all([
   page.waitForResponse(r=>new URL(r.url()).pathname==='/api/invitations'&&r.request().method()==='GET'),
   page.waitForResponse(r=>new URL(r.url()).pathname===path&&r.request().method()==='GET'),
   page.goto(origin+'/app/?invitation='+blank.id)
  ]);
  assert.equal(await list.request().headerValue('x-invitation-context'),encodeURIComponent(owner.id));
  assert.equal(list.status(),200);const items=await list.json();assert.equal(items.ownerId,owner.id);
  const listed=items.invitations.find(x=>x.id===blank.id);assert.equal(listed.version,version);
  assert.equal(items.view,'cards-v1');assert.equal(listed.formalCandidate,true);
  assert.equal(listed.title,expected.title);assert.equal(listed.templateId,expected.templateId);
  assert.equal(Object.hasOwn(listed,'draft'),false); // Full bytes are checked on the owned detail below.
  assert.equal(detail.status(),200);const loaded=await detail.json();assert.equal(loaded.version,version);
  assert.deepEqual(loaded.formalManifest,NAADU_FORMAL_V8_MANIFEST);assert.deepEqual(loaded.draft,expected);
  await expect(panel(formal)).toBeVisible({timeout:20000});
  assert.equal(await card(formal).locator('[data-field="text"]').inputValue(),wording);
  assert.equal(await card(copy).getByLabel('Show this section').isChecked(),false);
 };
 await reopen();
 assert.equal(await panel(formal).locator('[data-formal-function="'+mainFunction+'"]').isChecked(),true);
 const markup=async()=>previewHtml(on,blank.id);
 const visible=await markup();
 assert.ok(visible.includes(wording)&&visible.includes(host)&&visible.includes(oldVenue)&&visible.includes(ordinaryText));
 assert.ok(visible.includes('Fictional separate function')&&!visible.includes('Fictional independently edited copy'));
 assert.ok(visible.includes('guest-section-'+formal)&&visible.includes('href="#guest-section-'+formal+'"'));
 assert.ok(visible.includes('guest-section-'+ordinary)&&!visible.includes('guest-section-'+copy));
 // Remove one canonical function. Retained reference is recoverable, never
 // copied into stale dates/venues: incomplete visible block is omitted.
 page.once('dialog',dialog=>dialog.accept());
 await ack(()=>ceremony(removeFunction).locator('[data-ceremony-action="remove"]').click());
 assert.ok(binding(formal).functionIds.includes(removeFunction));assert.equal(draft.ceremonies.some(x=>x.id===removeFunction),false);
 const check=page.locator('#formal-review-check'),record=page.locator('#formal-review-record'),reviewStatus=page.locator('#formal-review-status');
 const incomplete=await markup();assert.ok(incomplete.includes('Incomplete formal sections omitted')&&incomplete.includes(ordinaryText));
 assert.ok(!incomplete.includes(wording)&&!incomplete.includes('href="#guest-section-'+formal+'"'));
 const getStatus=async()=>json(await send(on,review+'?draftVersion='+version),200);
 assert.equal((await getStatus()).state,'needs-edit');
 await expect(record).toBeDisabled();
 const missing=panel(formal).getByRole('button',{name:'Remove missing function reference 1',exact:true});
 await ack(()=>missing.click());
 assert.deepEqual(binding(formal).functionIds,[mainFunction]);
 assert.deepEqual(binding(copy).functionIds,[mainFunction,removeFunction]);assert.equal(slot(copy).enabled,false);
 assert.equal((await getStatus()).state,'needs-review');
 // Real normal private preview user click: popup confined to the actual
 // ordinary native own URL, no public link or shared preview.
 const popupPromise=page.waitForEvent('popup');
 await page.locator('#private-preview').click();
 const popup=await popupPromise;popup.on('pageerror',e=>errors.push(e.message));
 await popup.waitForURL(origin+previewPath(blank.id));
 await expect(popup.getByText(wording,{exact:true})).toBeVisible();
 await expect(popup.locator('#guest-section-'+formal).getByText(oldVenue,{exact:true})).toBeVisible();
 assert.equal(await popup.getByText('Fictional independently edited copy',{exact:true}).count(),0);
 await popup.close();
 // Only an explicit current-version host button records review. No client
 // proof, actor or approval marker is sent or inserted by test setup.
 const deliberateReview=async()=>{
  await expect(check).toBeEnabled({timeout:20000});
  const getResponse=page.waitForResponse(r=>new URL(r.url()).pathname===review&&r.request().method()==='GET'&&new URL(r.url()).searchParams.get('draftVersion')===String(version));
  await check.click();const checkResponse=await getResponse;assert.equal(checkResponse.status(),200);
  assert.deepEqual(await checkResponse.json(),{state:'needs-review',draftVersion:version});
  await expect(record).toBeEnabled({timeout:20000});
  const postResponse=page.waitForResponse(r=>new URL(r.url()).pathname===review&&r.request().method()==='POST');
  await record.click();const posted=await postResponse;assert.equal(posted.status(),200);
  assert.deepEqual(posted.request().postDataJSON(),{draftVersion:version});assert.equal(new URL(posted.url()).search,'');
  const receipt=await posted.json();assert.equal(receipt.state,'review-recorded');assert.equal(receipt.draftVersion,version);assert.equal(receipt.replayed,false);
  assert.ok(typeof receipt.receiptId==='string'&&receipt.receiptId.length>0);
  await expect(reviewStatus).toContainText('Review recorded for this saved version');
  await expect(record).toBeDisabled();
  const saved=await db.prepare('SELECT * FROM formal_invitation_reviews WHERE invitation_id=? AND owner_id=? AND draft_version=?').bind(blank.id,owner.id,version).first();
  assert.equal(saved.receipt_id,receipt.receiptId);assert.equal(saved.draft_version,version);
  return receipt;
 };
 assert.equal(reviewRequests.filter(x=>x.method==='POST').length,0);
 const firstReview=await deliberateReview(),firstVersion=version;
 // Explicit controller-authorized internal private freeze only, with actual
 // native D1 and genuine prior review. No HTTP freeze/share/publish endpoint.
 const nativeEnv={...formalEnv,DB:db};
 const freeze=async()=>{
  const currentOwner=(await json(await send(on,'/api/auth/get-session'),200)).user;
  assert.equal(currentOwner.id,owner.id);assert.equal(currentOwner.emailVerified,true);
  const row=await stored(blank.id);assert.equal(row.draft_version,version);
  assert.equal(formalNaaduLocalReleaseEnabled(nativeEnv,new Request(origin+path),row.created_at),true);
  const input={actorId:currentOwner.id,invitationId:blank.id,expectedDraftVersion:version},trusted={localReviewEnabled:true};
  const prep=await prepareReviewedNaaduFormalSnapshot(nativeEnv,input,trusted);assert.equal(prep.state,'reviewed');assert.equal(prep.observedDraftJson,row.draft);
  assert.deepEqual(getInvitationAssetIds(prep.snapshot),[]);
  const plan=await prepareInvitationRender(prep.snapshot,{projectId:blank.id,draftVersion:version,mode:'frozen',
   formalEnabled:true,formalManifest:NAADU_FORMAL_V8_MANIFEST});
  const before=await plan.render({mediaUrl:()=>{throw Error('fixture refuses media')}});
  const committed=await commitReviewedNaaduFormalRevision(nativeEnv,{...input,expectedSnapshotJson:JSON.stringify(prep.snapshot)},trusted);
  assert.equal(committed.state,'frozen');assert.equal(committed.replayed,false);assert.equal(committed.revision.draft_version,version);
  const immutable=await db.prepare('SELECT * FROM revisions WHERE id=? AND invitation_id=?').bind(committed.revision.id,blank.id).first();
  assert.deepEqual(immutable,committed.revision);
  const confirmed=await prepareInvitationRender(JSON.parse(immutable.snapshot),{projectId:blank.id,draftVersion:immutable.draft_version,mode:'frozen',formalEnabled:true,formalManifest:NAADU_FORMAL_V8_MANIFEST});
  const html=await confirmed.render({mediaUrl:()=>{throw Error('fixture refuses media')}});
  assert.equal(html,before);assert.ok(!html.includes(prep.snapshot._formalReview.receiptId));
  return {row:immutable,html,plan:confirmed};
 };
 const first=await freeze();
 assert.ok(first.html.includes(oldVenue)&&first.html.includes(wording)&&first.html.includes(host)&&!first.html.includes(newVenue));
 assert.ok(!first.html.includes('Formal review not established')&&!first.html.includes('Fictional independently edited copy'));
 // Canonical venue change through the ordinary mounted ceremony editor, then
 // a real native receipt for the new draft. Prior review stale; old frozen
 // local bytes immutable (not an actual old public link).
 await ack(()=>field(mainFunction,'venue').fill(newVenue));
 assert.ok((await markup()).includes(newVenue));assert.ok(!(await markup()).includes(oldVenue));
 assert.equal((await send(on,review+'?draftVersion='+firstVersion)).status,409);
 assert.deepEqual(await getStatus(),{state:'needs-review',draftVersion:version});
 const stale=await prepareReviewedNaaduFormalSnapshot(nativeEnv,{actorId:owner.id,invitationId:blank.id,expectedDraftVersion:version},{localReviewEnabled:true});
 assert.equal(stale.state,'needs-review');
 assert.deepEqual(await db.prepare('SELECT * FROM revisions WHERE id=?').bind(first.row.id).first(),first.row);
 assert.equal(await first.plan.render({mediaUrl:()=>{throw Error('fixture refuses media')}}),first.html);
 const nextReview=await deliberateReview();assert.notEqual(nextReview.receiptId,firstReview.receiptId);
 const second=await freeze();
 assert.notEqual(second.row.id,first.row.id);assert.equal(second.row.draft_version,version);
 assert.ok(second.html.includes(newVenue)&&!second.html.includes(oldVenue));assert.ok(second.html.includes(wording)&&second.html.includes(ordinaryText));
 assert.equal(await count('revisions'),2);assert.equal((await db.prepare('SELECT count(*) AS n FROM formal_invitation_reviews WHERE invitation_id=?').bind(blank.id).first()).n,2);
 assert.deepEqual(await db.prepare('SELECT * FROM revisions WHERE id=?').bind(first.row.id).first(),first.row);
 const reread=await prepareInvitationRender(JSON.parse(first.row.snapshot),{projectId:blank.id,draftVersion:firstVersion,mode:'frozen',formalEnabled:true,formalManifest:NAADU_FORMAL_V8_MANIFEST});
 assert.equal(await reread.render(),first.html);
 // Default-off same owner preserves exact stored V8 evidence but no edit
 // capability. Legacy pin/preview data remained exact, not auto-upgraded.
 const offDetail=await json(await send(legacyWorker,path),200);assert.equal(offDetail.formalManifest,undefined);assert.deepEqual(offDetail.draft,draft);
 for(const old of oldRecords){assert.deepEqual(await stored(old.id),old.row);assert.equal(await previewHtml(on,old.id),old.html);}
 assert.equal(writes.length,version-blank.version);assert.ok(writes.every(w=>w.path===path&&w.status===200));
 assert.equal(reviewRequests.filter(x=>x.method==='POST').length,2);
 assert.equal(await count('invitations'),3);
 for(const table of ['payment_orders','payment_captures','entitlements','publication_jobs','publication_live','preview_grants','media'])assert.equal(await count(table),0,table);
 assert.deepEqual((await db.prepare('PRAGMA foreign_key_check').all()).results,[]);
 assert.deepEqual(errors,[]);assert.deepEqual(outbound,[]);
 // Artwork remains blocked. Only the same-origin compiled catalogue and
 // brand assets are expected, never an uploaded file or external resource.
 for(const entry of new Set(blocked)){
  assert.ok(entry.startsWith('GET '+origin+'/'),entry);
  const asset=entry.slice(('GET '+origin+'/').length);
  assert.match(asset,/^(?:brand|art)\/[a-z0-9-]+\.webp$/);
  assert.ok((await stat(resolve(dist,asset))).isFile(),asset);
 }
 t.diagnostic('Actual mounted local formal V8 owner '+writes.length+' exact native ACKs, two deliberate reviewed versions, two private immutable revision artifacts, stale canonical venue review rejected, V1/V4 and gate-off preserved, zero publication or financial rows.');
});
