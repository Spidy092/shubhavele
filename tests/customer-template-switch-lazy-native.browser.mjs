import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash,randomBytes} from 'node:crypto';
import {readFile,stat} from 'node:fs/promises';
import {resolve,sep} from 'node:path';
import {fileURLToPath} from 'node:url';
import {build} from 'esbuild';
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
import {chromium,expect} from '@playwright/test';
import {readAuthEmail} from '../workers/application/auth-email.mjs';

// Actual compiled local Customer switch UI on the native #1142 route.
// Combined cold-reveal candidate base 78f1da92 (studio.js blob 040778732bccbb53def4aafd93f5407a0d319399).
// The old cached design-copy bytes remain pinned to pre-split blob 6ff46ad7cbbf2c739cfb429931fd0400be27bc17.
// One disposable owner/draft, no real media, payment, provider or publication.
const root=fileURLToPath(new URL('../',import.meta.url)),origin='https://localhost:8788';
const V1={schema:1,template:1,renderer:1};
const base=['0001_auth.sql','0002_invitations.sql','0003_payments.sql','0004_publication.sql','0005_hosting.sql','0006_commerce.sql'];
const ordinary=s=>s.replace(/^\s*--.*$/gm,'').split(';').map(x=>x.trim()).filter(Boolean);
const optional=s=>s.split(/^-- @statement\s*$/m).slice(1).map(x=>x.replace(/^\s*--.*$/gm,'').trim()).filter(Boolean);


const dist=resolve(process.env.CUSTOMER_NATIVE_SWITCH_DIST||resolve(root,'dist'));
assert.ok(process.env.CUSTOMER_NATIVE_SWITCH_DEFAULT_DIST,'separately compiled default artifact required');
const defaultDist=resolve(process.env.CUSTOMER_NATIVE_SWITCH_DEFAULT_DIST);
assert.notEqual(defaultDist,dist);
assert.ok(process.env.CUSTOMER_NATIVE_SWITCH_PRIOR_DESIGN_COPY,'exact prior design-copy blob required for mixed-cache regression');
const priorCopy=await readFile(resolve(process.env.CUSTOMER_NATIVE_SWITCH_PRIOR_DESIGN_COPY));
assert.equal(createHash('sha1').update('blob '+priorCopy.length+'\0').update(priorCopy).digest('hex'),'6ff46ad7cbbf2c739cfb429931fd0400be27bc17');
test('actual compiled local review, cancel, same-intent recovery and unchanged restore of an unpaid draft',{timeout:120000},async t=>{
 const bindings={APP_ORIGIN:origin,APP_ENV:'development',AUTH_LOCAL_DEV:'true',AUTH_EMAIL_MODE:'capture',
  BETTER_AUTH_SECRET:randomBytes(36).toString('hex'),AUTH_EMAIL_OUTBOX_KEY:randomBytes(36).toString('hex'),INVITATION_DESIGN_SWITCH_LOCAL:'true',INVITATION_DESIGN_COPY_LOCAL:'true'};
 const {outputFiles}=await build({entryPoints:[resolve(root,'workers/application/index.mjs')],bundle:true,write:false,platform:'browser',format:'esm',conditions:['workerd','worker','module'],external:['node:*','cloudflare:*']});
 const outgoing=[],runtime=new Miniflare(convertV4MiniflareOptions({workers:[
  {name:'copy-app',compatibilityDate:'2026-12-10',compatibilityFlags:['nodejs_compat'],modules:[{type:'ESModule',path:'app.mjs',contents:outputFiles[0].text}],bindings,
   d1Databases:{DB:'copy-db'},r2Buckets:{DRAFTS:'copy-empty-drafts',PUBLISHED_HTML:'copy-empty-live',PUBLIC_ASSETS:'copy-empty-assets'},outboundService:'copy-deny'},
  {name:'copy-default-off',compatibilityDate:'2026-12-10',compatibilityFlags:['nodejs_compat'],modules:[{type:'ESModule',path:'app.mjs',contents:outputFiles[0].text}],bindings:{...bindings,INVITATION_DESIGN_SWITCH_LOCAL:'false'},
   d1Databases:{DB:'copy-db'},r2Buckets:{DRAFTS:'copy-empty-drafts',PUBLISHED_HTML:'copy-empty-live',PUBLIC_ASSETS:'copy-empty-assets'},outboundService:'copy-deny'},
  {name:'copy-deny',compatibilityDate:'2026-12-10',modules:true,script:'export default {fetch(req,env){return env.RECORD.fetch(req)}}',serviceBindings:{RECORD(req){outgoing.push(new URL(req.url).hostname);return new Response(null,{status:502});}}}
 ]}));
 t.after(async()=>{await runtime.dispose();assert.deepEqual(outgoing,[]);});
 const db=await runtime.getD1Database('DB','copy-app'),app=await runtime.getWorker('copy-app');
 for(const f of base)await db.batch(ordinary(await readFile(resolve(root,'workers/application/migrations',f),'utf8')).map(x=>db.prepare(x)));
 for(const name of ['formal-invitation-review','razorpay-test','template-draft-copy']){
  const sql=await readFile(resolve(root,'workers/application/optional-migrations',name,'0001.sql'),'utf8');
  await db.batch(optional(sql).map(x=>db.prepare(x)));
 }
 let cookie;
 const send=(path,method='GET',data,extra={},worker=app)=>worker.fetch(origin+path,{method,redirect:'manual',headers:{origin,...(cookie?{cookie}:{}),...(data===undefined?{}:{'content-type':'application/json'}),...extra},...(data===undefined?{}:{body:JSON.stringify(data)})});
 const json=async(r,status)=>{const res=await r;assert.equal(res.status,status,await res.clone().text());return res.json();};
 const email='fictional-draft-copy@example.invalid',password='Fictional-'+randomBytes(20).toString('hex');
 await json(send('/api/auth/sign-up/email','POST',{name:'Fictional design owner',email,password}),200);
 const mail=await readAuthEmail(bindings,await db.prepare("SELECT * FROM auth_email_outbox WHERE purpose='verify'").first());
 assert.equal(mail.email,email);assert.equal(new URL(mail.url).origin,origin);
 const verified=await app.fetch(mail.url,{redirect:'manual'});assert.ok([302,303].includes(verified.status));await verified.body?.cancel();
 const signin=await send('/api/auth/sign-in/email','POST',{email,password});cookie=signin.headers.getSetCookie().find(h=>h.startsWith('__Secure-better-auth.session_token=')).split(';')[0];await json(signin,200);
 const session=await json(send('/api/auth/get-session?disableCookieCache=true'),200);
 assert.equal(session.user.emailVerified,true);assert.equal(session.session.userId,session.user.id);
 const ownerId=session.user.id;
 const count=async table=>(await db.prepare('SELECT count(*) n FROM '+table).first()).n;
 const row=id=>db.prepare('SELECT * FROM invitations WHERE id=? AND owner_id=?').bind(id,ownerId).first();
 const source=await json(send('/api/invitations','POST',{templateId:'naadu'}),201);
 assert.equal(source.draft._versions,undefined); // Actual ordinary V1 creation intentionally unpinned.
 // Inert fictional metadata only, deliberately no R2 object/upload/asset read.
 // Existing normal PUT verifies this reference belongs to this same invitation.
 const asset='fictional_asset_copy01';
 await db.prepare('INSERT INTO media(id,invitation_id,storage_key,mime,bytes,width,height,sha256,created_at) VALUES(?,?,?,?,?,?,?,?,?)').bind(asset,source.id,'fictional-not-an-object','image/webp',1,1,1,'0'.repeat(64),Date.now()).run();
 const path='/api/invitations/'+source.id;
 const input={...source.draft,title:'Fictional invitation',description:'Fictional wording',celebrants:'Fictional names',eventDate:'2028-02-29',eventTime:'11:10',venue:'Fictional hall',address:'Fictional address',mapUrl:'https://example.invalid/location',coverImageAssetId:asset,coverImageAlt:'Fictional cover description',
  sections:[{id:'hidden-text',type:'text',enabled:false,title:'Hidden title',text:'Hidden wording'},
   {id:'gallery',type:'gallery',enabled:false,title:'Private gallery',images:[{assetId:asset,alt:'Only original'}]},
   {id:'visible-note',type:'note',enabled:true,title:'Note',text:'Visible wording'},
   {id:'with-image',type:'text-image',enabled:true,title:'Paired original',text:'Only original text',imageAssetId:asset,imageAlt:'Original image'},
   {id:'ambiguous-text',type:'text',enabled:true,title:'Text with media metadata',text:'Not silently changed',imageAlt:'Detached description'}],
  ceremonies:[{id:'function-one',enabled:true,title:'Fictional function',date:'2028-02-29',time:'12:00',timeZone:'Asia/Kolkata',venue:'Original hall'}]};
 const saved=await json(send(path,'PUT',{version:source.version,draft:input}),200);
 assert.equal(saved.draft._versions,undefined);const initialRow=await row(source.id);
 const sql=await readFile(resolve(root,'tests/fixtures/template-draft-switch.local.sql'),'utf8');
 let statement='',trigger=false;
 for(const line of sql.split(/\r?\n/)){const v=line.trim();if(!v||v.startsWith('--'))continue;
  statement+=line+'\n';if(/^CREATE TRIGGER\b/i.test(v))trigger=true;
  if(v.endsWith(';')&&(!trigger||/\bEND;$/i.test(v))){await db.prepare(statement).run();statement='';trigger=false;}
 }
 assert.equal(statement,'');

 const ctxHeaders={'x-invitation-context':encodeURIComponent(ownerId)},switchPath=path+'/design-switch',restorePath=switchPath+'/restore',copyPath=path+'/design-copy';
 const q=(p,params)=>p+'?'+new URLSearchParams(params).toString();
 const all=async table=>(await db.prepare('SELECT * FROM '+table+' ORDER BY rowid').all()).results;
 const snapshot=async()=>Promise.all(['invitations','media','revisions','payment_orders','payment_captures','entitlements','preview_grants','publication_jobs','publication_live','reconciliation_cooldowns','local_template_switch_receipts','local_template_switch_restores','invitation_design_copy_receipts'].map(all));
 const original=await snapshot();
 const detail=worker=>json(send(path,'GET',undefined,ctxHeaders,worker??app),200);
 const firstMarker={contract:'local-template-draft-switch/v1',sourceVersion:saved.version,sourceTemplateId:'naadu',targetTemplateId:'classic-ivory'};
 assert.deepEqual((await detail()).designSwitch,firstMarker);
 assert.deepEqual((await detail()).designCopy,{sourceVersion:saved.version,targetTemplateId:'classic-ivory'});
 const off=await runtime.getWorker('copy-default-off');assert.equal((await detail(off)).designSwitch,undefined);
 assert.deepEqual((await detail(off)).designCopy,{sourceVersion:saved.version,targetTemplateId:'classic-ivory'});
 const deferred=()=>{let resolve;const promise=new Promise(r=>resolve=r);return {promise,resolve}};
 const browser=await chromium.launch({args:['--no-sandbox','--disable-dev-shm-usage','--mute-audio']});
 const context=await browser.newContext({viewport:{width:390,height:844},reducedMotion:'reduce',serviceWorkers:'block'});
 t.after(async()=>{await Promise.all(context.pages().map(p=>p.close()));await context.unrouteAll({behavior:'wait'});await context.close();await browser.close();});
 const pos=cookie.indexOf('=');await context.addCookies([{name:cookie.slice(0,pos),value:cookie.slice(pos+1),url:origin,httpOnly:true,secure:true,sameSite:'Lax'}]);
 const page=await context.newPage(),outside=[],unexpected=[],errors=[],reads=[],writes=[],blockedImages=[];
 page.on('pageerror',error=>errors.push(error.message));
 let variant='on',staticDist=defaultDist,loseNext=false,heldApply=null,holdModule=null,mixedCopy=false;
 const moduleRequests=[],priorCopyRequests=[];
 const exactApi=new Set(['/api/templates','/api/invitations',path,path+'/orders',path+'/previews',path+'/publication','/api/save-date/capabilities',switchPath,switchPath+'/preview',restorePath,copyPath]);
 await context.route('**/*',async route=>{
  const req=route.request(),u=new URL(req.url());
  if(u.origin!==origin){outside.push(u.origin);return route.abort();}
  if(['image','media'].includes(req.resourceType())||/\.(?:mp3|wav|ogg|m4a)$/i.test(u.pathname)){
   // The exact inert media fixture has no bytes; never ask native storage to
   // fetch it. The comparison is independently proven text-only below.
   blockedImages.push(u.pathname);return route.abort();
  }
  if(u.pathname.startsWith('/api/')){
   const isWrite=req.method()==='POST'&&[switchPath,restorePath].includes(u.pathname)&&!u.search;
   if(!exactApi.has(u.pathname)&&!u.pathname.startsWith('/api/auth/')||req.method()!=='GET'&&!isWrite){
    unexpected.push(req.method()+' '+u.pathname);return route.abort();
   }
   const headers=await req.allHeaders();
   const response=await (variant==='off'?off:app).fetch(req.url(),{method:req.method(),headers,body:isWrite?req.postDataBuffer():undefined,redirect:'manual'});
   const raw=Buffer.from(await response.arrayBuffer());
   if(isWrite){
    const receipt=JSON.parse(raw);writes.push({path:u.pathname,body:req.postDataJSON(),status:response.status,receipt});
    if(loseNext&&u.pathname===switchPath){
     loseNext=false;assert.equal(response.status,201);
     if(heldApply){const h=heldApply;h.taken=true;await h.release.promise;}
     // Actual native mutation committed; only acknowledgement is discarded.
     return route.fulfill({status:503,contentType:'application/json',body:JSON.stringify({error:'fictional_design_switch_ack_lost'})});
    }
   }else if([switchPath,restorePath,switchPath+'/preview',path,copyPath].includes(u.pathname)){
    reads.push({path:u.pathname,query:Object.fromEntries(u.searchParams),status:response.status,
     value:u.pathname===switchPath+'/preview'?raw.toString():JSON.parse(raw),headers:Object.fromEntries(response.headers)});
   }
   return route.fulfill({status:response.status,headers:Object.fromEntries(response.headers),body:raw});
  }
  if(req.method()!=='GET'||u.pathname.startsWith('/i/')||u.pathname.startsWith('/preview/')||u.pathname.startsWith('/share-preview/')){
    unexpected.push(req.method()+' '+u.pathname);return route.abort();
  }
  if(u.pathname==='/app/design-copy.js'&&mixedCopy){
    priorCopyRequests.push({defaultBuild:staticDist===defaultDist,variant});
    return route.fulfill({status:200,contentType:'application/javascript',headers:{'cache-control':'no-store'},body:priorCopy});
  }
  if(u.pathname==='/app/customer-template-switch.js'){
    const h=holdModule;moduleRequests.push({defaultBuild:staticDist===defaultDist,variant});
    if(h&&!h.taken){h.taken=true;h.ready.resolve();await h.release.promise;}
  }
  let file=resolve(staticDist,'.'+decodeURIComponent(u.pathname));if(!file.startsWith(staticDist+sep))return route.abort();
  try{if((await stat(file)).isDirectory())file=resolve(file,'index.html');return route.fulfill({path:file});}
  catch{return route.fulfill({status:404,body:'Not present in local static fixture'});}
 });
 const entry=origin+'/app/?invitation='+source.id;
 const panel=page.locator('#design-switch-panel'),review=page.locator('#design-switch-review'),status=page.locator('#design-switch-status'),
  planPanel=page.locator('#design-switch-plan'),apply=page.locator('#design-switch-apply'),cancel=page.locator('#design-switch-cancel'),retry=page.locator('#design-switch-retry');
 const copy=page.locator('#design-copy-review'); // open is receipt-only; review is actual eligible initial copy action
 const heading=page.getByRole('heading',{name:'Edit invitation',exact:true});
 const openSaved=async(title='Fictional invitation')=>{
  await page.goto(entry);await expect(heading).toBeVisible({timeout:15000});await expect(page.getByLabel('Invitation title')).toHaveValue(title);
  await expect(page.locator('#save-state')).toHaveAttribute('data-save-status','saved');
 };
 const actualReads=(p)=>reads.filter(r=>r.path===p);
 // Real default compiled shell against even an exact native local marker: no
 // optional controller preload/import, panel or mutation. The existing copy
 // module stays available. This is an actual browser resource observation.
 await openSaved();await page.waitForLoadState('networkidle');
 await expect(panel).toHaveCount(0);await expect(copy).toBeVisible();
 assert.deepEqual(actualReads(path).at(-1).value.designSwitch,firstMarker);
 assert.deepEqual(moduleRequests,[]);assert.deepEqual(await snapshot(),original);assert.equal(writes.length,0);
 // Mixed unversioned cache: new studio with the exact previous design-copy
 // module, which lacks the optional marker export. Existing ordinary action
 // must still perform its genuine native read-only comparison and cancel.
 const mixedReview=async()=>{
  await openSaved();await page.waitForLoadState('networkidle');
  await expect(copy).toBeEnabled();const before=actualReads(copyPath).length;
  await copy.click();await expect(page.locator('#design-copy-plan')).toBeVisible();
  await expect(page.locator('#design-copy-confirm')).toBeEnabled();
  assert.equal(actualReads(copyPath).length,before+1);
  const hit=actualReads(copyPath).at(-1);assert.equal(hit.status,200);
  assert.equal(hit.value.sourceId,source.id);assert.equal(hit.value.sourceVersion,saved.version);
  assert.equal(hit.value.targetTemplateId,'classic-ivory');assert.deepEqual(hit.value.targetPins,V1);
  await page.locator('#design-copy-cancel').click();await expect(page.locator('#design-copy-plan')).toBeHidden();await expect(copy).toBeVisible();
  assert.deepEqual(await snapshot(),original);assert.equal(writes.length,0);assert.deepEqual(errors,[]);
 };
 mixedCopy=true;await mixedReview();await expect(panel).toHaveCount(0);
 assert.deepEqual(priorCopyRequests,[{defaultBuild:true,variant:'on'}]);assert.deepEqual(moduleRequests,[]);
 // Even the locally built panel fails closed if the older cached shared helper
 // lacks its optional export, without importing the heavy controller.
 staticDist=dist;await mixedReview();await expect(panel).toBeHidden();
 assert.deepEqual(actualReads(path).at(-1).value.designSwitch,firstMarker);
 assert.deepEqual(priorCopyRequests,[{defaultBuild:true,variant:'on'},{defaultBuild:false,variant:'on'}]);assert.deepEqual(moduleRequests,[]);
 mixedCopy=false;
 // Static switch shell bound locally but no exact server marker: hidden. Existing
 // distinct copy action stays available and unmodified from its own marker.
 staticDist=dist;variant='off';await openSaved();await expect(panel).toBeHidden();await expect(copy).toBeVisible();
 assert.equal(actualReads(path).at(-1).value.designSwitch,undefined);
 assert.deepEqual(await snapshot(),original);
 // Local exact shell can expose only the current native marker after the
 // optional controller loads. Hold that actual module response, not the
 // native detail or app shell. Boot must still load the current saved draft.
 variant='on';const beforeDetails=actualReads(path).length;
 const moduleHold={ready:deferred(),release:deferred(),taken:false};holdModule=moduleHold;
 let moduleTimer;
 try{
  await page.goto(entry,{waitUntil:'commit'});
  await Promise.race([moduleHold.ready.promise,new Promise((_,reject)=>{moduleTimer=setTimeout(()=>reject(Error('Local optional module request did not reach hold')),15000);})]);
  await expect.poll(()=>actualReads(path).length,{timeout:15000}).toBeGreaterThan(beforeDetails);
  assert.deepEqual(actualReads(path).at(-1).value.designSwitch,firstMarker);
  await expect(heading).toBeVisible({timeout:15000});
  await expect(page.getByLabel('Invitation title')).toHaveValue('Fictional invitation');
  await expect(panel).toBeHidden();await expect(copy).toBeVisible();
  assert.equal(writes.length,0);assert.deepEqual(await snapshot(),original);
 }finally{clearTimeout(moduleTimer);moduleHold.release.resolve();holdModule=null;}
 await expect(review).toHaveText('Review changing this unpaid draft to Classic Ivory');await expect(review).toBeEnabled();await expect(copy).toBeVisible();
 assert.ok(moduleRequests.some(x=>!x.defaultBuild&&x.variant==='on'));assert.equal(moduleRequests.some(x=>x.defaultBuild),false);
 const reviewSwitch=async()=>{
  const beforePlans=actualReads(switchPath).length,beforePreviews=actualReads(switchPath+'/preview').length;
  await review.click();await expect(planPanel).toBeVisible();await expect(apply).toBeEnabled();
  assert.equal(actualReads(switchPath).length,beforePlans+1);
  const plan=actualReads(switchPath).at(-1).value;
  assert.equal(plan.invitationId,source.id);assert.equal(plan.targetTemplateId,'classic-ivory');assert.deepEqual(plan.targetPins,V1);
  const captured=actualReads(switchPath+'/preview').slice(beforePreviews);assert.equal(captured.length,2);
  for(const side of ['before','after']){
   const hit=captured.find(x=>x.query.side===side);assert.ok(hit);assert.equal(hit.status,200);
   assert.equal(hit.query.planRef,plan.planRef);assert.equal(hit.headers['referrer-policy'],'no-referrer');
   assert.equal(hit.headers['content-security-policy'],"default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'self'; base-uri 'none'; form-action 'none'; sandbox");
   assert.doesNotMatch(hit.value,/<(?:img|audio|video|script|iframe)\b/i);
   assert.doesNotMatch(hit.value,/https:\/\/example\.invalid\/location/);
   const frame=page.locator('#design-switch-'+side+' iframe');await expect(frame).toBeVisible();await expect(frame).toHaveAttribute('sandbox','');
   const target=side==='before'?'naadu':'classic-ivory';
   const inside=page.frameLocator('#design-switch-'+side+' iframe');
   await expect(inside.locator('[data-template="'+target+'"]')).toBeVisible();
   await expect(inside.locator('body')).toContainText('Fictional wording');
   await expect(inside.locator('body')).toContainText('Visible wording');
   await expect(inside.locator('body')).not.toContainText('Hidden wording');
   if(side==='before'){await expect(inside.locator('body')).toContainText('Only original text');await expect(inside.locator('body')).toContainText('Fictional function');}
   else{await expect(inside.locator('body')).not.toContainText('Only original text');await expect(inside.locator('body')).not.toContainText('Fictional function');}
   await expect(inside.locator('img,audio,video,script,form')).toHaveCount(0);
  }
  await expect(page.locator('#design-switch-history')).toContainText('Ceremony programme entry');
  return plan;
 };
 const plan=await reviewSwitch();assert.deepEqual(await snapshot(),original);assert.deepEqual(writes,[]);
 await cancel.click();await expect(planPanel).toBeHidden();await expect(review).toBeVisible();
 await expect(page.locator('#design-switch-before iframe,#design-switch-after iframe')).toHaveCount(0);
 assert.deepEqual(await snapshot(),original);assert.equal(writes.length,0);await expect(copy).toBeVisible();

 const again=await reviewSwitch();assert.equal(again.planRef,plan.planRef);assert.deepEqual(await snapshot(),original);
 loseNext=true;heldApply={taken:false,release:deferred()};
 try{
  await apply.click();await expect.poll(()=>heldApply.taken).toBe(true);
  await expect.poll(()=>page.locator('#draft-form').evaluate(el=>Boolean(el.closest('[inert]')))).toBe(true);
  await expect.poll(()=>copy.evaluate(el=>Boolean(el.closest('[inert]')))).toBe(true);
  assert.equal(await panel.evaluate(el=>Boolean(el.closest('[inert]'))),false);
  // Only harmless cancellable events, no scripted draft value changes.
  const blocked=await page.locator('#draft-form').evaluate(form=>{
   const input=form.querySelector('input,textarea,select'),button=form.querySelector('button');
   return [form.dispatchEvent(new Event('submit',{bubbles:true,cancelable:true})),
    input?.dispatchEvent(new Event('input',{bubbles:true,cancelable:true})),
    button?.dispatchEvent(new MouseEvent('click',{bubbles:true,cancelable:true}))];
  });
  assert.deepEqual(blocked,[false,false,false]);
  assert.equal(writes.length,1);
 }finally{heldApply.release.resolve();heldApply=null;}
 await expect(retry).toBeVisible({timeout:15000});assert.equal(writes.length,1);
 assert.equal(writes[0].path,switchPath);assert.equal(writes[0].status,201);assert.equal(writes[0].body.reviewed,true);
 assert.equal(writes[0].body.expectedOwnerId,ownerId);assert.equal(writes[0].body.draftVersion,saved.version);assert.equal(writes[0].body.planRef,plan.planRef);
 const expectedApplied={invitationId:source.id,version:saved.version+1,templateId:'classic-ivory',replayed:false};
 assert.deepEqual(writes[0].receipt,expectedApplied);
 const targetRow=await row(source.id);assert.equal(targetRow.id,initialRow.id);assert.equal(targetRow.public_id,initialRow.public_id);
 assert.equal(targetRow.template_id,'classic-ivory');assert.equal(targetRow.draft_version,saved.version+1);assert.equal(await count('invitations'),1);
 assert.equal(await count('local_template_switch_receipts'),1);
 const afterFirst=await snapshot();
 const persistedKey='shv:design-switch-intent:v1:'+encodeURIComponent(ownerId)+':'+source.id;
 const opaque=await page.evaluate(key=>JSON.parse(sessionStorage.getItem(key)),persistedKey);
 assert.equal(opaque.intentId,writes[0].body.intentId);assert.equal(opaque.planRef,plan.planRef);assert.equal(Object.hasOwn(opaque,'draft'),false);
 // Actual browser reload with same native saved invitation and tab storage.
 // No new plan or implicit POST may occur; only explicit retry sends same key.
 await page.reload();
 const savedCard=page.locator('#invite-list button[data-id="'+source.id+'"]');
 await expect(savedCard).toBeVisible({timeout:15000});
 if(await savedCard.getAttribute('aria-current')!=='true')await savedCard.click();
 await expect(heading).toBeVisible({timeout:15000});
 await expect(retry).toBeVisible();assert.equal(writes.length,1);assert.deepEqual(await snapshot(),afterFirst);
 await retry.click();await expect.poll(()=>writes.length,{timeout:15000,message:'explicit same-intent native replay POST must arrive'}).toBe(2);await expect(review).toBeVisible({timeout:15000});await expect(review).toHaveText('Review restoring the original design');
 await expect(retry).toBeHidden();assert.equal(writes.length,2);
 assert.deepEqual(writes[1].body,writes[0].body);assert.deepEqual(writes[1].receipt,{...expectedApplied,replayed:true});assert.equal(writes[1].status,200);
 assert.deepEqual(await snapshot(),afterFirst);
 assert.equal(await page.evaluate(key=>sessionStorage.getItem(key),persistedKey),null);
 const current=await detail();
 assert.equal(current.id,source.id);assert.equal(current.version,saved.version+1);assert.equal(current.draft.templateId,'classic-ivory');
 assert.deepEqual(current.designSwitch,{contract:'local-template-draft-switch/v1',sourceVersion:current.version,sourceTemplateId:'classic-ivory',targetTemplateId:'naadu',switchIntentId:writes[0].body.intentId});
 // No implicit restore or mutation. Explicit review and apply only.
 const priorRestore=actualReads(restorePath).length;
 await review.click();await expect(planPanel).toBeVisible();await expect(apply).toHaveText('Restore original draft');await expect(apply).toBeEnabled();
 assert.equal(actualReads(restorePath).length,priorRestore+1);
 const restorePlan=actualReads(restorePath).at(-1).value;assert.equal(restorePlan.restoresOriginal,true);assert.equal(restorePlan.switchIntentId,writes[0].body.intentId);
 assert.equal(writes.length,2);assert.deepEqual(await snapshot(),afterFirst);await expect(page.locator('#design-switch-compare')).toBeHidden();
 await apply.click();await expect.poll(()=>writes.length,{timeout:15000}).toBe(3);await expect(review).toBeVisible({timeout:15000});await expect(review).toHaveText('Review changing this unpaid draft to Classic Ivory');
 assert.equal(writes.length,3);assert.equal(writes[2].path,restorePath);assert.equal(writes[2].status,201);assert.equal(writes[2].body.reviewed,true);
 assert.equal(writes[2].body.switchIntentId,writes[0].body.intentId);assert.equal(writes[2].body.planRef,restorePlan.planRef);
 assert.deepEqual(writes[2].receipt,{invitationId:source.id,version:saved.version+2,templateId:'naadu',replayed:false});
 const restored=await row(source.id);assert.equal(restored.draft,initialRow.draft);assert.equal(restored.public_id,initialRow.public_id);
 assert.equal(restored.id,initialRow.id);assert.equal(await count('local_template_switch_restores'),1);
 await expect(copy).toBeVisible();
 // Repeat only the necessary second switch to demonstrate a different scope:
 // edited target must not be overwritten by pristine historical restoration.
 await reviewSwitch();await apply.click();await expect.poll(()=>writes.length,{timeout:15000}).toBe(4);await expect(review).toBeVisible({timeout:15000});await expect(review).toHaveText('Review restoring the original design');
 assert.equal(writes.length,4);assert.equal(writes[3].status,201);assert.notEqual(writes[3].body.intentId,writes[0].body.intentId);
 const target=await detail();assert.equal(target.version,saved.version+3);
 const beforeEdit=await snapshot();
 const changed=await json(send(path,'PUT',{version:target.version,draft:{...target.draft,title:'Fictional later target edit'}},ctxHeaders),200);
 assert.equal(changed.version,target.version+1);
 const afterEdit=await snapshot();assert.deepEqual(afterEdit.slice(1),beforeEdit.slice(1));
 await openSaved('Fictional later target edit');await expect(panel).toBeHidden();
 const edited=await detail();assert.equal(edited.draft.title,'Fictional later target edit');assert.equal(edited.draft.templateId,'classic-ivory');assert.equal(edited.designSwitch,undefined);
 const forbidden=await send(q(restorePath,{draftVersion:changed.version,switchIntentId:writes[3].body.intentId}),'GET',undefined,ctxHeaders);
 assert.equal(forbidden.status,409);assert.deepEqual(await forbidden.json(),{error:'design_switch_target_changed'});
 assert.deepEqual(await snapshot(),afterEdit);assert.equal(writes.length,4);
 assert.equal(await count('local_template_switch_receipts'),2);assert.equal(await count('local_template_switch_restores'),1);assert.equal(await count('invitations'),1);
 assert.equal(await count('invitation_design_copy_receipts'),0);
 for(const table of ['revisions','payment_orders','payment_captures','entitlements','preview_grants','publication_jobs','publication_live'])assert.equal(await count(table),0,table);
 assert.deepEqual(await all('media'),original[1]);assert.equal((await row(source.id)).public_id,initialRow.public_id);
 for(const name of ['DRAFTS','PUBLISHED_HTML','PUBLIC_ASSETS']){
  const storage=await runtime.getR2Bucket(name,'copy-app');assert.deepEqual((await storage.list()).objects,[]);
 }
 assert.deepEqual(outside,[]);assert.deepEqual(unexpected,[]);assert.deepEqual(errors,[]);assert.deepEqual(outgoing,[]);
 t.diagnostic('Default compiled shell and local mixed-cache shell requested zero optional switch modules despite synthetic native marker; old exact design-copy blob performed genuine native comparison and cancel; actual local draft and native marker loaded while optional module response held, then same local switch/cancel/receipt/replay/restore and old copy verified. Module dispatch evidence only; no LCP causal or deployed claim. '+JSON.stringify(moduleRequests));
});
