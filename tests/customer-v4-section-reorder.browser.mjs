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

// AT-A05 bounded targeted local proof. Existing customer editor, private
// V4 preview, genuine disposable native Worker/D1, and a separate synthetic
// publication parity case using the existing no-egress checkout fixture.
const root=fileURLToPath(new URL('../',import.meta.url));
const dist=resolve(root,'dist'),origin='https://localhost:8788';
const textSection=(id,title,enabled=true)=>({id,type:'text',title,text:'Fictional '+title,enabled});
const seed=[textSection('first','Arrival note'),textSection('move','Private note',false),textSection('third','Programme note'),textSection('fourth','Departure note')];

for(const publish of [false,true])test('AT-A05 V4 native section reorder persists through pointer, keyboard and emulated touch ('+(publish?'with isolated same-link publication':'private only')+')',{timeout:120000},async t=>{
 const bindings={
  APP_ORIGIN:origin,APP_ENV:'development',AUTH_LOCAL_DEV:'true',AUTH_EMAIL_MODE:'capture',
  BETTER_AUTH_SECRET:randomBytes(36).toString('hex'),AUTH_EMAIL_OUTBOX_KEY:randomBytes(36).toString('hex'),
  INVITATION_NAVIGATION_RELEASE:JSON.stringify({version:4,approvalRef:'fixture-reviewed',effectiveAt:1,templates:['classic-ivory']}),
  ...(publish?{CASHFREE_MODE:'sandbox',CASHFREE_CLIENT_ID:'local-checkout-fixture',CASHFREE_CLIENT_SECRET:'local-checkout-fixture-secret',PAYMENT_PRICE_PAISA:'12345',PUBLIC_ASSET_ORIGIN:'https://assets.example.test',TEST_GATEWAY_ORIGIN:'https://gateway.fixture.invalid'}:{})
 };
 const {outputFiles}=await build({...(publish?{stdin:{contents:`import app from './workers/application/index.mjs';import {checkoutFixture} from './tests/fixtures/checkout-provider.workerd.mjs';const fixture=checkoutFixture(app);
 export default {async fetch(req,env,ctx){if(new URL(req.url).pathname==='/__fixture/pay-owned-local-order'&&req.method==='POST'){const {session}=await req.json();return fixture.fetch(new Request(env.TEST_GATEWAY_ORIGIN+'/__fixture/pay',{method:'POST',headers:{origin:env.TEST_GATEWAY_ORIGIN},body:new URLSearchParams({session})}),env,ctx);}return fixture.fetch(req,env,ctx);}};`,resolveDir:root}}:{entryPoints:[resolve(root,'workers/application/index.mjs')]}),bundle:true,write:false,
  platform:'browser',format:'esm',conditions:['workerd','worker','module'],external:['node:*','cloudflare:*']});
 const outbound=[];
 const runtime=new Miniflare(convertV4MiniflareOptions({workers:[
  {name:'app-fixture',compatibilityDate:'2026-12-10',compatibilityFlags:['nodejs_compat'],
   modules:[{type:'ESModule',path:'application.mjs',contents:outputFiles[0].text}],bindings,d1Databases:['DB'],
   r2Buckets:{DRAFTS:'owned',PUBLISHED_HTML:'live',PUBLIC_ASSETS:'assets'},outboundService:'no-egress'},
  ...(publish?[{name:'guest-fixture',compatibilityDate:'2026-12-10',modules:[{type:'ESModule',path:'delivery.mjs',contents:await readFile(resolve(root,'workers/delivery/index.mjs'),'utf8')}],r2Buckets:{PUBLISHED_HTML:'live'},outboundService:'no-egress'}]:[]),
  {name:'no-egress',compatibilityDate:'2026-12-10',modules:true,
   script:'export default { fetch(request, env) { return env.RECORD.fetch(request); } }',
   serviceBindings:{RECORD(request){outbound.push(new URL(request.url).hostname);return new Response(null,{status:502});}}}
 ]}));
 t.after(async()=>{await runtime.dispose();assert.deepEqual(outbound,[]);});
 const app=await runtime.getWorker('app-fixture'),db=await runtime.getD1Database('DB','app-fixture');
 for(const name of ['0001_auth.sql','0002_invitations.sql','0003_payments.sql','0004_publication.sql',...(publish?['0005_hosting.sql','0006_commerce.sql']:[])]){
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
 const blank=await json(await post('/api/invitations',{templateId:'classic-ivory'},cookie),201);
 const api='/api/invitations/'+blank.id;
 const currentSeed=await json(await app.fetch(origin+api,{method:'PUT',headers:{origin,cookie,'content-type':'application/json'},
  body:JSON.stringify({version:blank.version,draft:{...blank.draft,title:'Fictional section order',sections:seed}})}),200);
 assert.equal(currentSeed.draft._versions.renderer,4);
 const readDraft=async()=>json(await app.fetch(origin+api,{headers:{cookie}}),200);
 let guest,link,originalPublication;
 const guestRead=async()=>{const r=await guest.fetch(origin+link);assert.equal(r.status,200);return {etag:r.headers.get('etag'),html:await r.text()};};
 const promote=async()=>json(await post('/__fixture/run-publication',{}),200);
 if(publish){
  guest=await runtime.getWorker('guest-fixture');
  const order=await json(await post(api+'/orders',{customerPhone:'9000000000'},cookie),200);
  const confirmed=await post('/__fixture/pay-owned-local-order',{session:order.paymentSessionId});
  assert.equal(confirmed.status,303);await confirmed.body?.cancel();
  assert.equal((await json(await post('/api/orders/'+order.orderId,{},cookie),200)).entitled,true);
  await promote();
  const publication=await json(await app.fetch(origin+api+'/publication',{headers:{cookie}}),200);
  link=publication.publicPath;assert.ok(link?.startsWith('/i/'));
  originalPublication=await guestRead();assert.ok(originalPublication.etag);
 }
 assert.ok(process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE,'Use the existing designated Chromium');
 const browser=await chromium.launch({executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE,args:['--no-sandbox','--disable-dev-shm-usage','--mute-audio']});
 t.after(()=>browser.close());
 const context=await browser.newContext({viewport:{width:publish?1440:320,height:844},reducedMotion:'reduce',hasTouch:true});
 t.after(()=>context.close());
 const errors=[],outside=[],writes=[],unexpected=[];
 const page=await context.newPage();page.on('pageerror',error=>errors.push(error.message));
 await context.route('**/*',async route=>{
  const req=route.request(),url=new URL(req.url());
  if(url.origin!==origin){outside.push(url.origin);return route.abort();}
  if(['image','media'].includes(req.resourceType())||/\.(?:mp3|wav|ogg|m4a)$/i.test(url.pathname))return route.abort();
  if(url.pathname.startsWith('/api/')){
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
 const row=id=>page.locator('#section-list > [data-section="'+id+'"]');
 const control=(id,direction)=>row(id).locator('[data-action="section-'+direction+'"]');
 const order=()=>rows.evaluateAll(nodes=>nodes.map(x=>x.dataset.section));
 const status=page.locator('#section-move-status');
 const save=async expected=>{
  await page.getByRole('button',{name:'Save changes',exact:true}).click();
  await expect(page.locator('#save-state')).toHaveText('Saved');
  const record=await readDraft(),stored=await db.prepare('SELECT draft_version AS version,draft FROM invitations WHERE id=?').bind(blank.id).first();
  assert.equal(record.version,stored.version);assert.deepEqual(record.draft,JSON.parse(stored.draft));
  assert.deepEqual(record.draft.sections.map(x=>x.id),expected);
  const original=new Map(currentSeed.draft.sections.map(x=>[x.id,x]));
  for(const item of record.draft.sections)assert.deepEqual(item,original.get(item.id));
  return record;
 };
 const boundary=async(expected,{attempt=false}={})=>{
  const top=expected[0],bottom=expected.at(-1),first=control(top,'up'),last=control(bottom,'down');
  const firstMessage='This is the first section. It cannot move up.',lastMessage='This is the last section. It cannot move down.';
  await expect(first).toBeDisabled();await expect(last).toBeDisabled();
  await expect(first).toHaveAccessibleDescription(firstMessage);await expect(last).toHaveAccessibleDescription(lastMessage);
  await expect(row(top).getByText(firstMessage,{exact:true})).toBeVisible();
  await expect(row(bottom).getByText(lastMessage,{exact:true})).toBeVisible();
  for(const id of expected.slice(1,-1)){await expect(control(id,'up')).toBeEnabled();await expect(control(id,'down')).toBeEnabled();
   await expect(control(id,'up')).toHaveAccessibleDescription('');await expect(control(id,'down')).toHaveAccessibleDescription('');}
  await expect(control(top,'down')).toBeEnabled();await expect(control(bottom,'up')).toBeEnabled();
  const before=await readDraft(),count=writes.length;
  if(attempt){
   for(const disabled of [first,last]){
    await disabled.scrollIntoViewIfNeeded();const box=await disabled.boundingBox();assert.ok(box);
    await page.mouse.click(box.x+box.width/2,box.y+box.height/2);
   }
   await page.waitForTimeout(800);
   assert.deepEqual(await order(),expected);assert.equal(writes.length,count);
   assert.deepEqual(await readDraft(),before);const stored=await db.prepare('SELECT draft_version AS version,draft FROM invitations WHERE id=?').bind(blank.id).first();assert.equal(stored.version,before.version);assert.deepEqual(JSON.parse(stored.draft),before.draft);
  }
 };
 assert.deepEqual(await order(),['first','move','third','fourth']);
 await boundary(['first','move','third','fourth'],{attempt:true});
 // A real pointer activation, followed by two repeated keyboard activations.
 await control('move','down').click();
 assert.deepEqual(await order(),['first','third','move','fourth']);
 await expect(status).toHaveText('Section moved to position 3 of 4.');
 await expect(control('move','down')).toBeFocused();
 await save(['first','third','move','fourth']);
 await control('move','down').focus();await page.keyboard.press('Enter');
 assert.deepEqual(await order(),['first','third','fourth','move']);
 await expect(status).toHaveText('Section moved to position 4 of 4.');
 await expect(control('move','down')).toBeDisabled();await expect(control('move','up')).toBeFocused();
 await boundary(['first','third','fourth','move']);
 await page.keyboard.press('Enter');
 assert.deepEqual(await order(),['first','third','move','fourth']);
 await expect(control('move','up')).toBeFocused();
 // The same native control can be operated using an emulated touch pointer.
 await control('first','down').tap();
 const expected=['third','first','move','fourth'];
 assert.deepEqual(await order(),expected);
 await expect(status).toHaveText('Section moved to position 2 of 4.');
 const saved=await save(expected);assert.ok(saved.version>currentSeed.version);
 await page.reload();await expect(rows).toHaveCount(4);assert.deepEqual(await order(),expected);
 await expect(row('move').getByLabel('Show this section')).not.toBeChecked();
 assert.deepEqual(await readDraft(),saved);
 await boundary(expected,{attempt:true});
 assert.ok(writes.length>0);assert.equal(new Set(saved.draft.sections.map(x=>x.id)).size,4);
 // Parse the actual ordinary private preview markup without navigating or
 // requesting any referenced media; generated V4 targets follow saved order.
 const response=await app.fetch(origin+'/preview/'+blank.id+'/',{headers:{cookie}});
 assert.equal(response.status,200);const markup=await response.text();
 const visible=expected.filter(id=>id!=='move').map(id=>'guest-section-'+id);
 const parsed=await page.evaluate(html=>{
  const doc=new DOMParser().parseFromString(html,'text/html');
  const ids=[...doc.querySelectorAll('[id]')].map(x=>x.id);
  return {ids,sections:[...doc.querySelectorAll('section[id^="guest-section-"]')].map(x=>x.id),
   targets:[...doc.querySelectorAll('a[href^="#guest-section-"]')].map(x=>x.getAttribute('href').slice(1))};
 },markup);
 assert.deepEqual(parsed.sections,visible);assert.deepEqual(parsed.targets,visible);
 for(const id of parsed.targets)assert.equal(parsed.ids.filter(x=>x===id).length,1);
 assert.ok(!parsed.ids.includes('guest-section-move'));assert.ok(!markup.includes('Fictional Private note'));
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true);
 if(publish){
  // Signed-out guest sees only the old order until explicit same-link promotion.
  assert.deepEqual(await guestRead(),originalPublication);
  const publicContext=await browser.newContext({viewport:{width:390,height:844},reducedMotion:'reduce',javaScriptEnabled:false,serviceWorkers:'block'});
  t.after(()=>publicContext.close());
  const publicPage=await publicContext.newPage();publicPage.on('pageerror',e=>errors.push(e.message));
  await publicContext.route('**/*',async route=>{
   const req=route.request(),url=new URL(req.url());
   if(['image','media'].includes(req.resourceType()))return route.abort();
   if(url.origin!==origin||url.pathname!==link||url.search||req.method()!=='GET'){unexpected.push(req.method()+' '+url.pathname);return route.abort();}
   const res=await guest.fetch(req.url());
   return route.fulfill({status:res.status,headers:Object.fromEntries(res.headers),body:Buffer.from(await res.arrayBuffer())});
  });
  const guestOrder=async expectedIds=>{
   assert.deepEqual(await publicContext.cookies(),[]);
   await publicPage.goto('about:blank');assert.equal((await publicPage.goto(origin+link)).status(),200);
   const nav=publicPage.getByRole('navigation',{name:'Invitation sections',exact:true});
   const ids=expectedIds.map(id=>'guest-section-'+id);
   assert.deepEqual(await publicPage.locator('section[id^="guest-section-"]').evaluateAll(nodes=>nodes.map(x=>x.id)),ids);
   assert.deepEqual(await nav.getByRole('link').evaluateAll(nodes=>nodes.map(x=>x.getAttribute('href'))),ids.map(id=>'#'+id));
   await publicPage.keyboard.press('Tab');
   assert.equal(await publicPage.evaluate(()=>document.activeElement?.getAttribute('href')),'#invitation');
   for(const id of ids){await publicPage.keyboard.press('Tab');assert.equal(await publicPage.evaluate(()=>document.activeElement?.getAttribute('href')),'#'+id);}
   await publicPage.keyboard.press('Enter');assert.equal(new URL(publicPage.url()).hash,'#'+ids.at(-1));
   assert.equal(await publicPage.evaluate(()=>document.activeElement?.id),ids.at(-1));
   for(const id of ids)assert.equal(await publicPage.locator('[id="'+id+'"]').count(),1);
   assert.equal(await publicPage.locator('#guest-section-move').count(),0);
   assert.equal(await publicPage.getByText('Fictional Private note',{exact:true}).count(),0);
   assert.equal(await publicPage.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true);
  };
  for(const width of [320,1440]){await publicPage.setViewportSize({width,height:844});await guestOrder(seed.filter(x=>x.enabled).map(x=>x.id));}
  await json(await post(api+'/publish',{idempotencyKey:'native-reorder-parity'},cookie),202);await promote();
  assert.equal((await json(await app.fetch(origin+api+'/publication',{headers:{cookie}}),200)).publicPath,link);
  const next=await guestRead();assert.notEqual(next.etag,originalPublication.etag);
  for(const width of [320,1440]){await publicPage.setViewportSize({width,height:844});await guestOrder(expected.filter(id=>id!=='move'));}
  const stale=await guest.fetch(origin+link,{headers:{'if-none-match':originalPublication.etag}});assert.equal(stale.status,200);assert.equal(stale.headers.get('etag'),next.etag);assert.equal(await stale.text(),next.html);
  assert.deepEqual(await readDraft(),saved);
  assert.equal((await db.prepare('SELECT count(*) AS n FROM payment_orders').first()).n,1);
  const paymentEvidence=await json(await app.fetch(origin+'/__fixture/evidence'),200);assert.equal(paymentEvidence.creates,1);assert.equal(paymentEvidence.confirmations,1);
  t.diagnostic('Separate signed-out guest, prior order retained until explicit promotion, same stable link and new accessible published order; one synthetic order and confirmation.');
 }else assert.equal((await db.prepare('SELECT count(*) AS n FROM payment_orders').first()).n,0);
 assert.deepEqual(unexpected,[]);assert.deepEqual(errors,[]);assert.deepEqual(outside,[]);
 t.diagnostic('Actual local V4 saved order, stable identity, hidden omission and private-preview generated navigation targets: '+visible.join(', '));
});
