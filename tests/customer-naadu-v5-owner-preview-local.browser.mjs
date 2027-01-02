import test from 'node:test';
import assert from 'node:assert/strict';
import {randomBytes,createHash} from 'node:crypto';
import {readFile,stat} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {resolve,sep} from 'node:path';
import {build} from 'esbuild';
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
import {chromium,expect} from '@playwright/test';
import {readAuthEmail} from '../workers/application/auth-email.mjs';
import {NAADU_ART} from '../workers/shared/naadu-scene-v5-data.mjs';

// NONSHIPPING actual native owner saved V1 -> ephemeral original V5 source
// fixture. No release, new persistent pin, actual artwork rights, public
// route, media uploads, audio, payment, provider or guest.
const root=fileURLToPath(new URL('../',import.meta.url)),origin='https://localhost:8788';
const dist=resolve(process.env.CUSTOMER_NATIVE_DIST||resolve(root,'dist'));
const wrapper="import app from './workers/application/index.mjs';\nimport {localNaaduV5OwnerPreview} from './tests/fixtures/naadu-v5-owner-preview-local.mjs';\nexport default localNaaduV5OwnerPreview(app);";
const sha=b=>createHash('sha256').update(b).digest('hex');
const gitBlob=b=>createHash('sha1').update(Buffer.from('blob '+b.length+'\0')).update(b).digest('hex');
const title='Fictional original-scene owner draft',names='ಆಶಾ & ಕಿರಣ್ — Fictional family';
const date='2031-04-07',venue='Fictional ceremony garden',laterTitle='Fictional changed owner title';
const visibleStory='This is the current fictional owner story.',hiddenStory='PRIVATE FICTIONAL HIDDEN STORY';
const ownedDraft=(blank)=>({...blank,title,celebrants:names,eventDate:date,eventTime:'16:45',venue,address:'Fictional garden road',
 description:'Current owner-entered greeting.',
 ceremonies:[{id:'function-one',enabled:true,title:'Fictional ceremony',date,time:'16:45',timeZone:'Asia/Kolkata',venue},
  {id:'hidden-function',enabled:false,title:'PRIVATE FICTIONAL FUNCTION',date,time:'10:30',timeZone:'Asia/Kolkata',venue:'Hidden fixture venue'}],
 sections:[{id:'story-one',type:'story',enabled:true,title:'Our fictional story',text:visibleStory},
  {id:'hidden-story',type:'note',enabled:false,title:'Private fictional note',text:hiddenStory}]});
const assetUrl=(id,version,a)=>'/__fixture/naadu-v5/'+id+'/'+version+'/'+a.sha256;

test('actual native owner V1 saved story in explicitly selected local V5 private preview fixture',{timeout:180000},async t=>{
 const common={APP_ORIGIN:origin,APP_ENV:'development',AUTH_LOCAL_DEV:'true',AUTH_EMAIL_MODE:'capture',
  BETTER_AUTH_SECRET:randomBytes(36).toString('hex'),AUTH_EMAIL_OUTBOX_KEY:randomBytes(36).toString('hex')};
 const {outputFiles}=await build({stdin:{contents:wrapper,resolveDir:root},bundle:true,write:false,platform:'browser',format:'esm',conditions:['workerd','worker','module'],external:['node:*','cloudflare:*']});
 const outgoing=[];let runtime,browser;const contexts=[];
 t.after(async()=>{
  try{for(const c of contexts){await Promise.all(c.pages().map(p=>p.close()));await c.unrouteAll({behavior:'wait'});await c.close();}}
  finally{try{await browser?.close();}finally{await runtime?.dispose();assert.deepEqual(outgoing,[]);}}
 });
 const spec=(name,bindings)=>({name,compatibilityDate:'2026-12-10',compatibilityFlags:['nodejs_compat'],modules:[{type:'ESModule',path:'application.mjs',contents:outputFiles[0].text}],
  bindings,d1Databases:{DB:'v5-native-fixture-db'},r2Buckets:{DRAFTS:'v5-unused-private',PUBLISHED_HTML:'v5-unused-live',PUBLIC_ASSETS:'v5-unused-public',NAADU_V5_LOCAL_ART:'v5-retained-art'},outboundService:'deny'});
 runtime=new Miniflare(convertV4MiniflareOptions({workers:[
  spec('ordinary',common),spec('fixture',{...common,TEST_NAADU_V5_OWNER_PREVIEW:'local-v1'}),
  {name:'deny',compatibilityDate:'2026-12-10',modules:true,script:'export default {fetch(req,env){return env.DENY.fetch(req)}}',
   serviceBindings:{DENY(req){outgoing.push(new URL(req.url).hostname);return new Response(null,{status:502});}}}
 ]}));
 const ordinary=await runtime.getWorker('ordinary'),on=await runtime.getWorker('fixture'),db=await runtime.getD1Database('DB','fixture');
 const art=await runtime.getR2Bucket('NAADU_V5_LOCAL_ART','fixture');
 for(const name of ['0001_auth.sql','0002_invitations.sql','0003_payments.sql','0004_publication.sql','0005_hosting.sql','0006_commerce.sql']){
  const sql=await readFile(resolve(root,'workers/application/migrations',name),'utf8');
  await db.batch(sql.replace(/^\s*--.*$/gm,'').split(';').map(x=>x.trim()).filter(Boolean).map(x=>db.prepare(x)));
 }
 // This test-only scope row is not a role or production authority; the
 // wrapper still invokes the actual verified native owner and preview checks.
 await db.prepare('CREATE TABLE local_naadu_v5_preview_fixture_scope (slot INTEGER PRIMARY KEY CHECK(slot=1),owner_id TEXT NOT NULL,invitation_id TEXT NOT NULL,draft_version INTEGER NOT NULL CHECK(draft_version>0)) STRICT').run();
 const bytesBySha=new Map();
 for(const a of Object.values(NAADU_ART)){
  const bytes=await readFile(resolve(root,a.path));assert.equal(bytes.length,a.bytes);assert.equal(sha(bytes),a.sha256);assert.equal(gitBlob(bytes),a.git);
  bytesBySha.set(a.sha256,bytes);await art.put('naadu-scene-v5/'+a.sha256,bytes);
 }
 assert.equal(bytesBySha.size,4);
 const json=async(r,status)=>{assert.equal(r.status,status,await r.clone().text());return r.json();};
 const send=(worker,path,{method='GET',cookie='',data}={})=>worker.fetch(origin+path,{method,redirect:'manual',
  headers:{origin,...(cookie?{cookie}:{}),...(data===undefined?{}:{'content-type':'application/json'})},...(data===undefined?{}:{body:JSON.stringify(data)})});
 const account=async tag=>{
  const email='fictional-v5-owner-'+tag+'@example.invalid',password='Fictional-'+randomBytes(20).toString('hex');
  await json(await send(ordinary,'/api/auth/sign-up/email',{method:'POST',data:{name:'Fictional '+tag,email,password}}),200);
  const captured=await db.prepare("SELECT * FROM auth_email_outbox WHERE purpose='verify' ORDER BY created_at DESC LIMIT 1").first();
  const mail=await readAuthEmail(common,captured);assert.equal(mail.email,email);assert.equal(new URL(mail.url).origin,origin);
  const verified=await ordinary.fetch(mail.url,{redirect:'manual'});assert.ok([302,303].includes(verified.status));await verified.body?.cancel();
  const signed=await send(ordinary,'/api/auth/sign-in/email',{method:'POST',data:{email,password}});
  const cookie=signed.headers.getSetCookie().find(x=>x.startsWith('__Secure-better-auth.session_token=')).split(';')[0];await json(signed,200);
  const identity=(await json(await send(ordinary,'/api/auth/get-session',{cookie}),200)).user;assert.equal(identity.emailVerified,true);
  return {cookie,id:identity.id};
 };
 const host=await account('host'),other=await account('other');assert.notEqual(host.id,other.id);
 const own=(worker,path,options={})=>send(worker,path,{...options,cookie:host.cookie});
 const blank=await json(await own(ordinary,'/api/invitations',{method:'POST',data:{templateId:'naadu'}}),201);
 const id=blank.id,api='/api/invitations/'+id,preview='/preview/'+id+'/';
 assert.equal(blank.draft._versions,undefined);
 const saved=await json(await own(ordinary,api,{method:'PUT',data:{version:blank.version,draft:ownedDraft(blank.draft)}}),200);
 assert.equal(saved.draft._versions,undefined);
 const row=await db.prepare('SELECT * FROM invitations WHERE id=? AND owner_id=?').bind(id,host.id).first();
 assert.equal(row.draft,JSON.stringify(saved.draft));assert.equal(row.draft_version,saved.version);
 const readHtml=async(worker,path=preview)=>{const r=await own(worker,path);assert.equal(r.status,200);return r.text();};
 const legacy=await readHtml(ordinary);assert.ok(legacy.includes(title)&&!legacy.includes('data-naadu-v5'));
 assert.equal(await readHtml(on),legacy); // default fixture scope absent, no alternate renderer
 await db.prepare('INSERT INTO local_naadu_v5_preview_fixture_scope(slot,owner_id,invitation_id,draft_version) VALUES(1,?,?,?)').bind(host.id,id,saved.version).run();
 // Default-off stays native V1 even though the fixture table exists.
 assert.equal(await readHtml(ordinary),legacy);
 const paths=Object.values(NAADU_ART).map(a=>assetUrl(id,saved.version,a));
 for(const path of paths){const off=await own(ordinary,path);assert.equal(off.status,404);await off.body?.cancel();}
 const scoped=await own(on,preview);assert.equal(scoped.status,200);
 assert.match(scoped.headers.get('Cache-Control'),/private.*no-store/);assert.match(scoped.headers.get('X-Robots-Tag'),/noindex/);
 assert.equal(scoped.headers.get('Referrer-Policy'),'no-referrer');assert.match(scoped.headers.get('Content-Security-Policy'),/script-src 'sha256-/);
 const html=await scoped.text();assert.ok(html.includes('Private source rehearsal')&&html.includes('data-naadu-v5')&&html.includes(title)&&html.includes(visibleStory));
 assert.ok(!html.includes(hiddenStory)&&!html.includes('PRIVATE FICTIONAL FUNCTION')&&!html.includes('23 JAN 2027'));
 for(const a of Object.values(NAADU_ART))assert.ok(html.includes(assetUrl(id,saved.version,a)));
 assert.ok(!/<audio\b|<video\b/i.test(html));
 // Direct cross-account/anonymous and invalid version/hash requests.
 for(const path of [preview,...paths]){
  for(const cookie of [other.cookie,'']){const denied=await send(on,path,{cookie});assert.equal(denied.status,404);assert.equal((await denied.arrayBuffer()).byteLength,0);}
 }
 for(const path of [assetUrl(id,saved.version+1,NAADU_ART.hero),assetUrl(id,saved.version,{sha256:'a'.repeat(64)})]){
  const denied=await own(on,path);assert.equal(denied.status,404);await denied.body?.cancel();
 }
 const executablePath=process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE||process.env.LOCAL_CHROMIUM;
 browser=await chromium.launch({headless:true,...(executablePath?{executablePath}:{}),args:['--no-sandbox','--disable-dev-shm-usage','--mute-audio']});
 const errors=[],unexpected=[],outside=[],reads=[],writes=[];
 const context=async options=>{
  const c=await browser.newContext({viewport:{width:390,height:844},serviceWorkers:'block',...options});contexts.push(c);
  const pos=host.cookie.indexOf('=');await c.addCookies([{name:host.cookie.slice(0,pos),value:host.cookie.slice(pos+1),url:origin,httpOnly:true,secure:true,sameSite:'Lax'}]);
  await c.route('**/*',async route=>{
   const req=route.request(),u=new URL(req.url()),method=req.method(),p=u.pathname;
   if(u.origin!==origin){outside.push(u.origin);return route.abort();}
   const isAsset=paths.includes(p);
   if(!isAsset&&(['image','media','font'].includes(req.resourceType())||/\.(?:mp3|wav|ogg|m4a|webm|mp4)$/i.test(p)))return route.abort();
   if(method!=='GET'&&!(method==='PUT'&&p===api)){unexpected.push(method+' '+p);return route.abort();}
   if(p===preview||isAsset||p.startsWith('/api/')){
    if(p.startsWith('/api/')&&method==='GET'&&!(p.startsWith('/api/auth/')||p==='/api/templates'||p==='/api/invitations'||(p==='/api/save-date/capabilities'&&!u.search)||[api,api+'/previews',api+'/orders',api+'/publication'].includes(p))){unexpected.push(method+' '+p);return route.abort();}
    const headers=new Headers(await req.allHeaders());headers.set('origin',origin);
    const response=await on.fetch(req.url(),{method,headers,body:req.postDataBuffer()||undefined,redirect:'manual'});
    const body=Buffer.from(await response.arrayBuffer());
    if(isAsset)reads.push({p,status:response.status,sha:sha(body),bytes:body.length});
    if(method==='PUT')writes.push({p,status:response.status});
    return route.fulfill({status:response.status,headers:Object.fromEntries(response.headers),body});
   }
   let file=resolve(dist,'.'+decodeURIComponent(p));if(!file.startsWith(dist+sep))return route.abort();
   try{if((await stat(file)).isDirectory())file=resolve(file,'index.html');return route.fulfill({path:file});}catch{return route.fulfill({status:404,body:'Not compiled in fixture'});}
  });
  return c;
 };
 const c=await context({reducedMotion:'reduce'}),page=await c.newPage();page.on('pageerror',e=>errors.push(e.message));
 await page.goto(origin+'/app/?invitation='+id);await expect(page.locator('#draft-form [name="title"]')).toHaveValue(title);
 await expect(page.locator('#private-preview')).toHaveAttribute('href',preview);
 reads.length=0;const open=page.waitForEvent('popup');await page.locator('#private-preview').click();const popup=await open;
 popup.on('pageerror',e=>errors.push(e.message));await popup.waitForURL(origin+preview);
 await expect(popup.locator('h1')).toHaveText(names);await expect(popup.locator('#nv-details')).toContainText(venue);
 await expect(popup.locator('#nv-section-story-one')).toContainText(visibleStory);
 await expect(popup.locator('#nv-section-hidden-story')).toHaveCount(0);
 await expect(popup.locator('#nv-event-hidden-function')).toHaveCount(0);
 await expect(popup.locator('#nv-event-function-one')).toContainText('Asia/Kolkata');
 const skip=popup.locator('.nv-skip');await expect(skip).toHaveAttribute('href','#nv-details');
 for(const width of [320,390,1440]){
  await popup.setViewportSize({width,height:844});
  assert.equal(await popup.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  await expect(skip).toBeVisible();await expect(popup.locator('h1')).toHaveText(names);
 }
 for(const a of Object.values(NAADU_ART)){
  const path=assetUrl(id,saved.version,a),img=popup.locator('img[src="'+path+'"]');await expect(img).toHaveCount(1);await img.scrollIntoViewIfNeeded();
  await expect.poll(()=>img.evaluate(x=>[x.complete,x.naturalWidth,x.naturalHeight])).toEqual([true,506,506]);
  assert.ok(reads.some(r=>r.p===path&&r.status===200&&r.sha===a.sha256&&r.bytes===a.bytes),JSON.stringify(reads));
 }
 // Focused actual integrated controls only; #65 already tested all animations.
 await popup.setViewportSize({width:390,height:844});
 const ticket=popup.locator('[data-ticket-open]');await expect(ticket).toBeVisible();await ticket.focus();await ticket.press('Enter');
 await expect(popup.locator('[data-ticket-replay]')).toBeVisible();
 await expect(popup.locator('[data-ticket-replay]')).toBeFocused();
 await popup.locator('[data-bus-toggle]').click();await expect(popup.locator('[data-bus-date]')).toContainText('7 April 2031');
 await popup.locator('[data-sip-button]').click();await expect(popup.locator('[data-chai]')).toHaveAttribute('data-sip','1');
 const scratch=popup.locator('[data-scratch-show]');await expect(scratch).toBeVisible();await scratch.focus();await scratch.press('Enter');
 await expect(popup.locator('[data-scratch-date]')).toBeFocused();
 assert.equal(writes.length,0);
 await popup.close();
 const noJs=await context({javaScriptEnabled:false}),np=await noJs.newPage();
 await np.goto(origin+preview);await expect(np.locator('h1')).toHaveText(names);await expect(np.locator('#nv-details')).toContainText(venue);
 await expect(np.locator('[data-ticket-open]')).toBeHidden();await expect(np.locator('[data-bus-date]')).toBeVisible();
 await expect(np.locator('.nv-skip')).toHaveAttribute('href','#nv-details');await np.close();
 // Missing/tampered retained artwork must not emit HTML or asset bytes.
 const a=NAADU_ART.hero,key='naadu-scene-v5/'+a.sha256;
 await art.put(key,Buffer.alloc(a.bytes));
 try{for(const path of [preview,assetUrl(id,saved.version,a)]){
   const invalid=await own(on,path);assert.equal(invalid.status,409);assert.equal((await invalid.arrayBuffer()).byteLength,0);
 }}finally{await art.put(key,bytesBySha.get(a.sha256));}
 assert.equal(await readHtml(on),html); // exact deterministic previous selected view
 // Actual ordinary owner edit while old fixture selection remains pinned.
 const waiting=page.waitForResponse(r=>new URL(r.url()).pathname===api&&r.request().method()==='PUT');
 await page.locator('#draft-form [name="title"]').fill(laterTitle);const response=await waiting;assert.equal(response.status(),200);
 const changed=await response.json();assert.equal(changed.version,saved.version+1);assert.equal(changed.draft.title,laterTitle);assert.equal(changed.draft._versions,undefined);
 await expect(page.locator('#save-state')).toHaveText('Saved');assert.deepEqual(writes,[{p:api,status:200}]);
 for(const path of [preview,...paths]){const stale=await own(on,path);assert.equal(stale.status,404);assert.equal((await stale.arrayBuffer()).byteLength,0);}
 const next=await readHtml(ordinary);assert.ok(next.includes(laterTitle)&&!next.includes('data-naadu-v5'));
 const detail=await json(await own(ordinary,api),200);assert.deepEqual(detail.draft,changed.draft);
 for(const table of ['media','payment_orders','payment_captures','entitlements','publication_jobs','publication_live','preview_grants','revisions'])assert.equal((await db.prepare('SELECT count(*) n FROM '+table).first()).n,0,table);
 assert.deepEqual((await db.prepare('SELECT * FROM local_naadu_v5_preview_fixture_scope').all()).results,[{slot:1,owner_id:host.id,invitation_id:id,draft_version:saved.version}]);
 assert.deepEqual(errors,[]);assert.deepEqual(unexpected,[]);assert.deepEqual(outside,[]);
 t.diagnostic('Native verified owner, actual saved V1 draft and normal private preview click, isolated original V5 fixture only: four exact repo assets, current fields and interaction/JS-off fallback, tampered/missing/foreign/stale denial, unchanged V1 pins and no actual provider/guest/publication/rights claim.');
});
