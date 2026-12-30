import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import {readFile,readdir} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {test} from 'node:test';
import {build} from 'esbuild';
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
import {readAuthEmail} from '../workers/application/auth-email.mjs';
import {chromium} from 'playwright';
import path from 'node:path';

const origin='https://localhost:8788';
const root=fileURLToPath(new URL('..',import.meta.url));
const dist=path.resolve(process.env.CUSTOMER_NATIVE_DIST||path.join(root,'dist'));

// Disposable fictional text-only draft. No checkout, provider, publication,
// actual media or external requests. Actual compiled UI and native Worker/D1.
test('native customer pointer Add and same-tab deletion recovery preserve exact confirmed section identities',{timeout:150_000},async t=>{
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
 t.after(async()=>{await runtime.dispose();assert.deepEqual(outbound,[]);});
 const app=await runtime.getWorker('app-fixture'),db=await runtime.getD1Database('DB','app-fixture');
 for(const name of ['0001_auth.sql','0002_invitations.sql','0003_payments.sql','0004_publication.sql','0005_hosting.sql','0006_commerce.sql']){
  const sql=await readFile(new URL('../workers/application/migrations/'+name,import.meta.url),'utf8');
  await db.batch(sql.replace(/^\s*--.*$/gm,'').split(';').map(x=>x.trim()).filter(Boolean).map(x=>db.prepare(x)));
 }
 const post=(url,data,cookie)=>app.fetch(origin+url,{method:'POST',redirect:'manual',headers:{origin,'content-type':'application/json',...(cookie?{cookie}:{})},body:JSON.stringify(data)});
 const json=async(resp,status)=>{assert.equal(resp.status,status,await resp.clone().text());return resp.json()};
 const email='section-pointer-fictional@example.invalid',password='Fictional-'+randomBytes(20).toString('hex');
 await json(await post('/api/auth/sign-up/email',{name:'Fictional owner',email,password}),200);
 const mail=await readAuthEmail(bindings,await db.prepare("SELECT * FROM auth_email_outbox WHERE purpose='verify'").first());
 assert.equal(mail.email,email);
 const verified=await app.fetch(mail.url,{redirect:'manual'});assert.ok([302,303].includes(verified.status));await verified.body?.cancel();
 const signed=await post('/api/auth/sign-in/email',{email,password});
 const cookie=signed.headers.getSetCookie().find(h=>h.startsWith('__Secure-better-auth.session_token=')).split(';')[0];
 await json(signed,200);
 const blank=await json(await post('/api/invitations',{templateId:'classic-ivory'},cookie),201);
 const api='/api/invitations/'+blank.id;
 const seed=await json(await app.fetch(origin+api,{method:'PUT',headers:{origin,cookie,'content-type':'application/json'},
  body:JSON.stringify({version:blank.version,draft:{...blank.draft,title:'Fictional text ceremony',sections:[{id:'original-note',type:'text',enabled:true,title:'Original greeting',text:'Original fictional text'}]}})}),200);
 const confirm=async(expected)=>{
  const stored=await json(await app.fetch(origin+api,{headers:{cookie}}),200);
  const row=await db.prepare('SELECT draft,draft_version FROM invitations WHERE id=?').bind(blank.id).first();
  assert.equal(stored.version,expected.version);assert.equal(row.draft_version,expected.version);
  assert.deepEqual(stored.draft,expected.draft);assert.deepEqual(JSON.parse(row.draft),expected.draft);
  return stored.draft;
 };
 await confirm(seed);
 const browser=await chromium.launch({headless:true,...(process.env.LOCAL_CHROMIUM?{executablePath:process.env.LOCAL_CHROMIUM}:{})});
 t.after(()=>browser.close());
 const ctx=await browser.newContext({viewport:{width:390,height:844},reducedMotion:'reduce'});
 const at=cookie.indexOf('=');await ctx.addCookies([{name:cookie.slice(0,at),value:cookie.slice(at+1),url:origin,httpOnly:true,secure:true,sameSite:'Lax'}]);
 const outside=[],errors=[],writes=[];
 await ctx.route('**/*',async route=>{
  const req=route.request(),u=new URL(req.url());
  if(u.origin!==origin||['image','media'].includes(req.resourceType())||u.pathname.startsWith('/audio/')){outside.push(req.method()+' '+u.origin+u.pathname);return route.abort();}
  if(u.pathname.startsWith('/api/')){
   if(req.method()!=='GET'&&!(req.method()==='PUT'&&u.pathname===api)){outside.push(req.method()+' '+u.pathname);return route.abort();}
   const h=new Headers(await req.allHeaders());h.set('origin',origin);
   const response=await app.fetch(req.url(),{method:req.method(),headers:h,body:req.postDataBuffer()||undefined,redirect:'manual'});
   if(req.method()==='PUT')writes.push(response.status);
   return route.fulfill({status:response.status,headers:Object.fromEntries(response.headers),body:Buffer.from(await response.arrayBuffer())});
  }
  if(u.pathname.startsWith('/preview/')){outside.push(req.method()+' '+u.pathname);return route.abort();}
  const p=path.resolve(dist,'.'+(u.pathname==='/app/'?'/app/index.html':u.pathname));
  if(!p.startsWith(dist+path.sep))return route.abort();
  return route.fulfill({path:p});
 });
 const page=await ctx.newPage();page.on('pageerror',e=>errors.push(e.message));page.setDefaultTimeout(20000);
 await page.goto(origin+'/app/?invitation='+blank.id);
 const sections=page.locator('#section-list > [data-section]'),card=id=>sections.locator('xpath=self::*[@data-section="'+id+'"]');
 const first=card('original-note'),add=page.getByRole('button',{name:'Add section',exact:true});
 await first.locator('[data-field="text"]').waitFor();
 let lastVersion=seed.version,latest=seed.draft;
 const ack=async action=>{
  const pending=page.waitForResponse(r=>new URL(r.url()).pathname===api&&r.request().method()==='PUT');
  await action();const response=await pending;
  assert.equal(response.status(),200);const accepted=await response.json();
  assert.equal(accepted.version,lastVersion+1);await page.waitForFunction(()=>document.querySelector('#save-state')?.textContent==='Saved');
  latest=await confirm(accepted);lastVersion=accepted.version;return latest;
 };
 await page.locator('#add-section [name="type"]').selectOption('text');
 await first.locator('[data-field="text"]').focus();await first.locator('[data-section-save-state]').waitFor({state:'visible'});
 await add.scrollIntoViewIfNeeded();
 await add.evaluate(button=>{const r=button.getBoundingClientRect();scrollBy({top:r.y+r.height/2-(innerHeight-24),behavior:'instant'});});
 const bounds=await add.boundingBox(),x=bounds.x+bounds.width/2,y=bounds.y+bounds.height/2;
 await page.evaluate(()=>{const add=document.querySelector('#add-section button');window.pointerEvidence=[];
  for(const type of ['pointerdown','pointerup','click'])document.addEventListener(type,e=>window.pointerEvidence.push({type,wasAdd:e.target===add,top:add.getBoundingClientRect().top,y:e.clientY}),{capture:true,once:true});});
 await ack(async()=>{
  await page.mouse.move(x,y);await page.mouse.down();const during=await add.boundingBox();
  await page.waitForTimeout(150);await page.mouse.up();
  const events=await page.evaluate(()=>window.pointerEvidence);
  t.diagnostic(JSON.stringify({bounds,during,events}));
  assert.ok(Math.abs(bounds.y-during.y)<1,'focus exit shifted the Add button');
  assert.deepEqual(events.map(({type,wasAdd})=>({type,wasAdd})),['pointerdown','pointerup','click'].map(type=>({type,wasAdd:true})));
 });
 assert.equal(latest.sections.length,2);
 const added=latest.sections[1].id;assert.notEqual(added,'original-note');
 assert.deepEqual(latest.sections[0],seed.draft.sections[0]);assert.equal(latest.sections[1].type,'text');
 assert.equal(await card(added).locator('[data-field="title"]').evaluate(e=>e===document.activeElement),true);
 await ack(()=>card(added).locator('[data-field="title"]').fill('Added fictional note'));
 await ack(()=>card(added).locator('[data-field="text"]').fill('Independent added text'));
 const addedRecord=structuredClone(latest.sections[1]);
 await ack(()=>card(added).getByRole('button',{name:/^Duplicate section/}).press('Enter'));
 assert.equal(latest.sections.length,3);const copy=latest.sections[2].id;
 assert.equal(new Set(latest.sections.map(s=>s.id)).size,3);assert.equal(latest.sections[2].enabled,false);
 await ack(()=>card(copy).locator('[data-field="title"]').fill('Distinct copied note'));
 await ack(()=>card(copy).locator('[data-field="text"]').fill('Distinct copied text'));
 assert.deepEqual(latest.sections[1],addedRecord);
 await ack(()=>card(copy).getByLabel('Show this section').check());
 await ack(()=>card(copy).getByLabel('Show this section').uncheck());
 const hiddenCopy=structuredClone(latest.sections[2]);assert.equal(hiddenCopy.enabled,false);assert.equal(hiddenCopy.text,'Distinct copied text');
 // Reload while hidden: stored values still present; undo is only same-tab after deletion.
 await page.reload();await card(copy).locator('[data-field="title"]').waitFor();
 assert.equal(await card(copy).getByLabel('Show this section').isChecked(),false);
 assert.equal(await card(copy).locator('[data-field="text"]').inputValue(),hiddenCopy.text);
 page.once('dialog',async dialog=>{assert.match(dialog.message(),/To keep it without showing it/);await dialog.accept();});
 await ack(()=>card(copy).locator('[data-action="section-remove"]').press('Enter'));
 assert.deepEqual(latest.sections.map(s=>s.id),['original-note',added]);assert.equal(await card(copy).count(),0);
 const undo=page.getByRole('button',{name:'Undo section deletion'});
 assert.equal(await undo.evaluate(e=>e===document.activeElement),true);
 await ack(()=>first.locator('[data-field="text"]').fill('New unrelated fictional edit after deletion'));
 await ack(()=>undo.press('Enter'));
 assert.deepEqual(latest.sections.map(s=>s.id),['original-note',added,copy]);
 assert.deepEqual(latest.sections[2],hiddenCopy);assert.deepEqual(latest.sections[1],addedRecord);
 assert.equal(latest.sections[0].text,'New unrelated fictional edit after deletion');
 assert.equal(await card(copy).locator('[data-field="title"]').evaluate(e=>e===document.activeElement),true);
 const final=structuredClone(latest);await page.reload();
 await card(copy).locator('[data-field="text"]').waitFor();
 assert.equal(await card(copy).locator('[data-field="text"]').inputValue(),hiddenCopy.text);
 assert.equal(await card(copy).getByLabel('Show this section').isChecked(),false);
 assert.equal(await first.locator('[data-field="text"]').inputValue(),'New unrelated fictional edit after deletion');
 await confirm({version:lastVersion,draft:final});
 assert.deepEqual(writes,Array(lastVersion-seed.version).fill(200));
 assert.deepEqual(errors,[]);assert.deepEqual(outbound,[]);
 // The current ordinary catalogue also requests its existing decorative
 // metadata. Allow only exact inventoried local paths, all blocked before
 // retrieval above (no actual user media, outside origin or API write).
 const decoration=new Set(['/brand/brand-symbol.webp']);
 const catalogue=path.resolve(root,'src/templates');
 for(const entry of await readdir(catalogue,{withFileTypes:true})){
  if(!entry.isDirectory()||entry.name==='shared'||entry.name==='previews'||entry.name==='review')continue;
  const demo=JSON.parse(await readFile(path.resolve(catalogue,entry.name,'demo.json'),'utf8'));
  assert.equal(demo.id,entry.name);assert.match(demo.art.src,/^\/art\/[a-z0-9-]+\.webp$/);decoration.add(demo.art.src);
 }
 const observed=new Set(["/art/baby-shower.webp","/art/bengaluru-in-bloom.webp","/art/birthday.webp","/art/blush-minimal.webp","/art/chandni-mahal-3d.webp","/art/cinematic-night.webp","/art/classic-ivory.webp","/art/deepa-muhurtham.webp","/art/deepotsav.webp","/art/emerald-arch.webp","/art/housewarming.webp","/art/ivory-editorial.webp","/art/kalyanam.webp","/art/kankotri-couple.webp","/art/lotus-lights.webp","/art/mallige-morning.webp","/art/marigold-courtyard.webp","/art/midnight-groove.webp","/art/naadu.webp","/art/panna.webp","/art/peacock-hall-3d.webp","/art/petal-post.webp","/art/rajdwar.webp","/art/royal-nikah-emerald.webp","/art/sealed-in-gold.webp","/art/silk-and-kolam.webp","/art/temple-doors.webp","/art/thiruvathira-couple.webp","/art/wedding.webp","/brand/brand-symbol.webp"]);
 assert.ok([...observed].every(p=>decoration.has(p)),'All known blocked paths match actual current catalogue metadata');
 assert.ok(outside.every(x=>[...observed].some(p=>x==='GET '+origin+p)),JSON.stringify(outside));
 t.diagnostic(`Native section writes=${writes.length}; confirmed versions ${seed.version} to ${lastVersion}; exact restoration and independent edit survived reload.`);
 await ctx.close();
});
