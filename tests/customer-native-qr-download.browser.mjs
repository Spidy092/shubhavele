import assert from 'node:assert/strict';
import {randomBytes,createHash,X509Certificate} from 'node:crypto';
import {readFile,stat,mkdtemp,rm} from 'node:fs/promises';
import {createServer as tlsServer} from 'node:https';
import {createServer as httpServer} from 'node:http';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {tmpdir} from 'node:os';
import {fileURLToPath} from 'node:url';
import {resolve,sep,extname} from 'node:path';
import {test} from 'node:test';
import {build} from 'esbuild';
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
import {chromium,expect} from '@playwright/test';
import jsQR from 'jsqr';
import {readAuthEmail} from '../workers/application/auth-email.mjs';

// AT-E02 missing physical-file handoff, not a repeat of stable republish.
// Existing synthetic provider and ordinary independent guest only. No real
// payment, production, third-party content or hosted/physical phone claim.
const root=fileURLToPath(new URL('../',import.meta.url)),dist=resolve(root,'dist');
const types={'.html':'text/html; charset=utf-8','.js':'text/javascript','.mjs':'text/javascript','.css':'text/css','.woff':'font/woff','.woff2':'font/woff2','.svg':'image/svg+xml'};
const wrapper="import app from './workers/application/index.mjs';\nimport {checkoutFixture} from './tests/fixtures/checkout-provider.workerd.mjs';\nconst fixture=checkoutFixture(app);\nexport default {async fetch(req,env,ctx){\n if(new URL(req.url).pathname==='/__fixture/pay-owned-local-order'&&req.method==='POST'){\n  const {session}=await req.json();\n  return fixture.fetch(new Request(env.TEST_GATEWAY_ORIGIN+'/__fixture/pay',{method:'POST',headers:{origin:env.TEST_GATEWAY_ORIGIN},body:new URLSearchParams({session})}),env,ctx);\n }\n return fixture.fetch(req,env,ctx);\n}};";

test('AT-E02 local actual browser download saves exact native authorized QR file without route interception',{timeout:120000},async t=>{
 const temp=await mkdtemp(resolve(tmpdir(),'shubhavele-qr-download-tls-')),key=resolve(temp,'key.pem'),cert=resolve(temp,'cert.pem');
 let runtime,browser,ownerContext,guestContext,server,proxy;const nativeEgress=[],requests=[],serverErrors=[],pageErrors=[],deniedProxyRequests=[];
 t.after(async()=>{
  try{await ownerContext?.close();await guestContext?.close();await browser?.close();}
  finally{
   for(const s of [server,proxy])if(s?.listening)await new Promise(r=>{s.close(r);s.closeAllConnections();});
   await runtime?.dispose();await rm(temp,{recursive:true,force:true});assert.deepEqual(nativeEgress,[]);
  }
 });
 await promisify(execFile)('openssl',['req','-x509','-nodes','-newkey','rsa:2048','-days','1','-subj','/CN=localhost','-addext','subjectAltName=DNS:localhost,IP:127.0.0.1','-keyout',key,'-out',cert]);
 const certBytes=await readFile(cert);
 // Trust ONLY the disposable local leaf SPKI, not arbitrary certificate
 // failures. Chromium download transport is not Playwright request routing.
 const spki=createHash('sha256').update(new X509Certificate(certBytes).publicKey.export({type:'spki',format:'der'})).digest('base64');
 server=tlsServer({key:await readFile(key),cert:certBytes});
 proxy=httpServer((req,res)=>{deniedProxyRequests.push('http-denied');res.writeHead(502).end();});
 proxy.on('connect',(req,socket)=>{deniedProxyRequests.push('connect-denied');socket.end('HTTP/1.1 502 Local fixture denies outward traffic\r\n\r\n');});
 await new Promise(r=>server.listen(0,'127.0.0.1',r));await new Promise(r=>proxy.listen(0,'127.0.0.1',r));
 const origin='https://127.0.0.1:'+server.address().port;
 const bindings={APP_ORIGIN:origin,APP_ENV:'development',AUTH_LOCAL_DEV:'true',AUTH_EMAIL_MODE:'capture',
  BETTER_AUTH_SECRET:randomBytes(36).toString('hex'),AUTH_EMAIL_OUTBOX_KEY:randomBytes(36).toString('hex'),
  CASHFREE_MODE:'sandbox',CASHFREE_CLIENT_ID:'local-checkout-fixture',CASHFREE_CLIENT_SECRET:'local-checkout-fixture-secret',
  PAYMENT_PRICE_PAISA:'12345',PUBLIC_ASSET_ORIGIN:'https://assets.example.test',TEST_GATEWAY_ORIGIN:'https://gateway.fixture.invalid'};
 const {outputFiles}=await build({stdin:{contents:wrapper,resolveDir:root},bundle:true,write:false,platform:'browser',format:'esm',conditions:['workerd','worker','module'],external:['node:*','cloudflare:*']});
 runtime=new Miniflare(convertV4MiniflareOptions({workers:[
  {name:'app-fixture',compatibilityDate:'2026-12-10',compatibilityFlags:['nodejs_compat'],modules:[{type:'ESModule',path:'application.mjs',contents:outputFiles[0].text}],bindings,d1Databases:['DB'],r2Buckets:{DRAFTS:'owned',PUBLISHED_HTML:'live',PUBLIC_ASSETS:'assets'},outboundService:'no-egress'},
  {name:'guest-fixture',compatibilityDate:'2026-12-10',modules:[{type:'ESModule',path:'delivery.mjs',contents:await readFile(resolve(root,'workers/delivery/index.mjs'),'utf8')}],r2Buckets:{PUBLISHED_HTML:'live'},outboundService:'no-egress'},
  {name:'no-egress',compatibilityDate:'2026-12-10',modules:true,script:'export default {fetch(request,env){return env.RECORD.fetch(request)}}',serviceBindings:{RECORD(request){nativeEgress.push(new URL(request.url).hostname);return new Response(null,{status:502});}}}
 ]}));
 const app=await runtime.getWorker('app-fixture'),guest=await runtime.getWorker('guest-fixture'),db=await runtime.getD1Database('DB','app-fixture');
 for(const name of ['0001_auth.sql','0002_invitations.sql','0003_payments.sql','0004_publication.sql','0005_hosting.sql','0006_commerce.sql']){
  const sql=await readFile(resolve(root,'workers/application/migrations',name),'utf8');
  await db.batch(sql.replace(/^\s*--.*$/gm,'').split(';').map(x=>x.trim()).filter(Boolean).map(x=>db.prepare(x)));
 }
 const json=async(r,code)=>{assert.equal(r.status,code,await r.clone().text());return r.json();};
 const post=(path,data,cookie)=>app.fetch(origin+path,{method:'POST',redirect:'manual',headers:{origin,'content-type':'application/json',...(cookie?{cookie}:{})},body:JSON.stringify(data)});
 const account=async tag=>{
  const email='fictional-qr-download-'+tag+'@example.invalid',password='Fictional-'+randomBytes(20).toString('hex');
  await json(await post('/api/auth/sign-up/email',{name:'Fictional '+tag,email,password}),200);
  const captured=await db.prepare("SELECT * FROM auth_email_outbox WHERE purpose='verify' ORDER BY created_at DESC LIMIT 1").first();
  const mail=await readAuthEmail(bindings,captured);assert.equal(mail.email,email);assert.equal(new URL(mail.url).origin,origin);
  const verified=await app.fetch(mail.url,{redirect:'manual'});assert.ok([302,303].includes(verified.status));await verified.body?.cancel();
  const login=await post('/api/auth/sign-in/email',{email,password});assert.equal(login.status,200);
  const cookie=login.headers.getSetCookie().find(h=>h.startsWith('__Secure-better-auth.session_token=')).split(';')[0];await login.body?.cancel();
  const session=await json(await app.fetch(origin+'/api/auth/get-session',{headers:{cookie}}),200);assert.equal(session.user.emailVerified,true);assert.equal(session.user.email,email);
  return {id:session.user.id,cookie};
 };
 const host=await account('host'),other=await account('other');assert.notEqual(host.id,other.id);
 const cookie=host.cookie,created=await json(await post('/api/invitations',{templateId:'naadu'},cookie),201),api='/api/invitations/'+created.id;
 const title='Fictional QR downloaded invitation';
 const saved=await json(await app.fetch(origin+api,{method:'PUT',headers:{origin,cookie,'content-type':'application/json'},body:JSON.stringify({version:created.version,draft:{...created.draft,title,eventDate:'2028-02-29'}})}),200);
 const original=await db.prepare('SELECT id,public_id,template_id,draft_version,draft FROM invitations WHERE id=?').bind(created.id).first();
 const stablePath='/i/'+original.public_id+'/',stableURL=origin+stablePath,qrPath=api+'/qr';
 const order=await json(await post(api+'/orders',{customerPhone:'9000000000'},cookie),200);
 const paid=await post('/__fixture/pay-owned-local-order',{session:order.paymentSessionId});assert.equal(paid.status,303);await paid.body?.cancel();
 assert.equal((await json(await post('/api/orders/'+order.orderId,{},cookie),200)).entitled,true);
 await json(await post('/__fixture/run-publication',{}),200);
 const status=await json(await app.fetch(origin+api+'/publication',{headers:{cookie}}),200);
 assert.equal(status.state,'live');assert.equal(status.publicPath,stablePath);assert.equal(status.qrAvailable,true);
 const nativeQr=await app.fetch(origin+qrPath,{headers:{cookie}});assert.equal(nativeQr.status,200);
 assert.match(nativeQr.headers.get('content-type'),/^image\/svg\+xml/);assert.match(nativeQr.headers.get('content-disposition'),/attachment.*invitation-qr\.svg/);
 assert.match(nativeQr.headers.get('cache-control'),/private.*no-store/);
 const expected=Buffer.from(await nativeQr.arrayBuffer());
 // Exact native other-owner and signed-out denial before any file handoff.
 for(const [actor,code] of [[other.cookie,404],['',401]]){
  const denied=await app.fetch(origin+qrPath,{headers:actor?{cookie:actor}:{}});assert.equal(denied.status,code);
  assert.notEqual(denied.headers.get('content-disposition'),nativeQr.headers.get('content-disposition'));
  assert.notDeepEqual(Buffer.from(await denied.arrayBuffer()),expected);
 }
 // Fully native local socket for static app, native application and separate
 // guest worker, as #728. No page/context.route or request interception.
 server.on('request',async(req,res)=>{
  try{
   const u=new URL(req.url,origin);
   if(req.headers.host!==new URL(origin).host||u.origin!==origin)return res.writeHead(404,{'Cache-Control':'no-store'}).end();
   const isGuest=u.pathname===stablePath,application=u.pathname.startsWith('/api/');
   if(isGuest||application){
    if(!['GET','HEAD'].includes(req.method)||isGuest&&u.search||application&&!(u.pathname.startsWith('/api/auth/')||u.pathname==='/api/templates'||(req.method==='GET'&&u.pathname==='/api/save-date/capabilities'&&!u.search)||u.pathname==='/api/invitations'||[api,api+'/previews',api+'/orders',api+'/publication',qrPath].includes(u.pathname))){
     serverErrors.push('unexpected '+req.method+' '+u.pathname);return res.writeHead(404).end();
    }
    const headers=Object.fromEntries(Object.entries(req.headers).filter(([k])=>k!=='host'));
    const result=await (isGuest?guest:app).fetch(u.href,{method:req.method,headers,redirect:'manual'});
    const bytes=Buffer.from(await result.arrayBuffer());
    requests.push({path:u.pathname,method:req.method,status:result.status,hadCookie:Boolean(req.headers.cookie),sha:createHash('sha256').update(bytes).digest('hex')});
    const responseHeaders=Object.fromEntries(result.headers);delete responseHeaders['set-cookie'];const cookies=result.headers.getSetCookie();if(cookies.length)responseHeaders['set-cookie']=cookies;
    res.writeHead(result.status,responseHeaders).end(req.method==='HEAD'?undefined:bytes);return;
   }
   if(req.method!=='GET'||/\.(?:png|webp|jpe?g|gif|mp3|wav|ogg|m4a|ico|webm|mp4)$/i.test(u.pathname))return res.writeHead(404,{'Cache-Control':'no-store'}).end();
   let file=resolve(dist,'.'+decodeURIComponent(u.pathname));if(!file.startsWith(dist+sep))return res.writeHead(404).end();
   if((await stat(file)).isDirectory())file=resolve(file,'index.html');res.writeHead(200,{'Content-Type':types[extname(file)]||'application/octet-stream'}).end(await readFile(file));
  }catch(e){serverErrors.push(String(e));res.writeHead(404,{'Cache-Control':'no-store'}).end();}
 });
 assert.ok(process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE,'Use designated existing Chromium');
 browser=await chromium.launch({executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE,args:['--no-sandbox','--disable-dev-shm-usage','--mute-audio','--disable-background-networking','--disable-component-update','--ignore-certificate-errors-spki-list='+spki],
  proxy:{server:'http://127.0.0.1:'+proxy.address().port,bypass:'127.0.0.1,localhost'}});
 ownerContext=await browser.newContext({viewport:{width:390,height:844},reducedMotion:'reduce',serviceWorkers:'block',acceptDownloads:true});
 const equal=cookie.indexOf('=');await ownerContext.addCookies([{name:cookie.slice(0,equal),value:cookie.slice(equal+1),url:origin,httpOnly:true,secure:true,sameSite:'Lax'}]);
 const page=await ownerContext.newPage();page.on('pageerror',e=>pageErrors.push(e.message));
 await page.goto(origin+'/app/?invitation='+created.id);
 const qr=page.getByRole('link',{name:'Download invitation QR',exact:true}),permanent=page.getByRole('link',{name:'Open permanent invitation',exact:true});
 await expect(qr).toBeVisible();await expect(permanent).toHaveAttribute('href',stableURL);
 assert.equal(new URL(await qr.getAttribute('href'),origin).href,origin+qrPath);
 // Unlike #658, assert a genuine browser Download object AND saved bytes.
 const event=page.waitForEvent('download');await qr.click();const download=await event;
 assert.equal(download.url(),origin+qrPath);assert.equal(download.suggestedFilename(),'invitation-qr.svg');
 assert.equal(await download.failure(),null);const file=resolve(temp,'actual-browser-qr.svg');await download.saveAs(file);
 const persisted=await readFile(file);assert.equal((await stat(file)).size,persisted.length);assert.deepEqual(persisted,expected);
 const socket=requests.filter(r=>r.path===qrPath);assert.ok(socket.some(r=>r.method==='GET'&&r.status===200&&r.hadCookie&&r.sha===createHash('sha256').update(expected).digest('hex')));
 // Decode ONLY the actual saved SVG file in local Chromium. This is not a
 // second QR HTTP request, generated static fixture or physical phone scan.
 const rasterPage=await ownerContext.newPage();
 const pixels=await rasterPage.evaluate(async markup=>{
  const image=new Image();image.src='data:image/svg+xml;charset=utf-8,'+encodeURIComponent(markup);await image.decode();
  const canvas=document.createElement('canvas');canvas.width=384;canvas.height=384;const c=canvas.getContext('2d');
  c.fillStyle='white';c.fillRect(0,0,384,384);c.imageSmoothingEnabled=false;c.drawImage(image,0,0,384,384);
  return Array.from(c.getImageData(0,0,384,384).data);
 },persisted.toString('utf8'));await rasterPage.close();
 const decoded=jsQR(Uint8ClampedArray.from(pixels),384,384);assert.ok(decoded);assert.equal(decoded.data,stableURL);
 guestContext=await browser.newContext({viewport:{width:390,height:844},javaScriptEnabled:false,serviceWorkers:'block'});
 const guestPage=await guestContext.newPage();const viewed=await guestPage.goto(decoded.data);assert.equal(viewed.status(),200);
 await expect(guestPage.getByRole('heading',{name:title,exact:true})).toBeVisible();assert.deepEqual(await guestContext.cookies(),[]);
 assert.ok(requests.some(r=>r.path===stablePath&&r.status===200&&!r.hadCookie));
 assert.equal((await db.prepare('SELECT count(*) n FROM payment_orders WHERE invitation_id=?').bind(created.id).first()).n,1);
 assert.equal((await db.prepare('SELECT count(*) n FROM entitlements WHERE invitation_id=?').bind(created.id).first()).n,1);
 assert.deepEqual(await db.prepare('SELECT id,public_id,template_id,draft_version,draft FROM invitations WHERE id=?').bind(created.id).first(),original);
 assert.equal(saved.version,original.draft_version);assert.ok(requests.every(r=>['GET','HEAD'].includes(r.method)));
 assert.deepEqual(serverErrors,[]);assert.deepEqual(pageErrors,[]);
 t.diagnostic('Actual native no-interception browser QR attachment saved exact SVG file and decoded opaque URL; independent signed-out guest loaded same current published fixture. Deny-only proxy attempted='+deniedProxyRequests.length+'; no outward forwarding, actual payment, republish duplicate, physical scan or hosted claim.');
});
