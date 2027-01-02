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

// Disposable fictional media draft. No checkout, provider, publication,
// real media or external requests. Actual compiled UI and native Worker/D1.
for(const target of ['cover','section']) test('native owner removes '+target+' before accepted retried replacement acknowledgement',{timeout:150_000},async t=>{
 const bindings={APP_ORIGIN:origin,APP_ENV:'development',AUTH_LOCAL_DEV:'true',AUTH_EMAIL_MODE:'capture',
  BETTER_AUTH_SECRET:randomBytes(36).toString('hex'),AUTH_EMAIL_OUTBOX_KEY:randomBytes(36).toString('hex'),MAX_UPLOAD_BYTES:'1048576',MAX_IMAGE_DIMENSION:'2048',MAX_IMAGES_PER_INVITATION:'8'};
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
 const email='media-controls-fictional@example.invalid',password='Fictional-'+randomBytes(20).toString('hex');
 await json(await post('/api/auth/sign-up/email',{name:'Fictional owner',email,password}),200);
 const mail=await readAuthEmail(bindings,await db.prepare("SELECT * FROM auth_email_outbox WHERE purpose='verify'").first());
 assert.equal(mail.email,email);
 const verified=await app.fetch(mail.url,{redirect:'manual'});assert.ok([302,303].includes(verified.status));await verified.body?.cancel();
 const signed=await post('/api/auth/sign-in/email',{email,password});
 const cookie=signed.headers.getSetCookie().find(h=>h.startsWith('__Secure-better-auth.session_token=')).split(';')[0];
 await json(signed,200);
 const blank=await json(await post('/api/invitations',{templateId:'classic-ivory'},cookie),201);
 const api='/api/invitations/'+blank.id;
 const pixels=[
 Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGNg+M8AAAICAQB7CYF4AAAAAElFTkSuQmCC','base64'),
 Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGP4z8DwHwAFAAH/iZk9HQAAAABJRU5ErkJggg==','base64')];
 const images=[];
 for(const body of pixels)images.push(await json(await app.fetch(origin+api+'/uploads',{method:'POST',headers:{origin,cookie,'content-type':'image/png'},body}),201));
 const [a,b]=images.map(x=>x.id);assert.notEqual(a,b);
 const seed=await json(await app.fetch(origin+api,{method:'PUT',headers:{origin,cookie,'content-type':'application/json'},
  body:JSON.stringify({version:blank.version,draft:{...blank.draft,title:'Fictional media ceremony',coverImageAssetId:a,sections:[
 {id:'portrait',type:'image',enabled:false,title:'Hidden fictional portrait',imageAssetId:b,imageAlt:'Original description'},
 {id:'sibling',type:'text-image',enabled:true,title:'Fictional sibling',imageAssetId:b,imageAlt:'Independent description',text:'Independent wording'}
 ]}})}),200);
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
 const outside=[],errors=[],writes=[],acceptedIds=[];
 let posts=0,release,accepted;
 const hold=new Promise(resolve=>{release=resolve;});
 const receipt=new Promise(resolve=>{accepted=resolve;});
 t.after(()=>release());
 await ctx.route('**/*',async route=>{
  const req=route.request(),u=new URL(req.url());
  if(u.origin!==origin||['image','media'].includes(req.resourceType())||u.pathname.startsWith('/audio/')){outside.push(req.method()+' '+u.origin+u.pathname);return route.abort();}
  if(u.pathname.startsWith('/api/')){
   const isUpload=req.method()==='POST'&&u.pathname===api+'/uploads';
   if(req.method()!=='GET'&&!(req.method()==='PUT'&&u.pathname===api)&&!isUpload){outside.push(req.method()+' '+u.pathname);return route.abort();}
   const attempt=isUpload?++posts:0;
   if(isUpload){
    if(attempt===1)return route.abort('internetdisconnected');
    assert.ok(attempt===2||attempt===3,'Only two deliberate native uploads after the dropped first attempt');
   }
   const h=new Headers(await req.allHeaders());h.set('origin',origin);
   const response=await app.fetch(req.url(),{method:req.method(),headers:h,body:req.postDataBuffer()||undefined,redirect:'manual'});
   const body=Buffer.from(await response.arrayBuffer());
   if(req.method()==='PUT')writes.push(response.status);
   if(isUpload){
    assert.equal(response.status,201,body.toString('utf8'));
    const id=JSON.parse(body.toString('utf8')).id;
    assert.ok(typeof id==='string'&&id.length>0);acceptedIds.push(id);
    if(attempt===2){accepted(id);await hold;}
    if(attempt===3)return route.abort('internetdisconnected'); // committed, acknowledgement lost
   }
   return route.fulfill({status:response.status,headers:Object.fromEntries(response.headers),body});
  }
  if(u.pathname.startsWith('/preview/')){outside.push(req.method()+' '+u.pathname);return route.abort();}
  const p=path.resolve(dist,'.'+(u.pathname==='/app/'?'/app/index.html':u.pathname));
  if(!p.startsWith(dist+path.sep))return route.abort();
  return route.fulfill({path:p});
 });
 const page=await ctx.newPage();page.on('pageerror',e=>errors.push(e.message));page.setDefaultTimeout(20000);
 await page.goto(origin+'/app/?invitation='+blank.id);
 const card=page.locator('[data-section="portrait"]');
 const input=target==='cover'?page.locator('#cover-file'):card.locator('[data-field="file"]');
 const remove=target==='cover'?page.getByRole('button',{name:'Remove cover image',exact:true}):card.getByRole('button',{name:'Remove section image — Section 1',exact:true});
 const inputSelector=target==='cover'?'#cover-file':'[data-section="portrait"] [data-field="file"]';
 const noticeSelector=target==='cover'?'#cover-upload-feedback':'[data-section="portrait"] [data-image-upload-feedback]';
 const notice=page.locator(noticeSelector);
 const selected=draft=>target==='cover'?draft.coverImageAssetId:draft.sections[0].imageAssetId;
 const expectedRemoved=structuredClone(seed.draft);
 if(target==='cover')expectedRemoved.coverImageAssetId='';else expectedRemoved.sections[0].imageAssetId='';
 const file={name:'fictional-replacement.png',mimeType:'image/png',buffer:target==='cover'?pixels[1]:pixels[0]};
 await remove.waitFor();
 await input.setInputFiles(file);
 await page.waitForFunction(sel=>document.querySelector(sel)?.textContent.includes('Upload not confirmed'),noticeSelector);
 await page.waitForFunction(sel=>document.querySelector(sel)&&!document.querySelector(sel).disabled,inputSelector);
 assert.equal(posts,1);assert.deepEqual(writes,[]);await confirm(seed);
 let removed;
 try {
  await input.setInputFiles(file);
  const lateId=await receipt;
  assert.notEqual(lateId,selected(seed.draft));
  assert.equal(posts,2);assert.deepEqual(writes,[]);await confirm(seed);
  assert.match(await notice.textContent(),/Uploading image/);
  const removal=page.waitForResponse(r=>new URL(r.url()).pathname===api&&r.request().method()==='PUT');
  await remove.click();const response=await removal;
  assert.equal(response.status(),200);removed=await response.json();
  assert.equal(removed.version,seed.version+1);assert.deepEqual(removed.draft,expectedRemoved);
  await page.waitForFunction(()=>document.querySelector('#save-state')?.textContent==='Saved');
  await confirm(removed);assert.deepEqual(writes,[200]);
  await remove.waitFor({state:'hidden'});
 } finally {release();}
 await page.waitForFunction(sel=>document.querySelector(sel)?.textContent.includes('Replacement not attached'),noticeSelector);
 await page.waitForFunction(sel=>document.querySelector(sel)&&!document.querySelector(sel).disabled,inputSelector);
 await confirm(removed);assert.deepEqual(writes,[200]);assert.equal(posts,2);
 await page.reload();await card.waitFor();await input.waitFor();await remove.waitFor({state:'hidden'});
 await confirm(removed);assert.deepEqual(writes,[200]);assert.equal(posts,2);
 // A later deliberate file selection still attaches through the same ordinary native route.
 const nextSave=page.waitForResponse(r=>new URL(r.url()).pathname===api&&r.request().method()==='PUT');
 await input.setInputFiles(file);
 const nextResponse=await nextSave;assert.equal(nextResponse.status(),200);
 const next=await nextResponse.json();assert.equal(next.version,removed.version+1);
 const expectedNext=structuredClone(expectedRemoved);
 assert.equal(posts,3);assert.equal(acceptedIds.length,2);
 const finalId=acceptedIds[1];
 if(target==='cover')expectedNext.coverImageAssetId=finalId;else expectedNext.sections[0].imageAssetId=finalId;
 assert.deepEqual(next.draft,expectedNext);
 await page.waitForFunction(()=>document.querySelector('#save-state')?.textContent==='Saved');
 await confirm(next);await page.reload();await card.waitFor();await remove.waitFor();
 await confirm(next);assert.deepEqual(writes,[200,200]);assert.equal(posts,3);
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
 t.diagnostic('Native '+target+' upload attempts='+posts+'; accepted local receipts='+acceptedIds.length+'; exact target-only saves='+writes.length);
 await ctx.close();
});
