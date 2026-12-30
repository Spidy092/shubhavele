import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {test} from 'node:test';
import {build} from 'esbuild';
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
import {readAuthEmail} from '../workers/application/auth-email.mjs';
import {chromium} from 'playwright';
import {expect} from '@playwright/test';
import {MAX_CEREMONIES,SECTION_TYPES,ORDINARY_NAADU_V1_CAPABILITY,ordinaryNaaduV1Capability} from '../workers/shared/invitations.mjs';
import {currentTemplatePins} from '../workers/application/template-version.mjs';
import path from 'node:path';

const origin='https://localhost:8788';
const root=fileURLToPath(new URL('..',import.meta.url));
const dist=path.resolve(process.env.CUSTOMER_NATIVE_DIST||path.join(root,'dist'));

// Disposable fictional text-only draft. No checkout, provider, publication,
// actual media or external requests. Actual compiled UI and native Worker/D1.
test('ordinary Naadu V1 exact shared capability is scoped, consumed, and preserves legacy editor validation',{timeout:150_000},async t=>{
 const bindings={APP_ORIGIN:origin,APP_ENV:'development',AUTH_LOCAL_DEV:'true',AUTH_EMAIL_MODE:'capture',
  BETTER_AUTH_SECRET:randomBytes(36).toString('hex'),AUTH_EMAIL_OUTBOX_KEY:randomBytes(36).toString('hex')};
 const {outputFiles}=await build({stdin:{contents:"export {default} from './workers/application/index.mjs';",resolveDir:root},
  bundle:true,write:false,platform:'browser',format:'esm',conditions:['workerd','worker','module'],external:['node:*','cloudflare:*']});
 const outbound=[];
 const runtime=new Miniflare(convertV4MiniflareOptions({workers:[
  {name:'app-fixture',compatibilityDate:'2026-12-10',compatibilityFlags:['nodejs_compat'],
   modules:[{type:'ESModule',path:'application.mjs',contents:outputFiles[0].text}],bindings,
   d1Databases:['DB'],r2Buckets:{DRAFTS:'owned',PUBLISHED_HTML:'live',PUBLIC_ASSETS:'assets'},outboundService:'no-egress'},
  {name:'no-egress',compatibilityDate:'2026-12-10',modules:true,
   script:'export default { fetch(request, env) { return env.RECORD.fetch(request); } }',
   serviceBindings:{RECORD(request){outbound.push(new URL(request.url).hostname);return new Response(null,{status:502});}}}
 ]}));
 let browser,ctx;
 t.after(async()=>{try{if(ctx){for(const p of ctx.pages())await p.close();await ctx.unrouteAll({behavior:'wait'});await ctx.close();}}finally{try{await browser?.close();}finally{await runtime.dispose();assert.deepEqual(outbound,[]);}}});
 const app=await runtime.getWorker('app-fixture'),db=await runtime.getD1Database('DB','app-fixture');
 for(const name of ['0001_auth.sql','0002_invitations.sql','0003_payments.sql','0004_publication.sql','0005_hosting.sql','0006_commerce.sql']){
  const sql=await readFile(new URL('../workers/application/migrations/'+name,import.meta.url),'utf8');
  await db.batch(sql.replace(/^\s*--.*$/gm,'').split(';').map(x=>x.trim()).filter(Boolean).map(x=>db.prepare(x)));
 }
 const post=(url,data,cookie)=>app.fetch(origin+url,{method:'POST',redirect:'manual',headers:{origin,'content-type':'application/json',...(cookie?{cookie}:{})},body:JSON.stringify(data)});
 const json=async(resp,status)=>{assert.equal(resp.status,status,await resp.clone().text());return resp.json()};
 const email='capability-joined-fictional@example.invalid',password='Fictional-'+randomBytes(20).toString('hex');
 await json(await post('/api/auth/sign-up/email',{name:'Fictional owner',email,password}),200);
 const mail=await readAuthEmail(bindings,await db.prepare("SELECT * FROM auth_email_outbox WHERE purpose='verify'").first());
 assert.equal(mail.email,email);
 const verified=await app.fetch(mail.url,{redirect:'manual'});assert.ok([302,303].includes(verified.status));await verified.body?.cancel();
 const signed=await post('/api/auth/sign-in/email',{email,password});
 const cookie=signed.headers.getSetCookie().find(h=>h.startsWith('__Secure-better-auth.session_token=')).split(';')[0];
 await json(signed,200);
 const identity=(await json(await app.fetch(origin+'/api/auth/get-session',{headers:{cookie}}),200)).user;
 assert.equal(identity.emailVerified,true);const context=encodeURIComponent(identity.id);
 const foreignEmail='capability-foreign-fictional@example.invalid',foreignPassword='Fictional-'+randomBytes(20).toString('hex');
 await json(await post('/api/auth/sign-up/email',{name:'Fictional foreign owner',email:foreignEmail,password:foreignPassword}),200);
 const allMail=(await db.prepare("SELECT * FROM auth_email_outbox WHERE purpose='verify'").all()).results;
 let foreignMail;for(const row of allMail){const value=await readAuthEmail(bindings,row);if(value?.email===foreignEmail){foreignMail=value;break;}}
 assert.ok(foreignMail);const foreignVerify=await app.fetch(foreignMail.url,{redirect:'manual'});assert.ok([302,303].includes(foreignVerify.status));await foreignVerify.body?.cancel();
 const foreignLogin=await post('/api/auth/sign-in/email',{email:foreignEmail,password:foreignPassword});
 const foreignCookie=foreignLogin.headers.getSetCookie().find(h=>h.startsWith('__Secure-better-auth.session_token=')).split(';')[0];await json(foreignLogin,200);
 const blank=await json(await post('/api/invitations',{templateId:'naadu'},cookie),201);
 const classicBlank=await json(await post('/api/invitations',{templateId:'classic-ivory'},cookie),201);
 const v4Blank=await json(await post('/api/invitations',{templateId:'naadu'},cookie),201);
 const api='/api/invitations/'+blank.id,classicApi='/api/invitations/'+classicBlank.id;
 const write=(p,version,draft)=>app.fetch(origin+p,{method:'PUT',headers:{origin,cookie,'content-type':'application/json'},body:JSON.stringify({version,draft})});
 const seed=await json(await write(api,blank.version,{...blank.draft,title:'Fictional Naadu capability',sections:[{id:'original-note',type:'text',enabled:true,title:'Original greeting',text:'Original fictional text'}]}),200);
 const classic=await json(await write(classicApi,classicBlank.version,{...classicBlank.draft,title:'Fictional Classic capability'}),200);
 // Existing historical V4 normal draft fixture, not a new release or authority.
 const v4Draft={...v4Blank.draft,title:'Fictional historical V4 capability',_versions:{schema:1,template:4,renderer:4}};
 await db.prepare('UPDATE invitations SET draft=? WHERE id=?').bind(JSON.stringify(v4Draft),v4Blank.id).run();
 const detail=(p,headers={})=>app.fetch(origin+p,{headers:{cookie,...headers}});
 const legacy=await json(await detail(api),200),modern=await json(await detail(api,{'x-invitation-context':context}),200);
 assert.equal(Object.hasOwn(legacy,'ordinaryCapability'),false);
 assert.deepEqual(modern.ordinaryCapability,ORDINARY_NAADU_V1_CAPABILITY);
 assert.deepEqual(ordinaryNaaduV1Capability('naadu',{schema:1,template:1,renderer:1}),ORDINARY_NAADU_V1_CAPABILITY);
 assert.equal(ordinaryNaaduV1Capability('naadu',{schema:1,template:4,renderer:4}),null);
 assert.equal(ordinaryNaaduV1Capability('naadu',{schema:1,template:1,renderer:1,extra:true}),null);
 assert.equal(ordinaryNaaduV1Capability('classic-ivory',{schema:1,template:1,renderer:1}),null);
 const {ordinaryCapability,...modernExisting}=modern;assert.deepEqual(modernExisting,legacy);
 assert.deepEqual(await json(await detail(api,{'x-invitation-context':'fictional-wrong-context'}),200),legacy);
 const classicModern=await json(await detail(classicApi,{'x-invitation-context':context}),200);
 assert.equal(Object.hasOwn(classicModern,'ordinaryCapability'),false);
 const v4Modern=await json(await detail('/api/invitations/'+v4Blank.id,{'x-invitation-context':context}),200);
 assert.equal(Object.hasOwn(v4Modern,'ordinaryCapability'),false);assert.deepEqual(v4Modern.draft,v4Draft);
 const foreignRead=await app.fetch(origin+api,{headers:{cookie:foreignCookie,'x-invitation-context':context}});
 assert.equal(foreignRead.status,404);await foreignRead.body?.cancel();
 assert.deepEqual(Object.keys(ordinaryCapability).sort(),['ceremonyFieldLimits','ceremonyLimit','fieldLimits','pins','sectionFieldLimits','sectionLimit','sectionTypes','templateId']);
 assert.ok(!JSON.stringify(ordinaryCapability).includes(identity.id));
 const confirm=async(p,id,expected)=>{
  const stored=await json(await app.fetch(origin+p,{headers:{cookie}}),200);
  const row=await db.prepare('SELECT draft,draft_version FROM invitations WHERE id=?').bind(id).first();
  assert.equal(stored.version,expected.version);assert.equal(row.draft_version,expected.version);
  assert.deepEqual(stored.draft,expected.draft);assert.deepEqual(JSON.parse(row.draft),expected.draft);
 };
 await confirm(api,blank.id,seed);await confirm(classicApi,classicBlank.id,classic);
 assert.deepEqual(currentTemplatePins('naadu'),{schema:1,template:1,renderer:1});
 assert.equal(Object.hasOwn(seed.draft,'_versions'),false,'ordinary default V1 is selected server-side, not a saved explicit capability manifest');
 const catalogue=await json(await app.fetch(origin+'/api/templates',{headers:{cookie}}),200);
 assert.deepEqual(catalogue.sectionTypes,[...SECTION_TYPES]);
 // Direct ordinary owner API rejects unsupported section and non-Naadu ceremony.
 const invalidSection=await write(api,seed.version,{...seed.draft,sections:[...seed.draft.sections,{id:'unsupported-note',type:'unsupported-type',title:'Fictional ignored',enabled:true}]});
 assert.equal(invalidSection.status,400);assert.deepEqual(await invalidSection.json(),{error:'invalid_invitation_content'});
 await confirm(api,blank.id,seed);
 const invalidClassic=await write(classicApi,classic.version,{...classic.draft,ceremonies:[{id:'unsupported-ceremony',enabled:true,title:'Fictional unsupported ceremony',date:'',time:'',timeZone:'',venue:''}]});
 assert.equal(invalidClassic.status,400);assert.deepEqual(await invalidClassic.json(),{error:'invalid_invitation_content'});await confirm(classicApi,classicBlank.id,classic);
 browser=await chromium.launch({headless:true,...(process.env.LOCAL_CHROMIUM?{executablePath:process.env.LOCAL_CHROMIUM}:{})});
 ctx=await browser.newContext({viewport:{width:390,height:844},reducedMotion:'reduce',serviceWorkers:'block'});
 const at=cookie.indexOf('=');await ctx.addCookies([{name:cookie.slice(0,at),value:cookie.slice(at+1),url:origin,httpOnly:true,secure:true,sameSite:'Lax'}]);
 const outside=[],errors=[],writes=[],previewReads=[],detailContexts=[];let corruptProjection=false;
 await ctx.route('**/*',async route=>{
  const req=route.request(),u=new URL(req.url());
  if(u.origin!==origin){outside.push(req.method()+' '+u.origin+u.pathname);return route.abort();}
  if(['image','media'].includes(req.resourceType())||u.pathname.startsWith('/audio/'))return route.abort();
  if(u.pathname.startsWith('/api/')||u.pathname==='/preview/'+blank.id+'/'){
   const allowed=req.method()==='GET'||(req.method()==='PUT'&&u.pathname===api);
   if(!allowed){outside.push(req.method()+' '+u.pathname);return route.abort();}
   const h=new Headers(await req.allHeaders());h.set('origin',origin);
   const response=await app.fetch(req.url(),{method:req.method(),headers:h,body:req.postDataBuffer()||undefined,redirect:'manual'});
   if(req.method()==='PUT')writes.push(response.status);
   if(u.pathname===api&&req.method()==='GET'){
    detailContexts.push(h.get('x-invitation-context'));
    if(corruptProjection&&response.status===200){
     const data=await response.json();assert.ok(data.ordinaryCapability);
     data.ordinaryCapability.sectionTypes.push('unsupported-type');
     const headers=Object.fromEntries(response.headers);delete headers['content-length'];
     return route.fulfill({status:200,headers,body:JSON.stringify(data)});
    }
   }
   if(u.pathname.startsWith('/preview/'))previewReads.push(response.status);
   return route.fulfill({status:response.status,headers:Object.fromEntries(response.headers),body:Buffer.from(await response.arrayBuffer())});
  }
  if(req.method()!=='GET'||u.pathname.startsWith('/preview/')||u.pathname.startsWith('/i/')){outside.push(req.method()+' '+u.pathname);return route.abort();}
  const p=path.resolve(dist,'.'+(u.pathname==='/app/'?'/app/index.html':u.pathname));
  if(!p.startsWith(dist+path.sep))return route.abort();
  return route.fulfill({path:p});
 });
 const page=await ctx.newPage();page.on('pageerror',e=>errors.push(e.message));
 await page.goto(origin+'/app/?invitation='+blank.id);
 const title=page.locator('#draft-form [name=title]'),status=page.locator('#save-state');
 await expect(title).toHaveValue(seed.draft.title);await expect(status).toHaveText('Saved');
 await expect(page.locator('#editor')).toHaveAttribute('data-ordinary-capability','naadu-v1');
 assert.ok(detailContexts.length>0&&detailContexts.every(x=>x===context));
 assert.equal(await title.getAttribute('maxlength'),String(ORDINARY_NAADU_V1_CAPABILITY.fieldLimits.title));
 const panel=page.locator('#owner-ceremony-panel');
 await expect(panel).toBeVisible();await expect(panel).toHaveAttribute('data-limit',String(MAX_CEREMONIES));
 assert.equal(ordinaryCapability.ceremonyLimit,MAX_CEREMONIES);
 const select=page.locator('#add-section select[name=type]');
 const options=await select.locator('option').evaluateAll(rows=>rows.map(x=>x.value));
 assert.deepEqual(options,[...SECTION_TYPES]);assert.ok(!options.includes('unsupported-type'));
 await page.locator('#owner-add-ceremony').click();
 const ceremony=page.locator('#owner-ceremony-list [data-ceremony]');
 await expect(ceremony).toHaveCount(1);
 const ceremonyId=await ceremony.getAttribute('data-ceremony');assert.ok(ceremonyId);
 assert.equal(await ceremony.locator('[data-field=title]').getAttribute('maxlength'),String(ordinaryCapability.ceremonyFieldLimits.title));
 await ceremony.locator('[data-field=title]').fill('Fictional supported ceremony');
 await ceremony.locator('[data-field=date]').fill('2027-02-03');
 await ceremony.locator('[data-field=timeZone]').fill('Asia/Kolkata');
 await ceremony.locator('[data-field=time]').fill('09:30');
 await ceremony.locator('[data-field=venue]').fill('Fictional ceremony venue');
 await select.selectOption('story');await page.locator('#add-section button[type=submit]').click();
 const story=page.locator('#section-list [data-section]').last();
 const storyId=await story.getAttribute('data-section');assert.ok(storyId);
 assert.equal(await story.locator('[data-field=text]').getAttribute('maxlength'),String(ordinaryCapability.sectionFieldLimits.text));
 await story.locator('[data-field=title]').fill('Fictional supported story');
 await story.locator('[data-field=text]').fill('Fictional exact supported wording');
 await page.getByRole('button',{name:'Save changes',exact:true}).click();
 await expect(status).toHaveText('Saved',{timeout:10000});
 const saved=await json(await app.fetch(origin+api,{headers:{cookie}}),200);
 assert.ok(saved.version>seed.version);assert.ok(writes.length>0&&writes.every(code=>code===200));
 assert.deepEqual(saved.draft.sections[0],seed.draft.sections[0]);
 assert.deepEqual(saved.draft.ceremonies,[{id:ceremonyId,enabled:true,title:'Fictional supported ceremony',date:'2027-02-03',time:'09:30',timeZone:'Asia/Kolkata',venue:'Fictional ceremony venue'}]);
 assert.equal(saved.draft.sections[1].id,storyId);assert.equal(saved.draft.sections[1].type,'story');
 assert.equal(saved.draft.sections[1].title,'Fictional supported story');assert.equal(saved.draft.sections[1].text,'Fictional exact supported wording');
 await confirm(api,blank.id,saved);
 const previewLink=page.locator('#private-preview');
 await expect(previewLink).toHaveAttribute('href','/preview/'+blank.id+'/');
 const [preview]=await Promise.all([ctx.waitForEvent('page'),previewLink.click()]);
 preview.on('pageerror',e=>errors.push(e.message));await preview.waitForLoadState('domcontentloaded');
 await expect(preview.getByRole('heading',{name:'Fictional supported ceremony',exact:true})).toBeVisible();
 await expect(preview.locator('time[datetime="2027-02-03T09:30"]')).toBeVisible();
 await expect(preview.getByText('Fictional ceremony venue',{exact:true})).toBeVisible();
 await expect(preview.getByRole('heading',{name:'Fictional supported story',exact:true})).toBeVisible();
 await expect(preview.getByText('Fictional exact supported wording',{exact:true})).toBeVisible();
 assert.deepEqual(previewReads,[200]);await preview.close();
 await page.getByRole('button',{name:classic.draft.title,exact:true}).click();
 await expect(title).toHaveValue(classic.draft.title);await expect(panel).toBeHidden();
 await expect(page.locator('#editor')).not.toHaveAttribute('data-ordinary-capability','naadu-v1');
 await confirm(classicApi,classicBlank.id,classic);
 await page.getByRole('button',{name:v4Draft.title,exact:true}).click();
 await expect(title).toHaveValue(v4Draft.title);await expect(panel).toBeVisible();
 await expect(page.locator('#editor')).not.toHaveAttribute('data-ordinary-capability','naadu-v1');
 corruptProjection=true;
 await page.getByRole('button',{name:saved.draft.title,exact:true}).click();
 await expect(title).toHaveValue(saved.draft.title);await expect(panel).toBeVisible();
 await expect(page.locator('#editor')).not.toHaveAttribute('data-ordinary-capability','naadu-v1');
 assert.deepEqual(await select.locator('option').evaluateAll(rows=>rows.map(x=>x.value)),[...SECTION_TYPES]);
 corruptProjection=false;await page.goto(origin+'/app/?invitation='+blank.id);
 await expect(title).toHaveValue(saved.draft.title);
 await expect(page.locator('#editor')).toHaveAttribute('data-ordinary-capability','naadu-v1');
 await confirm(api,blank.id,saved);
 // Diagnostic only, not a passing unsupported-capability criterion: observe
 // current unknown-property handling without defining or approving a new field.
 const unknown=await write(api,saved.version,{...saved.draft,fictionalUnsupportedControl:'not-a-supported-capability'});
 if(unknown.status===400){
  assert.deepEqual(await unknown.json(),{error:'invalid_invitation_content'});await confirm(api,blank.id,saved);
  t.diagnostic('Current ordinary unknown property rejected; shared versioned manifest still not present.');
 }else{
  const observed=await json(unknown,200);
  assert.equal(observed.version,saved.version+1);assert.deepEqual(observed.draft,saved.draft);
  assert.equal(Object.hasOwn(observed.draft,'fictionalUnsupportedControl'),false);await confirm(api,blank.id,observed);
  t.diagnostic('Current ordinary unknown property silently omitted with ACK/version increment; formal AT-A02 remains held.');
 }
 assert.deepEqual(outside,[]);assert.deepEqual(errors,[]);
 t.diagnostic('Exact ordinary Naadu V1 projection: modern verified owner only, legacy/wrong context/foreign/Classic/V4 unchanged, current browser consumes exact contract, malformed receipt falls back without new controls, accepted native save/private preview and rejected invalid values unchanged. No new controls/authority or hosted claim.');
});
