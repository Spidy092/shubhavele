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
test('native owner can identify repeated media controls and remove only the intended photo',{timeout:150_000},async t=>{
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
  body:JSON.stringify({version:blank.version,draft:{...blank.draft,title:'Fictional media ceremony',sections:[
 {id:'gallery-one',type:'gallery',enabled:true,title:'First fictional gallery',images:[{assetId:a,alt:'First gallery photo'},{assetId:b,alt:'First gallery retained'}]},
 {id:'gallery-two',type:'gallery',enabled:true,title:'Second fictional gallery',images:[{assetId:a,alt:'Second gallery first'},{assetId:b,alt:'Second gallery retained'}]},
 {id:'image-three',type:'image',enabled:true,title:'Third fictional image',imageAssetId:a,imageAlt:'Third description'},
 {id:'image-four',type:'text-image',enabled:true,title:'Fourth fictional image',imageAssetId:b,imageAlt:'Fourth description',text:'Fourth independent wording'}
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
 await card('gallery-one').locator('[data-field="gallery-alt"]').first().waitFor();
 let lastVersion=seed.version,latest=seed.draft;
 const ack=async action=>{
  const pending=page.waitForResponse(r=>new URL(r.url()).pathname===api&&r.request().method()==='PUT');
  await action();const response=await pending;
  assert.equal(response.status(),200);const accepted=await response.json();
  assert.equal(accepted.version,lastVersion+1);await page.waitForFunction(()=>document.querySelector('#save-state')?.textContent==='Saved');
  latest=await confirm(accepted);lastVersion=accepted.version;return latest;
 };

 const scopedNames=async()=> {
   const expected=[];
   for(const i of [1,2]){
     for(const j of [1,2])expected.push([page.getByRole('textbox',{name:'Photo '+j+' description — Section '+i,exact:true}),1],[page.getByRole('button',{name:'Remove photo '+j+' — Section '+i,exact:true}),1]);
     expected.push([page.getByLabel('Add photo — Section '+i,{exact:true}),1]);
   }
   for(const i of [3,4])expected.push([page.getByRole('textbox',{name:'Image description — Section '+i,exact:true}),1],[page.getByRole('button',{name:'Remove section image — Section '+i,exact:true}),1],[page.getByLabel('Replace image — Section '+i,{exact:true}),1]);
   const actual=await Promise.all(expected.map(async([loc,count])=>({selector:loc.toString(),actual:await loc.count(),expected:count})));
   t.diagnostic(JSON.stringify(actual));
   assert.deepEqual(actual.map(x=>x.actual),actual.map(x=>x.expected),'Repeated media controls require unique section context');
   for(const [role,name] of [['textbox','Photo 1 description'],['button','Remove photo 1'],['textbox','Image description'],['button','Remove section image']])assert.equal(await sections.getByRole(role,{name,exact:true}).count(),0);
 };
 await scopedNames();
 const first=structuredClone(seed.draft.sections[0]),third=structuredClone(seed.draft.sections[2]),fourth=structuredClone(seed.draft.sections[3]);
 const namedAlt=page.getByRole('textbox',{name:'Photo 1 description — Section 2',exact:true});
 await ack(()=>namedAlt.fill('Updated fictional second-gallery description'));
 assert.equal(latest.sections[1].images[0].alt,'Updated fictional second-gallery description');
 assert.deepEqual(latest.sections[0],first);
 const remove=page.getByRole('button',{name:'Remove photo 1 — Section 2',exact:true});
 await ack(()=>remove.press('Enter'));
 assert.deepEqual(latest.sections[1].images,[seed.draft.sections[1].images[1]]);
 assert.deepEqual(latest.sections[0],first);assert.deepEqual(latest.sections[2],third);assert.deepEqual(latest.sections[3],fourth);
 assert.equal(await card('gallery-two').getByRole('button',{name:'Remove photo 2 — Section 2',exact:true}).count(),0);
 assert.equal(await card('gallery-two').getByRole('button',{name:'Remove photo 1 — Section 2',exact:true}).count(),1);
 assert.equal(await card('gallery-one').getByRole('button',{name:'Remove photo 2 — Section 1',exact:true}).count(),1);
 await ack(()=>page.getByRole('button',{name:'Remove section image — Section 4',exact:true}).press('Enter'));
 assert.equal(latest.sections[3].imageAssetId,'');
 assert.equal(latest.sections[3].text,fourth.text);
 assert.deepEqual(latest.sections[0],first);assert.deepEqual(latest.sections[2],third);
 assert.equal(await page.getByLabel('Add an image — Section 4',{exact:true}).count(),1);
 assert.equal(await page.getByLabel('Replace image — Section 3',{exact:true}).count(),1);
 const final=structuredClone(latest);await page.reload();await card('gallery-two').locator('[data-field="gallery-alt"]').first().waitFor();
 await confirm({version:lastVersion,draft:final});
 assert.equal(await card('gallery-two').getByRole('textbox',{name:'Photo 1 description — Section 2',exact:true}).inputValue(),seed.draft.sections[1].images[1].alt);
 assert.equal(await card('image-four').getByLabel('Add an image — Section 4',{exact:true}).count(),1);
 assert.deepEqual(writes,[200,200,200]);assert.deepEqual(errors,[]);assert.deepEqual(outbound,[]);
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
 t.diagnostic('Native media target-only writes='+writes.length+'; exact stored/reopened gallery identities.');
 await ctx.close();
});
