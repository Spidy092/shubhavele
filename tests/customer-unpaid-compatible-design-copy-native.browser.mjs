import test from 'node:test';
import assert from 'node:assert/strict';
import {randomBytes,randomUUID} from 'node:crypto';
import {readFile,stat} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {resolve,sep} from 'node:path';
import {build} from 'esbuild';
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
import {chromium,expect} from '@playwright/test';
import {readAuthEmail} from '../workers/application/auth-email.mjs';

// Actual local fictional own draft only: two native accounts, exact deployed-
// candidate app source and actual compiled editor, native disposable D1/R2.
// No actual payment, media, provider, public route or outside network.
const root=fileURLToPath(new URL('../',import.meta.url)),origin='https://localhost:8788';
const dist=resolve(process.env.CUSTOMER_NATIVE_DIST||resolve(root,'dist'));
const title='Fictional original Naadu wedding';
const targetPins={schema:1,template:1,renderer:1};
const planPath=id=>'/api/invitations/'+id+'/design-copy';
const api=id=>'/api/invitations/'+id;
const textFields=['title','description','celebrants','eventDate','eventTime','venue','address'];
const excludedTables=['revisions','payment_orders','payment_captures','entitlements','publication_jobs','publication_live','preview_grants','media'];

test('actual local reviewed compatible unpaid draft copy: cancel, eligibility, lost acknowledgement and original preserved',{timeout:240000},async t=>{
 const base={APP_ORIGIN:origin,APP_ENV:'development',AUTH_LOCAL_DEV:'true',AUTH_EMAIL_MODE:'capture',
 BETTER_AUTH_SECRET:randomBytes(36).toString('hex'),AUTH_EMAIL_OUTBOX_KEY:randomBytes(36).toString('hex')};
 const {outputFiles}=await build({entryPoints:[resolve(root,'workers/application/index.mjs')],bundle:true,write:false,platform:'browser',format:'esm',conditions:['workerd','worker','module'],external:['node:*','cloudflare:*']});
 const egress=[],spec=(name,bindings)=>({name,compatibilityDate:'2026-12-10',compatibilityFlags:['nodejs_compat'],
 modules:[{type:'ESModule',path:'app.mjs',contents:outputFiles[0].text}],bindings,
 d1Databases:{DB:'copy-native-db'},r2Buckets:{DRAFTS:'copy-native-drafts',PUBLISHED_HTML:'copy-native-live',PUBLIC_ASSETS:'copy-native-assets'},outboundService:'deny'});
 const runtime=new Miniflare(convertV4MiniflareOptions({workers:[spec('off',base),spec('on',{...base,INVITATION_DESIGN_COPY_LOCAL:'true'}),{
 name:'deny',compatibilityDate:'2026-12-10',modules:true,script:'export default {fetch(req,env){return env.DENY.fetch(req)}}',
 serviceBindings:{DENY(req){egress.push(new URL(req.url).hostname);return new Response(null,{status:502});}}
 }]}));
 t.after(async()=>{await runtime.dispose();assert.deepEqual(egress,[])});
 const off=await runtime.getWorker('off'),on=await runtime.getWorker('on'),db=await runtime.getD1Database('DB','on');
 for(const name of ['0001_auth.sql','0002_invitations.sql','0003_payments.sql','0004_publication.sql','0005_hosting.sql','0006_commerce.sql']){
  const sql=await readFile(resolve(root,'workers/application/migrations',name),'utf8');
  await db.batch(sql.replace(/^\s*--.*$/gm,'').split(';').map(x=>x.trim()).filter(Boolean).map(x=>db.prepare(x)));
 }
 const migration=await readFile(resolve(root,'workers/application/optional-migrations/template-draft-copy/0001.sql'),'utf8');
 await db.batch(migration.split(/^-- @statement\s*$/m).slice(1).map(x=>x.replace(/^\s*--.*$/gm,'').trim()).filter(Boolean).map(x=>db.prepare(x)));
 const json=async(res,status)=>{assert.equal(res.status,status,await res.clone().text());return res.json()};
 const send=(worker,cookie,path,method='GET',body)=>worker.fetch(origin+path,{method,redirect:'manual',headers:{origin,...(cookie?{cookie}:{}),...(body===undefined?{}:{'content-type':'application/json'})},...(body===undefined?{}:{body:JSON.stringify(body)})});
 const one=(q,...a)=>db.prepare(q).bind(...a).first();
 const count=async table=>(await one('SELECT count(*) n FROM '+table)).n;
 const row=id=>one('SELECT * FROM invitations WHERE id=?',id);
 async function account(label){
  const email='fictional-copy-'+label+'@example.invalid',password='Fictional-'+randomBytes(24).toString('hex');
  await json(await send(on,null,'/api/auth/sign-up/email','POST',{name:'Fictional copy '+label,email,password}),200);
  const mail=await readAuthEmail(base,await one("SELECT * FROM auth_email_outbox WHERE purpose='verify' ORDER BY created_at DESC LIMIT 1"));
  assert.equal(mail.email,email);assert.equal(new URL(mail.url).origin,origin);
  const verified=await on.fetch(mail.url,{redirect:'manual'});assert.ok([302,303].includes(verified.status));await verified.body?.cancel();
  const auth=await send(on,null,'/api/auth/sign-in/email','POST',{email,password});
  const cookie=auth.headers.getSetCookie().find(x=>x.startsWith('__Secure-better-auth.session_token=')).split(';')[0];
  await json(auth,200);const owner=(await json(await send(on,cookie,'/api/auth/get-session'),200)).user;assert.equal(owner.emailVerified,true);
  return {owner,cookie};
 }
 const a=await account('one'),b=await account('two');assert.notEqual(a.owner.id,b.owner.id);
 const own=(path,method='GET',body,worker=on)=>send(worker,a.cookie,path,method,body);
 async function create(templateId,name){
  const blank=await json(await own('/api/invitations','POST',{templateId}),201);
  const full=await json(await own(api(blank.id),'PUT',{version:blank.version,draft:{...blank.draft,title:name,
   description:'Fictional introductory text',celebrants:'Fictional family',eventDate:'2028-02-29',eventTime:'11:15',venue:'Fictional hall',address:'Fictional address',
   mapUrl:'https://map.example.invalid/never-fetch',sections:[
    {id:'visible-note',type:'text',enabled:true,title:'Fictional visible section',text:'Keep this wording'},
    {id:'hidden-note',type:'note',enabled:false,title:'Fictional hidden section',text:'Keep hidden state'},
    {id:'gallery-original',type:'gallery',enabled:true,title:'Fictional original gallery',text:'Remains original'}],
   ...(templateId==='naadu'?{ceremonies:[{id:'old-ceremony',enabled:true,title:'Fictional ceremony',date:'2028-02-29',time:'11:15',timeZone:'Asia/Kolkata',venue:'Fictional original place'}]}:{})}}),200);
  return full;
 }
 const original=await create('naadu',title),stale=await create('naadu','Fictional stale copy source'),otherDesign=await create('classic-ivory','Fictional ineligible design');
 assert.equal(original.draft._versions,undefined);
 const initialRow=await row(original.id),otherRow=await row(otherDesign.id),baseline=await Promise.all(excludedTables.map(count));
 const initialInvitations=await count('invitations'),initialReceipts=await count('invitation_design_copy_receipts');
 assert.equal(initialReceipts,0);assert.deepEqual(baseline,excludedTables.map(()=>0));
 const url=id=>origin+'/app/?invitation='+id,query=id=>planPath(id)+'?draftVersion='+original.version+'&targetTemplateId=classic-ivory';
 const gateOff=await json(await own(api(original.id),'GET',undefined,off),200);assert.equal(gateOff.designCopy,undefined);
 assert.equal((await own(query(original.id),'GET',undefined,off)).status,404);
 const eligible=await json(await own(api(original.id)),200);assert.deepEqual(eligible.designCopy,{targetTemplateId:'classic-ivory',sourceVersion:original.version});
 assert.equal((await json(await own(api(otherDesign.id)),200)).designCopy,undefined);
 const plan=await json(await own(query(original.id)),200);
 assert.equal(plan.sourceId,original.id);assert.equal(plan.sourceVersion,original.version);assert.equal(plan.sourceTemplateId,'naadu');assert.equal(plan.targetTemplateId,'classic-ivory');
 assert.deepEqual(plan.targetPins,targetPins);assert.match(plan.planRef,/^[a-f0-9]{64}$/);
 assert.deepEqual(plan.willCopy.fields,textFields);
 assert.deepEqual(plan.willCopy.sections,[{id:'visible-note',type:'text',enabled:true},{id:'hidden-note',type:'note',enabled:false}]);
 assert.deepEqual(plan.staysInOriginal.fields,['mapUrl']);assert.deepEqual(plan.staysInOriginal.sections,[{id:'gallery-original',type:'gallery',enabled:true}]);
 assert.deepEqual(plan.staysInOriginal.ceremonies,[{id:'old-ceremony',enabled:true}]);
 assert.equal((await send(on,b.cookie,query(original.id))).status,404);
 const request={copyIntentId:randomUUID(),draftVersion:original.version,expectedOwnerId:a.owner.id,planRef:plan.planRef,reviewed:true,targetTemplateId:'classic-ivory'};
 // Existing exact ordinary scoped route: wrong account fence and stale plan cannot create.
 assert.equal((await send(on,b.cookie,planPath(original.id),'POST',request)).status,409);
 assert.equal((await send(on,b.cookie,planPath(original.id),'POST',{...request,expectedOwnerId:b.owner.id})).status,404);
 assert.equal((await own(planPath(original.id),'POST',{...request,planRef:'0'.repeat(64)})).status,409);
 assert.equal(await count('invitations'),initialInvitations);assert.equal(await count('invitation_design_copy_receipts'),0);
 const browser=await chromium.launch({headless:true,executablePath:process.env.LOCAL_CHROMIUM,args:['--no-sandbox','--disable-dev-shm-usage','--mute-audio']});t.after(()=>browser.close());
 let active=off,dropAck=false;const posts=[],planReads=[],unexpected=[],pageErrors=[];
 const ctx=await browser.newContext({viewport:{width:390,height:844},reducedMotion:'reduce'});t.after(()=>ctx.close());
 const setCookie=async account=>{await ctx.clearCookies();const i=account.cookie.indexOf('=');await ctx.addCookies([{name:account.cookie.slice(0,i),value:account.cookie.slice(i+1),url:origin,httpOnly:true,secure:true,sameSite:'Lax'}])};
 await setCookie(a);
 await ctx.route('**/*',async route=>{
  const r=route.request(),u=new URL(r.url()),method=r.method();
  if(u.origin!==origin){unexpected.push('outside '+u.origin);return route.abort();}
  if(['image','media'].includes(r.resourceType())||/^\/(art|brand|audio|music)\//.test(u.pathname)||u.pathname.startsWith('/api/save-date/scene-assets/'))return route.abort();
  if(u.pathname.startsWith('/api/')){
   if(method!=='GET'&&!(method==='POST'&&[planPath(original.id),planPath(stale.id)].includes(u.pathname))){unexpected.push(method+' '+u.pathname);return route.abort()}
   const h=await r.allHeaders();delete h['content-length'];
   const res=await active.fetch(r.url(),{method,headers:h,redirect:'manual',...(r.postDataBuffer()?{body:r.postDataBuffer()}:{})});
   const body=Buffer.from(await res.arrayBuffer());
   if(u.pathname.endsWith('/design-copy')){
    if(method==='GET')planReads.push({path:u.pathname,status:res.status});
    else{const request=r.postDataJSON(),receipt=JSON.parse(body);posts.push({path:u.pathname,request,status:res.status,receipt});
     if(dropAck&&res.status===201){dropAck=false;return route.abort('failed')}}
   }
   const headers=Object.fromEntries(res.headers);delete headers['content-length'];delete headers['content-encoding'];
   return route.fulfill({status:res.status,headers,body});
  }
  if(method!=='GET'){unexpected.push(method+' '+u.pathname);return route.abort()}
  try{let file=resolve(dist,'.'+decodeURIComponent(u.pathname));assert.ok(file.startsWith(dist+sep));if((await stat(file)).isDirectory())file=resolve(file,'index.html');return route.fulfill({path:file});}
  catch{return route.fulfill({status:404,body:''})}
 });
 const page=await ctx.newPage();page.on('pageerror',e=>pageErrors.push(e.message));page.setDefaultTimeout(20000);
 const panel=page.locator('#design-copy-panel'),review=page.locator('#design-copy-review'),confirm=page.locator('#design-copy-confirm'),cancel=page.locator('#design-copy-cancel'),retry=page.locator('#design-copy-retry'),open=page.locator('#design-copy-open');
 const ready=async record=>{await page.goto(url(record.id),{waitUntil:'domcontentloaded'});await expect(page.locator('#editor [name="title"]')).toHaveValue(record.draft.title);await expect(page.locator('#draft-form')).toBeVisible()};
 await ready(original);await expect(panel).toBeHidden();assert.equal(planReads.length,0);
 active=on;await ready(otherDesign);await expect(panel).toBeHidden();assert.equal(planReads.length,0);
 await ready(original);await expect(review).toBeVisible();assert.equal(planReads.length,0);
 await review.focus();await page.keyboard.press('Enter');await expect(confirm).toBeVisible();
 await expect(page.locator('#design-copy-will')).toBeVisible();await expect(page.locator('#design-copy-stays')).toBeVisible();
 assert.deepEqual(await page.locator('#design-copy-will li').allTextContents(),['Invitation title','Invitation message','Celebrant names','Event date','Event time','Venue','Address','Section 1: Custom text','Section 2: A note to guests (hidden)']);
 assert.deepEqual(await page.locator('#design-copy-stays li').allTextContents(),['Map link','Section 3: Photo gallery','Ceremony programme entry 1']);
 // Native cancellation is not a copy or receipt.
 await cancel.focus();await page.keyboard.press('Enter');await expect(confirm).toBeHidden();
 assert.equal(posts.length,0);assert.equal(await count('invitations'),initialInvitations);assert.equal(await count('invitation_design_copy_receipts'),0);
 // Separate stale saved source: another ordinary same-owner edit invalidates prior reviewed plan.
 await ready(stale);await review.click();await expect(confirm).toBeVisible();
 const staleUpdated=await json(await own(api(stale.id),'PUT',{version:stale.version,draft:{...stale.draft,title:'Fictional changed stale source'}}),200);
 assert.equal(staleUpdated.version,stale.version+1);
 const staleResponse=page.waitForResponse(r=>new URL(r.url()).pathname===planPath(stale.id)&&r.request().method()==='POST');
 await confirm.click();assert.equal((await staleResponse).status(),409);
 await expect(confirm).toBeHidden();await expect(retry).toBeVisible();
 assert.equal(await count('invitations'),initialInvitations);assert.equal(await count('invitation_design_copy_receipts'),0);
 // Genuine explicit confirmed copy with one lost acknowledgement; no auto POST.
 await ready(original);await review.click();await expect(confirm).toBeVisible();
 dropAck=true;const before=posts.length;await confirm.focus();await page.keyboard.press('Enter');
 await expect(retry).toBeVisible();assert.equal(posts.length,before+1);assert.equal(posts.at(-1).status,201);
 const created=posts.at(-1);assert.deepEqual(Object.keys(created.request).sort(),['copyIntentId','draftVersion','expectedOwnerId','planRef','reviewed','targetTemplateId']);
 assert.equal(created.request.expectedOwnerId,a.owner.id);assert.equal(created.request.draftVersion,original.version);assert.equal(created.request.planRef,plan.planRef);assert.equal(created.request.reviewed,true);
 assert.equal(created.receipt.version,1);assert.equal(created.receipt.replayed,false);assert.notEqual(created.receipt.invitationId,original.id);
 assert.equal(await count('invitations'),initialInvitations+1);assert.equal(await count('invitation_design_copy_receipts'),1);
 await page.reload({waitUntil:'domcontentloaded'});await expect(page.locator('#editor [name="title"]')).toHaveValue(title);await expect(retry).toBeVisible();
 assert.equal(posts.length,before+1);
 await retry.focus();await page.keyboard.press('Enter');await expect(open).toBeVisible();
 assert.equal(posts.length,before+2);assert.deepEqual(posts.at(-1).request,created.request);assert.equal(posts.at(-1).status,200);
 assert.deepEqual(posts.at(-1).receipt,{invitationId:created.receipt.invitationId,version:1,replayed:true});
 const copied=await row(created.receipt.invitationId);assert.equal(copied.owner_id,a.owner.id);assert.notEqual(copied.public_id,initialRow.public_id);assert.equal(copied.template_id,'classic-ivory');assert.equal(copied.draft_version,1);
 const target=JSON.parse(copied.draft);assert.deepEqual(target._versions,targetPins);
 for(const field of textFields)assert.equal(target[field],original.draft[field]);
 assert.equal(target.mapUrl,'');assert.equal(target.coverImageAssetId,'');assert.equal(target.coverImageAlt,'');assert.ok(!target.ceremonies?.length);
 assert.deepEqual(target.sections.map(({id,type,enabled,title,text})=>({id,type,enabled,title,text})),original.draft.sections.slice(0,2).map(({id,type,enabled,title,text})=>({id,type,enabled,title,text})));
 const targetRead=page.waitForResponse(r=>new URL(r.url()).pathname===api(created.receipt.invitationId)&&r.request().method()==='GET');
 await open.focus();await page.keyboard.press('Enter');assert.equal((await targetRead).status(),200);
 await expect(page.locator('#editor [name="title"]')).toHaveValue(title);await expect(panel).toBeHidden();
 assert.equal((await json(await own(api(created.receipt.invitationId)),200)).version,1);
 assert.deepEqual(await row(original.id),initialRow);assert.deepEqual(await row(otherDesign.id),otherRow);
 assert.equal(await count('invitations'),initialInvitations+1);assert.equal(await count('invitation_design_copy_receipts'),1);
 assert.deepEqual(await Promise.all(excludedTables.map(count)),baseline);assert.deepEqual((await db.prepare('PRAGMA foreign_key_check').all()).results,[]);
 assert.deepEqual(unexpected,[]);assert.deepEqual(pageErrors,[]);assert.deepEqual(egress,[]);
 t.diagnostic('Actual scoped copy preview/cancel, stale source refusal, committed lost ACK explicit same-intent retry, one pinned new unpaid own draft, original and excluded data unchanged; zero external, payment or guest actions.');
});
