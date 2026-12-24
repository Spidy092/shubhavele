import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
import {hashPassword} from 'better-auth/crypto';
import {handleAuth} from '../workers/application/auth.mjs';
import {handlePrintablePrivate} from '../workers/application/printable/private-drafts.mjs';
import {SAMPLE} from '../src/printable/renderer.mjs';
import {createHash} from 'node:crypto';
test('v1 renderer and original vector catalogue exact source files retain PR57 pins',async()=>{
 for(const [file,sha] of Object.entries({'catalog.mjs':'1ab35952c56495a4f7506c721c0fb5fec1ba7afb','renderer.mjs':'a0c838958bd21230005f4a1616cd8d995c8929bd','exports.mjs':'1a4006921acab585421f46734b2e079983952f87'})){const b=await fs.readFile('src/printable/'+file);assert.equal(createHash('sha1').update('blob '+b.length+'\0').update(b).digest('hex'),sha);}
});
const id=()=>crypto.randomUUID(),base='http://127.0.0.1:4385',P='/api/printable/';
async function ddl(db,path){let b='',trigger=false;for(const line of(await fs.readFile(path,'utf8')).split(/\r?\n/)){const s=line.trim();if(!s||s.startsWith('--'))continue;b+=line+'\n';if(/^CREATE TRIGGER/i.test(s))trigger=true;if(s.endsWith(';')&&(!trigger||/^END;$/i.test(s))){await db.prepare(b).run();b='';trigger=false}}assert.equal(b,'')}
const run=(db,q,...args)=>db.prepare(q).bind(...args).run();
test('real Better Auth native D1 printable lifecycle',async t=>{
 const mf=new Miniflare(convertV4MiniflareOptions({workers:[{name:'printables',modules:true,compatibilityDate:'2026-12-10',script:'export default {fetch(){return new Response()}}',d1Databases:['DB']}]}));t.after(()=>mf.dispose());
 const DB=await mf.getD1Database('DB','printables');await ddl(DB,'workers/application/migrations/0001_auth.sql');await ddl(DB,'workers/application/optional-migrations/printable-private/0001.sql');
 const env={DB,APP_ORIGIN:base,APP_ENV:'development',AUTH_LOCAL_DEV:'true',AUTH_EMAIL_MODE:'capture',PRINTABLE_PRIVATE_DRAFTS:'true',BETTER_AUTH_SECRET:id()+id(),AUTH_EMAIL_OUTBOX_KEY:id()+id()};
 const password='Synthetic fixture only Password! 23',cookies={};
 async function login(who){const r=await handleAuth(new Request(base+'/api/auth/sign-in/email',{method:'POST',headers:{origin:base,'content-type':'application/json','cf-connecting-ip':'192.0.2.112'},body:JSON.stringify({email:who+'@example.invalid',password})}),env);assert.equal(r.status,200,await r.clone().text());return r.headers.getSetCookie().map(c=>c.split(';')[0]).join('; ')}
 for(const who of ['print-a','print-b']){await run(DB,'INSERT INTO user(id,name,email,emailVerified,createdAt,updatedAt) VALUES(?,?,?,1,?,?)',who,'Synthetic user',who+'@example.invalid',Date.now(),Date.now());await run(DB,'INSERT INTO account(id,accountId,providerId,userId,password,createdAt,updatedAt) VALUES(?,?,?,?,?,?,?)',id(),who,'credential',who,await hashPassword(password),Date.now(),Date.now());cookies[who]=await login(who)}
 const content=(name='Ananya',designId='jasmine-garland')=>({designId,draft:{...SAMPLE,one:name},bleed:3,safeMm:5});
 const call=(path,body,opts={})=>handlePrintablePrivate(new Request((opts.origin||base)+P+path,{method:opts.method||(body?'POST':'GET'),headers:{cookie:opts.cookie===null?'':cookies[opts.cookie||'print-a'],'origin':opts.requestOrigin||base,'content-type':'application/json',...opts.headers},...(body?{body:JSON.stringify(body)}:{})}),opts.env||env);
 const ok=async(...args)=>{const r=await call(...args);assert.ok([200,201].includes(r.status),r.status+' '+await r.clone().text());return r.json()};
 let local=id(),claimed;
 await t.test('candidate list ten exact pins, disabled/live modes and no paid export',async()=>{
  const cap=await ok('capabilities',undefined,{cookie:null});assert.equal(cap.ownerId,null);assert.equal(cap.candidates.length,10);assert.equal(cap.exportAvailable,false);assert.ok(cap.candidates.every(x=>x.id.startsWith('printable:')&&x.draftPricePaisa===19900&&!x.exportAvailable));
  assert.equal((await call('capabilities',undefined,{env:{...env,APP_ENV:'production'}})).status,404);assert.equal((await call('capabilities',undefined,{env:{...env,PRINTABLE_PRIVATE_DRAFTS:'false'}})).status,404);assert.equal((await call('drafts',undefined,{cookie:null})).status,401);
  assert.equal((await call('checkout',{})).status,404);assert.equal((await call('export',{})).status,404);assert.equal((await call('capabilities',undefined,{headers:{'sec-fetch-site':'cross-site'}})).status,403);
 });
 await t.test('claim explicit scoped, idempotent, cross-account and portrait denied',async()=>{
  const b={expectedOwnerId:'print-a',localDraftId:local,content:content('ಅನನ್ಯ')};
  assert.equal((await call('drafts/claim',b,{requestOrigin:'https://evil.invalid'})).status,403);
  assert.equal((await call('drafts/claim',b,{cookie:'print-b'})).status,409);
  claimed=await ok('drafts/claim',b);assert.equal(claimed.version,1);assert.equal(claimed.content.draft.one,'ಅನನ್ಯ');assert.equal(claimed.ownerId,'print-a');assert.equal((await ok('drafts/claim',b)).id,claimed.id);
  assert.equal((await call('drafts/claim',{...b,content:content('changed')})).status,409);
  const privatePic=content();privatePic.draft.photo={url:'data:image/jpeg;base64,ZmFrZQ==',width:20,height:20};assert.equal((await call('drafts/claim',{...b,localDraftId:id(),content:privatePic})).status,400);
  assert.equal((await call('drafts/'+claimed.id,undefined,{cookie:'print-b'})).status,404);assert.equal((await ok('drafts',undefined,{cookie:'print-b'})).drafts.length,0);
 });
 await t.test('concurrent save allows one winner and old exact version stays immutable',async()=>{
  const p='drafts/'+claimed.id,act=x=>call(p,{expectedOwnerId:'print-a',version:1,content:content(x,'rose-folio')},{method:'PUT'});
  const a=await Promise.all([act('first winner'),act('second winner')]);assert.deepEqual(a.map(x=>x.status).sort(),[201,409]);
  const latest=await ok(p);assert.equal(latest.version,2);assert.equal(latest.content.designId,'rose-folio');assert.equal((await ok(p+'/versions/1')).content.draft.one,'ಅನನ್ಯ');assert.equal((await ok(p+'/versions/1')).content.designId,'jasmine-garland');
  assert.equal((await ok(p,{expectedOwnerId:'print-a',version:2,content:latest.content},{method:'PUT'})).version,2);
  assert.equal((await ok('drafts')).drafts.length,1);
  await assert.rejects(()=>run(DB,'UPDATE printable_private_versions SET frozen_json=? WHERE draft_id=?','{}',claimed.id),/immutable_printable_version/);
 });
 await t.test('statement-time revoked native session cannot write; existing versions retained',async()=>{
  cookies['print-a']=await login('print-a');
  let fired=false;const wrapper=new Proxy(DB,{get(target,prop){if(prop!=='prepare'){const value=Reflect.get(target,prop,target);return typeof value==='function'?value.bind(target):value;}return q=>{const statement=target.prepare(q);if(!q.startsWith('INSERT OR IGNORE INTO printable_private_versions'))return statement;return {bind(...args){const inner=statement.bind(...args);return {async run(){fired=true;await run(DB,"DELETE FROM session WHERE userId=?",'print-a');return inner.run()}}}}}}});
  const r=await call('drafts/'+claimed.id,{expectedOwnerId:'print-a',version:2,content:content('revoked write')},{method:'PUT',env:{...env,DB:wrapper}});assert.equal(fired,true,await r.clone().text());assert.equal(r.status,401,await r.clone().text());assert.equal((await DB.prepare('SELECT count(*) n FROM printable_private_versions').first()).n,2);
  assert.equal((await call('drafts')).status,401);cookies['print-a']=await login('print-a');assert.equal((await ok('drafts/'+claimed.id)).version,2);
  fired=false;const expired=new Proxy(DB,{get(target,prop){if(prop!=='prepare'){const value=Reflect.get(target,prop,target);return typeof value==='function'?value.bind(target):value;}return q=>{const statement=target.prepare(q);if(!q.startsWith('INSERT OR IGNORE INTO printable_private_versions'))return statement;return {bind(...args){const inner=statement.bind(...args);return {async run(){fired=true;await run(DB,'UPDATE session SET expiresAt=? WHERE userId=?',new Date(Date.now()-1000).toISOString(),'print-a');return inner.run()}}}}}}});
  const late=await call('drafts/'+claimed.id,{expectedOwnerId:'print-a',version:2,content:content('expired write')},{method:'PUT',env:{...env,DB:expired}});assert.equal(fired,true,await late.clone().text());assert.equal(late.status,401);assert.equal((await DB.prepare('SELECT count(*) n FROM printable_private_versions').first()).n,2);
 });
});

import {createServer} from 'node:http';
import path from 'node:path';
import {createRequire} from 'node:module';
test('actual browser printable preview, normal account sign-in and recovery at mobile and desktop',async t=>{
 const mf=new Miniflare(convertV4MiniflareOptions({workers:[{name:'browser',modules:true,compatibilityDate:'2026-12-10',script:'export default {fetch(){return new Response()}}',d1Databases:['DB']}]}));t.after(()=>mf.dispose());
 const DB=await mf.getD1Database('DB','browser');await ddl(DB,'workers/application/migrations/0001_auth.sql');await ddl(DB,'workers/application/optional-migrations/printable-private/0001.sql');const password='Synthetic fixture only Password! 23';
 for(const who of ['browser-a','browser-b']){await run(DB,'INSERT INTO user(id,name,email,emailVerified,createdAt,updatedAt) VALUES(?,?,?,1,?,?)',who,'Fictional customer',who+'@example.invalid',Date.now(),Date.now());await run(DB,'INSERT INTO account(id,accountId,providerId,userId,password,createdAt,updatedAt) VALUES(?,?,?,?,?,?,?)',id(),who,'credential',who,await hashPassword(password),Date.now(),Date.now())}
 let origin,env;const root=path.resolve(import.meta.dirname,'..'),deps=path.resolve(process.env.PRINTABLE_BROWSER_DEPENDENCIES||root);
 const types={'.html':'text/html','.mjs':'text/javascript','.css':'text/css','.woff2':'font/woff2','.webp':'image/webp'};
 const server=createServer(async(req,res)=>{try{
  const p=new URL(req.url,origin).pathname;
  if(p.startsWith('/api/')){const chunks=[];for await(const c of req)chunks.push(c);const reqHeaders=new Headers(req.headers);reqHeaders.set('cf-connecting-ip','192.0.2.122');const r=new Request(origin+req.url,{method:req.method,headers:reqHeaders,...(['GET','HEAD'].includes(req.method)?{}:{body:Buffer.concat(chunks)})});const result=p.startsWith('/api/auth/')?await handleAuth(r,env):await handlePrintablePrivate(r,env);
   if(!result){res.writeHead(404);res.end();return;}const hs=Object.fromEntries(result.headers);delete hs['set-cookie'];const sc=result.headers.getSetCookie();if(sc.length)hs['set-cookie']=sc;res.writeHead(result.status,hs);res.end(Buffer.from(await result.arrayBuffer()));return;}
  if(!/^\/(?:src\/printable\/|design\/review\/printable-private\/|node_modules\/@fontsource(?:-variable)?\/|public\/brand\/logo-original.webp$)/.test(p))throw Error('denied');const base=p.startsWith('/node_modules/')?deps:root;const f=path.resolve(base,'.'+p);if(!f.startsWith(base+path.sep))throw Error('bad path');const b=await fs.readFile(f);res.writeHead(200,{'content-type':types[path.extname(f)]||'application/octet-stream'});res.end(b);
 }catch{res.writeHead(404);res.end();}});
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));origin='http://127.0.0.1:'+server.address().port;t.after(()=>{server.closeAllConnections();server.close()});
 env={DB,APP_ORIGIN:origin,APP_ENV:'development',AUTH_LOCAL_DEV:'true',AUTH_EMAIL_MODE:'capture',PRINTABLE_PRIVATE_DRAFTS:'true',BETTER_AUTH_SECRET:id()+id(),AUTH_EMAIL_OUTBOX_KEY:id()+id()};
 const require=createRequire(path.resolve(deps,'package.json')),chromium=require('playwright').chromium,browser=await chromium.launch({executablePath:process.env.STUDIO_CHROMIUM_PATH||undefined,args:['--no-sandbox']});t.after(()=>browser.close());
 const context=await browser.newContext({viewport:{width:390,height:844}}),page=await context.newPage();let external=[],errors=[],downloads=0;page.on('pageerror',e=>errors.push(e.message));page.on('download',()=>downloads++);await page.route('**/*',r=>{if(new URL(r.request().url()).origin!==origin){external.push(r.request().url());return r.abort()}return r.continue()});
 const AxeBuilder=require('@axe-core/playwright').default;
 const localPage=origin+'/design/review/printable-private/index.html',status=()=>page.locator('#pa-save-state').textContent();
 const login=async who=>{await context.clearCookies();const r=await context.request.post(origin+'/api/auth/sign-in/email',{headers:{origin},data:{email:who+'@example.invalid',password}});assert.equal(r.status(),200,await r.text());};
 await page.goto(localPage);await page.getByText('Sign in first. Your current preview remains in this tab.').waitFor();assert.equal(await page.locator('.pa-mini svg').count(),10);
 await page.getByRole('button',{name:'Rose Folio',exact:true}).click();await page.getByLabel('First name',{exact:true}).fill('ಅನನ್ಯ');await page.getByLabel('Second name (optional)').fill('ಕಿರಣ');assert.equal(await page.locator('.pa-art svg [data-card-field="First name"]').textContent(),'ಅನನ್ಯ');assert.equal(await page.getByRole('button',{name:'Save to account'}).isDisabled(),true);
 assert.ok(await page.getByText(/Proposed printable price ₹199/).isVisible());assert.equal(await page.locator('[data-export]').evaluateAll(bs=>bs.every(b=>b.disabled)),true);
 await login('browser-a');await page.getByRole('button',{name:'Check account'}).click();await page.getByText('Account ready. Save the current card or restore a saved card.').waitFor();assert.equal(await page.getByLabel('First name',{exact:true}).inputValue(),'ಅನನ್ಯ');
 await page.getByRole('button',{name:'Save to account'}).click();await page.getByText('Account draft saved · version 1.').waitFor();assert.equal(await page.locator('#pa-account-list option').count(),2);
 await page.reload();await page.getByText('Account ready. Save the current card or restore a saved card.').waitFor();assert.equal(await page.getByLabel('First name',{exact:true}).inputValue(),'Ananya');const saved=await page.locator('#pa-account-list option').nth(1).getAttribute('value');await page.locator('#pa-account-list').selectOption(saved);page.once('dialog',d=>d.accept());await page.getByRole('button',{name:'Restore selected card'}).click();await page.getByText('Recovered account version 1.').waitFor();assert.equal(await page.getByLabel('First name',{exact:true}).inputValue(),'ಅನನ್ಯ');assert.equal(await page.getByRole('heading',{name:'Rose Folio'}).count(),1);
 await page.getByLabel('First name',{exact:true}).fill('ಅನನ್ಯಾ');let wrote=false;
 const failList=async route=>{if(route.request().method()==='PUT'){const real=await route.fetch();assert.equal(real.status(),201);wrote=true;await route.fulfill({response:real});return;}if(wrote&&route.request().method()==='GET'&&new URL(route.request().url()).pathname==='/api/printable/drafts'){wrote=false;await route.fulfill({status:503,contentType:'application/json',body:'{"error":"unavailable"}'});return;}await route.continue();};
 await page.route('**/api/printable/drafts**',failList);
 await page.getByRole('button',{name:'Save to account'}).click();await page.getByText(/Account draft saved · version 2. Saved card list unavailable/).waitFor();await page.unroute('**/api/printable/drafts**',failList);
 await page.getByRole('button',{name:'Check account'}).click();await page.getByText('Account ready. Save the current card or restore a saved card.').waitFor();
 // Obtain the actual owner A version response, then change the normal auth
 // session before it reaches the browser editor. Old card must never hydrate.
 let releaseRecovery,observedRecovery;const observed=new Promise(r=>observedRecovery=r),gate=new Promise(r=>releaseRecovery=r);
 const holdRecovery=async route=>{if(route.request().method()==='GET'){const actual=await route.fetch();assert.equal(actual.status(),200);observedRecovery();await gate;await route.fulfill({response:actual});return;}await route.continue()};
 await page.route('**/api/printable/drafts/'+saved,holdRecovery);await page.locator('#pa-account-list').selectOption(saved);page.once('dialog',d=>d.accept());await page.getByRole('button',{name:'Restore selected card'}).click();await observed;await login('browser-b');releaseRecovery();await page.getByText('Account changed during recovery. No previous account card was opened.').waitFor();
 assert.equal(await page.getByLabel('First name',{exact:true}).inputValue(),'Ananya');await page.unroute('**/api/printable/drafts/'+saved,holdRecovery);
 for(const width of [320,360,390,768,1440]){await page.setViewportSize({width,height:900});assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);}
 await login('browser-b');await page.getByRole('button',{name:'Check account'}).click();await page.getByText('Account ready. Save the current card or restore a saved card.').waitFor();assert.equal(await page.getByLabel('First name',{exact:true}).inputValue(),'Ananya');assert.equal(await page.locator('#pa-account-list option').count(),1);assert.equal(await page.evaluate(()=>localStorage.getItem('shv-printable-draft-v1')),null);
 const audit=await new AxeBuilder({page}).include('.pa-app').analyze();assert.deepEqual(audit.violations.map(v=>({id:v.id,nodes:v.nodes.map(n=>n.target)})),[]);
 if(process.env.PRINTABLE_PRIVATE_CAPTURE){await fs.mkdir(process.env.PRINTABLE_PRIVATE_CAPTURE,{recursive:true});await page.screenshot({path:path.join(process.env.PRINTABLE_PRIVATE_CAPTURE,'account-desktop.png'),fullPage:true});await page.setViewportSize({width:390,height:844});await page.screenshot({path:path.join(process.env.PRINTABLE_PRIVATE_CAPTURE,'account-mobile.png'),fullPage:true});}
 assert.equal(downloads,0);assert.deepEqual(external,[]);assert.deepEqual(errors,[]);
});
