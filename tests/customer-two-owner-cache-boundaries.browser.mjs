import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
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
import {readAuthEmail} from '../workers/application/auth-email.mjs';

const root=fileURLToPath(new URL('../',import.meta.url)),dist=resolve(root,'dist');
const types={'.html':'text/html; charset=utf-8','.js':'text/javascript','.mjs':'text/javascript','.css':'text/css','.woff':'font/woff','.woff2':'font/woff2','.svg':'image/svg+xml'};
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

test('AT-D02 two actual local owners share browser profile, private previews and independent public cache paths remain distinct',{timeout:120000},async t=>{
 const temp=await mkdtemp(resolve(tmpdir(),'shubhavele-d02-tls-')),key=resolve(temp,'key.pem'),cert=resolve(temp,'cert.pem');
 await promisify(execFile)('openssl',['req','-x509','-nodes','-newkey','rsa:2048','-days','1','-subj','/CN=localhost','-addext','subjectAltName=DNS:localhost,IP:127.0.0.1','-keyout',key,'-out',cert]);
 const server=tlsServer({key:await readFile(key),cert:await readFile(cert)}),deniedProxyRequests=[];
 // Deny-only local proxy prevents external traffic without Playwright route
 // interception, which would disable Chromium's HTTP cache.
 const proxy=httpServer((req,res)=>{deniedProxyRequests.push('http-denied');res.writeHead(502).end();});
 proxy.on('connect',(req,socket)=>{deniedProxyRequests.push('connect-denied');socket.end('HTTP/1.1 502 Local fixture denies outward traffic\r\n\r\n');});
 await new Promise(r=>server.listen(0,'127.0.0.1',r));await new Promise(r=>proxy.listen(0,'127.0.0.1',r));
 const origin='https://127.0.0.1:'+server.address().port,alias='https://localhost:'+server.address().port;
 const bindings={APP_ORIGIN:origin,APP_ENV:'development',AUTH_LOCAL_DEV:'true',AUTH_EMAIL_MODE:'capture',
  BETTER_AUTH_SECRET:randomBytes(36).toString('hex'),AUTH_EMAIL_OUTBOX_KEY:randomBytes(36).toString('hex'),
  CASHFREE_MODE:'sandbox',CASHFREE_CLIENT_ID:'local-checkout-fixture',CASHFREE_CLIENT_SECRET:'local-checkout-fixture-secret',
  PAYMENT_PRICE_PAISA:'12345',PUBLIC_ASSET_ORIGIN:'https://assets.example.test',TEST_GATEWAY_ORIGIN:'https://gateway.fixture.invalid'};
 const {outputFiles}=await build({stdin:{contents:wrapper,resolveDir:root},bundle:true,write:false,platform:'browser',format:'esm',conditions:['workerd','worker','module'],external:['node:*','cloudflare:*']});
 const nativeEgress=[],requests=[],errors=[];let runtime,browser,ctx;
 t.after(async()=>{
  try{await ctx?.close();await browser?.close();}
  finally{await Promise.all([new Promise(r=>{server.close(r);server.closeAllConnections();}),new Promise(r=>{proxy.close(r);proxy.closeAllConnections();})]);await runtime?.dispose();await rm(temp,{recursive:true,force:true});assert.deepEqual(nativeEgress,[]);}
 });
 runtime=new Miniflare(convertV4MiniflareOptions({workers:[
  {name:'app-fixture',compatibilityDate:'2026-12-10',compatibilityFlags:['nodejs_compat'],modules:[{type:'ESModule',path:'application.mjs',contents:outputFiles[0].text}],bindings,d1Databases:['DB'],r2Buckets:{DRAFTS:'owned',PUBLISHED_HTML:'live',PUBLIC_ASSETS:'assets'},outboundService:'no-egress'},
  {name:'guest-fixture',compatibilityDate:'2026-12-10',modules:[{type:'ESModule',path:'delivery.mjs',contents:await readFile(resolve(root,'workers/delivery/index.mjs'),'utf8')}],r2Buckets:{PUBLISHED_HTML:'live'},outboundService:'no-egress'},
  {name:'no-egress',compatibilityDate:'2026-12-10',modules:true,script:'export default {fetch(request,env){return env.RECORD.fetch(request)}}',serviceBindings:{RECORD(request){nativeEgress.push(new URL(request.url).hostname);return new Response(null,{status:502});}}}
 ]}));
 const app=await runtime.getWorker('app-fixture'),guest=await runtime.getWorker('guest-fixture'),db=await runtime.getD1Database('DB','app-fixture');
 for(const name of ['0001_auth.sql','0002_invitations.sql','0003_payments.sql','0004_publication.sql','0005_hosting.sql','0006_commerce.sql']){
  const sql=await readFile(resolve(root,'workers/application/migrations',name),'utf8');await db.batch(sql.replace(/^\s*--.*$/gm,'').split(';').map(x=>x.trim()).filter(Boolean).map(x=>db.prepare(x)));
 }
 const json=async(r,code)=>{assert.equal(r.status,code,await r.clone().text());return r.json();};
 const post=(path,data,cookie)=>app.fetch(origin+path,{method:'POST',redirect:'manual',headers:{origin,'content-type':'application/json',...(cookie?{cookie}:{})},body:JSON.stringify(data)});
 async function account(label){
  const email='fictional-d02-'+label+'@example.invalid',password='Fictional-'+randomBytes(20).toString('hex');
  await json(await post('/api/auth/sign-up/email',{name:'Fictional D02 '+label,email,password}),200);
  const outbox=(await db.prepare("SELECT * FROM auth_email_outbox WHERE purpose='verify'").all()).results;let mail;
  for(const row of outbox){const m=await readAuthEmail(bindings,row);if(m.email===email)mail=m;}
  assert.ok(mail);assert.equal(new URL(mail.url).origin,origin);const v=await app.fetch(mail.url,{redirect:'manual'});assert.ok([302,303].includes(v.status));await v.body?.cancel();
  const login=await post('/api/auth/sign-in/email',{email,password});assert.equal(login.status,200);
  const cookie=login.headers.getSetCookie().find(h=>h.startsWith('__Secure-better-auth.session_token=')).split(';')[0];await login.body?.cancel();
  const session=await json(await app.fetch(origin+'/api/auth/get-session',{headers:{cookie}}),200);assert.equal(session.user.emailVerified,true);assert.equal(session.user.email,email);
  return {label,email,password,id:session.user.id,cookie};
 }
 async function site(owner){
  const created=await json(await post('/api/invitations',{templateId:'naadu'},owner.cookie),201),api='/api/invitations/'+created.id;
  const title='Fictional public D02 '+owner.label,visible='Fictional public welcome '+owner.label,hidden='Fictional private hidden annotation '+owner.label,privateTitle='Fictional private later draft '+owner.label;
  const save=(version,draft)=>app.fetch(origin+api,{method:'PUT',headers:{origin,cookie:owner.cookie,'content-type':'application/json'},body:JSON.stringify({version,draft})}).then(r=>json(r,200));
  const saved=await save(created.version,{...created.draft,title,sections:[{id:'visible-'+owner.label,type:'text',enabled:true,title:'Welcome',text:visible},{id:'hidden-'+owner.label,type:'text',enabled:false,title:'Hidden',text:hidden}]});
  const row=await db.prepare('SELECT public_id FROM invitations WHERE id=?').bind(created.id).first(),publicPath='/i/'+row.public_id+'/',previewPath='/preview/'+created.id+'/';
  const order=await json(await post(api+'/orders',{customerPhone:'9000000000'},owner.cookie),200);
  const paid=await post('/__fixture/pay-owned-local-order',{session:order.paymentSessionId});assert.equal(paid.status,303);await paid.body?.cancel();
  assert.equal((await json(await post('/api/orders/'+order.orderId,{},owner.cookie),200)).entitled,true);
  await json(await post('/__fixture/run-publication',{}),200);
  const published=await guest.fetch(origin+publicPath);assert.equal(published.status,200);const html=await published.text(),etag=published.headers.get('etag');assert.ok(etag);
  const edited=await save(saved.version,{...saved.draft,title:privateTitle});assert.equal(edited.version,saved.version+1);
  return {id:created.id,owner,title,visible,hidden,privateTitle,api,publicPath,previewPath,html,etag,order};
 }
 const a=await account('alpha'),b=await account('beta'),A=await site(a),B=await site(b);
 assert.notEqual(A.publicPath,B.publicPath);assert.notEqual(A.etag,B.etag);
 const confidential=[A.hidden,B.hidden,A.privateTitle,B.privateTitle,a.email,b.email,a.id,b.id,A.id,B.id,A.order.orderId,B.order.orderId,A.order.paymentSessionId,B.order.paymentSessionId,a.cookie.split('=').slice(1).join('='),b.cookie.split('=').slice(1).join('=')];
 function publicOnly(html,own,other){
  assert.ok(html.includes(own.title)&&html.includes(own.visible));assert.ok(!html.includes(other.title)&&!html.includes(other.visible));
  for(const marker of confidential)assert.ok(typeof marker==='string'&&marker.length>0&&!html.includes(marker),'generated public HTML must omit private/order/session material');
  assert.ok(!html.includes('/api/invitations/')&&!html.includes('/preview/')&&!/<script\b/.test(html));
 }
 publicOnly(A.html,A,B);publicOnly(B.html,B,A);
 // Real local TLS server: exact provider path serves the separate guest
 // Worker; alias is test-only second cookie host, never a mapped real domain.
 server.on('request',async(req,res)=>{
  try{
   const hostOrigin='https://'+req.headers.host,u=new URL(req.url,hostOrigin);
   if(![origin,alias].includes(hostOrigin)||u.origin!==hostOrigin)return res.writeHead(404,{'Cache-Control':'no-store'}).end();
   const isGuest=u.pathname.startsWith('/i/'),isApplication=hostOrigin===origin&&(u.pathname.startsWith('/api/')||u.pathname.startsWith('/preview/'));
   if(isGuest||isApplication){
    const chunks=[];for await(const c of req)chunks.push(c);
    const headers=Object.fromEntries(Object.entries(req.headers).filter(([k])=>k!=='host'));
    const result=await (isGuest?guest:app).fetch(u.href,{method:req.method,headers,redirect:'manual',...(['GET','HEAD'].includes(req.method)?{}:{body:Buffer.concat(chunks)})});
    requests.push({host:hostOrigin===origin?'provider':'alias',path:u.pathname,method:req.method,status:result.status,ifNoneMatch:req.headers['if-none-match']||null,hadCookie:Boolean(req.headers.cookie)});
    const h=Object.fromEntries(result.headers);delete h['set-cookie'];const cookies=result.headers.getSetCookie();if(cookies.length)h['set-cookie']=cookies;
    res.writeHead(result.status,h).end(Buffer.from(await result.arrayBuffer()));return;
   }
   if(hostOrigin!==origin||req.method!=='GET'||/\.(?:png|webp|jpe?g|gif|mp3|wav|ogg|m4a|ico)$/i.test(u.pathname))return res.writeHead(404,{'Cache-Control':'no-store'}).end();
   let file=resolve(dist,'.'+decodeURIComponent(u.pathname));if(!file.startsWith(dist+sep))return res.writeHead(404).end();
   if((await stat(file)).isDirectory())file=resolve(file,'index.html');res.writeHead(200,{'Content-Type':types[extname(file)]||'application/octet-stream'}).end(await readFile(file));
  }catch{res.writeHead(404,{'Cache-Control':'no-store'}).end();}
 });
 assert.ok(process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE);
 browser=await chromium.launch({executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE,args:['--no-sandbox','--disable-dev-shm-usage','--mute-audio','--disable-background-networking','--disable-component-update'],proxy:{server:'http://127.0.0.1:'+proxy.address().port,bypass:'127.0.0.1,localhost'}});
 ctx=await browser.newContext({viewport:{width:390,height:844},ignoreHTTPSErrors:true,reducedMotion:'reduce',serviceWorkers:'block'});
 const page=await ctx.newPage();page.on('pageerror',e=>errors.push(e.message));
 async function login(owner){
  if(!(await page.locator('#auth-form').isVisible()))await page.getByRole('button',{name:'Sign in',exact:true}).first().click();
  await page.locator('#auth-form [name=email]').fill(owner.email);await page.locator('#auth-form [name=password]').fill(owner.password);await page.locator('#auth-submit').click();
  await page.waitForFunction(id=>document.querySelector('#guest-workspace').dataset.accountId===id,owner.id);
  await expect(page.getByRole('button',{name:'Sign out',exact:true})).toBeVisible();
 }
 const list=page.locator('#invite-list');
 await page.goto(origin+'/app/');await login(a);
 await expect(list.getByText(A.privateTitle,{exact:false})).toBeVisible();await expect(list.getByText(B.privateTitle,{exact:false})).toHaveCount(0);
 const authCookiesA=await ctx.cookies(origin);assert.ok(authCookiesA.some(c=>c.name==='__Secure-better-auth.session_token'&&c.secure&&c.httpOnly));assert.deepEqual(await ctx.cookies(alias),[]);
 async function preview(own,other){
  const r=await page.goto(origin+own.previewPath);assert.equal(r.status(),200);assert.match(r.headers()['cache-control'],/private.*no-store/);
  await expect(page.getByRole('heading',{name:own.privateTitle,exact:true})).toBeVisible();await expect(page.getByText(other.privateTitle,{exact:true})).toHaveCount(0);
  const html=await r.text();assert.ok(!html.includes(other.privateTitle)&&!html.includes(other.hidden)&&!html.includes(own.hidden));
 }
 async function publicPage(base,own,other){
  const r=await page.goto(base+own.publicPath);assert.ok([200,304].includes(r.status()));await expect(page.getByRole('heading',{name:own.title,exact:true})).toBeVisible();await expect(page.getByText(other.title,{exact:true})).toHaveCount(0);await expect(page.getByText(own.privateTitle,{exact:true})).toHaveCount(0);
 }
 await preview(A,B);
 await publicPage(origin,A,B);await publicPage(origin,B,A);await publicPage(origin,A,B);
 const publicReload=await page.reload();assert.ok([200,304].includes(publicReload.status()));await expect(page.getByRole('heading',{name:A.title,exact:true})).toBeVisible();
 const observedConditional=requests.some(r=>r.path===A.publicPath&&r.ifNoneMatch===A.etag&&r.status===304);
 const mixedTag=await ctx.request.get(origin+B.publicPath,{headers:{'If-None-Match':A.etag}});assert.equal(mixedTag.status(),200);assert.equal(mixedTag.headers()['etag'],B.etag);assert.match(mixedTag.headers()['cache-control'],/public.*no-cache.*must-revalidate/);publicOnly(await mixedTag.text(),B,A);
 const sameTag=await ctx.request.get(origin+A.publicPath,{headers:{'If-None-Match':A.etag}});assert.equal(sameTag.status(),304);assert.equal((await sameTag.body()).length,0);
 await publicPage(alias,B,A);assert.deepEqual(await ctx.cookies(alias),[]);assert.ok(requests.some(r=>r.host==='alias'&&r.path===B.publicPath&&!r.hadCookie));
 // Same real browser profile, normal sign-out then different actual account.
 await page.goto(origin+'/app/');await page.getByRole('button',{name:'Sign out',exact:true}).click();
 await page.waitForFunction(()=>document.querySelector('#guest-workspace').dataset.sessionState==='signed-out');
 await login(b);await expect(list.getByText(B.privateTitle,{exact:false})).toBeVisible();await expect(list.getByText(A.privateTitle,{exact:false})).toHaveCount(0);
 await preview(B,A);
 const denied=await page.goto(origin+A.previewPath);assert.equal(denied.status(),404);assert.match(denied.headers()['cache-control'],/no-store/);assert.ok(!(await denied.text()).includes(A.privateTitle));await expect(page.getByText(A.privateTitle,{exact:true})).toHaveCount(0);
 const deniedConditional=await ctx.request.get(origin+A.previewPath,{headers:{'If-None-Match':A.etag}});assert.equal(deniedConditional.status(),404);assert.match(deniedConditional.headers()['cache-control'],/no-store/);assert.ok(!(await deniedConditional.text()).includes(A.privateTitle));
 await publicPage(origin,A,B);await publicPage(origin,B,A);await publicPage(alias,A,B);assert.deepEqual(await ctx.cookies(alias),[]);
 assert.ok(requests.some(r=>r.host==='alias'&&r.path===A.publicPath&&!r.hadCookie));
 assert.ok(requests.filter(r=>r.host==='alias').every(r=>!r.hadCookie));
 const pA=await guest.fetch(origin+A.publicPath),pB=await guest.fetch(origin+B.publicPath);assert.equal(await pA.text(),A.html);assert.equal(await pB.text(),B.html);
 assert.equal((await db.prepare('SELECT count(*) AS n FROM payment_orders').first()).n,2);assert.equal((await db.prepare('SELECT count(*) AS n FROM entitlements').first()).n,2);assert.deepEqual(errors,[]);
 t.diagnostic('AT-D02 local two-owner actual TLS same Chromium profile: owner preview no-store and prior owner denial after switch, public A/B exact independent HTML/ETags, alias host cookies absent, no private/order/session fields. Native browser automatic conditional revalidation observed='+observedConditional+'; explicit cross-site/matching ETag cases passed. Deny-only proxy attempted='+deniedProxyRequests.length+'; no outside requests forwarded. Actual hosted DNS/CDN route/cache unverified.');
});
