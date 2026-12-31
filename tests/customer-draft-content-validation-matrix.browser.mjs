import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import {readFile} from 'node:fs/promises';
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
test('Native ordinary own-draft field, section and ceremony validation matrix; supported edits survive reload',{timeout:150_000},async t=>{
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
 const email='fictional-content-validation-matrix@example.invalid',password='Fictional-'+randomBytes(20).toString('hex');
 await json(await post('/api/auth/sign-up/email',{name:'Fictional owner',email,password}),200);
 const mail=await readAuthEmail(bindings,await db.prepare("SELECT * FROM auth_email_outbox WHERE purpose='verify'").first());
 assert.equal(mail.email,email);
 const verified=await app.fetch(mail.url,{redirect:'manual'});assert.ok([302,303].includes(verified.status));await verified.body?.cancel();
 const signed=await post('/api/auth/sign-in/email',{email,password});
 const cookie=signed.headers.getSetCookie().find(h=>h.startsWith('__Secure-better-auth.session_token=')).split(';')[0];
 await json(signed,200);

 const put=(id,version,draft)=>app.fetch(origin+'/api/invitations/'+id,{method:'PUT',headers:{origin,cookie,'content-type':'application/json'},body:JSON.stringify({version,draft})});
 const confirm=async(id,expected)=>{
  const stored=await json(await app.fetch(origin+'/api/invitations/'+id,{headers:{cookie}}),200);
  const row=await db.prepare('SELECT draft,draft_version FROM invitations WHERE id=?').bind(id).first();
  assert.equal(stored.version,expected.version);assert.equal(row.draft_version,expected.version);
  assert.deepEqual(stored.draft,expected.draft);assert.deepEqual(JSON.parse(row.draft),expected.draft);
 };
 const rejected=[],normalized=[];
 const common={title:'Fictional celebration',celebrants:'ಫಿಕ್ಟಿವ್ · काल्पनिक · Fictional',description:'Fictional retained invitation message',eventDate:'2028-02-29',eventTime:'23:45',venue:'Fictional hall',address:'Fictional address',sections:[{id:'stable-note',type:'text',enabled:true,title:'Fictional greeting',text:'Retained note'},{id:'hidden-note',type:'note',enabled:false,title:'Retained hidden note',text:'Retained hidden text'}]};
 const validCeremony={id:'ceremony-one',enabled:true,title:'Fictional ceremony',date:'2028-02-29',time:'23:50',timeZone:'Asia/Kolkata',venue:'Fictional ceremony hall'};
 const seeds=new Map();
 for(const design of ['classic-ivory','naadu']){
  const blank=await json(await post('/api/invitations',{templateId:design},cookie),201);
  const seed=await json(await put(blank.id,blank.version,{...blank.draft,...common,...(design==='naadu'?{ceremonies:[validCeremony]}:{})}),200);
  await confirm(blank.id,seed);
  assert.equal(seed.draft.title,common.title);assert.equal(seed.draft.celebrants,common.celebrants);assert.equal(seed.draft.eventDate,common.eventDate);assert.equal(seed.draft.eventTime,common.eventTime);
  assert.equal(seed.draft.sections.length,2);assert.equal(seed.draft.sections[1].enabled,false);
  const section=seed.draft.sections[0];
  const invalid=[
   ['title length',{title:'x'.repeat(161)}],
   ['title wrong type',{title:42}],
   ['invalid leap date',{eventDate:'2027-02-29'}],
   ['invalid clock hour',{eventTime:'24:00'}],
   ['invalid clock minutes',{eventTime:'23:60'}],
   ['wrong template',{templateId:design==='naadu'?'classic-ivory':'naadu'}],
   ['unknown section type',{sections:[{...section,type:'unsupported-layout'}]}],
   ['nonboolean section visibility',{sections:[{...section,enabled:'false'}]}],
   ['duplicate section ID',{sections:[section,section]}],
   ['overlong section title',{sections:[{...section,title:'x'.repeat(161)}]}],
   ['overlong section list',{sections:Array.from({length:33},(_,i)=>({...section,id:'section-'+i}))}]
  ];
  if(design==='naadu'){
   invalid.push(['ceremony missing date',{ceremonies:[{...validCeremony,date:''}]}],['ceremony missing zone',{ceremonies:[{...validCeremony,timeZone:''}]}],['ceremony unsupported numeric timezone',{ceremonies:[{...validCeremony,timeZone:'+05:30'}]}],['ceremony duplicate ID',{ceremonies:[validCeremony,validCeremony]}],['ceremony visibility wrong type',{ceremonies:[{...validCeremony,enabled:'true'}]}],['invalid ceremony time',{ceremonies:[{...validCeremony,time:'24:00'}]}],['new Naadu time without event date',{eventDate:'',eventTime:'21:10'}]);
  }else invalid.push(['unsupported ceremony list',{ceremonies:[validCeremony]}]);
  for(const [name,patch] of invalid){
   const reply=await put(blank.id,seed.version,{...seed.draft,...patch});
   assert.equal(reply.status,400,design+' '+name+' '+await reply.clone().text());assert.deepEqual(await reply.json(),{error:'invalid_invitation_content'});
   await confirm(blank.id,seed);rejected.push(design+' — '+name);
  }
  // REQ-034 permits safe normalization. Observe unknown inert fields only;
  // do not claim strict rejection of undeclared manifest properties.
  const unknown=await json(await put(blank.id,seed.version,{...seed.draft,fictionalUnsupportedProperty:'not a supported field',sections:[{...section,fictionalUnsupportedProperty:'not a supported section field'},seed.draft.sections[1]]}),200);
  assert.equal(unknown.version,seed.version+1);assert.deepEqual(unknown.draft,seed.draft);await confirm(blank.id,unknown);
  normalized.push(design);seeds.set(design,{id:blank.id,record:unknown});
 }
 const browser=await chromium.launch({headless:true,executablePath:process.env.LOCAL_CHROMIUM,args:['--no-sandbox','--disable-dev-shm-usage','--mute-audio']});t.after(()=>browser.close());
 const ctx=await browser.newContext({viewport:{width:320,height:844},reducedMotion:'reduce',serviceWorkers:'block'});t.after(()=>ctx.close());
 const at=cookie.indexOf('=');await ctx.addCookies([{name:cookie.slice(0,at),value:cookie.slice(at+1),url:origin,httpOnly:true,secure:true,sameSite:'Lax'}]);
 const outside=[],errors=[],writes=[];
 const allowed=new Set([...seeds.values()].map(x=>'/api/invitations/'+x.id));
 await ctx.route('**/*',async route=>{
  const req=route.request(),u=new URL(req.url());
  if(u.origin!==origin){outside.push(req.method()+' '+u.origin+u.pathname);return route.abort();}
  if(['image','media'].includes(req.resourceType())||/^\/(art|brand|audio|music)\//.test(u.pathname))return route.abort();
  if(u.pathname.startsWith('/preview/')||u.pathname.startsWith('/i/')||/\/(?:checkout|publish|uploads|calendar)(?:\/|$)/.test(u.pathname)){outside.push(req.method()+' '+u.pathname);return route.abort();}
  if(u.pathname.startsWith('/api/')){
   if(req.method()!=='GET'&&!(req.method()==='PUT'&&allowed.has(u.pathname))){outside.push(req.method()+' '+u.pathname);return route.abort();}
   const h=new Headers(await req.allHeaders());h.set('origin',origin);
   const response=await app.fetch(req.url(),{method:req.method(),headers:h,body:req.postDataBuffer()||undefined,redirect:'manual'});
   if(req.method()==='PUT')writes.push({status:response.status,path:u.pathname,body:req.postDataJSON()});
   return route.fulfill({status:response.status,headers:Object.fromEntries(response.headers),body:Buffer.from(await response.arrayBuffer())});
  }
  const p=path.resolve(dist,'.'+(u.pathname==='/app/'?'/app/index.html':u.pathname));if(!p.startsWith(dist+path.sep))return route.abort();
  return route.fulfill({path:p});
 });
 const page=await ctx.newPage();page.on('pageerror',e=>errors.push(e.message));page.setDefaultTimeout(20000);
 for(const [design,{id,record}] of seeds){
  await page.goto(origin+'/app/?invitation='+id);
  const form=page.locator('#draft-form'),status=page.locator('#save-state');
  await form.locator('[name=title]').waitFor({state:'visible'});
  assert.equal(await form.locator('[name=title]').inputValue(),record.draft.title);
  assert.equal(await form.locator('[name=eventDate]').inputValue(),common.eventDate);
  assert.equal(await form.locator('[name=eventTime]').inputValue(),common.eventTime);
  const heading=page.locator('#chosen-template');assert.match(await heading.textContent(),design==='naadu'?/Naadu/:/Classic Ivory/);
  // Multiple supported values in one acknowledged native save, preserving the
  // independent canonical sections, including hidden values and ceremonies.
  const fields={celebrants:'Updated fictional names · ಸಂಭ್ರಮ',description:'Updated fictional invitation text',venue:'Updated fictional venue',address:'Updated fictional address'};
  const pending=page.waitForResponse(r=>new URL(r.url()).pathname==='/api/invitations/'+id&&r.request().method()==='PUT');
  for(const [k,v] of Object.entries(fields))await form.locator('[name='+k+']').fill(v);
  await page.locator('#draft-save-primary').click();const reply=await pending;assert.equal(reply.status(),200);const accepted=await reply.json();
  assert.equal(accepted.version,record.version+1);assert.deepEqual(accepted.draft,{...record.draft,...fields});
  await page.waitForFunction(()=>document.querySelector('#save-state')?.textContent==='Saved');await confirm(id,accepted);
  await page.reload();await form.locator('[name=title]').waitFor({state:'visible'});
  for(const [k,v] of Object.entries(fields))assert.equal(await form.locator('[name='+k+']').inputValue(),v);
  await page.waitForFunction(()=>document.querySelector('#save-state')?.textContent==='Saved');await confirm(id,accepted);
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
  t.diagnostic(design+' ordinary supported multi-field ACK + exact fresh reopen PASS');
 }
 assert.equal(writes.length,2);assert.ok(writes.every(x=>x.status===200));assert.deepEqual(outside,[]);assert.deepEqual(errors,[]);assert.deepEqual(outbound,[]);
 for(const table of ['payment_orders','payment_captures','entitlements','publication_jobs','publication_live','preview_grants','media'])assert.equal((await db.prepare('SELECT count(*) AS n FROM '+table).first()).n,0);
 t.diagnostic(JSON.stringify({rejectedCases:rejected,unknownNormalized:normalized,browserSaves:writes.length}));
 await ctx.close();
});
