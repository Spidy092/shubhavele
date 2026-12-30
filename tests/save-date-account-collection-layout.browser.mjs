import test from 'node:test';
import assert from 'node:assert/strict';
import {randomBytes,randomUUID} from 'node:crypto';
import {createServer} from 'node:http';
import {readFile,stat,readdir} from 'node:fs/promises';
import {resolve,extname,sep} from 'node:path';
import {fileURLToPath} from 'node:url';
import {build} from 'esbuild';
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
import {chromium} from 'playwright';
import {readAuthEmail} from '../workers/application/auth-email.mjs';
import {SAVE_DATE_V1_PINS,SAVE_DATE_IDS} from '../src/lib/save-date-draft-contract.mjs';

// Actual private local account collection layout only. No editor/scene/freeze/preview,
// media fetching, production manifest, provider or real account. Native
// claim is disposable fixture setup; browser performs only GETs.
const root=fileURLToPath(new URL('../',import.meta.url));
const dist=resolve(process.env.SAVE_DATE_STATIC_DIST||resolve(root,'dist'));
const mime={'.html':'text/html; charset=utf-8','.js':'text/javascript','.mjs':'text/javascript','.css':'text/css','.woff2':'font/woff2','.woff':'font/woff'};

test('actual native owned Saved Cards precede design choices with readable responsive targets',{timeout:120_000},async t=>{
 let worker,origin,owner,listReads=0;
 const unexpected=[],pageErrors=[],serverErrors=[],nativeLists=[],nativeCaps=[];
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
     assert.equal(cap.ownerId,owner.id);assert.deepEqual(cap.pins,SAVE_DATE_V1_PINS);
     assert.deepEqual(cap.templates,SAVE_DATE_IDS);assert.equal(cap.mode,'local-development');
     assert.equal(cap.privateDrafts,true);assert.equal(cap.sharedPreviewAvailable,false);assert.equal(cap.checkoutAvailable,false);
    }
    if(p==='/api/save-date/drafts'){
     assert.equal(r.status,200);const value=JSON.parse(data);nativeLists.push(value);assert.equal(value.ownerId,owner.id);
     listReads++;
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
 t.after(()=>{server.closeAllConnections();return new Promise(r=>server.close(r));});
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
 const localDraftId=randomUUID(),draft={first:'Fictional long given name for collection layout',second:'Another fictional saved card owner name',date:'2027-06-18',city:'Fictional town'};
 const saved=await json(await send('/api/save-date/drafts/claim','POST',{expectedOwnerId:cap.ownerId,localDraftId,templateId:'rose-post',draft}),201);
 assert.deepEqual(saved.draft,draft);assert.equal(saved.version,1);assert.deepEqual(saved.pins,SAVE_DATE_V1_PINS);
 const row=async()=>db.prepare('SELECT * FROM save_date_drafts WHERE id=? AND owner_id=?').bind(saved.id,owner.id).first();
 const prior=await row();assert.equal(prior.local_draft_id,localDraftId);assert.deepEqual(JSON.parse(prior.draft_json),draft);
 // The saved row is fixture setup only. All browser navigations are confined to
 // the account page; artwork requests are aborted and never followed.
 // The ordinary Customer carousel also attempts decorative same-origin art.
 // Record exact catalogue metadata paths, not an /art/ prefix, and keep all
 // images blocked. No asset bytes are read or forwarded by this fixture.
 const decoration=new Set(['/brand/logo-transparent.webp','/brand/brand-symbol.webp','/brand/favicon-32.png']);
 const catalogue=resolve(root,'src/templates');
 for(const entry of await readdir(catalogue,{withFileTypes:true})){
  if(!entry.isDirectory()||entry.name==='shared'||entry.name==='previews'||entry.name==='review')continue; // shared, previews and review are not direct catalogue demo folders.
  const demo=JSON.parse(await readFile(resolve(catalogue,entry.name,'demo.json'),'utf8'));
  assert.equal(demo.id,entry.name);assert.match(demo.art.src,/^\/art\/[a-z0-9-]+\.webp$/);decoration.add(demo.art.src);
 }
 for(const id of SAVE_DATE_IDS){const sha=cap.artwork[id];assert.match(sha,/^[0-9a-f]{64}$/);decoration.add('/api/save-date/scene-assets/'+sha);}
 const allowedBlocked=new Set([...decoration].map(path=>'GET '+origin+path));
 const blocked=[];
 for(const [font,width] of [[16,1440],[16,390],[32,320],[32,390]]){
  const browser=await chromium.launch({headless:true,...(process.env.LOCAL_CHROMIUM?{executablePath:process.env.LOCAL_CHROMIUM}:{}),args:['--no-sandbox','--disable-dev-shm-usage','--mute-audio','--blink-settings=defaultFontSize='+font]});
  try{
   const ctx=await browser.newContext({viewport:{width,height:844},reducedMotion:'reduce',serviceWorkers:'block'});
   const pos=cookie.indexOf('=');await ctx.addCookies([{name:cookie.slice(0,pos),value:cookie.slice(pos+1),url:origin,httpOnly:true,secure:false,sameSite:'Lax'}]);
   await ctx.route('**/*',route=>{
    const q=route.request(),u=new URL(q.url());
    if(u.origin!==origin||['image','media'].includes(q.resourceType())||u.pathname.startsWith('/api/save-date/scene-assets/')||u.pathname.startsWith('/brand/')){
     blocked.push(q.method()+' '+u.origin+u.pathname);return route.abort();}
    return route.continue();
   });
   const page=await ctx.newPage();page.on('pageerror',e=>pageErrors.push(e.message));page.setDefaultTimeout(20000);
   await page.goto('about:blank');assert.equal(await page.evaluate(()=>getComputedStyle(document.documentElement).fontSize),font+'px');
   await page.goto(origin+'/app/',{waitUntil:'domcontentloaded'});
   const panel=page.locator('#save-date-account'),savedList=panel.locator('[data-save-date-drafts]'),choices=panel.locator('[data-save-date-templates]');
   const link=savedList.getByRole('link',{name:draft.first+' & '+draft.second,exact:true});
   await link.waitFor({state:'visible'});
   assert.equal(await page.evaluate(()=>getComputedStyle(document.documentElement).fontSize),font+'px');
   assert.equal(await link.getAttribute('href'),'/api/save-date/editor/rose-post/?draft='+saved.id);
   assert.equal(await choices.locator('a').count(),SAVE_DATE_IDS.length);
   assert.deepEqual(await choices.locator('a').evaluateAll(nodes=>nodes.map(n=>n.getAttribute('href'))),SAVE_DATE_IDS.map(id=>'/api/save-date/editor/'+id+'/'));
   assert.equal(await panel.locator('[data-save-date-status]').textContent(),'Choose a saved card to reopen it.');
   assert.equal(await panel.locator('[data-save-date-retry]').isVisible(),false);
   // Preserve native link focus and reading order (not CSS visual reorder).
   assert.ok(await page.evaluate(()=>{
    const ordinary=document.querySelector('#invite-list'),saved=document.querySelector('#save-date-account [data-save-date-drafts]'),designs=document.querySelector('#save-date-account [data-save-date-templates]');
    return !!(ordinary.compareDocumentPosition(saved)&Node.DOCUMENT_POSITION_FOLLOWING)&&!!(saved.compareDocumentPosition(designs)&Node.DOCUMENT_POSITION_FOLLOWING);
   }));
   await link.focus();await page.keyboard.press('Tab');assert.equal(await choices.locator('a').first().evaluate(n=>n===document.activeElement),true);
   // Deliberately unavailable decorative image cannot remove the usable design
   // link. All observed geometry concerns this existing account collection.
   for(const tile of await choices.locator('a').all()){await tile.scrollIntoViewIfNeeded();}
   await page.waitForFunction(()=>document.querySelectorAll('#save-date-account .save-date-design img').length===0);
   const bounds=await panel.evaluate(el=>{
    const panelBox=el.getBoundingClientRect();const targets=[...el.querySelectorAll('a,button:not([hidden])')];
    const failures=[];for(const n of targets){const r=n.getBoundingClientRect();if(r.width<44||r.height<44||r.left<panelBox.left-1||r.right>panelBox.right+1)failures.push(n.textContent);const range=document.createRange();range.selectNodeContents(n);for(const t of range.getClientRects())if(t.left<r.left-1||t.right>r.right+1)failures.push('text:'+n.textContent);}
    const saved=el.querySelector('[data-save-date-drafts]').getBoundingClientRect(),choices=el.querySelector('[data-save-date-templates]').getBoundingClientRect();
    return {failures,scroll:el.scrollWidth,client:el.clientWidth,ordered:saved.bottom<=choices.top};
   });
   assert.deepEqual(bounds.failures,[],JSON.stringify({font,width,bounds}));assert.ok(bounds.scroll<=bounds.client+1,JSON.stringify({font,width,bounds}));assert.equal(bounds.ordered,true);
   const pageWidth=await page.evaluate(()=>({scroll:document.documentElement.scrollWidth,viewport:innerWidth}));
   assert.ok(pageWidth.scroll<=pageWidth.viewport,JSON.stringify({font,width,pageWidth}));
   t.diagnostic(JSON.stringify({width,font,bounds,designs:SAVE_DATE_IDS.length}));await ctx.close();
  }finally{await browser.close()}
 }
 assert.ok(listReads>=4);assert.equal(nativeLists.length,listReads);assert.ok(nativeCaps.length>=8);
 assert.ok(nativeLists.every(value=>value.ownerId===owner.id&&value.drafts.length===1&&value.drafts[0].id===saved.id));
 assert.deepEqual(await row(),prior);assert.equal((await db.prepare('SELECT count(*) AS n FROM save_date_drafts').first()).n,1);
 for(const table of ['save_date_private_revisions','payment_orders','payment_captures','entitlements','publication_jobs','preview_grants'])assert.equal((await db.prepare('SELECT count(*) AS n FROM '+table).first()).n,0,table);
 assert.deepEqual(unexpected,[]);assert.deepEqual(serverErrors,[]);assert.deepEqual(pageErrors,[]);assert.deepEqual(outbound,[]);
 assert.ok(blocked.every(x=>allowedBlocked.has(x)),JSON.stringify(blocked.filter(x=>!allowedBlocked.has(x))));
 t.diagnostic('Existing native owner and exact saved link; saved-first collection order, readable text, target and keyboard checks at four real browser widths/preferences; no browser mutation, editor, scene or financial action.');
});
