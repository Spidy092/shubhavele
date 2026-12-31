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

// Actual local native owner Save. Only browser response DTO is fault-injected after real disposable D1 commit; no actual customer/provider/publication/media or external requests. Actual compiled UI and native Worker/D1.
for(const mode of ['structure','stable media and visibility','retained V4 pins'])test('ordinary native Save receipt '+mode+' and exact retry recovery',{timeout:150_000},async t=>{
 const stableIdentity=mode==='stable media and visibility',pinned=mode==='retained V4 pins';
 const bindings={APP_ORIGIN:origin,APP_ENV:'development',AUTH_LOCAL_DEV:'true',AUTH_EMAIL_MODE:'capture',
  BETTER_AUTH_SECRET:randomBytes(36).toString('hex'),AUTH_EMAIL_OUTBOX_KEY:randomBytes(36).toString('hex'),MAX_UPLOAD_BYTES:'1048576',MAX_IMAGE_DIMENSION:'2048',MAX_IMAGES_PER_INVITATION:'8',...(pinned?{INVITATION_NAVIGATION_RELEASE:JSON.stringify({version:4,approvalRef:'fixture-reviewed',effectiveAt:1,templates:['classic-ivory']})}:{})};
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
 const email='save-receipt-fictional@example.invalid',password='Fictional-'+randomBytes(20).toString('hex');
 await json(await post('/api/auth/sign-up/email',{name:'Fictional owner',email,password}),200);
 const mail=await readAuthEmail(bindings,await db.prepare("SELECT * FROM auth_email_outbox WHERE purpose='verify'").first());
 assert.equal(mail.email,email);
 const verified=await app.fetch(mail.url,{redirect:'manual'});assert.ok([302,303].includes(verified.status));await verified.body?.cancel();
 const signed=await post('/api/auth/sign-in/email',{email,password});
 const cookie=signed.headers.getSetCookie().find(h=>h.startsWith('__Secure-better-auth.session_token=')).split(';')[0];
 await json(signed,200);
 const blank=await json(await post('/api/invitations',{templateId:pinned?'classic-ivory':'naadu'},cookie),201);
 const api='/api/invitations/'+blank.id;
 let identity={};
 if(stableIdentity){
  const pixels=[
   Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGNg+M8AAAICAQB7CYF4AAAAAElFTkSuQmCC','base64'),
   Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGP4z8DwHwAFAAH/iZk9HQAAAABJRU5ErkJggg==','base64')];
  const images=[];for(const body of pixels)images.push(await json(await app.fetch(origin+api+'/uploads',{method:'POST',headers:{origin,cookie,'content-type':'image/png'},body}),201));
  const [one,two]=images.map(r=>r.id);assert.notEqual(one,two);
  identity={coverImageAssetId:one,coverImageAlt:'Fictional cover',
    sections:[{id:'original-note',type:'text-image',enabled:true,title:'Original greeting',text:'Original fictional text',imageAssetId:one,imageAlt:'Fictional section image'},
      {id:'hidden-gallery',type:'gallery',enabled:false,title:'Hidden fictional gallery',images:[{assetId:one,alt:'First fictional photo'}]}],
    ceremonies:[{id:'ceremony-one',enabled:true,title:'Fictional ceremony',date:'',time:'',timeZone:'',venue:''}]};
  identity.alternate=two;
 }
 const alternate=identity.alternate;delete identity.alternate;
 const seed=await json(await app.fetch(origin+api,{method:'PUT',headers:{origin,cookie,'content-type':'application/json'},
  body:JSON.stringify({version:blank.version,draft:{...blank.draft,title:'Fictional text ceremony',sections:[{id:'original-note',type:'text',enabled:true,title:'Original greeting',text:'Original fictional text'}],...identity}})}),200);
 if(pinned)assert.equal(seed.draft._versions.renderer,4);else assert.equal(Object.hasOwn(seed.draft,'_versions'),false);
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
 const outside=[],errors=[],writes=[];let faulty=null;
 await ctx.route('**/*',async route=>{
  const req=route.request(),u=new URL(req.url());
  if(u.origin!==origin||['image','media'].includes(req.resourceType())||u.pathname.startsWith('/audio/')){outside.push(req.method()+' '+u.origin+u.pathname);return route.abort();}
  if(u.pathname.startsWith('/api/')){
   if(req.method()!=='GET'&&!(req.method()==='PUT'&&u.pathname===api)){outside.push(req.method()+' '+u.pathname);return route.abort();}
   const h=new Headers(await req.allHeaders());h.set('origin',origin);
   const response=await app.fetch(req.url(),{method:req.method(),headers:h,body:req.postDataBuffer()||undefined,redirect:'manual'});
   if(req.method()==='PUT'){
    const actual=await response.json(),delivered=structuredClone(actual);
    if(faulty && response.status===200){faulty(delivered);faulty=null;}
    writes.push({status:response.status,actual,delivered,request:req.postDataJSON()});
    const headers=Object.fromEntries(response.headers);delete headers['content-length'];delete headers['content-encoding'];
    return route.fulfill({status:response.status,headers,body:JSON.stringify(delivered)});
   }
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
 const first=card('original-note');
 await first.locator('[data-field="text"]').waitFor();

 const title=page.locator('#draft-form [name="title"]'),status=page.locator('#save-state'),savedVersion=page.locator('#editor-draft-version'),retry=page.locator('#draft-save-retry'),save=page.getByRole('button',{name:'Save changes',exact:true});
 await title.waitFor();await page.waitForFunction(()=>document.querySelector('#save-state')?.textContent==='Saved');
 let current=structuredClone(seed),writesSoFar=0;
 const cases=pinned?[
  ['missing V4 pins',v=>{delete v.draft._versions;}],
  ['substituted renderer pin',v=>{v.draft._versions.renderer=999;}],
  ['substituted schema pin',v=>{v.draft._versions.schema=999;}],
  ['substituted template pin',v=>{v.draft._versions.template=999;}],
  ['extra pin key',v=>{v.draft._versions.guessed=1;}],
 ]:stableIdentity?[
  ['substituted title content',v=>{v.draft.title='Unexpected fictional title';}],
  ['substituted section title content',v=>{v.draft.sections[0].title='Unexpected fictional heading';}],
  ['substituted section text content',v=>{v.draft.sections[0].text='Unexpected fictional text';}],
  ['substituted cover description content',v=>{v.draft.coverImageAlt='Unexpected fictional description';}],
  ['substituted section image description content',v=>{v.draft.sections[0].imageAlt='Unexpected fictional section description';}],
  ['substituted gallery description content',v=>{v.draft.sections[1].images[0].alt='Unexpected fictional photo description';}],
  ['substituted ceremony wording',v=>{v.draft.ceremonies[0].title='Unexpected fictional ceremony';}],
  ['substituted cover asset',v=>{v.draft.coverImageAssetId=alternate;}],
  ['substituted section asset',v=>{v.draft.sections[0].imageAssetId=alternate;}],
  ['substituted section visibility',v=>{v.draft.sections[0].enabled=false;}],
  ['substituted gallery asset',v=>{v.draft.sections[1].images[0].assetId=alternate;}],
  ['substituted hidden gallery visibility',v=>{v.draft.sections[1].enabled=true;}],
  ['substituted ceremony visibility',v=>{v.draft.ceremonies[0].enabled=false;}],
 ]:[
  ['missing draft',v=>{delete v.draft;}],
  ['array draft',v=>{v.draft=[];}],
  ['wrong template',v=>{v.draft.templateId='classic-ivory';}],
  ['missing field',v=>{delete v.draft.title;}],
  ['dropped section',v=>{v.draft.sections=[];}],
  ['wrong section ID',v=>{v.draft.sections[0].id='unrelated';}],
  ['invalid gallery shape',v=>{v.draft.sections[0].images={};}],
  ['missing ceremony list',v=>{delete v.draft.ceremonies;}],
  ['unexpected legacy pin',v=>{v.draft._versions={schema:1,template:4,renderer:4};}],
 ];
 for(const [label,mutate] of cases){
  faulty=mutate;
  const wording='Fictional confirmed '+label;
  const nextResponse=page.waitForResponse(r=>new URL(r.url()).pathname===api&&r.request().method()==='PUT');
  await title.fill(wording);await save.click();const response=await nextResponse;
  assert.equal(response.status(),200);
  await page.waitForFunction(()=>['Saved','Not saved'].includes(document.querySelector('#save-state')?.textContent));
  t.diagnostic(label+': received ordinary Save status '+await status.textContent());
  await retry.waitFor({state:'visible',timeout:5000});
  assert.equal(await status.textContent(),'Not saved');
  assert.match(await savedVersion.textContent(),new RegExp('Saved draft version '+current.version+'\\b'));
  assert.equal(await title.inputValue(),wording);assert.equal(await first.locator('[data-field="text"]').inputValue(),'Original fictional text');
  assert.equal(writes.length,writesSoFar+1);const sent=structuredClone(current.draft);sent.title=wording;
  const committed=writes.at(-1).actual;
  assert.equal(committed.version,current.version+1);assert.deepEqual(committed.draft,sent);
  assert.notDeepEqual(writes.at(-1).delivered,committed);
  await confirm(committed); // underlying native one commit succeeded despite malformed received DTO
  const checked=page.waitForResponse(r=>new URL(r.url()).pathname===api&&r.request().method()==='PUT');
  await retry.click();const recovered=await checked;assert.equal(recovered.status(),409);
  await page.waitForFunction(()=>document.querySelector('#save-state')?.textContent==='Saved');
  assert.match(await savedVersion.textContent(),new RegExp('Saved draft version '+committed.version+'\\b'));
  assert.equal(await title.inputValue(),wording);
  assert.equal(await first.locator('[data-field="text"]').inputValue(),'Original fictional text');
  assert.equal(writes.length,writesSoFar+2);
  assert.deepEqual(writes.at(-1).request,{version:current.version,draft:sent});
  assert.equal(writes.at(-1).actual.error,'version_conflict');
  assert.deepEqual(writes.at(-1).actual.draft,committed.draft);
  await confirm(committed);current=committed;writesSoFar+=2;
  t.diagnostic(label+': one native commit, malformed response not acknowledged, exact existing conflict receipt reconciled');
 }
 // Canonical normalization is a legitimate response, not malformed. The
 // server trims ordinary text and the current editor must accept this ACK.
 const normalized=page.waitForResponse(r=>new URL(r.url()).pathname===api&&r.request().method()==='PUT');
 await title.fill('   Fictional trimmed title   ');await page.locator('#draft-form [name="mapUrl"]').fill('https://example.invalid');await save.click();const reply=await normalized;assert.equal(reply.status(),200);
 await page.waitForFunction(()=>document.querySelector('#save-state')?.textContent==='Saved');
 const trimmed=writes.at(-1).actual;assert.equal(trimmed.draft.title,'Fictional trimmed title');assert.equal(trimmed.draft.mapUrl,'https://example.invalid/');assert.equal(trimmed.version,current.version+1);
 assert.equal(writes.length,writesSoFar+1);await confirm(trimmed);
 await page.reload();await first.locator('[data-field="text"]').waitFor();assert.equal(await title.inputValue(),'Fictional trimmed title');
 assert.equal(await first.locator('[data-field="text"]').inputValue(),'Original fictional text');await confirm(trimmed);
 assert.equal((await db.prepare('SELECT count(*) n FROM payment_orders').first()).n,0);
 assert.equal((await db.prepare('SELECT count(*) n FROM publication_live').first()).n,0);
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
 t.diagnostic(cases.length+' malformed ordinary receipts + valid canonical trim verified; exact native retry, saved rows retained, no duplicate versions.');
 await ctx.close();
});
