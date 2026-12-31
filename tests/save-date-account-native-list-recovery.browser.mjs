import test from 'node:test';
import assert from 'node:assert/strict';
import {randomBytes,randomUUID} from 'node:crypto';
import {createServer} from 'node:http';
import {readFile,stat} from 'node:fs/promises';
import {resolve,extname,sep} from 'node:path';
import {fileURLToPath} from 'node:url';
import {build} from 'esbuild';
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
import {chromium} from 'playwright';
import {readAuthEmail} from '../workers/application/auth-email.mjs';
import {SAVE_DATE_V1_PINS,SAVE_DATE_IDS} from '../src/lib/save-date-draft-contract.mjs';

// Actual private local account list only. No editor/scene/freeze/preview,
// media fetching, production manifest, provider or real account. Native
// claim is disposable fixture setup; browser performs only GETs.
const root=fileURLToPath(new URL('../',import.meta.url));
const dist=resolve(process.env.SAVE_DATE_STATIC_DIST||resolve(root,'dist'));
const mime={'.html':'text/html; charset=utf-8','.js':'text/javascript','.mjs':'text/javascript','.css':'text/css','.woff2':'font/woff2','.woff':'font/woff'};
const waitFor=async(predicate,ms=20000)=>{const end=Date.now()+ms;while(!predicate()&&Date.now()<end)await new Promise(r=>setTimeout(r,50));assert.ok(predicate(),'Expected native list/scope event did not complete');};

test('actual native owned Saved Cards GET times out, rechecks current scope and restores exact own saved link on explicit retry',{timeout:120_000},async t=>{
 let worker,origin,owner,held,closed=0,firstListAt=0,listReads=0,failNext=false,holdNext=false,releaseRecovery;
 const events=[],unexpected=[],pageErrors=[],serverErrors=[],nativeLists=[],nativeCaps=[];
 const server=createServer(async(req,res)=>{
  try{
   const u=new URL(req.url,origin),p=u.pathname;
   if(req.method!=='GET'||p.startsWith('/api/save-date/scene-assets/')||p.startsWith('/api/save-date/editor/')||p.startsWith('/preview/')){
    unexpected.push(req.method+' '+p);res.writeHead(404);res.end();return;
   }
   if(p.startsWith('/api/')){
    const headers=Object.fromEntries(Object.entries(req.headers).filter(([k])=>k!=='host'));
    const r=await worker.fetch(u.href,{method:'GET',headers,redirect:'manual'});
    const h=Object.fromEntries(r.headers);delete h['set-cookie'];const cookies=r.headers.getSetCookie();if(cookies.length)h['set-cookie']=cookies;
    const data=Buffer.from(await r.arrayBuffer());
    if(p==='/api/save-date/capabilities'){
     assert.equal(r.status,200);const cap=JSON.parse(data);nativeCaps.push(cap);
     events.push({kind:'capability',at:Date.now()});assert.equal(cap.ownerId,owner.id);assert.deepEqual(cap.pins,SAVE_DATE_V1_PINS);
     assert.deepEqual(cap.templates,SAVE_DATE_IDS);assert.equal(cap.mode,'local-development');
     assert.equal(cap.privateDrafts,true);assert.equal(cap.sharedPreviewAvailable,false);assert.equal(cap.checkoutAvailable,false);
    }
    if(p==='/api/save-date/drafts'){
     assert.equal(r.status,200);const value=JSON.parse(data);nativeLists.push(value);assert.equal(value.ownerId,owner.id);
     listReads++;events.push({kind:'list',at:Date.now()});
     if(listReads===1){
      // Obtain the genuine native first response, then hold its HTTP headers.
      // The browser must actually abort the stalled connection; no fabricated
      // failure/capability/list is supplied. Retry executes a fresh native GET.
      firstListAt=Date.now();held=res;res.on('close',()=>{closed++;events.push({kind:'aborted',at:Date.now()});});return;
     }
     if(failNext){failNext=false;res.writeHead(503);res.end();return;}
     if(holdNext){holdNext=false;held=res;releaseRecovery=()=>{res.writeHead(r.status,h);res.end(data)};return;}
    }
    res.writeHead(r.status,h);res.end(data);return;
   }
   let file=resolve(dist,'.'+decodeURIComponent(p));
   if(!file.startsWith(dist+sep))throw Error('invalid fixture path');
   if((await stat(file)).isDirectory())file=resolve(file,'index.html');
   const type=mime[extname(file)];if(!type){res.writeHead(404);res.end();return;}
   res.writeHead(200,{'content-type':type});res.end(await readFile(file));
  }catch(error){serverErrors.push(error.message);if(!res.headersSent)res.writeHead(500);res.end();}
 });
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 t.after(()=>{held?.destroy();server.closeAllConnections();return new Promise(r=>server.close(r));});
 origin='http://127.0.0.1:'+server.address().port;
 const bindings={APP_ORIGIN:origin,APP_ENV:'development',AUTH_LOCAL_DEV:'true',AUTH_EMAIL_MODE:'capture',
  BETTER_AUTH_SECRET:randomBytes(36).toString('hex'),AUTH_EMAIL_OUTBOX_KEY:randomBytes(36).toString('hex'),SAVE_DATE_PRIVATE_DRAFTS:'true'};
 const {outputFiles}=await build({entryPoints:[resolve(root,'workers/application/index.mjs')],bundle:true,write:false,platform:'browser',format:'esm',
  conditions:['workerd','worker','module'],external:['node:*','cloudflare:*']});
 const outbound=[],runtime=new Miniflare(convertV4MiniflareOptions({workers:[
  {name:'app',compatibilityDate:'2026-12-10',compatibilityFlags:['nodejs_compat'],modules:[{type:'ESModule',path:'application.mjs',contents:outputFiles[0].text}],bindings,
   d1Databases:['DB'],r2Buckets:{DRAFTS:'saved-card-native-empty',PUBLISHED_HTML:'saved-card-native-live-empty',PUBLIC_ASSETS:'saved-card-native-assets-empty'},outboundService:'denied'},
  {name:'denied',compatibilityDate:'2026-12-10',modules:true,script:'export default {fetch(request,env){return env.RECORD.fetch(request)}}',
   serviceBindings:{RECORD(request){outbound.push(new URL(request.url).hostname);return new Response(null,{status:502});}}}
 ]}));
 t.after(async()=>{await runtime.dispose();assert.deepEqual(outbound,[]);});
 worker=await runtime.getWorker('app');const db=await runtime.getD1Database('DB','app');
 for(const name of ['0001_auth.sql','0002_invitations.sql','0003_payments.sql','0004_publication.sql','0005_hosting.sql','0006_commerce.sql']){
  const sql=await readFile(resolve(root,'workers/application/migrations',name),'utf8');
  await db.batch(sql.replace(/^\s*--.*$/gm,'').split(';').map(x=>x.trim()).filter(Boolean).map(x=>db.prepare(x)));
 }
 const sql=await readFile(resolve(root,'workers/application/optional-migrations/save-date-private/0001_save_date_private.sql'),'utf8');
 // Existing exact account integration parser preserves native trigger bodies.
 await db.batch(sql.replace(/^\s*--.*$/gm,'').split(/;(?=\s*(?:CREATE|INSERT|ALTER|$))/).map(x=>x.trim()).filter(Boolean).map(x=>db.prepare(x)));
 const json=async(r,status)=>{assert.equal(r.status,status,await r.clone().text());return r.json();};
 let cookie;
 const send=(url,method='GET',data)=>worker.fetch(origin+url,{method,redirect:'manual',headers:{origin,...(cookie?{cookie}:{}),...(data===undefined?{}:{'content-type':'application/json'})},...(data===undefined?{}:{body:JSON.stringify(data)})});
 const email='fictional-native-saved-cards@example.invalid',password='Fictional-'+randomBytes(20).toString('hex');
 await json(await send('/api/auth/sign-up/email','POST',{name:'Fictional saved card owner',email,password}),200);
 const mail=await readAuthEmail(bindings,await db.prepare("SELECT * FROM auth_email_outbox WHERE purpose='verify'").first());
 assert.equal(mail.email,email);assert.equal(new URL(mail.url).origin,origin);
 const verified=await worker.fetch(mail.url,{redirect:'manual'});assert.ok([302,303].includes(verified.status));await verified.body?.cancel();
 const signed=await send('/api/auth/sign-in/email','POST',{email,password});
 cookie=signed.headers.getSetCookie().find(h=>/^(?:__Secure-)?better-auth.session_token=/.test(h)).split(';')[0];await json(signed,200);
 owner=(await json(await send('/api/auth/get-session'),200)).user;assert.equal(owner.emailVerified,true);assert.ok(owner.id);
 const cap=await json(await send('/api/save-date/capabilities'),200);assert.equal(cap.ownerId,owner.id);assert.deepEqual(cap.pins,SAVE_DATE_V1_PINS);
 const localDraftId=randomUUID(),draft={first:'Fictional Native',second:'Saved Card',date:'2027-06-18',city:'Fictional town'};
 const saved=await json(await send('/api/save-date/drafts/claim','POST',{expectedOwnerId:cap.ownerId,localDraftId,templateId:'rose-post',draft}),201);
 assert.deepEqual(saved.draft,draft);assert.equal(saved.version,1);assert.deepEqual(saved.pins,SAVE_DATE_V1_PINS);
 const row=async()=>db.prepare('SELECT * FROM save_date_drafts WHERE id=? AND owner_id=?').bind(saved.id,owner.id).first();
 const prior=await row();assert.equal(prior.local_draft_id,localDraftId);assert.deepEqual(JSON.parse(prior.draft_json),draft);
 const browser=await chromium.launch({headless:true,...(process.env.LOCAL_CHROMIUM?{executablePath:process.env.LOCAL_CHROMIUM}:{}),args:['--mute-audio']});
 t.after(()=>browser.close());
 const ctx=await browser.newContext({viewport:{width:390,height:844},reducedMotion:'reduce'});t.after(()=>ctx.close());
 const pos=cookie.indexOf('=');await ctx.addCookies([{name:cookie.slice(0,pos),value:cookie.slice(pos+1),url:origin,httpOnly:true,secure:false,sameSite:'Lax'}]);
 const blocked=[],unexpectedBlocked=[];
 await ctx.route('**/*',route=>{
  const q=route.request(),u=new URL(q.url());
  if(u.origin!==origin||['image','media'].includes(q.resourceType())||u.pathname.startsWith('/api/save-date/scene-assets/')||u.pathname.startsWith('/brand/')){
   const exact=q.method()==='GET'&&u.origin===origin&&!u.search&&q.resourceType()==='image'&&
    (u.pathname==='/brand/brand-symbol.webp'||/^\/art\/[a-z0-9-]+\.webp$/.test(u.pathname)||nativeCaps.some(cap=>Object.values(cap.artwork).some(sha=>u.pathname==='/api/save-date/scene-assets/'+sha)));
   (exact?blocked:unexpectedBlocked).push(q.method()+' '+u.href);return route.abort();}
  return route.continue();
 });
 const page=await ctx.newPage();page.on('pageerror',e=>pageErrors.push(e.message));page.setDefaultTimeout(20000);
 await page.goto(origin+'/app/',{waitUntil:'domcontentloaded'});
 const panel=page.locator('#save-date-account'),retry=panel.locator('[data-save-date-retry]'),status=panel.locator('[data-save-date-status]');
 await waitFor(()=>listReads===1);
 assert.deepEqual(nativeLists[0],{ownerId:owner.id,drafts:[saved]});
 assert.equal(await panel.isVisible(),false);assert.equal(await retry.isVisible(),false);
 await retry.waitFor({state:'visible',timeout:20000});
 assert.ok(Date.now()-firstListAt>=8500,'The genuine held list must not fail immediately');
 assert.equal(listReads,1);assert.equal(closed,1);assert.equal(nativeCaps.length,2);
 assert.deepEqual(events.filter(x=>x.kind!=='aborted').map(x=>x.kind),['capability','list','capability']);
 assert.equal(await status.textContent(),'Saved cards could not be loaded. Your existing drafts are unchanged.');
 assert.equal(await panel.locator('[data-save-date-drafts] a').count(),0);
 await retry.focus();await page.keyboard.press('Enter');
 const link=panel.getByRole('link',{name:'Fictional Native & Saved Card',exact:true});
 await link.waitFor({state:'visible'});
 assert.equal(await link.getAttribute('href'),'/api/save-date/editor/rose-post/?draft='+saved.id);
 assert.equal(await status.textContent(),'Choose a saved card to reopen it.');
 assert.equal(await retry.isVisible(),false);
 assert.equal(await link.evaluate(e=>document.activeElement===e),true,'Explicit keyboard retry must focus the recovered native saved link');
 assert.equal(listReads,2);assert.equal(nativeCaps.length,4);
 assert.deepEqual(events.filter(x=>x.kind!=='aborted').map(x=>x.kind),['capability','list','capability','capability','list','capability']);
 assert.deepEqual(nativeLists[1],nativeLists[0]);
 // Another genuine native read is deliberately degraded by the local HTTP fixture.
 // Retry failure must return to Retry, and a deliberate outside focus during a
 // later held successful response must not be stolen.
 failNext=true;await page.reload({waitUntil:'domcontentloaded'});
 await retry.waitFor({state:'visible'});assert.equal(listReads,3);
 failNext=true;await retry.focus();await page.keyboard.press('Enter');
 await retry.waitFor({state:'visible'});assert.equal(listReads,4);
 assert.equal(await retry.evaluate(e=>document.activeElement===e),true,'Repeat failure must restore Retry');
 holdNext=true;await page.keyboard.press('Enter');
 await waitFor(()=>typeof releaseRecovery==='function');assert.equal(listReads,5);assert.equal(await panel.isVisible(),false);
 const outside=page.locator('#sign-out');await outside.focus();assert.equal(await outside.evaluate(e=>document.activeElement===e),true);
 releaseRecovery();
 await link.waitFor({state:'visible'});
 assert.equal(await outside.evaluate(e=>document.activeElement===e),true,'Deliberate outside focus must not be stolen');
 assert.equal(await link.getAttribute('href'),'/api/save-date/editor/rose-post/?draft='+saved.id);
 assert.equal(nativeCaps.length,10);
 assert.deepEqual(nativeLists,[nativeLists[0],nativeLists[0],nativeLists[0],nativeLists[0],nativeLists[0]]);
 assert.deepEqual(await row(),prior);
 assert.equal((await db.prepare('SELECT count(*) AS n FROM save_date_drafts').first()).n,1);
 for(const table of ['save_date_private_revisions','payment_orders','payment_captures','entitlements','publication_jobs','preview_grants'])assert.equal((await db.prepare('SELECT count(*) AS n FROM '+table).first()).n,0,table);
 assert.deepEqual(unexpected,[]);assert.deepEqual(serverErrors,[]);assert.deepEqual(pageErrors,[]);assert.deepEqual(outbound,[]);
 assert.deepEqual(unexpectedBlocked,[]);assert.ok(blocked.length>0);
 t.diagnostic(JSON.stringify({listReads,capabilities:nativeCaps.length,blockedDecorativeImages:blocked.length,finalFocus:await page.evaluate(()=>document.activeElement.id)}));
 t.diagnostic('Genuine local native owner/capability and persisted saved row; first exact list held until socket abort, fresh actual scope, explicit keyboard Retry, exact native row link restored, no scene/editor/freeze/financial action.');
});
