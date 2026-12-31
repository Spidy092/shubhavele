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
test('native Customer invalid map prevents persistence; repair and optional removal save exact own draft',{timeout:150_000},async t=>{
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
  body:JSON.stringify({version:blank.version,draft:{...blank.draft,title:'Fictional map ceremony',venue:'Original fictional venue',mapUrl:'https://maps.example.invalid/original',sections:[{id:'original-note',type:'text',enabled:true,title:'Original greeting',text:'Original fictional text'}]}})}),200);
 const confirm=async(expected)=>{
  const stored=await json(await app.fetch(origin+api,{headers:{cookie}}),200);
  const row=await db.prepare('SELECT draft,draft_version FROM invitations WHERE id=?').bind(blank.id).first();
  assert.equal(stored.version,expected.version);assert.equal(row.draft_version,expected.version);
  assert.deepEqual(stored.draft,expected.draft);assert.deepEqual(JSON.parse(row.draft),expected.draft);
  return stored.draft;
 };
 await confirm(seed);
 const invalid=await app.fetch(origin+api,{method:'PUT',headers:{origin,cookie,'content-type':'application/json'},body:JSON.stringify({version:seed.version,draft:{...seed.draft,mapUrl:'http://maps.example.invalid/unconfirmed'}})});
 assert.equal(invalid.status,400);assert.deepEqual(await invalid.json(),{error:'invalid_invitation_content'});await confirm(seed);
 const browser=await chromium.launch({headless:true,...(process.env.LOCAL_CHROMIUM?{executablePath:process.env.LOCAL_CHROMIUM}:{})});
 t.after(()=>browser.close());
 const ctx=await browser.newContext({viewport:{width:320,height:844},reducedMotion:'reduce'});
 const at=cookie.indexOf('=');await ctx.addCookies([{name:cookie.slice(0,at),value:cookie.slice(at+1),url:origin,httpOnly:true,secure:true,sameSite:'Lax'}]);
 const outside=[],blockedImages=[],errors=[],writes=[];
 await ctx.route('**/*',async route=>{
  const req=route.request(),u=new URL(req.url());
  // The actual dashboard now requests known decorative tile artwork as well
  // as the brand symbol. Neither is fetched by this text-only fixture.
  const allowedBlockedImage=u.origin===origin&&req.method()==='GET'&&req.resourceType()==='image'&&!u.search
   &&(u.pathname==='/brand/brand-symbol.webp'||/^\/art\/[a-z0-9-]+\.webp$/.test(u.pathname));
  if(allowedBlockedImage){blockedImages.push(u.pathname);return route.abort();}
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
 const map=page.locator('input[name="mapUrl"]'),venue=page.locator('#draft-form').getByLabel('Venue',{exact:true});
 const save=page.getByRole('button',{name:'Save changes',exact:true}),status=page.locator('#save-state');
 await map.waitFor({state:'visible'});
 assert.equal(await map.inputValue(),seed.draft.mapUrl);assert.equal(await venue.inputValue(),seed.draft.venue);
 await map.fill('http://maps.example.invalid/unconfirmed');
 await page.waitForFunction(()=>document.querySelector('#save-state')?.textContent==='Not saved');
 assert.equal(await map.getAttribute('aria-invalid'),'true');
 const accessibleHint=await map.evaluate(el=>(el.getAttribute('aria-describedby')||'').split(/\s+/).map(id=>document.getElementById(id)?.textContent||'').join(' '));
 assert.match(accessibleHint,/HTTPS.*without a username or password/i);
 await venue.fill('Repaired fictional venue');
 await save.click();
 assert.equal(await map.evaluate(e=>e===document.activeElement),true);
 assert.equal(await status.textContent(),'Not saved');
 assert.deepEqual(writes,[],'invalid editor input must not send a write');
 await confirm(seed);
 let expected=seed.version;
 const ack=async(action)=>{
  const pending=page.waitForResponse(r=>new URL(r.url()).pathname===api&&r.request().method()==='PUT');
  await action();const response=await pending;assert.equal(response.status(),200);
  const accepted=await response.json();assert.equal(accepted.version,++expected);
  await page.waitForFunction(()=>document.querySelector('#save-state')?.textContent==='Saved');
  return await confirm(accepted);
 };
 const fixed='https://maps.example.invalid/new?q=Fictional+venue';
 const repaired=await ack(()=>map.fill(fixed));
 assert.equal(repaired.mapUrl,fixed);assert.equal(repaired.venue,'Repaired fictional venue');
 assert.deepEqual(repaired.sections,seed.draft.sections);assert.notEqual(await map.getAttribute('aria-invalid'),'true');
 assert.equal(await page.locator('#map-link-error').isVisible(),false);
 assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
 const removed=await ack(()=>map.fill(''));
 assert.equal(removed.mapUrl,'');assert.equal(removed.venue,repaired.venue);
 assert.deepEqual(removed.sections,seed.draft.sections);
 await page.reload();await map.waitFor({state:'visible'});assert.equal(await map.inputValue(),'');
 assert.equal(await venue.inputValue(),repaired.venue);
 await confirm({version:expected,draft:removed});
 assert.deepEqual(writes,[200,200]);assert.deepEqual(errors,[]);assert.deepEqual(outbound,[]);
 assert.deepEqual(outside,[],'No unexpected request or prohibited external/media access');
 assert.ok(blockedImages.includes('/brand/brand-symbol.webp'));
 t.diagnostic('Intentionally blocked same-origin decorative images: '+JSON.stringify(blockedImages));
 t.diagnostic(`Native invalid own PUT=400/no change; invalid editor PUTs=0; two ACKs version ${seed.version}→${expected}; corrected HTTPS then optional removal and retained unrelated venue survive reload.`);
 await ctx.close();
});
