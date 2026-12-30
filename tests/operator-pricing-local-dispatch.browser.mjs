import {enrollmentStep} from './fixtures/operator-enrollment-step.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {execFileSync} from 'node:child_process';
import {createHash,X509Certificate} from 'node:crypto';
import {createServer as createTlsServer} from 'node:https';
import {createServer as createProxyServer,request as requestProxy} from 'node:http';
import {connect} from 'node:net';
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
import {chromium} from 'playwright';
import {hashPassword} from 'better-auth/crypto';
import {createOTP} from '@better-auth/utils/otp';
import {base32} from '@better-auth/utils/base32';
import {handleAuth,resolveNativeOperatorAssurance} from '../workers/application/auth.mjs';
import {createFixturePricingDispatchHandler} from './fixtures/operator-pricing-local-dispatch-http.mjs';
import {createLocalPublicOfferJournalStore as publicStore} from '../tools/rehearsal/public-invitation-offer-d1-journal.mjs';
import {renderLocalPricingInteraction as render} from './fixtures/operator-pricing-local-dispatch-browser-ui.mjs';
const base='https://shubhavele.life',owner='fixture-owner',prefix='/__fixture/operator/pricing/';
async function ddl(db,path){
 let buf='',tr=false;for(const line of (await fs.readFile(path,'utf8')).split(/\r?\n/)){
  const s=line.trim();if(!s||s.startsWith('--'))continue;buf+=line+'\n';
  if(/^CREATE TRIGGER\b/i.test(s))tr=true;
  if(s.endsWith(';')&&(!tr||/\bEND;$/i.test(s))){await db.prepare(buf).run();buf='';tr=false}
 }assert.equal(buf,'');
}
const hash=async s=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s))),x=>x.toString(16).padStart(2,'0')).join('');
test('actual local authenticated Admin browser Save, review, publication, unknown reconciliation, withdrawal and revocation',async t=>{
 // Same isolated native #754 fixture setup; no production auth relaxation or real data.
 const worker=(name,database)=>({name,modules:true,compatibilityDate:'2026-12-10',script:'export default {fetch(){return new Response()}}',d1Databases:{DB:database}});
 const mf=new Miniflare(convertV4MiniflareOptions({workers:[worker('pricing-auth','fictional-private-browser'),worker('public-writer','fictional-public-browser'),worker('public-reader','fictional-public-browser')]}));t.after(()=>mf.dispose());
 const DB=await mf.getD1Database('DB','pricing-auth'),publicDB=await mf.getD1Database('DB','public-writer'),readerDB=await mf.getD1Database('DB','public-reader');
 for(const migration of ['migrations/0001_auth.sql','optional-migrations/operator-native-totp/0001.sql','optional-migrations/native-pricing/0001.sql','optional-migrations/native-pricing/0002_private_draft_terms.sql','optional-migrations/native-pricing/0003_private_draft_advertised_price.sql'])await ddl(DB,'workers/application/'+migration);
 for(const migration of ['operator-pricing-publish-intent.local.sql','operator-pricing-public-dispatch.local.sql'])await ddl(DB,'tools/rehearsal/migrations/'+migration);
 await ddl(publicDB,'tools/rehearsal/migrations/public-invitation-offer-journal.local.sql');
 const env={DB,APP_ORIGIN:base,APP_ENV:'production',BETTER_AUTH_SECRET:crypto.randomUUID()+crypto.randomUUID(),AUTH_PRODUCTION_APPROVED:'true',AUTH_EMAIL_OUTBOX_KEY:crypto.randomUUID()+'f',RESEND_API_KEY:'fixture-no-email',AUTH_FROM:'fixture@example.test',OPERATOR_TOTP_ENABLED:'true',OPERATOR_TOTP_OWNER_ID:owner,SUPER_ADMIN_ENABLED:'true',OPERATOR_PRICING_UI_ENABLED:'true',OPERATOR_MFA_MODE:'native-owner'};
 const local={...env,APP_ENV:'development',AUTH_LOCAL_DEV:'true',TEST_OPERATOR_PRICING_HTTP_FIXTURE:'enabled',TEST_OPERATOR_PRICING_PUBLISH_INTENT:'enabled',
  TEST_OPERATOR_PRICING_PUBLIC_DISPATCH:'enabled',OPERATOR_PRICING_TERMS_DRAFT_ENABLED:'true',OPERATOR_PRICING_ADVERTISED_PRICE_DRAFT_ENABLED:'true'};
 const pubFlags={APP_ENV:'development',AUTH_LOCAL_DEV:'true',TEST_PUBLIC_OFFER_JOURNAL_D1:'enabled'};
 const writer=publicStore({...pubFlags,DB:publicDB}),reader=publicStore({...pubFlags,DB:readerDB});
 let fault='none',writes=0,reads=0;
 const store={reconcile:async(id,cmd)=>{reads++;const result=await writer.reconcile(id,cmd);
  if(fault==='revoke')await DB.prepare('UPDATE local_pricing_publish_scopes SET revoked_at=? WHERE subject=?').bind(Date.now(),owner).run();
  if(fault==='unknown-after'&&reads%2===0)return {status:'unavailable'};
  return result;},
  apply:async(id,cmd)=>{writes++;const r=await writer.apply(id,cmd);if(fault==='unknown-after')throw Error('fixture lost ACK');return r;}};
 const adapter=createFixturePricingDispatchHandler(env,local,store);
 const password=crypto.randomUUID()+'!A7',enrollmentKey=crypto.randomUUID().replaceAll('-','')+crypto.randomUUID().replaceAll('-',''),now=Date.now();
 await DB.prepare('INSERT INTO user(id,email,name,emailVerified,createdAt,updatedAt) VALUES(?,?,?,1,?,?)').bind(owner,owner+'@example.test','Fixture',now,now).run();
 await DB.prepare('INSERT INTO account(id,accountId,providerId,userId,password,createdAt,updatedAt) VALUES(?,?,?,?,?,?,?)').bind(crypto.randomUUID(),owner,'credential',owner,await hashPassword(password),now,now).run();
 await DB.prepare('INSERT INTO operator_native_subject(user_id,active,enrollment_digest,enrollment_expires_ms) VALUES(?,1,?,?)').bind(owner,await hash(enrollmentKey),now+60000).run();
 for(const action of ['pricing.read','pricing.edit'])await DB.prepare("INSERT INTO operator_native_pricing_scopes(subject,action,granted_by,granted_at) VALUES(?,?,'fixture',?)").bind(owner,action,now).run();
 const jar=new Map(),cookie=()=>[...jar].map(([k,v])=>k+'='+v).join('; ');
 async function auth(path,data){
  const headers={cookie:cookie(),origin:base,'cf-connecting-ip':'192.0.2.55'};if(data)headers['content-type']='application/json';
  const r=await handleAuth(new Request(base+'/api/auth/'+path,{method:data?'POST':'GET',headers,body:data?JSON.stringify(data):undefined}),env);
  for(const item of r.headers.getSetCookie()){const pair=item.split(';')[0],i=pair.indexOf('=');if(pair.slice(i+1))jar.set(pair.slice(0,i),pair.slice(i+1));else jar.delete(pair.slice(0,i))}
  return {status:r.status,data:await r.json()};
 }
 const login=()=>auth('sign-in/email',{email:owner+'@example.test',password});
 assert.equal((await login()).status,200);
 const enrollment=await auth('two-factor/enable',{password,enrollmentKey});assert.equal(enrollment.status,200);
 const otp=createOTP(base32.decode(new URL(enrollment.data.totpURI).searchParams.get('secret')));
 const firstWindow=await enrollmentStep(otp);
 assert.equal((await auth('two-factor/verify-totp',{code:firstWindow.code})).status,200);
 await firstWindow.waitForLogin();await auth('sign-out',{});jar.clear();
 assert.equal((await login()).data.twoFactorRedirect,true);assert.equal((await auth('two-factor/verify-totp',{code:await otp.totp()})).status,200);
 const offerId='standard-invitation';
 const make=(action,privateRevision,expectedPublicVersion)=>({action,offerId,privateRevision,expectedPublicVersion,operationId:crypto.randomUUID()});
 let viewRevision=1,command=make('publish',1,0),selection=null,withdraw=null,previous=null,last=null,original=null;
 const posts=[],errors=[],tlsPaths=[],acceptedTargets=[];
 const publicCount=async()=> (await readerDB.prepare('SELECT COUNT(*) n FROM local_public_offer_journal').first()).n;
 const match=(candidate,body)=>candidate&&['action','offerId','privateRevision','expectedPublicVersion','operationId'].every(k=>String(candidate[k]??'')===body.get(k));
 async function html(request){
  const proof=await resolveNativeOperatorAssurance(request,env);
  if(!proof)return new Response('Fresh fixture verification required',{status:403});
  return render({env:local,proof,offerId,viewRevision,command,selection,withdraw,previous,last});
 }
 // True loopback TLS transport, because intercepted Playwright requests OMITTED
 // Sec-Fetch-Site (#770/#772). Do not synthesize any browser security headers.
 // The fresh browser certificate exception is restricted to this one ephemeral
 // leaf SPKI; no global trust, ignoreHTTPSErrors, real DNS or upstream access.
 // Chromium documents exact leaf SPKI and local endpoint mapping:
 // https://chromium.googlesource.com/website/+/refs/heads/main/site/quic/playing-with-quic/index.md
 const temp=await fs.mkdtemp(path.join(os.tmpdir(),'fictional-pricing-tls-'));
 const keyPath=path.join(temp,'key.pem'),certPath=path.join(temp,'leaf.pem');
 execFileSync('openssl',['req','-x509','-newkey','rsa:2048','-sha256','-nodes','-days','1','-subj','/CN=shubhavele.life','-addext','subjectAltName=DNS:shubhavele.life','-keyout',keyPath,'-out',certPath],{stdio:'ignore'});
 await fs.chmod(keyPath,0o600);
 const key=await fs.readFile(keyPath),cert=await fs.readFile(certPath);
 const pin=createHash('sha256').update(new X509Certificate(cert).publicKey.export({type:'spki',format:'der'})).digest('base64');
 const challenge=crypto.randomUUID();let browser,proxy,tls;
 const sockets=new Set();
 function bound(server){
  server.on('connection',socket=>{sockets.add(socket);socket.once('close',()=>sockets.delete(socket));});
  return new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',()=>resolve(server.address().port));});
 }
 t.after(async()=>{
  if(browser)await browser.close();
  for(const socket of sockets)socket.destroy();
  for(const server of [proxy,tls])if(server?.listening)await new Promise(resolve=>server.close(resolve));
  await fs.rm(temp,{recursive:true,force:true});
 });
 tls=createTlsServer({key,cert},async(req,res)=>{
  try{
   assert.equal(req.socket.remoteAddress,'127.0.0.1');assert.equal(req.socket.encrypted,true);
   assert.ok(['shubhavele.life','shubhavele.life:443'].includes(req.headers.host));
   const url=new URL(req.url,base);assert.equal(url.origin,base);tlsPaths.push(url.pathname);
   const method=req.method,headers=req.headers;
   if(method==='GET'&&url.pathname===prefix+'challenge'){
    assert.equal(Boolean(headers.cookie),false);
    res.writeHead(200,{'Content-Type':'text/plain','Cache-Control':'no-store'});res.end(challenge);return;
   }
   if(method==='GET'&&url.pathname==='/favicon.ico'){res.writeHead(204);res.end();return;}
   if(url.search||!['view','save','select','dispatch'].some(p=>url.pathname===prefix+p)){res.writeHead(404);res.end();return;}
   let raw,bytes=0;
   if(method==='POST'){const chunks=[];for await(const chunk of req){bytes+=chunk.length;assert.ok(bytes<=4096);chunks.push(chunk);}raw=Buffer.concat(chunks);}
   const request=new Request(url.href,{method,headers,body:raw});
   let response;
   if(method==='GET'&&url.pathname===prefix+'view')response=await html(request);
   else if(method==='POST'&&['save','select','dispatch'].some(p=>url.pathname===prefix+p)){
    const kind=url.pathname.slice(prefix.length),body=new URLSearchParams(raw.toString('utf8'));
    const acted=kind==='save'?null:[command,withdraw,previous].find(c=>match(c,body));
    if(kind!=='save')assert.ok(acted,'only exact fixture command from actual visible form');
    const outcome=await adapter(request);const result=await outcome.json();
    posts.push({kind,operationId:acted?.operationId,status:outcome.status,error:result.error??null,
     transport:{originPresent:Boolean(headers.origin),originMatches:headers.origin===base,fetchSitePresent:Boolean(headers['sec-fetch-site']),fetchSiteSameOrigin:headers['sec-fetch-site']==='same-origin',cookiePresent:Boolean(headers.cookie)}});
    last={kind,status:outcome.status,result,command:acted};
    if(kind==='save'&&outcome.status===201){
     viewRevision=result.offer.revision;command=make('publish',viewRevision,0);selection=null;
    }else if(kind==='select'){selection=outcome.status===200&&result.state==='selection-recorded'?result:null;}
    else if(kind==='dispatch'){
     if([401,403].includes(outcome.status))selection=null;
     if(outcome.status===200&&result.state==='recorded-current'){
      if(acted.action==='publish'){
       original=acted;withdraw=make('withdraw',null,result.receipt.version);
      }else{
       previous=original;withdraw=null;selection=null;command=make('publish',viewRevision,result.receipt.version);
      }
     }
    }
    response=await html(new Request(base+prefix+'view',{headers}));
   }else throw Error('unexpected fixture method');
   res.writeHead(response.status,Object.fromEntries(response.headers));res.end(await response.text());
  }catch(e){errors.push(String(e));if(!res.headersSent)res.writeHead(500);res.end('Fixture failed');}
 });
 const localPort=await bound(tls);
 // Deny-by-default local CONNECT tunnel. It can connect to exactly one fixed
 // loopback TLS port, never DNS or a real remote hostname. All other requests
 // are refused; the browser also has DNS resolution disabled as defense in depth.
 proxy=createProxyServer((_req,res)=>{res.writeHead(403);res.end();});
 proxy.on('connect',(req,client,head)=>{
  if(req.url!=='shubhavele.life:443'||client.remoteAddress!=='127.0.0.1'){client.end('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n');return;}
  acceptedTargets.push(req.url);
  const destination=connect({host:'127.0.0.1',port:localPort});
  sockets.add(destination);destination.once('close',()=>sockets.delete(destination));
  destination.once('connect',()=>{client.write('HTTP/1.1 200 Connection Established\r\n\r\n');if(head.length)destination.write(head);destination.pipe(client);client.pipe(destination);});
  destination.on('error',()=>client.destroy());client.on('error',()=>destination.destroy());
  destination.on('close',()=>client.destroy());client.on('close',()=>destination.destroy());
 });
 const proxyPort=await bound(proxy);
 // Verify the local proxy is actually listening and reaches its one fixed
 // loopback target independently before Chromium starts. No credentials.
 await new Promise((resolve,reject)=>{
  const probe=requestProxy({hostname:'127.0.0.1',port:proxyPort,method:'CONNECT',path:'shubhavele.life:443'});
  probe.once('error',reject);probe.setTimeout(5000,()=>probe.destroy(new Error('Local proxy preflight timed out')));
  probe.once('connect',(response,socket)=>{socket.destroy();if(response.statusCode===200)resolve();else reject(new Error('Local proxy preflight denied'));});probe.end();
 });
 assert.equal(acceptedTargets.length,1);
 const beforeBrowser=acceptedTargets.length;
 // Chromium's own network design documents explain why the blanket DNS
 // denial must explicitly EXCLUDE the local proxy address, otherwise
 // PROXY_CONNECTION_FAILED. Modern Chromium tests use ^NOTFOUND:
 // https://chromium.googlesource.com/website/+/refs/heads/main/site/developers/design-documents/network-stack/socks-proxy/index.md
 // https://chromium.googlesource.com/chromium/src/+/main/chrome/test/chromedriver/test/run_py_tests.py
 browser=await chromium.launch({headless:true,...(process.env.LOCAL_CHROMIUM?{executablePath:process.env.LOCAL_CHROMIUM}:{}),
  proxy:{server:'http://127.0.0.1:'+proxyPort},args:['--no-sandbox','--disable-quic','--host-resolver-rules=MAP * ^NOTFOUND, EXCLUDE 127.0.0.1','--ignore-certificate-errors-spki-list='+pin]});
 const ctx=await browser.newContext({viewport:{width:390,height:844}}),page=await ctx.newPage();
 // Confirm endpoint is the actual local ephemeral TLS server before any
 // browser cookie is installed. A wrong route fails closed without credentials.
 let challengeResponse;
 try{challengeResponse=await page.goto(base+prefix+'challenge');}
 catch(e){throw Error('Uncredentialed local challenge failed: '+JSON.stringify({proxyListening:proxy.listening,tlsListening:tls.listening,additionalBrowserTunnels:acceptedTargets.length-beforeBrowser,challengeReached:tlsPaths.includes(prefix+'challenge')})+'; '+String(e.message));}
 assert.equal(challengeResponse.status(),200);assert.equal(await page.locator('body').innerText(),challenge);
 assert.ok(acceptedTargets.length>beforeBrowser&&tlsPaths.includes(prefix+'challenge'));
 const putCookies=async()=>{
  await ctx.clearCookies();await ctx.addCookies([...jar].map(([name,value])=>({name,value,url:base+'/',secure:true,httpOnly:true,sameSite:'Lax'})));
 };
 await putCookies();
 const panel=()=>page.getByRole('region',{name:'Local delivery rehearsal'});
 const status=()=>panel().getByRole('status',{name:'Local delivery status'});
 const feedbackStatus=()=>page.getByRole('status',{name:'Pricing review feedback'});
 const receipt=()=>page.getByRole('region',{name:'Private offer revision review'});
 const click=async name=>{await Promise.all([page.waitForNavigation({waitUntil:'load'}),page.getByRole('button',{name,exact:true}).click()]);assert.deepEqual(errors,[]);};
 const text=async re=>assert.match(await status().innerText(),re);
 const feedbackText=async re=>assert.match(await feedbackStatus().innerText(),re);
 await page.goto(base+prefix+'view');assert.equal(await panel().count(),1);assert.equal(await feedbackStatus().count(),0);
 // Existing native Save form, not a synthetic direct DB action; browser submits to exact #754 parser through fixture.
 await page.locator('input[name=price]').fill('172.39');
 await page.locator('input[name=referencePrice]').fill('286.13');
 await page.locator('select[name=initialHostingMonths]').selectOption('12');
 await page.locator('select[name=advertisedTotalTaxInclusive]').selectOption('true');
 await click('Save as new draft');assert.equal(posts.at(-1).status,201,JSON.stringify({status:posts.at(-1).status,error:posts.at(-1).error,transport:posts.at(-1).transport}));await text(/Saved private draft revision 2.*Publication is separate/);
 assert.equal(await publicCount(),0);assert.equal(writes,0);assert.equal(await receipt().count(),0);
 await click('Record private review selection');await text(/Action not authorized.*No new confirmation/);
 assert.equal(posts.at(-1).status,403);assert.equal(await receipt().count(),0);assert.equal(await publicCount(),0);
 // Fresh synthetic Publish scope after actual second password/TOTP verification.
 await DB.prepare("INSERT INTO local_pricing_publish_scopes(subject,action,granted_by,granted_at) VALUES(?,'pricing.publish','fixture',?)").bind(owner,Date.now()).run();
 const window=await enrollmentStep(otp);await window.waitForLogin();await auth('sign-out',{});jar.clear();
 assert.equal((await login()).data.twoFactorRedirect,true);assert.equal((await auth('two-factor/verify-totp',{code:await otp.totp()})).status,200);
 await putCookies();await page.goto(base+prefix+'view');
 await click('Record private review selection');assert.equal(posts.at(-1).status,200);
 await text(/Private review selection recorded.*does not confirm publication/);
 assert.match(await receipt().innerText(),/Recorded selection: Draft revision 2/);
 assert.equal(await page.getByRole('button',{name:'Save as new draft'}).count(),1);
 assert.equal(await page.getByRole('button',{name:'Publish selected local offer'}).count(),1);
 assert.equal(await publicCount(),0);assert.equal(writes,0);
 const selectedOperation=command.operationId;
 reads=0;fault='unknown-after';await click('Publish selected local offer');
 assert.equal(posts.at(-1).status,503);await feedbackText(/Result could not be confirmed[\s\S]*Check the current record before trying again/);
 const uncertainFeedback=feedbackStatus().getByRole('region',{name:'Result could not be confirmed'});assert.equal(await uncertainFeedback.count(),1);
 assert.equal(await uncertainFeedback.getByRole('button').count(),0);assert.equal(await uncertainFeedback.getByRole('link').count(),0);
 assert.doesNotMatch(await feedbackStatus().innerText(),/publication confirmed/i);assert.equal(await publicCount(),1);assert.equal(writes,1);
 assert.equal(await page.getByRole('button',{name:'Check same local operation'}).count(),1);
 fault='none';await click('Check same local operation');assert.equal(posts.at(-1).operationId,selectedOperation);
 await text(/Local publication confirmed · version 1.*not a hosted release/);
 assert.equal(writes,1);assert.equal(await publicCount(),1);assert.equal((await reader.readCurrent(offerId)).sellingAmountPaisa,17239);
 for(const width of [320,390,1440]){
  await page.setViewportSize({width,height:844});
  assert.ok(await panel().evaluate(e=>{const r=e.getBoundingClientRect();return r.width>0&&r.left>=0&&r.right<=innerWidth+1&&e.scrollWidth<=e.clientWidth+1}));
 }
 await click('Withdraw local offer');await text(/Local withdrawal confirmed · version 2/);
 assert.deepEqual(await reader.readCurrent(offerId),{state:'unavailable'});assert.equal(writes,2);assert.equal(await publicCount(),2);
 await click('Check earlier local operation');assert.equal(posts.at(-1).operationId,selectedOperation);
 await feedbackText(/Previous result recorded[\s\S]*This does not confirm the current offer/);
 const historicalFeedback=feedbackStatus().getByRole('region',{name:'Previous result recorded'});assert.equal(await historicalFeedback.count(),1);
 assert.equal(await historicalFeedback.getByRole('button').count(),0);assert.equal(await historicalFeedback.getByRole('link').count(),0);
 assert.doesNotMatch(await feedbackStatus().innerText(),/publication confirmed/i);assert.equal(writes,2);
 await click('Record private review selection');await text(/Private review selection recorded/);
 assert.match(await receipt().innerText(),/Draft revision 2/);
 fault='revoke';await click('Publish selected local offer');assert.equal(posts.at(-1).status,403);
 await feedbackText(/Current offer could not be confirmed[\s\S]*No successful change is confirmed/);await text(/Action not authorized/);
 const recheckFeedback=feedbackStatus().getByRole('region',{name:'Current offer could not be confirmed'});assert.equal(await recheckFeedback.count(),1);
 assert.equal(await recheckFeedback.getByRole('button').count(),0);assert.equal(await recheckFeedback.getByRole('link').count(),0);
 assert.equal(await receipt().count(),0);assert.equal(writes,2);assert.equal(await publicCount(),2);
 assert.deepEqual(await reader.readCurrent(offerId),{state:'unavailable'});
 assert.deepEqual(errors,[]);assert.ok(acceptedTargets.length>0&&acceptedTargets.every(host=>host==='shubhavele.life:443'));
 assert.ok(posts.every(p=>p.transport.originPresent&&p.transport.originMatches&&p.transport.fetchSitePresent&&p.transport.fetchSiteSameOrigin&&p.transport.cookiePresent));
 assert.ok(tlsPaths.every(p=>[prefix+'challenge',prefix+'view',prefix+'save',prefix+'select',prefix+'dispatch','/favicon.ico'].includes(p)));
 t.diagnostic('Actual Chromium loopback TLS native forms with real same-origin Sec-Fetch-Site + signed synthetic cookie/TOTP + existing #754 adapter and #757 receipt; fixed-loopback-only tunnel, exact private local status/readback, no real egress or runtime mount.');
});
