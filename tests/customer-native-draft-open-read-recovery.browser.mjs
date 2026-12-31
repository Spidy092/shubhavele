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

// Disposable fictional ordinary saved drafts. No checkout, provider, publication,
// real account/media or external requests. Actual compiled UI and native Worker/D1.
test('native owner can recover a held saved-draft detail read without changing the current draft',{timeout:90000},async t=>{
 const bindings={APP_ORIGIN:origin,APP_ENV:'development',AUTH_LOCAL_DEV:'true',AUTH_EMAIL_MODE:'capture',
  BETTER_AUTH_SECRET:randomBytes(36).toString('hex'),AUTH_EMAIL_OUTBOX_KEY:randomBytes(36).toString('hex'),MAX_UPLOAD_BYTES:'1048576',MAX_IMAGE_DIMENSION:'2048',MAX_IMAGES_PER_INVITATION:'8'};
 const {outputFiles}=await build({stdin:{contents:"export {default} from './workers/application/index.mjs';",resolveDir:root},
  bundle:true,write:false,platform:'browser',format:'esm',conditions:['workerd','worker','module'],external:['node:*','cloudflare:*']});
 const outbound=[];
 let browser,ctx,releaseHeld=()=>{};
 const runtime=new Miniflare(convertV4MiniflareOptions({workers:[
  {name:'app-fixture',compatibilityDate:'2026-12-10',compatibilityFlags:['nodejs_compat'],
   modules:[{type:'ESModule',path:'application.mjs',contents:outputFiles[0].text}],bindings,
   d1Databases:['DB'],r2Buckets:{DRAFTS:'owned',PUBLISHED_HTML:'live',PUBLIC_ASSETS:'assets'},outboundService:'no-egress'},
  {name:'no-egress',compatibilityDate:'2026-12-10',modules:true,
   script:'export default { fetch(request, env) { return env.RECORD.fetch(request); } }',
   serviceBindings:{RECORD(request){outbound.push(new URL(request.url).hostname);return new Response(null,{status:502});}}}
 ]}));
 t.after(async()=>{
  const failures=[],cleanup=async action=>{try{await action();}catch(error){failures.push(error);}};
  releaseHeld();
  if(ctx)await cleanup(()=>ctx.close());
  if(browser)await cleanup(()=>browser.close());
  await cleanup(()=>runtime.dispose());
  await cleanup(()=>assert.deepEqual(outbound,[]));
  if(failures.length)throw new AggregateError(failures,'Native draft-open fixture cleanup failed');
 });
 const app=await runtime.getWorker('app-fixture'),db=await runtime.getD1Database('DB','app-fixture');
 for(const name of ['0001_auth.sql','0002_invitations.sql','0003_payments.sql','0004_publication.sql','0005_hosting.sql','0006_commerce.sql']){
  const sql=await readFile(new URL('../workers/application/migrations/'+name,import.meta.url),'utf8');
  await db.batch(sql.replace(/^\s*--.*$/gm,'').split(';').map(x=>x.trim()).filter(Boolean).map(x=>db.prepare(x)));
 }
 const post=(url,data,cookie)=>app.fetch(origin+url,{method:'POST',redirect:'manual',headers:{origin,'content-type':'application/json',...(cookie?{cookie}:{})},body:JSON.stringify(data)});
 const json=async(resp,status)=>{assert.equal(resp.status,status,await resp.clone().text());return resp.json()};
 const email='held-draft-fictional@example.invalid',password='Fictional-'+randomBytes(20).toString('hex');
 await json(await post('/api/auth/sign-up/email',{name:'Fictional owner',email,password}),200);
 const mail=await readAuthEmail(bindings,await db.prepare("SELECT * FROM auth_email_outbox WHERE purpose='verify'").first());
 assert.equal(mail.email,email);
 const verified=await app.fetch(mail.url,{redirect:'manual'});assert.ok([302,303].includes(verified.status));await verified.body?.cancel();
 const signed=await post('/api/auth/sign-in/email',{email,password});
 const cookie=signed.headers.getSetCookie().find(h=>h.startsWith('__Secure-better-auth.session_token=')).split(';')[0];
 await json(signed,200);
 const seeded=[];
 for(const title of ['Fictional saved draft A','Fictional saved draft B']){
  const blank=await json(await post('/api/invitations',{templateId:'classic-ivory'},cookie),201);
  const saved=await json(await app.fetch(origin+'/api/invitations/'+blank.id,{method:'PUT',headers:{origin,cookie,'content-type':'application/json'},body:JSON.stringify({version:blank.version,draft:{...blank.draft,title,description:'Retained fictional '+title}})}),200);
  assert.equal(saved.id,blank.id);assert.equal(saved.version,blank.version+1);seeded.push(saved);
 }
 const [a,b]=seeded,apiA='/api/invitations/'+a.id,apiB='/api/invitations/'+b.id;
 const checkRows=async()=>{
  const rows=(await db.prepare('SELECT id,draft,draft_version FROM invitations ORDER BY id').all()).results;
  assert.equal(rows.length,2);
  for(const seed of seeded){const row=rows.find(item=>item.id===seed.id);assert.ok(row);assert.equal(row.draft_version,seed.version);assert.deepEqual(JSON.parse(row.draft),seed.draft);}
 };
 await checkRows();
 browser=await chromium.launch({headless:true,...(process.env.LOCAL_CHROMIUM?{executablePath:process.env.LOCAL_CHROMIUM}:{})});
 ctx=await browser.newContext({viewport:{width:390,height:844},reducedMotion:'reduce'});
 const at=cookie.indexOf('=');await ctx.addCookies([{name:cookie.slice(0,at),value:cookie.slice(at+1),url:origin,httpOnly:true,secure:true,sameSite:'Lax'}]);
 const outside=[],errors=[],writes=[],details=[];
 function deferred(){let resolve;const promise=new Promise(r=>{resolve=r;});return {resolve,promise};}
 const arrived=deferred(),held=deferred(),lateAttempted=deferred(),oldTerminal=deferred();
 let bAttempts=0,oldRequest=null;
 releaseHeld=()=>held.resolve();
 const page=await ctx.newPage();page.on('pageerror',e=>errors.push(e.message));page.setDefaultTimeout(20000);
 page.on('requestfailed',request=>{if(request===oldRequest)oldTerminal.resolve({kind:'requestfailed',error:request.failure()?.errorText});});
 page.on('response',response=>{if(response.request()===oldRequest)oldTerminal.resolve({kind:'response',status:response.status()});});
 await ctx.route('**/*',async route=>{
  const req=route.request(),u=new URL(req.url()),p=u.pathname;
  if(u.origin!==origin||['image','media'].includes(req.resourceType())||p.startsWith('/audio/')){outside.push(req.method()+' '+u.origin+p);return route.abort();}
  if(!['GET','HEAD'].includes(req.method())){writes.push(req.method()+' '+p);return route.abort();}
  if(p.startsWith('/api/')){
   const h=new Headers(await req.allHeaders());h.set('origin',origin);
   const response=await app.fetch(req.url(),{method:req.method(),headers:h,redirect:'manual'});
   const body=Buffer.from(await response.arrayBuffer()),headers=Object.fromEntries(response.headers);
   if(p===apiA||p===apiB){
    details.push(p===apiA?'A':'B');
    assert.equal(response.status,200);
    const actual=JSON.parse(body.toString('utf8')),expected=p===apiA?a:b;
    assert.equal(actual.id,expected.id);assert.equal(actual.version,expected.version);assert.deepEqual(actual.draft,expected.draft);
   }
   if(p===apiB&&++bAttempts===1){
    oldRequest=req;arrived.resolve();await held.promise;
    try{await route.fulfill({status:response.status,headers,body});lateAttempted.resolve('fulfilled');}
    catch{lateAttempted.resolve('route ended');}
    return;
   }
   return route.fulfill({status:response.status,headers,body});
  }
  if(p.startsWith('/preview/')||p.startsWith('/i/')){outside.push(req.method()+' '+p);return route.abort();}
  const f=path.resolve(dist,'.'+(p==='/app/'?'/app/index.html':p));
  if(!f.startsWith(dist+path.sep))return route.abort();
  return route.fulfill({path:f});
 });
 const editorTitle=page.locator('#draft-form [name=title]'),version=page.locator('#editor-draft-version'),note=page.locator('#invite-open-feedback'),retry=page.locator('#invite-open-retry');
 const item=id=>page.locator('#invite-list button[data-id="'+id+'"]');
 const verifyEditor=async saved=>{
  await page.waitForFunction(({title,version,id})=>document.querySelector('#draft-form [name=title]')?.value===title&&document.querySelector('#editor-draft-version')?.textContent.includes('Saved draft version '+version)&&document.querySelector('#invite-list button[data-id="'+id+'"]')?.getAttribute('aria-current')==='true',{title:saved.draft.title,version:saved.version,id:saved.id});
 };
 await page.goto(origin+'/app/?invitation='+a.id);await item(b.id).waitFor();await verifyEditor(a);
 assert.deepEqual(details,['A']);await checkRows();assert.deepEqual(writes,[]);
 try{
  await item(b.id).click();await arrived.promise;
  await note.waitFor({state:'visible'});assert.match(await note.textContent(),/Opening saved draft/);
  await verifyEditor(a);await checkRows();
  t.diagnostic('Causal checkpoint: ordinary local B detail returned exact 200 and is held before browser headers; existing A draft is still selected and persisted, no writes.');
  // Existing saved-list/catalogue reads use a ten-second deadline. Allow
  // four seconds of scheduling headroom for the corresponding open Retry.
  try{await retry.waitFor({state:'visible',timeout:14000});}
  catch(error){
   t.diagnostic('At bounded wait: open note='+await note.textContent()+'; Retry visible='+await retry.isVisible()+'; current title='+await editorTitle.inputValue()+'; detail attempts='+JSON.stringify(details));
   await verifyEditor(a);await checkRows();assert.deepEqual(details,['A','B']);assert.deepEqual(writes,[]);assert.deepEqual(errors,[]);assert.deepEqual(outbound,[]);
   t.diagnostic('Causal red preconditions still exact after bounded wait: A title/version/selection and both persisted rows unchanged; no extra read, write, error or egress.');
   throw error;
  }
  assert.match(await note.textContent(),/could not be opened/);
  await verifyEditor(a);await checkRows();
  assert.deepEqual(details,['A','B']);assert.deepEqual(writes,[]);
  const terminal=await oldTerminal.promise;assert.equal(terminal.kind,'requestfailed','The stalled browser fetch must terminate before explicit retry');
  await retry.click();await verifyEditor(b);
  assert.deepEqual(details,['A','B','B']);await checkRows();assert.deepEqual(writes,[]);
  await note.waitFor({state:'hidden'});
  // Re-select the first exact current-owner draft, then let the original
  // response attempt complete. Aborted old response may not replace A.
  await item(a.id).click();await verifyEditor(a);
  await note.waitFor({state:'hidden'});
  held.resolve();await lateAttempted.promise;
  await verifyEditor(a);await checkRows();
  assert.deepEqual(details,['A','B','B','A']);assert.deepEqual(writes,[]);
 }finally{held.resolve();}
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
 t.diagnostic('Native detail attempts='+JSON.stringify(details)+'; no writes after fixture seed.');
});
