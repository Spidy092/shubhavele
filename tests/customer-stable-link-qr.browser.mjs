import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import {readFile,stat,mkdtemp,rm} from 'node:fs/promises';
import {createServer} from 'node:https';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {tmpdir} from 'node:os';
import {fileURLToPath} from 'node:url';
import {resolve,sep} from 'node:path';
import {test} from 'node:test';
import {build} from 'esbuild';
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
import {chromium,expect} from '@playwright/test';
import jsQR from 'jsqr';
import {readAuthEmail} from '../workers/application/auth-email.mjs';

// AT-E02: ordinary verified owner, actual local application and R2-only guest.
// Synthetic provider fixture only; no external requests or production data.
const root=fileURLToPath(new URL('../',import.meta.url));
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

test('AT-E02 local stable owner QR and opaque guest identity across explicit title/date republish',{timeout:120000},async t=>{
 const temp=await mkdtemp(resolve(tmpdir(),'shubhavele-e02-tls-'));
 const key=resolve(temp,'key.pem'),cert=resolve(temp,'cert.pem');
 await promisify(execFile)('openssl',['req','-x509','-nodes','-newkey','rsa:2048','-days','1','-subj','/CN=localhost','-addext','subjectAltName=DNS:localhost,IP:127.0.0.1','-keyout',key,'-out',cert]);
 const server=createServer({key:await readFile(key),cert:await readFile(cert)});
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 const origin='https://127.0.0.1:'+server.address().port;
 const bindings={APP_ORIGIN:origin,APP_ENV:'development',AUTH_LOCAL_DEV:'true',AUTH_EMAIL_MODE:'capture',
  BETTER_AUTH_SECRET:randomBytes(36).toString('hex'),AUTH_EMAIL_OUTBOX_KEY:randomBytes(36).toString('hex'),
  CASHFREE_MODE:'sandbox',CASHFREE_CLIENT_ID:'local-checkout-fixture',CASHFREE_CLIENT_SECRET:'local-checkout-fixture-secret',
  PAYMENT_PRICE_PAISA:'12345',PUBLIC_ASSET_ORIGIN:'https://assets.example.test',TEST_GATEWAY_ORIGIN:'https://gateway.fixture.invalid'};
 const {outputFiles}=await build({stdin:{contents:wrapper,resolveDir:root},bundle:true,write:false,platform:'browser',format:'esm',conditions:['workerd','worker','module'],external:['node:*','cloudflare:*']});
 let qrSocketReads=0;
 const outbound=[],outside=[],unexpected=[],pageErrors=[],writes=[];let runtime,browser,ownerContext,guestContext,qrContext;
 t.after(async()=>{
  // Browser route handlers must stop before the fixture Worker is disposed.
  try{for(const c of [ownerContext,guestContext,qrContext])if(c){await Promise.all(c.pages().map(p=>p.close()));await c.unrouteAll({behavior:'wait'});await c.close();}}
  finally{try{await browser?.close();}finally{await new Promise(resolve=>{server.close(resolve);server.closeAllConnections();});await runtime?.dispose();await rm(temp,{recursive:true,force:true});assert.deepEqual(outbound,[]);}}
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
 const email='fictional-e02-owner@example.invalid',password='Fictional-'+randomBytes(20).toString('hex');
 await json(await post('/api/auth/sign-up/email',{name:'Fictional E02 owner',email,password}),200);
 const captured=await db.prepare("SELECT * FROM auth_email_outbox WHERE purpose='verify'").first();
 const mail=await readAuthEmail(bindings,captured);assert.equal(mail.email,email);assert.equal(new URL(mail.url).origin,origin);
 const verified=await app.fetch(mail.url,{redirect:'manual'});assert.ok([302,303].includes(verified.status));await verified.body?.cancel();
 const login=await post('/api/auth/sign-in/email',{email,password});assert.equal(login.status,200);
 const cookie=login.headers.getSetCookie().find(h=>h.startsWith('__Secure-better-auth.session_token=')).split(';')[0];await login.body?.cancel();
 const session=await json(await app.fetch(origin+'/api/auth/get-session',{headers:{cookie}}),200);assert.equal(session.user.emailVerified,true);assert.equal(session.user.email,email);
 const created=await json(await post('/api/invitations',{templateId:'naadu'},cookie),201),api='/api/invitations/'+created.id;
 const titleA='Fictional original event Alpha',titleB='Fictional renamed event Beta',dateA='2027-02-03',dateB='2028-02-29';
 const saved=await json(await app.fetch(origin+api,{method:'PUT',headers:{origin,cookie,'content-type':'application/json'},body:JSON.stringify({version:created.version,draft:{...created.draft,title:titleA,eventDate:dateA}})}),200);
 const record=async()=>db.prepare('SELECT id,public_id,template_id,draft_version,draft FROM invitations WHERE id=?').bind(created.id).first();
 const original=await record(),stablePath='/i/'+original.public_id+'/',stableURL=origin+stablePath;
 assert.match(original.public_id,/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/);
 assert.notEqual(original.public_id,created.id);assert.ok(!stablePath.includes('naadu')&&!stablePath.includes('Alpha'));
 // Chromium downloads can bypass Playwright request fulfillment. Serve only
 // this exact authenticated local route through a real ephemeral loopback TLS socket.
 server.on('request',async(req,res)=>{
  try{
   const u=new URL(req.url,origin);
   if(u.origin!==origin||req.headers.host!==new URL(origin).host||u.pathname!==api+'/qr'||u.search||req.method!=='GET'){
    unexpected.push(req.method+' '+u.pathname);return res.writeHead(404).end();
   }
   qrSocketReads++;
   const result=await app.fetch(u.href,{method:'GET',headers:{cookie:req.headers.cookie||'',origin},redirect:'manual'});
   res.writeHead(result.status,Object.fromEntries(result.headers)).end(Buffer.from(await result.arrayBuffer()));
  }catch(e){unexpected.push(String(e));res.writeHead(500).end();}
 });
 const qrResponse=()=>app.fetch(origin+api+'/qr',{headers:{cookie}});
 assert.equal((await qrResponse()).status,404,'no QR before publication');assert.equal((await guest.fetch(stableURL)).status,404);
 const order=await json(await post(api+'/orders',{customerPhone:'9000000000'},cookie),200);
 const paid=await post('/__fixture/pay-owned-local-order',{session:order.paymentSessionId});assert.equal(paid.status,303);await paid.body?.cancel();
 assert.equal((await json(await post('/api/orders/'+order.orderId,{},cookie),200)).entitled,true);
 assert.equal((await qrResponse()).status,404,'paid pending is not a published QR');
 assert.equal((await guest.fetch(stableURL)).status,404,'paid pending is not guest delivery');
 const promote=()=>post('/__fixture/run-publication',{}).then(r=>json(r,200));
 const publication=()=>app.fetch(origin+api+'/publication',{headers:{cookie}}).then(r=>json(r,200));
 assert.ok(process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE,'Use designated existing Chromium');
 browser=await chromium.launch({executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE,args:['--no-sandbox','--disable-dev-shm-usage','--mute-audio']});
 ownerContext=await browser.newContext({viewport:{width:390,height:844},reducedMotion:'reduce',serviceWorkers:'block',acceptDownloads:true,ignoreHTTPSErrors:true});
 const [cookieName,...cookieValue]=cookie.split('=');await ownerContext.addCookies([{name:cookieName,value:cookieValue.join('='),url:origin,secure:true,httpOnly:true,sameSite:'Lax'}]);
 const ownerPage=await ownerContext.newPage();ownerPage.on('pageerror',e=>pageErrors.push(e.message));const dist=resolve(root,'dist');
 await ownerContext.route('**/*',async route=>{
  const req=route.request(),u=new URL(req.url());if(u.origin!==origin){outside.push(u.origin);return route.abort();}
  if(u.pathname===api+'/qr'&&req.method()==='GET')return route.continue();
  if(u.pathname.startsWith('/api/')){
   const expectedWrite=(req.method()==='PUT'&&u.pathname===api)||(req.method()==='POST'&&u.pathname===api+'/publish');
   if(!['GET','HEAD'].includes(req.method())&&!expectedWrite){unexpected.push(req.method()+' '+u.pathname);return route.abort();}
   if(expectedWrite)writes.push({method:req.method(),path:u.pathname,body:req.postDataJSON()});
   const headers={cookie,origin},type=req.headers()['content-type'];if(type)headers['content-type']=type;
   const ctx=req.headers()['x-invitation-context'];if(ctx!==undefined)headers['x-invitation-context']=ctx;
   const res=await app.fetch(req.url(),{method:req.method(),headers,body:req.postDataBuffer()||undefined,redirect:'manual'});
   return route.fulfill({status:res.status,headers:Object.fromEntries(res.headers),body:Buffer.from(await res.arrayBuffer())});
  }
  if(['image','media'].includes(req.resourceType())||/\.(?:mp3|wav|ogg|m4a)$/i.test(u.pathname))return route.abort();
  if(req.method()!=='GET'||u.pathname.startsWith('/i/')||u.pathname.startsWith('/preview/')){unexpected.push(req.method()+' '+u.pathname);return route.abort();}
  let file=resolve(dist,'.'+decodeURIComponent(u.pathname));if(!file.startsWith(dist+sep))return route.abort();
  try{if((await stat(file)).isDirectory())file=resolve(file,'index.html');return route.fulfill({path:file});}catch{return route.fulfill({status:404,body:'Not present in local static fixture'});}
 });
 await ownerPage.goto(origin+'/app/?invitation='+created.id);
 const title=ownerPage.locator('#draft-form [name="title"]'),state=ownerPage.locator('#save-state');
 await expect(title).toHaveValue(titleA);await expect(state).toHaveText('Saved');
 const qr=ownerPage.getByRole('link',{name:'Download invitation QR',exact:true}),permanent=ownerPage.getByRole('link',{name:'Open permanent invitation',exact:true});
 await expect(qr).toHaveCount(0);await expect(permanent).toHaveCount(0);
 await promote();await ownerPage.locator('#refresh-publication').click();
 await expect(qr).toBeVisible();await expect(permanent).toBeVisible();
 assert.equal((await publication()).publicPath,stablePath);assert.equal(await permanent.getAttribute('href'),stableURL);
 qrContext=await browser.newContext({serviceWorkers:'block'});const qrPage=await qrContext.newPage();
 await qrContext.route('**/*',route=>{outside.push(route.request().url());return route.abort();});
 const decode=async svg=>{
  // Rasterize locally generated SVG only; no external requests or user assets.
  const pixels=await qrPage.evaluate(async markup=>{
   const image=new Image();image.src='data:image/svg+xml;charset=utf-8,'+encodeURIComponent(markup);await image.decode();
   const canvas=document.createElement('canvas');canvas.width=384;canvas.height=384;const c=canvas.getContext('2d');
   c.fillStyle='white';c.fillRect(0,0,384,384);c.imageSmoothingEnabled=false;c.drawImage(image,0,0,384,384);
   return Array.from(c.getImageData(0,0,384,384).data);
  },svg);
  const result=jsQR(Uint8ClampedArray.from(pixels),384,384);assert.ok(result,'actual QR must decode');return result.data;
 };
 const download=async()=>{
  assert.equal(new URL(await qr.getAttribute('href'),origin).href,origin+api+'/qr');
  // Existing native catalogue QR test uses the authenticated browser request
  // context. Separate download-click attempts canceled in Chromium; retain
  // that residual rather than claiming a completed file save.
  const browserResponse=await ownerContext.request.get(new URL(await qr.getAttribute('href'),origin).href);
  assert.equal(browserResponse.status(),200);
  assert.match(browserResponse.headers()['content-disposition'],/attachment.*invitation-qr\.svg/);
  const svg=await browserResponse.text();
  const actual=await qrResponse();assert.equal(actual.status,200);assert.match(actual.headers.get('content-type'),/^image\/svg\+xml/);assert.match(actual.headers.get('cache-control'),/private.*no-store/);
  assert.equal(svg,await actual.text(),'owner browser-request QR must be exact authorized route bytes');
  assert.equal(await decode(svg),stableURL);return svg;
 };
 const firstQR=await download();
 guestContext=await browser.newContext({viewport:{width:390,height:844},javaScriptEnabled:false,serviceWorkers:'block'});
 const guestPage=await guestContext.newPage();guestPage.on('pageerror',e=>pageErrors.push(e.message));
 await guestContext.route('**/*',async route=>{
  const req=route.request(),u=new URL(req.url());if(u.origin!==origin){outside.push(u.origin);return route.abort();}
  if(['image','media'].includes(req.resourceType()))return route.abort();
  if(req.method()!=='GET'||u.pathname!==stablePath||u.search){unexpected.push(req.method()+' '+u.pathname);return route.abort();}
  const res=await guest.fetch(req.url());return route.fulfill({status:res.status,headers:Object.fromEntries(res.headers),body:Buffer.from(await res.arrayBuffer())});
 });
 const seeGuest=async(expected,absent,date,absentDate)=>{assert.deepEqual(await guestContext.cookies(),[]);await guestPage.goto('about:blank');const r=await guestPage.goto(await decode(firstQR));assert.equal(r.status(),200);await expect(guestPage.getByRole('heading',{name:expected,exact:true})).toBeVisible();await expect(guestPage.getByText(absent,{exact:true})).toHaveCount(0);await expect(guestPage.locator('time[datetime="'+date+'"]')).toBeVisible();await expect(guestPage.locator('time[datetime="'+absentDate+'"]')).toHaveCount(0);return r.headers()['etag'];};
 const initialTag=await seeGuest(titleA,titleB,dateA,dateB);assert.ok(initialTag);
 // Existing template binding rejects an unsupported switch; no copy route or
 // synthetic switch authority is substituted for the requested in-place switch.
 const unsupportedSwitch=await app.fetch(origin+api,{method:'PUT',headers:{origin,cookie,'content-type':'application/json'},body:JSON.stringify({version:saved.version,draft:{...saved.draft,templateId:'classic-ivory'}})});
 assert.equal(unsupportedSwitch.status,400);assert.deepEqual(await record(),original);
 await title.fill(titleB);await ownerPage.locator('#draft-form [name="eventDate"]').fill(dateB);await expect(state).toHaveText('Saved',{timeout:8000});
 const renamed=await record();assert.equal(renamed.draft_version,saved.version+1);assert.equal(JSON.parse(renamed.draft).title,titleB);assert.equal(JSON.parse(renamed.draft).eventDate,dateB);assert.equal(renamed.public_id,original.public_id);assert.equal(renamed.template_id,original.template_id);
 assert.equal(await download(),firstQR);assert.equal(await seeGuest(titleA,titleB,dateA,dateB),initialTag,'saving does not change QR target contents before republish');
 await expect(ownerPage.locator('#publish')).toHaveText('Republish saved changes');await ownerPage.locator('#publish').click();
 await expect.poll(()=>writes.filter(w=>w.method==='POST').length).toBe(1);
 await expect.poll(async()=>Boolean((await publication()).pending)).toBe(true);
 assert.equal(await seeGuest(titleA,titleB,dateA,dateB),initialTag,'queued republish cannot expose new draft');
 await promote();await ownerPage.locator('#refresh-publication').click();
 await expect(qr).toBeVisible();await expect(permanent).toHaveAttribute('href',stableURL);
 assert.equal(await download(),firstQR);
 const newTag=await seeGuest(titleB,titleA,dateB,dateA);assert.ok(newTag);assert.notEqual(newTag,initialTag);
 const live=await publication();assert.equal(live.publicPath,stablePath);assert.equal(live.publicId,original.public_id);assert.equal(live.liveGeneration,2);
 assert.deepEqual(await record(),renamed,'publication must not rewrite saved draft identity or version');
 assert.equal((await db.prepare('SELECT count(*) AS n FROM payment_orders WHERE invitation_id=?').bind(created.id).first()).n,1);
 assert.equal((await db.prepare('SELECT count(*) AS n FROM entitlements WHERE invitation_id=?').bind(created.id).first()).n,1);
 const counts=await json(await app.fetch(origin+'/__fixture/evidence'),200);assert.equal(counts.creates,1);assert.equal(counts.confirmations,1);
 assert.deepEqual(writes.map(w=>[w.method,w.path]),[['PUT',api],['POST',api+'/publish']]);
 assert.equal(qrSocketReads,3);assert.deepEqual(outside,[]);assert.deepEqual(unexpected,[]);assert.deepEqual(pageErrors,[]);
 // REQ073: actual native owner requests withdrawal. The currently published
 // snapshot remains visible until the queued tombstone is promoted. The UI
 // may open the last currently live link for inspection, not offer copying.
 const copy=ownerPage.locator('#publication-link').getByRole('button',{name:'Copy link',exact:true});
 await expect(copy).toHaveCount(1);
 const withdrawal=await post(api+'/unpublish',{idempotencyKey:'fixture-withdrawal-'+randomBytes(16).toString('hex')},cookie);
 assert.equal(withdrawal.status,202,await withdrawal.clone().text());await withdrawal.body?.cancel();
 const withdrawing=await publication();assert.equal(withdrawing.state,'live');assert.equal(withdrawing.liveGeneration,2);
 assert.equal(withdrawing.pending.kind,'tombstone');assert.equal(withdrawing.pending.generation,3);assert.equal(withdrawing.publicPath,stablePath);
 assert.equal((await qrResponse()).status,404,'existing native QR already denies pending withdrawal');
 assert.equal(await seeGuest(titleB,titleA,dateB,dateA),newTag,'queued withdrawal does not yet change independent guest delivery');
 await ownerPage.locator('#refresh-publication').click();
 await expect(ownerPage.locator('#publication-status')).toContainText('take the invitation offline is pending');
 await expect(copy).toHaveCount(0);
 await expect(qr).toHaveCount(0);await expect(permanent).toHaveCount(0);
 const viewOnly=ownerPage.getByRole('link',{name:'Open current guest link (view only)',exact:true});
 await expect(viewOnly).toHaveAttribute('href',stableURL);
 await expect(ownerPage.locator('#publication-link')).toContainText('Do not share this link while taking the invitation offline.');
 await expect(ownerPage.locator('#publish')).toBeHidden();
 await promote();const removed=await publication();assert.equal(removed.state,'unpublished');assert.equal(removed.liveGeneration,3);assert.equal(removed.publicPath,null);
 assert.equal((await guest.fetch(stableURL)).status,404);assert.equal((await qrResponse()).status,404);
 await ownerPage.locator('#refresh-publication').click();
 await expect(ownerPage.locator('#publication-status')).toContainText('Your invitation is not public');
 await expect(viewOnly).toHaveCount(0);await expect(copy).toHaveCount(0);await expect(qr).toHaveCount(0);
 assert.deepEqual(await record(),renamed);assert.equal((await db.prepare('SELECT count(*) AS n FROM payment_orders WHERE invitation_id=?').bind(created.id).first()).n,1);
 assert.equal((await db.prepare('SELECT count(*) AS n FROM entitlements WHERE invitation_id=?').bind(created.id).first()).n,1);
 assert.deepEqual(writes.map(w=>[w.method,w.path]),[['PUT',api],['POST',api+'/publish']]);
 assert.deepEqual(outside,[]);assert.deepEqual(unexpected,[]);assert.deepEqual(pageErrors,[]);
 t.diagnostic('REQ073 native pending tombstone: view-only, no Copy/QR, independent guest stays live until actual promotion; confirmed withdrawal hides link, one unchanged synthetic order/entitlement.');
 t.diagnostic('AT-E02 local partial: actual owner link SVG response decoded (file-click save not established) to the same opaque URL before and after title/date change and explicit republish; unsupported template switch denied unchanged; signed-out guest served old then new revision; one synthetic order, no duplicate payment.');
});
