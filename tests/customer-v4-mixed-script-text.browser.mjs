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

// AT-F01 bounded targeted local proof. Existing customer editor, private
// V4 preview, genuine disposable native Worker/D1, no payment/publication.
const root=fileURLToPath(new URL('../',import.meta.url));
const dist=resolve(root,'dist'),origin='https://localhost:8788';
const seed=[{id:'mixed-note',type:'text',title:'Fictional note',text:'Fictional message',enabled:true}];

test('AT-F01 V4 mixed-script text remains exact through native save reload and inert private preview',{timeout:120000},async t=>{
 const bindings={
  APP_ORIGIN:origin,APP_ENV:'development',AUTH_LOCAL_DEV:'true',AUTH_EMAIL_MODE:'capture',
  BETTER_AUTH_SECRET:randomBytes(36).toString('hex'),AUTH_EMAIL_OUTBOX_KEY:randomBytes(36).toString('hex'),
  INVITATION_NAVIGATION_RELEASE:JSON.stringify({version:4,approvalRef:'fixture-reviewed',effectiveAt:1,templates:['classic-ivory']})
 };
 const {outputFiles}=await build({entryPoints:[resolve(root,'workers/application/index.mjs')],bundle:true,write:false,
  platform:'browser',format:'esm',conditions:['workerd','worker','module'],external:['node:*','cloudflare:*']});
 const outbound=[];
 const runtime=new Miniflare(convertV4MiniflareOptions({workers:[
  {name:'app-fixture',compatibilityDate:'2026-12-10',compatibilityFlags:['nodejs_compat'],
   modules:[{type:'ESModule',path:'application.mjs',contents:outputFiles[0].text}],bindings,d1Databases:['DB'],
   r2Buckets:{DRAFTS:'owned',PUBLISHED_HTML:'live',PUBLIC_ASSETS:'assets'},outboundService:'no-egress'},
  {name:'no-egress',compatibilityDate:'2026-12-10',modules:true,
   script:'export default { fetch(request, env) { return env.RECORD.fetch(request); } }',
   serviceBindings:{RECORD(request){outbound.push(new URL(request.url).hostname);return new Response(null,{status:502});}}}
 ]}));
 t.after(async()=>{await runtime.dispose();assert.deepEqual(outbound,[]);});
 const app=await runtime.getWorker('app-fixture'),db=await runtime.getD1Database('DB','app-fixture');
 for(const name of ['0001_auth.sql','0002_invitations.sql','0003_payments.sql','0004_publication.sql']){
  const sql=await readFile(resolve(root,'workers/application/migrations',name),'utf8');
  await db.batch(sql.replace(/^\s*--.*$/gm,'').split(';').map(x=>x.trim()).filter(Boolean).map(x=>db.prepare(x)));
 }
 const json=async(response,status)=>{assert.equal(response.status,status,await response.clone().text());return response.json();};
 const post=(path,data,cookie)=>app.fetch(origin+path,{method:'POST',redirect:'manual',headers:{origin,'content-type':'application/json',...(cookie?{cookie}:{})},body:JSON.stringify(data)});
 const email='fictional-mixed-script@example.invalid',password='Fictional-'+randomBytes(20).toString('hex');
 await json(await post('/api/auth/sign-up/email',{name:'Fictional mixed script owner',email,password}),200);
 const captured=await db.prepare("SELECT * FROM auth_email_outbox WHERE purpose='verify'").first();
 assert.ok(captured);
 const verification=await readAuthEmail(bindings,captured);assert.equal(verification.email,email);
 assert.equal(new URL(verification.url).origin,origin);
 const verified=await app.fetch(verification.url,{redirect:'manual'});assert.ok([302,303].includes(verified.status));await verified.body?.cancel();
 const signed=await post('/api/auth/sign-in/email',{email,password});
 const cookie=signed.headers.getSetCookie().find(h=>h.startsWith('__Secure-better-auth.session_token=')).split(';')[0];
 await json(signed,200);
 const owner=(await json(await app.fetch(origin+'/api/auth/get-session',{headers:{cookie}}),200)).user;
 assert.equal(owner.emailVerified,true);assert.equal(typeof owner.id,'string');assert.ok(owner.id);
 const blank=await json(await post('/api/invitations',{templateId:'classic-ivory'},cookie),201);
 const api='/api/invitations/'+blank.id;
 const currentSeed=await json(await app.fetch(origin+api,{method:'PUT',headers:{origin,cookie,'content-type':'application/json'},
  body:JSON.stringify({version:blank.version,draft:{...blank.draft,title:'Fictional mixed script fixture',sections:seed}})}),200);
 assert.equal(currentSeed.draft._versions.renderer,4);
 const readDraft=async()=>json(await app.fetch(origin+api,{headers:{cookie}}),200);
 assert.ok(process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE,'Use the existing designated Chromium');
 const browser=await chromium.launch({executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE,args:['--no-sandbox','--disable-dev-shm-usage','--mute-audio']});
 t.after(()=>browser.close());
 const context=await browser.newContext({viewport:{width:390,height:844},reducedMotion:'reduce',hasTouch:false});
 t.after(()=>context.close());
 const errors=[],outside=[],writes=[],unexpected=[];
 const page=await context.newPage();page.on('pageerror',error=>errors.push(error.message));
 await context.route('**/*',async route=>{
  const req=route.request(),url=new URL(req.url());
  if(url.origin!==origin){outside.push(url.origin);return route.abort();}
  if(['image','media'].includes(req.resourceType())||/\.(?:mp3|wav|ogg|m4a)$/i.test(url.pathname))return route.abort();
  if(url.pathname.startsWith('/api/')){
   if(!['GET','HEAD'].includes(req.method()) && !(req.method()==='PUT'&&url.pathname===api)){
    unexpected.push(req.method()+' '+url.pathname);return route.abort();
   }
   if(req.method()==='PUT')writes.push(req.postDataJSON());
   const headers={cookie,origin},type=req.headers()['content-type'];if(type)headers['content-type']=type;
   const invitationContext=req.headers()['x-invitation-context'];
   if(invitationContext!==undefined)headers['x-invitation-context']=invitationContext;
   const response=await app.fetch(req.url(),{method:req.method(),headers,redirect:'manual',body:req.postDataBuffer()||undefined});
   return route.fulfill({status:response.status,headers:Object.fromEntries(response.headers),body:Buffer.from(await response.arrayBuffer())});
  }
  let file=resolve(dist,'.'+decodeURIComponent(url.pathname));
  if(!file.startsWith(dist+sep))return route.abort();
  try{if((await stat(file)).isDirectory())file=resolve(file,'index.html');return route.fulfill({path:file});}
  catch{return route.fulfill({status:404,body:'Not present in existing static fixture'});}
 });
 // Document navigation is not completion of the actual customer editor's
 // asynchronous list and selected-detail reads. Observe both genuine native
 // responses and the visible editor, never fabricate a saved/list receipt.
 const ready=async(navigate,expected)=>{
  const match=path=>r=>new URL(r.url()).pathname===path&&r.request().method()==='GET';
  const [listResponse,detailResponse]=await Promise.all([
   page.waitForResponse(match('/api/invitations')),page.waitForResponse(match(api)),navigate()
  ]);
  assert.equal(await listResponse.request().headerValue('x-invitation-context'),encodeURIComponent(owner.id));
  assert.equal(listResponse.status(),200);const list=await listResponse.json();
  assert.equal(list.ownerId,owner.id);const item=list.invitations.find(x=>x.id===blank.id);
  assert.ok(item);assert.equal(item.version,expected.version);assert.deepEqual(item.draft,expected.draft);
  assert.equal(detailResponse.status(),200);const detail=await detailResponse.json();
  assert.equal(detail.id,blank.id);assert.equal(detail.version,expected.version);assert.deepEqual(detail.draft,expected.draft);
  await expect(page.getByRole('heading',{name:'Edit invitation'})).toBeVisible();
  t.diagnostic('Actual native list receipt and exact selected detail/editor ready at draft version '+expected.version);
 };
 await ready(()=>page.goto(origin+'/app/?invitation='+blank.id),currentSeed);
 // Deliberately preserve decomposed Latin e+acute and Kannada combining
 // sequences. Synthetic labels only; no translation/locale claim.
 const mixed='ಕನ್ನಡ ಸಂಭ್ರಮ Cafe\u0301';
 const values={
  title:('ಸ್ವಾಗತ '+mixed+' ').repeat(5).trim(),
  celebrants:('ಮೀರಾ ಮತ್ತು ಕಿರಣ್ Zoe\u0308 '+mixed+' ').repeat(4).trim(),
  description:('ಕನ್ನಡ English Cafe\u0301 ನಿಮ್ಮ ಸ್ವಾಗತ ').repeat(22).trim(),
  sectionTitle:('ಕಾರ್ಯಕ್ರಮ '+mixed+' ').repeat(5).trim(),
  sectionText:('ಮನೆಗೆ ಸ್ವಾಗತ '+mixed+' Cafe\u0301 ').repeat(25).trim()
 };
 assert.ok(values.title.length<=160&&values.celebrants.length<=180&&values.description.length<=1400&&values.sectionTitle.length<=160&&values.sectionText.length<=1500);
 assert.ok(values.title.includes('e\u0301'));assert.notEqual(values.title,values.title.normalize('NFC'));
 const editor=page.locator('#editor'),section=page.locator('#section-list > [data-section="mixed-note"]');
 const fields={
  title:editor.locator('[name="title"]'),
  celebrants:editor.locator('[name="celebrants"]'),
  description:editor.locator('[name="description"]'),
  sectionTitle:section.locator('[data-field="title"]'),
  sectionText:section.locator('[data-field="text"]')
 };
 for(const [name,field] of Object.entries(fields)){await field.fill(values[name]);await expect(field).toHaveValue(values[name]);}
 await editor.getByRole('button',{name:'Save changes',exact:true}).click();
 await expect(page.locator('#save-state')).toHaveText('Saved');
 const verify=record=>{
  for(const name of ['title','celebrants','description'])assert.equal(record.draft[name],values[name],name+' exact code units');
  assert.equal(record.draft.sections.length,1);
  const entry=record.draft.sections[0];assert.equal(entry.id,'mixed-note');
  assert.equal(entry.title,values.sectionTitle);assert.equal(entry.text,values.sectionText);assert.equal(entry.enabled,true);
  assert.equal(record.draft._versions.renderer,4);
 };
 const saved=await readDraft();verify(saved);assert.ok(saved.version>currentSeed.version);
 const stored=await db.prepare('SELECT draft_version AS version,draft FROM invitations WHERE id=?').bind(blank.id).first();
 assert.equal(stored.version,saved.version);assert.deepEqual(JSON.parse(stored.draft),saved.draft);
 await ready(()=>page.reload(),saved);
 for(const [name,field] of Object.entries(fields))await expect(field).toHaveValue(values[name]);
 assert.deepEqual(await readDraft(),saved);assert.ok(writes.length>0);
 // Actual private HTML is rendered inertly at four widths in an isolated
 // scriptless context. No actual media, routes, self-hosted site or font fetch.
 const response=await app.fetch(origin+'/preview/'+blank.id+'/',{headers:{cookie}});
 assert.equal(response.status,200);const markup=await response.text();
 assert.doesNotMatch(markup,/<(?:img|audio|video|script)\b/i);
 const preview=await browser.newContext({viewport:{width:320,height:844},javaScriptEnabled:false,reducedMotion:'reduce'});
 t.after(()=>preview.close());
 const previewRequests=[];
 await preview.route('**/*',route=>{previewRequests.push(route.request().url());return route.abort();});
 const guest=await preview.newPage();
 await guest.setContent(markup);
 const geometry=[];
 for(const width of [320,390,768,1440]){
  await guest.setViewportSize({width,height:844});
  await guest.evaluate(()=>document.fonts.ready);
  const observed=await guest.evaluate(()=>{
   const nodes={
    title:document.querySelector('.hero-copy h1'),
    celebrants:document.querySelector('.hero-copy .celebrants'),
    description:document.querySelector('.hero-copy p:last-of-type'),
    sectionTitle:document.querySelector('#section-mixed-note'),
    sectionText:document.querySelector('#guest-section-mixed-note p'),
    nav:document.querySelector('a[href="#guest-section-mixed-note"]')
   };
   return {lang:document.documentElement.lang,viewport:innerWidth,scroll:document.documentElement.scrollWidth,
    ids:[...document.querySelectorAll('[id]')].map(x=>x.id),links:[...document.querySelectorAll('.guest-nav a')].map(a=>a.getAttribute('href')),
    fields:Object.fromEntries(Object.entries(nodes).map(([key,node])=>{
     const r=node?.getBoundingClientRect();return [key,{text:node?.textContent,left:r?.left,right:r?.right,width:r?.width,height:r?.height,font:node?getComputedStyle(node).fontFamily:null}];
    }))};
  });
  // Report observed current language metadata, NOT successful localization.
  assert.equal(observed.lang,'en');
  for(const [key,value] of Object.entries(values))assert.equal(observed.fields[key].text,value,'exact preview text '+key);
  assert.equal(observed.fields.nav.text,values.sectionTitle);
  for(const href of observed.links)assert.equal(observed.ids.filter(id=>id===href.slice(1)).length,1);
  for(const item of Object.values(observed.fields))assert.ok(item.width>0&&item.height>0&&item.left>=-1&&item.right<=width+1,'field horizontal bounds');
  assert.ok(observed.scroll<=width+1,'document horizontal reflow');
  geometry.push({width,lang:observed.lang,scroll:observed.scroll,fonts:Object.fromEntries(Object.entries(observed.fields).map(([name,node])=>[name,node.font]))});
 }
 assert.deepEqual(previewRequests,[]);
 assert.equal((await db.prepare('SELECT count(*) AS n FROM payment_orders').first()).n,0);
 assert.deepEqual(unexpected,[]);assert.deepEqual(errors,[]);assert.deepEqual(outside,[]);
 t.diagnostic('Actual current mixed-script code units retained; inert private preview geometry and CSS font-family (not glyph/locale proof): '+JSON.stringify(geometry));
});
