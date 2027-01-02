import assert from 'node:assert/strict';
import {INVITATION_TEMPLATES} from '../workers/shared/invitations.mjs';
import {randomBytes,randomUUID} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {resolve} from 'node:path';
import {test} from 'node:test';
import {build} from 'esbuild';
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
import {chromium,expect} from '@playwright/test';
import {readAuthEmail} from '../workers/application/auth-email.mjs';

// AT-F03: ordinary verified owner, native independent no-script guest fallback.
// Synthetic provider fixture only; no external requests or production data.
const origin='https://localhost:8788',root=fileURLToPath(new URL('../',import.meta.url));
const wrapper=`import app from './workers/application/index.mjs';
import {checkoutFixture} from './tests/fixtures/checkout-provider.workerd.mjs';
const fixture=checkoutFixture(app);
export default {async fetch(req,env,ctx){
 if(new URL(req.url).pathname==='/__fixture/pay-owned-local-order'&&req.method==='POST'){
  const {session}=await req.json();
  return fixture.fetch(new Request(env.TEST_GATEWAY_ORIGIN+'/__fixture/pay',{method:'POST',headers:{origin:env.TEST_GATEWAY_ORIGIN},body:new URLSearchParams({session})}),env,ctx);
 }
 return fixture.fetch(req,env,ctx);
}};`;

test('AT-F03 published Naadu static event and directions fallback with unavailable optional cover',{timeout:120000},async t=>{
 const bindings={APP_ORIGIN:origin,APP_ENV:'development',AUTH_LOCAL_DEV:'true',AUTH_EMAIL_MODE:'capture',
  BETTER_AUTH_SECRET:randomBytes(36).toString('hex'),AUTH_EMAIL_OUTBOX_KEY:randomBytes(36).toString('hex'),
  CASHFREE_MODE:'sandbox',CASHFREE_CLIENT_ID:'local-checkout-fixture',CASHFREE_CLIENT_SECRET:'local-checkout-fixture-secret',
  PAYMENT_PRICE_PAISA:'12345',MAX_UPLOAD_BYTES:'1048576',MAX_IMAGE_DIMENSION:'2048',MAX_IMAGES_PER_INVITATION:'8',PUBLIC_ASSET_ORIGIN:'https://assets.example.test',TEST_GATEWAY_ORIGIN:'https://gateway.fixture.invalid'};
 const {outputFiles}=await build({stdin:{contents:wrapper,resolveDir:root},bundle:true,write:false,platform:'browser',format:'esm',conditions:['workerd','worker','module'],external:['node:*','cloudflare:*']});
 const outbound=[],unexpected=[],pageErrors=[];let runtime,browser,guestContext;
 t.after(async()=>{
  // Browser route handlers must stop before the fixture Worker is disposed.
  try{for(const c of [guestContext])if(c){await Promise.all(c.pages().map(p=>p.close()));await c.unrouteAll({behavior:'wait'});await c.close();}}
  finally{try{await browser?.close();}finally{await runtime?.dispose();assert.deepEqual(outbound,[]);}}
 });
 runtime=new Miniflare(convertV4MiniflareOptions({workers:[
  {name:'app-fixture',compatibilityDate:'2026-12-10',compatibilityFlags:['nodejs_compat'],modules:[{type:'ESModule',path:'application.mjs',contents:outputFiles[0].text}],bindings,d1Databases:['DB'],r2Buckets:{DRAFTS:'owned',PUBLISHED_HTML:'live',PUBLIC_ASSETS:'assets'},outboundService:'no-egress'},
  {name:'guest-fixture',compatibilityDate:'2026-12-10',modules:[{type:'ESModule',path:'delivery.mjs',contents:await readFile(resolve(root,'workers/delivery/index.mjs'),'utf8')}],r2Buckets:{PUBLISHED_HTML:'live'},outboundService:'no-egress'},
  {name:'no-egress',compatibilityDate:'2026-12-10',modules:true,script:'export default {fetch(request,env){return env.RECORD.fetch(request)}}',serviceBindings:{RECORD(request){outbound.push(new URL(request.url).hostname);return new Response(null,{status:502});}}}
 ]}));
 const app=await runtime.getWorker('app-fixture'),guest=await runtime.getWorker('guest-fixture'),db=await runtime.getD1Database('DB','app-fixture');
 for(const name of ['0001_auth.sql','0002_invitations.sql','0003_payments.sql','0004_publication.sql','0005_hosting.sql','0006_commerce.sql']){
  const sql=await readFile(resolve(root,'workers/application/migrations',name),'utf8');
  await db.batch(sql.replace(/^\s*--.*$/gm,'').split(';').map(x=>x.trim()).filter(Boolean).map(x=>db.prepare(x)));
 }
 const json=async(r,code)=>{assert.equal(r.status,code,await r.clone().text());return r.json();};
 const post=(path,data,cookie)=>app.fetch(origin+path,{method:'POST',redirect:'manual',headers:{origin,'content-type':'application/json',...(cookie?{cookie}:{})},body:JSON.stringify(data)});
 const email='fictional-f03-owner@example.invalid',password='Fictional-'+randomBytes(20).toString('hex');
 await json(await post('/api/auth/sign-up/email',{name:'Fictional F03 owner',email,password}),200);
 const captured=await db.prepare("SELECT * FROM auth_email_outbox WHERE purpose='verify'").first();
 const mail=await readAuthEmail(bindings,captured);assert.equal(mail.email,email);assert.equal(new URL(mail.url).origin,origin);
 const verified=await app.fetch(mail.url,{redirect:'manual'});assert.ok([302,303].includes(verified.status));await verified.body?.cancel();
 const login=await post('/api/auth/sign-in/email',{email,password});assert.equal(login.status,200);
 const cookie=login.headers.getSetCookie().find(h=>h.startsWith('__Secure-better-auth.session_token=')).split(';')[0];await login.body?.cancel();
 const session=await json(await app.fetch(origin+'/api/auth/get-session',{headers:{cookie}}),200);assert.equal(session.user.emailVerified,true);assert.equal(session.user.email,email);
 const created=await json(await post('/api/invitations',{templateId:'naadu'},cookie),201),api='/api/invitations/'+created.id;
 // Same existing synthetic one-pixel PNG used by local native media tests.
 const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGOQy9sHAAH4AUsjwV/pAAAAAElFTkSuQmCC','base64');
 const cover=await json(await app.fetch(origin+api+'/uploads',{method:'POST',headers:{origin,cookie,'content-type':'image/png'},body:png}),201);
 const title='Fictional static celebration',date='2028-02-29',time='16:30',venue='Fictional community hall',address='Fictional avenue 10',directions='https://directions.example.invalid/fictional';
 const draft={...created.draft,title,celebrants:'Fictional hosts',eventDate:date,eventTime:time,venue,address,mapUrl:directions,coverImageAssetId:cover.id,coverImageAlt:'Optional fictional cover'};
 const saved=await json(await app.fetch(origin+api,{method:'PUT',headers:{origin,cookie,'content-type':'application/json'},body:JSON.stringify({version:created.version,draft})}),200);
 assert.equal(saved.draft.mapUrl,directions);assert.equal(saved.draft.venue,venue);assert.equal(saved.draft.coverImageAssetId,cover.id);
 const record=await db.prepare('SELECT public_id FROM invitations WHERE id=?').bind(created.id).first(),path='/i/'+record.public_id+'/',url=origin+path;
 const order=await json(await post(api+'/orders',{customerPhone:'9000000000'},cookie),200),paid=await post('/__fixture/pay-owned-local-order',{session:order.paymentSessionId});
 assert.equal(paid.status,303);await paid.body?.cancel();assert.equal((await json(await post('/api/orders/'+order.orderId,{},cookie),200)).entitled,true);
 assert.equal((await guest.fetch(url)).status,404);await json(await post('/__fixture/run-publication',{}),200);
 const published=await guest.fetch(url);assert.equal(published.status,200);const html=await published.text(),etag=published.headers.get('etag');assert.ok(etag);assert.ok(!/<script\b|<canvas\b|<webgl\b/i.test(html),'current published renderer deliberately uses no scripts or graphics context');
 const publicCover=await runtime.getR2Bucket('PUBLIC_ASSETS','app-fixture');const objects=await publicCover.list();assert.equal(objects.objects.length,1);
 const asset=await publicCover.get(objects.objects[0].key);assert.deepEqual(Buffer.from(await asset.arrayBuffer()),png);
 const assetURL='https://assets.example.test/'+asset.key;assert.ok(html.includes(assetURL));assert.ok(!html.includes('/api/invitations/'));
 assert.ok(process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE);browser=await chromium.launch({executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE,args:['--no-sandbox','--disable-dev-shm-usage','--mute-audio']});
 const widths=[320,390,1440];
 for(const width of widths){
  const context=await browser.newContext({viewport:{width,height:844},javaScriptEnabled:false,reducedMotion:'reduce',serviceWorkers:'block'});
  guestContext=context;
  const page=await context.newPage(),blocked=[],clicked=[],delivered=[];
  page.on('pageerror',e=>pageErrors.push(e.message));
  await context.route('**/*',async route=>{
   const request=route.request(),u=new URL(request.url());
   if(u.href===assetURL&&request.resourceType()==='image'){blocked.push(u.href);return route.abort('failed');}
   if(u.href===directions&&request.isNavigationRequest()&&request.method()==='GET'){clicked.push(u.href);return route.abort('blockedbyclient');}
   if(u.origin!==origin||u.pathname!==path||u.search||request.method()!=='GET'){unexpected.push(request.method()+' '+u.href);return route.abort();}
   // Intentionally delayed local guest document; not an agreed reference
   // network benchmark or device measurement.
   await new Promise(resolve=>setTimeout(resolve,350));
   const response=await guest.fetch(request.url());delivered.push(response.status);
   return route.fulfill({status:response.status,headers:Object.fromEntries(response.headers),body:Buffer.from(await response.arrayBuffer())});
  });
  const started=Date.now(),response=await page.goto(url);assert.equal(response.status(),200);assert.equal(response.headers()['etag'],etag);assert.ok(Date.now()-started>=350);
  assert.deepEqual(delivered,[200]);await expect.poll(()=>blocked.length).toBe(1);assert.deepEqual(blocked,[assetURL]);
  assert.deepEqual(await context.cookies(),[]);await expect(page.getByRole('heading',{name:title,exact:true})).toBeVisible();
  await expect(page.locator('time[datetime="'+date+'"]')).toBeVisible();await expect(page.locator('time[datetime="'+time+'"]')).toBeVisible();
  await expect(page.getByText(venue,{exact:false})).toBeVisible();await expect(page.getByText(address,{exact:false})).toBeVisible();
  await expect(page.getByRole('img',{name:'Optional fictional cover',exact:true})).toHaveCount(1);
  assert.equal(await page.getByRole('img',{name:'Optional fictional cover',exact:true}).evaluate(img=>img.complete&&img.naturalWidth===0),true);
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),width);
  // Actual keyboard access: skip anchor first, then plain directions link.
  await page.keyboard.press('Tab');const skip=page.getByRole('link',{name:'Skip to invitation',exact:true});
  await expect(skip).toBeFocused();await expect(skip).toHaveAttribute('href','#invitation');await page.keyboard.press('Enter');
  await expect(page).toHaveURL(url+'#invitation');
  const link=page.getByRole('link',{name:'Get directions',exact:true});await expect(link).toBeVisible();await expect(link).toHaveAttribute('href',directions);await expect(link).toHaveAttribute('rel','noopener noreferrer');
  await link.focus();await expect(link).toBeFocused();await page.keyboard.press('Enter');await expect.poll(()=>clicked.length).toBe(1);assert.deepEqual(clicked,[directions]);
  await Promise.all(context.pages().map(p=>p.close()));await context.unrouteAll({behavior:'wait'});await context.close();guestContext=undefined;
 }
 // Exercise every catalogue renderer through the native order, publication
 // and anonymous delivery Workers. This uses only the local transport above.
 const deliveredDesigns=new Set(['naadu']);
 guestContext=await browser.newContext({javaScriptEnabled:false,viewport:{width:390,height:844}});
 const reader=await guestContext.newPage();
 let publicUrl;
 await guestContext.route('**/*',async route=>{
  if(route.request().url()!==publicUrl || route.request().method()!=='GET'){
   unexpected.push(new URL(route.request().url()).pathname);
   return route.abort();
  }
  const response=await guest.fetch(publicUrl);
  return route.fulfill({status:response.status,headers:Object.fromEntries(response.headers),body:Buffer.from(await response.arrayBuffer())});
 });
 const catalogue=await json(await app.fetch(origin+'/api/templates',{headers:{cookie}}),200);
 for(const {id:templateId,name} of catalogue.templates){
  if(templateId==='naadu')continue;
  const item=await json(await post('/api/invitations/create-intent',{
   templateId,expectedOwnerId:session.user.id,createIntentId:randomUUID()
  },cookie),201);
  const endpoint='/api/invitations/'+item.id;
  const wording=name+' · ಅಕ್ಷಯ · Café · e\u0301';
  const content={...item.draft,title:wording,celebrants:'Fictional hosts',eventDate:date,eventTime:time,venue,address,mapUrl:directions};
  const ack=await json(await app.fetch(origin+endpoint,{method:'PUT',headers:{origin,cookie,'content-type':'application/json'},
   body:JSON.stringify({version:item.version,draft:content})}),200);
  assert.equal(ack.draft.title,wording);
  const checkout=await json(await post(endpoint+'/orders',{customerPhone:'9000000000'},cookie),200);
  const receipt=await post('/__fixture/pay-owned-local-order',{session:checkout.paymentSessionId});
  assert.equal(receipt.status,303);await receipt.body?.cancel();
  assert.equal((await json(await post('/api/orders/'+checkout.orderId,{},cookie),200)).entitled,true);
  await json(await post('/__fixture/run-publication',{}),200);
  const publication=await json(await app.fetch(origin+endpoint+'/publication',{headers:{cookie}}),200);
  assert.equal(publication.liveGeneration,1,templateId);
  publicUrl=new URL(publication.url,origin).href;
  assert.equal(new URL(publicUrl).origin,origin);
  assert.equal((await reader.goto(publicUrl)).status(),200);
  await expect(reader.locator('html')).toHaveAttribute('data-template',templateId);
  await expect(reader.locator('h1')).toHaveText(wording);
  await expect(reader.locator('form,script,input[name*=attendance i]')).toHaveCount(0);
  await expect(reader.getByRole('link',{name:'Get directions',exact:true})).toHaveAttribute('href',directions);
  assert.ok(await reader.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),templateId);
  deliveredDesigns.add(templateId);
 }
 assert.deepEqual([...deliveredDesigns].sort(),Object.keys(INVITATION_TEMPLATES).sort());
 assert.deepEqual(await guestContext.cookies(),[]);
 t.diagnostic('Anonymous no-script delivery verified for '+deliveredDesigns.size+' catalogue designs');
 const unchanged=await guest.fetch(url);assert.equal(unchanged.status,200);assert.equal(unchanged.headers.get('etag'),etag);assert.equal(await unchanged.text(),html);
 assert.equal((await db.prepare('SELECT count(*) AS n FROM payment_orders WHERE invitation_id=?').bind(created.id).first()).n,1);
 assert.deepEqual(unexpected,[]);assert.deepEqual(pageErrors,[]);
 t.diagnostic('AT-F03 local partial: actual independent published static guest across 320/390/1440 no-JS viewport, one blocked optional cover and delayed response; essential date/time/venue/address and keyboard skip/directions remained usable. No mounted contact/share or WebGL opening in this renderer; reference-device/hosted not run.');
});
