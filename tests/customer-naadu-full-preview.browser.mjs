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

// Customer wording-card guidance and complete ordinary private preview.
// Genuine disposable native Worker/D1, no payment/publication or egress.
const root=fileURLToPath(new URL('../',import.meta.url));
const dist=resolve(root,'dist'),origin='https://localhost:8788';


for(const version of [1,4]) test('Ordinary Naadu actual full private preview sections and map guard V'+version,{timeout:120000},async t=>{
 const bindings={
  APP_ORIGIN:origin,APP_ENV:'development',AUTH_LOCAL_DEV:'true',AUTH_EMAIL_MODE:'capture',
  BETTER_AUTH_SECRET:randomBytes(36).toString('hex'),AUTH_EMAIL_OUTBOX_KEY:randomBytes(36).toString('hex'),
  ...(version===4?{INVITATION_NAVIGATION_RELEASE:JSON.stringify({version:4,approvalRef:'fixture-reviewed',effectiveAt:1,templates:['naadu']})}:{})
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
 const email='fictional-reorder@example.invalid',password='Fictional-'+randomBytes(20).toString('hex');
 await json(await post('/api/auth/sign-up/email',{name:'Fictional reorder owner',email,password}),200);
 const captured=await db.prepare("SELECT * FROM auth_email_outbox WHERE purpose='verify'").first();
 assert.ok(captured);
 const verification=await readAuthEmail(bindings,captured);assert.equal(verification.email,email);
 assert.equal(new URL(verification.url).origin,origin);
 const verified=await app.fetch(verification.url,{redirect:'manual'});assert.ok([302,303].includes(verified.status));await verified.body?.cancel();
 const signed=await post('/api/auth/sign-in/email',{email,password});
 const cookie=signed.headers.getSetCookie().find(h=>h.startsWith('__Secure-better-auth.session_token=')).split(';')[0];
 await json(signed,200);
 const blank=await json(await post('/api/invitations',{templateId:'naadu'},cookie),201);
 const api='/api/invitations/'+blank.id;
 const currentSeed=await json(await app.fetch(origin+api,{method:'PUT',headers:{origin,cookie,'content-type':'application/json'},
  body:JSON.stringify({version:blank.version,draft:{...blank.draft,title:'Fictional Naadu section preview',sections:[]}})}),200);
 if(version===4)assert.equal(currentSeed.draft._versions.renderer,4);
 const readDraft=async()=>json(await app.fetch(origin+api,{headers:{cookie}}),200);
 assert.ok(process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE,'Use the existing designated Chromium');
 const browser=await chromium.launch({executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE,args:['--no-sandbox','--disable-dev-shm-usage','--mute-audio']});
 t.after(()=>browser.close());
 const context=await browser.newContext({viewport:{width:390,height:844},reducedMotion:'reduce',hasTouch:true});
 t.after(()=>context.close());
 const errors=[],outside=[],writes=[],unexpected=[];
 const page=await context.newPage();page.on('pageerror',error=>errors.push(error.message));
 await context.route('**/*',async route=>{
  const req=route.request(),url=new URL(req.url());
  if(url.origin!==origin){outside.push(url.origin);return route.abort();}
  if(['image','media'].includes(req.resourceType())||/\.(?:mp3|wav|ogg|m4a)$/i.test(url.pathname))return route.abort();
  if(url.pathname.startsWith('/api/')||url.pathname==='/preview/'+blank.id+'/'){
   if(!['GET','HEAD'].includes(req.method()) && !(req.method()==='PUT'&&url.pathname===api)){
    unexpected.push(req.method()+' '+url.pathname);return route.abort();
   }
   if(req.method()==='PUT')writes.push(req.postDataJSON());
   const headers={cookie,origin},type=req.headers()['content-type'];if(type)headers['content-type']=type;
   const response=await app.fetch(req.url(),{method:req.method(),headers,redirect:'manual',body:req.postDataBuffer()||undefined});
   return route.fulfill({status:response.status,headers:Object.fromEntries(response.headers),body:Buffer.from(await response.arrayBuffer())});
  }
  let file=resolve(dist,'.'+decodeURIComponent(url.pathname));
  if(!file.startsWith(dist+sep))return route.abort();
  try{if((await stat(file)).isDirectory())file=resolve(file,'index.html');return route.fulfill({path:file});}
  catch{return route.fulfill({status:404,body:'Not present in existing static fixture'});}
 });

 await page.goto(origin+'/app/?invitation='+blank.id);
 await expect(page.getByRole('heading',{name:'Edit invitation'})).toBeVisible();
 const rows=page.locator('#section-list > [data-section]');
 const add=async(type,title,copy)=>{
  await page.locator('#add-section [name=type]').selectOption(type);
  await page.locator('#add-section button[type=submit]').click();
  const row=rows.last();
  const id=await row.getAttribute('data-section');
  await row.locator('[data-field=title]').fill(title);
  await row.locator('[data-field=text]').fill(copy);
  return id;
 };
 const first=await add('text','Fictional Text Heading','Fictional visible text marker A');
 const schedule=await add('schedule','Fictional Schedule Heading','Arrival at 10 AM\nLunch at 12 PM');
 const story=await add('story','Fictional Story Heading','Fictional visible story marker C');
 const hidden=await add('text','Fictional Hidden Heading','Fictional hidden marker D');
 const removed=await add('note','Fictional Deleted Heading','Fictional deleted marker E');
 const row=id=>page.locator('#section-list > [data-section="'+id+'"]');
 await row(hidden).locator('[data-field=enabled]').uncheck();
 page.once('dialog', d=>d.accept());
 await row(removed).locator('[data-action=section-remove]').click();
 await row(story).locator('[data-action=section-up]').click();
 await row(story).locator('[data-action=section-up]').click();
 const expected=[story,first,schedule,hidden];
 const ids=()=>rows.evaluateAll(nodes=>nodes.map(x=>x.dataset.section));
 assert.deepEqual(await ids(),expected);
 const save=page.getByRole('button',{name:'Save changes',exact:true});
 await save.click();
 await expect(page.locator('#save-state')).toHaveText('Saved');
 let record=await readDraft(),stored=await db.prepare('SELECT draft_version AS version,draft FROM invitations WHERE id=?').bind(blank.id).first();
 assert.equal(record.version,stored.version);assert.deepEqual(record.draft,JSON.parse(stored.draft));
 assert.deepEqual(record.draft.sections.map(x=>x.id),expected);
 assert.deepEqual(record.draft.sections.map(x=>x.type),['story','text','schedule','text']);
 assert.deepEqual(record.draft.sections.map(x=>x.enabled),[true,true,true,false]);
 assert.equal(record.draft.sections[2].text,'Arrival at 10 AM\nLunch at 12 PM');
 await page.reload();
 await expect(rows).toHaveCount(4);
 assert.deepEqual(await ids(),expected);
 // The wording aid is explicitly not the actual invitation and never projects added sections.
 const proof=page.locator('.customer-proof');
 await expect(proof).toBeVisible();
 if(await proof.locator('button').getAttribute('aria-expanded')==='false') await proof.locator('button').click();
 await expect(proof).toContainText('Not the full invitation');
 await expect(proof.locator('#customer-proof-guidance')).toBeVisible();
 await expect(proof.locator('#customer-proof-guidance')).toHaveText('This card shows the main wording only. Save your changes, then choose Open private preview to see the full invitation, including your visible sections.');
 await expect(proof.locator('a')).toHaveCount(0);
 await expect(proof.locator('button')).toHaveCount(1);
 await expect(page.getByRole('link',{name:'Open private preview',exact:true})).toHaveCount(1);
 for(const width of [320,1280,390]){
  await page.setViewportSize({width,height:844});
  await expect(proof.locator('#customer-proof-guidance')).toBeVisible();
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true);
 }
 await expect(proof).not.toContainText('Fictional visible story marker C');
 // Invalid URL protocol has valid URL syntax but is not a permitted HTTPS map link.
 const before=record.version, beforeWrites=writes.length;
 await page.locator('#draft-form [name=mapUrl]').fill('http://example.invalid/map');
 await save.click();
 await expect(page.locator('#map-link-error')).toContainText('Enter a valid HTTPS map link');
 await expect(page.locator('#save-state')).toHaveText('Not saved');
 assert.equal((await readDraft()).version,before);assert.equal(writes.length,beforeWrites);
 let popups=0;page.on('popup',()=>popups++);
 await page.getByRole('link',{name:'Open private preview',exact:true}).click();
 await expect(page.locator('#private-preview-feedback')).toContainText('Correct the highlighted field');
 assert.equal(popups,0);assert.equal((await readDraft()).version,before);
 await page.locator('#draft-form [name=mapUrl]').fill('');
 await save.click();
 await expect(page.locator('#save-state')).toHaveText('Saved');
 const popupWait=page.waitForEvent('popup');
 await page.getByRole('link',{name:'Open private preview',exact:true}).click();
 const popup=await popupWait;
 await popup.waitForLoadState('domcontentloaded');
 await expect(popup.locator('h1')).toHaveText('Fictional Naadu section preview');
 await expect(popup.locator('html')).toHaveAttribute('data-template','naadu');
 await expect(popup.locator('main section.section-story')).toContainText('Fictional visible story marker C');
 await expect(popup.locator('main section.section-text')).toContainText('Fictional visible text marker A');
 await expect(popup.locator('main section.section-schedule ol li')).toHaveText(['Arrival at 10 AM','Lunch at 12 PM']);
 const headings=await popup.locator('main section.section h2').allTextContents();
 assert.deepEqual(headings,['Fictional Story Heading','Fictional Text Heading','Fictional Schedule Heading']);
 await expect(popup.locator('main')).not.toContainText('Fictional hidden marker D');
 await expect(popup.locator('main')).not.toContainText('Fictional deleted marker E');
 if(version===4){const nav=await popup.locator('nav.guest-nav a[href^="#guest-section-"]').evaluateAll(a=>a.map(x=>x.getAttribute('href')));assert.deepEqual(nav,[story,first,schedule].map(x=>'#guest-section-'+x));}
 assert.equal(await popup.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true);
 assert.equal((await db.prepare('SELECT count(*) AS n FROM payment_orders').first()).n,0);
 assert.deepEqual(unexpected,[]);assert.deepEqual(errors,[]);assert.deepEqual(outside,[]);
 t.diagnostic('Actual Naadu V'+version+' browser authored story, text, schedule, reorder, hidden/delete; blocked invalid map no PUT/popup; corrected save and actual native full preview; no external calls.');
});
