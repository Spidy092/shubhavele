import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import {readFile,readdir} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {test} from 'node:test';
import {build} from 'esbuild';
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
import {readAuthEmail} from '../workers/application/auth-email.mjs';
import {SECTION_TYPES,MAX_CEREMONIES} from '../workers/shared/invitations.mjs';
import {chromium} from 'playwright';
import path from 'node:path';

const origin='https://localhost:8788';
const root=fileURLToPath(new URL('..',import.meta.url));
const dist=path.resolve(process.env.CUSTOMER_NATIVE_DIST||path.join(root,'dist'));

// Disposable fictional text-only draft. No checkout, provider, publication,
// actual media or external requests. Actual compiled UI and native Worker/D1.
test('Native editor jump reaches existing Add controls before long ceremony and section lists',{timeout:150_000},async t=>{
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
 const email='editor-list-entry-fictional@example.invalid',password='Fictional-'+randomBytes(20).toString('hex');
 await json(await post('/api/auth/sign-up/email',{name:'Fictional owner',email,password}),200);
 const mail=await readAuthEmail(bindings,await db.prepare("SELECT * FROM auth_email_outbox WHERE purpose='verify'").first());
 assert.equal(mail.email,email);
 const verified=await app.fetch(mail.url,{redirect:'manual'});assert.ok([302,303].includes(verified.status));await verified.body?.cancel();
 const signed=await post('/api/auth/sign-in/email',{email,password});
 const cookie=signed.headers.getSetCookie().find(h=>h.startsWith('__Secure-better-auth.session_token=')).split(';')[0];
 await json(signed,200);
 const blank=await json(await post('/api/invitations',{templateId:'naadu'},cookie),201);
 const api='/api/invitations/'+blank.id;
 const number=8;assert.ok(number<MAX_CEREMONIES);
 const ceremonies=Array.from({length:number},(_,i)=>({id:'ceremony-'+(i+1),enabled:true,title:'Fictional ceremony '+(i+1),date:'2027-06-18',time:'',timeZone:'',venue:'Fictional venue'}));
 const sections=Array.from({length:number},(_,i)=>({id:'section-'+(i+1),type:'text',enabled:true,title:'Fictional section '+(i+1),text:'Fictional editorial text'}));
 const seed=await json(await app.fetch(origin+api,{method:'PUT',headers:{origin,cookie,'content-type':'application/json'},
  body:JSON.stringify({version:blank.version,draft:{...blank.draft,title:'Fictional longer invitation',ceremonies,sections}})}),200);
 const owner=(await json(await app.fetch(origin+'/api/auth/get-session',{headers:{cookie}}),200)).user;assert.equal(owner.emailVerified,true);
 const confirm=async(expected)=>{
  const stored=await json(await app.fetch(origin+api,{headers:{cookie}}),200);
  const row=await db.prepare('SELECT draft,draft_version FROM invitations WHERE id=?').bind(blank.id).first();
  assert.equal(stored.version,expected.version);assert.equal(row.draft_version,expected.version);
  assert.deepEqual(stored.draft,expected.draft);assert.deepEqual(JSON.parse(row.draft),expected.draft);
  return stored.draft;
 };
 await confirm(seed);
 // Only exact local decorative metadata paths may be attempted, and all
 // image/media requests are aborted before retrieval.
 const decoration=new Set(['/brand/logo-transparent.webp','/brand/brand-symbol.webp','/brand/favicon-32.png']);
 const catalogue=path.resolve(root,'src/templates');
 for(const entry of await readdir(catalogue,{withFileTypes:true})){
  if(!entry.isDirectory()||entry.name==='shared'||entry.name==='previews'||entry.name==='review')continue; // Nested non-catalogue trees, not design demo folders.
  const demo=JSON.parse(await readFile(path.resolve(catalogue,entry.name,'demo.json'),'utf8'));
  assert.equal(demo.id,entry.name);assert.match(demo.art.src,/^\/art\/[a-z0-9-]+\.webp$/);decoration.add(demo.art.src);
 }
 const outside=[],errors=[],blocked=[],writes=[];
 let version=seed.version,latest=seed.draft;
 const browser=await chromium.launch({headless:true,...(process.env.LOCAL_CHROMIUM?{executablePath:process.env.LOCAL_CHROMIUM}:{}),args:['--no-sandbox','--disable-dev-shm-usage','--mute-audio','--blink-settings=defaultFontSize=32']});
 try{
 for(const width of [390,320]){
  const ctx=await browser.newContext({viewport:{width,height:844},reducedMotion:'reduce',serviceWorkers:'block'});
  try{
   const at=cookie.indexOf('=');await ctx.addCookies([{name:cookie.slice(0,at),value:cookie.slice(at+1),url:origin,httpOnly:true,secure:true,sameSite:'Lax'}]);
   await ctx.route('**/*',async route=>{
    const req=route.request(),u=new URL(req.url());
    if(u.origin!==origin){outside.push(req.method()+' '+u.origin+u.pathname);return route.abort();}
    if(['image','media'].includes(req.resourceType())||u.pathname.startsWith('/audio/')||u.pathname.startsWith('/brand/')||u.pathname.startsWith('/art/')){blocked.push(req.method()+' '+u.pathname);return route.abort();}
    if(u.pathname.startsWith('/api/')){
     if(req.method()!=='GET'&&!(req.method()==='PUT'&&u.pathname===api&&width===320)){outside.push(req.method()+' '+u.pathname);return route.abort();}
     const h=new Headers(await req.allHeaders());h.set('origin',origin);
     const response=await app.fetch(req.url(),{method:req.method(),headers:h,body:req.postDataBuffer()||undefined,redirect:'manual'});
     if(req.method()==='PUT')writes.push({status:response.status,body:req.postDataJSON()});
     return route.fulfill({status:response.status,headers:Object.fromEntries(response.headers),body:Buffer.from(await response.arrayBuffer())});
    }
    if(req.method()!=='GET'||u.pathname.startsWith('/preview/')||u.pathname.startsWith('/i/')){outside.push(req.method()+' '+u.pathname);return route.abort();}
    const p=path.resolve(dist,'.'+(u.pathname==='/app/'?'/app/index.html':u.pathname));
    if(!p.startsWith(dist+path.sep))return route.abort();
    return route.fulfill({path:p});
   });
   const page=await ctx.newPage();page.on('pageerror',e=>errors.push(e.message));page.setDefaultTimeout(20000);
   await page.goto('about:blank');assert.equal(await page.evaluate(()=>getComputedStyle(document.documentElement).fontSize),'32px');
   await page.goto(origin+'/app/?invitation='+blank.id);await page.locator('#owner-ceremony-list > [data-ceremony]').first().waitFor();
   assert.equal(await page.evaluate(()=>getComputedStyle(document.documentElement).fontSize),'32px');
   assert.equal(await page.locator('#owner-ceremony-list > [data-ceremony]').count(),number);
   assert.equal(await page.locator('#section-list > [data-section]').count(),number);
   const types=await page.locator('#add-section select option').evaluateAll(options=>options.map(o=>o.value));assert.deepEqual(types,SECTION_TYPES);
   const jump=async(hash,actionSelector,listSelector)=>{
    await page.locator('.customer-jump a[href="'+hash+'"]').press('Enter');
    await page.waitForFunction(hash=>location.hash===hash,hash);
    const position=await page.evaluate(({actionSelector,listSelector})=>{
     const action=document.querySelector(actionSelector),first=document.querySelector(listSelector).firstElementChild;
     const a=action.getBoundingClientRect(),b=first.getBoundingClientRect();
     return {top:a.top,bottom:a.bottom,width:a.width,height:a.height,firstTop:b.top,viewport:innerHeight,scroll:document.documentElement.scrollWidth,viewportWidth:innerWidth,
       precedes:!!(action.compareDocumentPosition(first)&Node.DOCUMENT_POSITION_FOLLOWING)};
    },{actionSelector,listSelector});
    assert.ok(position.precedes&&position.bottom<=position.firstTop,JSON.stringify({width,hash,position}));
    assert.ok(position.top>=0&&position.bottom<=position.viewport,JSON.stringify({width,hash,position}));
    assert.ok(position.width>=44&&position.height>=44,JSON.stringify({width,hash,position}));
    assert.ok(position.scroll<=position.viewportWidth,JSON.stringify({width,hash,position}));
    t.diagnostic(JSON.stringify({width,font:32,hash,position}));
   };
   const ack=async action=>{
    const pending=page.waitForResponse(r=>new URL(r.url()).pathname===api&&r.request().method()==='PUT');
    await action();const response=await pending;assert.equal(response.status(),200);const accepted=await response.json();
    assert.equal(accepted.version,version+1);await page.waitForFunction(()=>document.querySelector('#save-state')?.textContent==='Saved');
    latest=await confirm(accepted);version=accepted.version;
   };
   await jump('#owner-ceremony-title','#owner-add-ceremony','#owner-ceremony-list');
   const ceremonyAdd=page.locator('#owner-add-ceremony');await ceremonyAdd.focus();
   await page.keyboard.press('Tab');assert.equal(await page.locator('#owner-ceremony-panel button[form="draft-form"]').evaluate(e=>e===document.activeElement),true);
   if(width===320){
    await ack(()=>ceremonyAdd.press('Enter'));
    assert.deepEqual(latest.ceremonies.slice(0,number),seed.draft.ceremonies);assert.deepEqual(latest.sections,seed.draft.sections);
    assert.equal(latest.ceremonies.length,number+1);const newId=latest.ceremonies.at(-1).id;
    assert.ok(!seed.draft.ceremonies.some(row=>row.id===newId));assert.equal(latest.ceremonies.at(-1).title,'');
    assert.equal(await page.locator('#owner-ceremony-list [data-ceremony="'+newId+'"] [data-field="title"]').evaluate(e=>e===document.activeElement),true);
   }
   await jump('#sections-title','#add-section button[type="submit"]','#section-list');
   const picker=page.locator('#add-section select'),add=page.locator('#add-section button[type="submit"]');
   await picker.focus();await page.keyboard.press('Tab');assert.equal(await add.evaluate(e=>e===document.activeElement),true);
   const pickerRect=await picker.boundingBox();assert.ok(pickerRect&&pickerRect.width>=44&&pickerRect.height>=44);
   if(width===320){
    const oldCeremonies=structuredClone(latest.ceremonies);await picker.selectOption('text');await ack(()=>add.press('Enter'));
    assert.deepEqual(latest.ceremonies,oldCeremonies);assert.deepEqual(latest.sections.slice(0,number),seed.draft.sections);assert.equal(latest.sections.length,number+1);
    const newRow=latest.sections.at(-1);assert.ok(!seed.draft.sections.some(row=>row.id===newRow.id));assert.equal(newRow.type,'text');assert.equal(newRow.title,'');
    assert.equal(await page.locator('#section-list [data-section="'+newRow.id+'"] [data-field="title"]').evaluate(e=>e===document.activeElement),true);
   }
  }finally{await ctx.close()}
 }
 }finally{await browser.close()}
 assert.equal(writes.length,2);assert.deepEqual(writes.map(x=>x.status),[200,200]);await confirm({draft:latest,version});
 for(const table of ['revisions','payment_orders','payment_captures','entitlements','publication_jobs','publication_live','preview_grants','media'])assert.equal((await db.prepare('SELECT count(*) AS n FROM '+table).first()).n,0,table);
 assert.deepEqual(errors,[]);assert.deepEqual(outside,[]);assert.deepEqual(outbound,[]);
 assert.ok(blocked.every(value=>value.startsWith('GET ')&&decoration.has(value.slice(4))),JSON.stringify(blocked));
 t.diagnostic('Two real native 32px viewport observations; existing long-list entry actions above lists, actual jump and keyboard focus, only two deliberate blank Add ACKs in disposable owner scope, exact prior rows retained.');
});
