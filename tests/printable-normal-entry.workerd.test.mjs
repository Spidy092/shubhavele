import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {createServer} from 'node:http';
import path from 'node:path';
import os from 'node:os';
import {createRequire} from 'node:module';
import {spawnSync} from 'node:child_process';
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
import {hashPassword} from 'better-auth/crypto';
import normalApp from '../workers/application/index.mjs';
import {INVITATION_TEMPLATES} from '../workers/shared/invitations.mjs';
import {printableAccountIntegrations} from '../src/printable/local-astro-integration.mjs';
import {PRINTABLE_CANDIDATES} from '../src/printable/private-contract.mjs';
import {localPrintableOrigin,printableLocalBuild,checkedPrintableCapability,PRINTABLE_ACCOUNT_PATH} from '../src/printable/normal-entry-contract.mjs';
const root=path.resolve(import.meta.dirname,'..'),deps=path.resolve(process.env.PRINTABLE_BROWSER_DEPENDENCIES||root);
const app=normalApp,id=()=>crypto.randomUUID();
const cap={evaluation:'private-owner',evaluationExpiresMs:Date.now()+60000,ownerId:null,privateDrafts:true,exportAvailable:false,candidates:PRINTABLE_CANDIDATES};
test('local-only normal product entry and exact candidate capability, never commercial quote',()=>{
 for(const origin of ['http://127.0.0.1:4023','http://localhost:4321','http://[::1]:4321'])assert.equal(localPrintableOrigin(origin),true);
 for(const origin of ['https://shubhavele.life','http://localhost.evil.invalid','http://localhost:4321/','http://user@localhost:4321','http://localhost:4321/path','http://localhost:4321?x=1',null])assert.equal(localPrintableOrigin(origin),false);
 const local={PRINTABLE_ACCOUNT_REVIEW_BUILD:'true',PRINTABLE_ACCOUNT_REVIEW_ORIGIN:'http://localhost:4321'};
 assert.equal(printableLocalBuild(local),true);assert.equal(printableAccountIntegrations(local).length,1);assert.deepEqual(printableAccountIntegrations({}),[]);
 for(const more of [{CF_PAGES:'1'},{CF_PAGES_BRANCH:'main'},{CF_PAGES_URL:'https://shubhavele.pages.dev'},{SHUBHAVELE_PAGES_SITE_TARGET:'apex-primary'},{PRINTABLE_ACCOUNT_REVIEW_ORIGIN:'https://shubhavele.life'},{PRINTABLE_ACCOUNT_REVIEW_BUILD:'false'}]){assert.equal(printableLocalBuild({...local,...more}),false);assert.deepEqual(printableAccountIntegrations({...local,...more}),[]);}
 assert.equal(checkedPrintableCapability(cap).accountPath,PRINTABLE_ACCOUNT_PATH);assert.equal(checkedPrintableCapability(cap).exportAvailable,false);
 assert.equal(checkedPrintableCapability({...cap,exportAvailable:true}),null);assert.equal(checkedPrintableCapability({...cap,evaluation:'public'}),null);assert.equal(checkedPrintableCapability({...cap,evaluationExpiresMs:Date.now()-1}),null);
 assert.equal(checkedPrintableCapability({...cap,candidates:[...cap.candidates.slice(1),cap.candidates[1]]}),null);
 assert.equal(checkedPrintableCapability({...cap,candidates:cap.candidates.map((x,i)=>i===0?{...x,pins:{...x.pins,renderer:2}}:x)}),null);
 assert.equal(checkedPrintableCapability({...cap,candidates:cap.candidates.map((x,i)=>i===0?{...x,exportAvailable:true}:x)}),null);
 // No price or entitlement is issued by the entry validator.
 assert.equal('draftPricePaisa' in checkedPrintableCapability(cap),false);assert.equal('quote' in checkedPrintableCapability(cap),false);
});
async function ddl(db,file){let b='',trigger=false;for(const line of(await fs.readFile(file,'utf8')).split(/\r?\n/)){const s=line.trim();if(!s||s.startsWith('--'))continue;b+=line+'\n';if(/^CREATE TRIGGER/i.test(s))trigger=true;if(s.endsWith(';')&&(!trigger||/^END;$/i.test(s))){await db.prepare(b).run();b='';trigger=false}}assert.equal(b,'',file)}
const run=(DB,q,...a)=>DB.prepare(q).bind(...a).run();
test('actual normal Shubhavele app and private printable account route share native identity, without public route or export',async t=>{
 // Build only actual selected application components from checkout; no
 // production Pages/Worker config changed. Compose route at test time only.
 const work=await fs.mkdtemp(path.join(os.tmpdir(),'shv-print-normal-'));t.after(()=>fs.rm(work,{recursive:true,force:true}));
 for(const dir of ['src/printable','src/studio','src/lib','src/components','src/templates','src/styles','workers/shared','public/app','public/brand']){await fs.mkdir(path.dirname(path.join(work,dir)),{recursive:true});await fs.cp(path.join(root,dir),path.join(work,dir),{recursive:true});}
 await fs.mkdir(path.join(work,'src/pages/app'),{recursive:true});
 await fs.copyFile(path.join(root,'src/pages/app/index.astro'),path.join(work,'src/pages/app/index.astro'));
 await fs.writeFile(path.join(work,'package.json'),'{"type":"module"}');await fs.writeFile(path.join(work,'astro.config.mjs'),'import{defineConfig}from"astro/config";import{printableAccountIntegrations}from"./src/printable/local-astro-integration.mjs";export default defineConfig({site:"https://shubhavele.life/",output:"static",trailingSlash:"always",devToolbar:{enabled:false},integrations:printableAccountIntegrations(process.env)});');
 await fs.symlink(path.join(deps,'node_modules'),path.join(work,'node_modules'),'dir');
 const buildEnv={...process.env};for(const k of ['CF_PAGES','CF_PAGES_BRANCH','CF_PAGES_URL','SHUBHAVELE_PAGES_SITE_TARGET','PRINTABLE_ACCOUNT_REVIEW_BUILD','PRINTABLE_ACCOUNT_REVIEW_ORIGIN'])delete buildEnv[k];
 const build=environment=>spawnSync(path.join(deps,'node_modules/.bin/astro'),['build'],{cwd:work,env:environment,encoding:'utf8',timeout:120000});
 // Normal account build before the explicit rehearsal composition: the candidate
 // is neither a generated public route nor a bundled downloadable art script.
 const ordinary=build(buildEnv);assert.equal(ordinary.status,0,ordinary.stdout+'\n'+ordinary.stderr);await assert.rejects(fs.stat(path.join(work,'dist/app/printable/index.html')));
 for(const filename of await fs.readdir(path.join(work,'dist'),{recursive:true})){if(!/\.(?:html|js|mjs)$/.test(filename))continue;const bytes=await fs.readFile(path.join(work,'dist',filename),'utf8');assert.ok(!bytes.includes('jasmine-garland'),filename+' leaked candidate registry');}
 // The very same integration invoked by actual astro.config.mjs now
 // injects the route and local-only account script; no copied route file.
 assert.match(await fs.readFile(path.join(root,'astro.config.mjs'),'utf8'),/printableAccountIntegrations\(process\.env\)/);
  const explicit=build({...buildEnv,PRINTABLE_ACCOUNT_REVIEW_BUILD:'true',PRINTABLE_ACCOUNT_REVIEW_ORIGIN:'http://127.0.0.1:4321'});assert.equal(explicit.status,0,explicit.stdout+'\n'+explicit.stderr);
 const mf=new Miniflare(convertV4MiniflareOptions({workers:[{name:'app',modules:true,compatibilityDate:'2026-12-10',script:'export default {fetch(){return new Response()}}',d1Databases:['DB'],r2Buckets:['DRAFTS','PUBLISHED_HTML']}]}));t.after(()=>mf.dispose());
 const DB=await mf.getD1Database('DB','app'),DRAFTS=await mf.getR2Bucket('DRAFTS','app'),PUBLISHED_HTML=await mf.getR2Bucket('PUBLISHED_HTML','app');
 for(const file of ['0001_auth.sql','0002_invitations.sql','0003_payments.sql','0004_publication.sql','0005_hosting.sql','0006_commerce.sql'])await ddl(DB,path.join(root,'workers/application/migrations',file));
 await ddl(DB,path.join(root,'workers/application/optional-migrations/printable-private/0001.sql'));
 const email='printable-normal@example.invalid',otherEmail='other-normal@example.invalid',owner='normal-owner-fixture',other='not-evaluation-owner-fixture',password='Synthetic normal account Password! 23';
 await run(DB,'INSERT INTO user(id,name,email,emailVerified,createdAt,updatedAt) VALUES(?,?,?,1,?,?)',owner,'Fictional normal customer',email,Date.now(),Date.now());await run(DB,'INSERT INTO account(id,accountId,providerId,userId,password,createdAt,updatedAt) VALUES(?,?,?,?,?,?,?)',id(),owner,'credential',owner,await hashPassword(password),Date.now(),Date.now());
 await run(DB,'INSERT INTO user(id,name,email,emailVerified,createdAt,updatedAt) VALUES(?,?,?,1,?,?)',other,'Other fictional normal user',otherEmail,Date.now(),Date.now());await run(DB,'INSERT INTO account(id,accountId,providerId,userId,password,createdAt,updatedAt) VALUES(?,?,?,?,?,?,?)',id(),other,'credential',other,await hashPassword(password),Date.now(),Date.now());
 let origin,env;const dist=path.join(work,'dist'),types={'.html':'text/html','.mjs':'text/javascript','.js':'text/javascript','.css':'text/css','.woff2':'font/woff2','.webp':'image/webp','.png':'image/png','.ico':'image/x-icon'};
 const server=createServer(async(req,res)=>{try{
  const u=new URL(req.url,origin);
  if(u.pathname.startsWith('/api/')){const chunks=[];for await(const chunk of req)chunks.push(chunk);const headers=new Headers(req.headers);headers.set('cf-connecting-ip','192.0.2.211');const request=new Request(origin+req.url,{method:req.method,headers,...(['GET','HEAD'].includes(req.method)?{}:{body:Buffer.concat(chunks)})});const response=await app.fetch(request,env,{}),out=Object.fromEntries(response.headers);delete out['set-cookie'];const cookies=response.headers.getSetCookie();if(cookies.length)out['set-cookie']=cookies;res.writeHead(response.status,out);res.end(Buffer.from(await response.arrayBuffer()));return}
  let file=path.resolve(dist,'.'+u.pathname);if(!file.startsWith(dist+path.sep)&&file!==dist)throw Error();if((await fs.stat(file)).isDirectory())file=path.join(file,'index.html');const bytes=await fs.readFile(file);res.writeHead(200,{'content-type':types[path.extname(file)]||'application/octet-stream'});res.end(bytes);
 }catch(e){res.writeHead(404);res.end()}});
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));origin='http://127.0.0.1:'+server.address().port;t.after(()=>{server.closeAllConnections();server.close()});
 env={DB,DRAFTS,PUBLISHED_HTML,APP_ORIGIN:origin,APP_ENV:'development',AUTH_LOCAL_DEV:'true',AUTH_EMAIL_MODE:'capture',PRINTABLE_PRIVATE_DRAFTS:'true',PRINTABLE_REVIEW_OWNER_ID:owner,PRINTABLE_REVIEW_EXPIRES_MS:String(Date.now()+300000),BETTER_AUTH_SECRET:id()+id(),AUTH_EMAIL_OUTBOX_KEY:id()+id()};
 // Existing animated registry and host boundaries remain byte-for-byte base behavior.
 for(const config of [{...env,PRINTABLE_REVIEW_OWNER_ID:''},{...env,PRINTABLE_PRIVATE_DRAFTS:'false'},{...env,APP_PRIMARY_HOST_TARGET:'apex-primary'},{...env,APP_ENV:'production',APP_PRIMARY_HOST_TARGET:'apex-primary',APP_ORIGIN:'https://shubhavele.life'}]){
  const a=await app.fetch(new Request(origin+'/api/printable/capabilities'),config,{});assert.ok([401,404,503].includes(a.status));assert.doesNotMatch(await a.text(),/privateDrafts|jasmine-garland/);
 }
 const templates=await app.fetch(new Request(origin+'/api/templates'),env,{});assert.equal(templates.status,200);const registry=await templates.json();assert.deepEqual(new Set(registry.templates.map(x=>x.id)),new Set(Object.keys(INVITATION_TEMPLATES)));assert.equal((await app.fetch(new Request(origin+'/api/save-date/capabilities'),env,{})).status,404);assert.ok(registry.templates.length>0);assert.ok(registry.templates.every(x=>!x.id.startsWith('printable:')));assert.ok(!JSON.stringify(registry).includes('jasmine-garland'));
 const require=createRequire(path.join(deps,'package.json')),pw=require('playwright'),AxeBuilder=require('@axe-core/playwright').default,browser=await pw.chromium.launch({executablePath:process.env.STUDIO_CHROMIUM_PATH||undefined,args:['--no-sandbox']});t.after(()=>browser.close());
 const context=await browser.newContext({viewport:{width:390,height:844}}),page=await context.newPage();let downloads=0,external=[],errors=[];page.on('pageerror',e=>errors.push(e.message));page.on('download',()=>downloads++);
 await page.addInitScript(()=>{window.__printCsp=[];document.addEventListener('securitypolicyviolation',e=>window.__printCsp.push(e.violatedDirective));});
 await context.route('**/*',r=>{if(new URL(r.request().url()).origin!==origin){external.push(r.request().url());return r.abort();}return r.continue()});
 // Disabled product fails closed even if an old local HTML file exists.
 env.PRINTABLE_PRIVATE_DRAFTS='false';await page.goto(origin+PRINTABLE_ACCOUNT_PATH);await page.getByText('Printable account preview is unavailable here.').waitFor();assert.equal(await page.locator('.pa-app').count(),0);
 env.PRINTABLE_PRIVATE_DRAFTS='true';await page.goto(origin+'/app/');await page.getByRole('link',{name:'Open printable cards'}).waitFor();await page.getByRole('link',{name:'Open printable cards'}).click();await page.waitForURL(origin+PRINTABLE_ACCOUNT_PATH);await page.getByText('Sign in first. Your current preview remains in this tab.').waitFor();assert.equal(await page.locator('.pa-mini svg').count(),10);assert.equal(await page.getByText('Pricing and checkout are not released. Preview is free; no downloadable product or print order is available.').count(),1);assert.doesNotMatch(await page.locator('body').textContent(),/₹199/);
 await page.getByRole('button',{name:'Rose Folio',exact:true}).click();await page.getByLabel('First name',{exact:true}).fill('ಅನನ್ಯ');assert.equal(await page.getByRole('button',{name:'Save to account'}).isDisabled(),true);
 // Real normal customer sign-in UI, not a fixture identity injection.
 const [account]=await Promise.all([context.waitForEvent('page'),page.getByRole('link',{name:'Open account sign-in'}).click()]);await account.waitForLoadState();assert.equal(new URL(account.url()).pathname,'/app/');await account.locator('#auth-form').waitFor();await account.locator('#auth-form [name=email]').fill(email);await account.locator('#auth-form [name=password]').fill(password);await account.locator('#auth-submit').click();await account.locator('#sign-out').waitFor({state:'visible'});await account.getByRole('link',{name:'Open printable cards'}).waitFor();await account.close();
 await page.bringToFront();await page.getByRole('button',{name:'Check account'}).click();await page.getByText('Account ready. Save the current card or restore a saved card.').waitFor();assert.equal(await page.getByLabel('First name',{exact:true}).inputValue(),'ಅನನ್ಯ');await page.getByRole('button',{name:'Save to account'}).click();await page.getByText('Account draft saved · version 1.').waitFor();
 const signed=await context.request.get(origin+'/api/auth/get-session');assert.equal((await signed.json()).user.id,owner);
 await page.reload();await page.getByText('Account ready. Save the current card or restore a saved card.').waitFor();const draft=await page.locator('#pa-account-list option').nth(1).getAttribute('value');await page.locator('#pa-account-list').selectOption(draft);page.once('dialog',d=>d.accept());await page.getByRole('button',{name:'Restore selected card'}).click();await page.getByText('Recovered account version 1.').waitFor();assert.equal(await page.getByLabel('First name',{exact:true}).inputValue(),'ಅನನ್ಯ');assert.equal(await page.locator('[data-export]').evaluateAll(bs=>bs.every(b=>b.disabled)),true);assert.equal((await context.request.post(origin+'/api/printable/export',{headers:{origin},data:{}})).status(),404);assert.equal((await context.request.post(origin+'/api/printable/checkout',{headers:{origin},data:{}})).status(),404);
 for(const width of [320,360,390,768,1440]){await page.setViewportSize({width,height:844});assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false)}
 const axe=await new AxeBuilder({page}).analyze();assert.deepEqual(axe.violations.map(v=>({id:v.id,nodes:v.nodes.map(n=>n.target)})),[]);
 assert.deepEqual(await page.evaluate(()=>window.__printCsp),[]);assert.deepEqual(external,[]);assert.deepEqual(errors,[]);assert.equal(downloads,0);
 if(process.env.PRINTABLE_NORMAL_CAPTURE){await fs.mkdir(process.env.PRINTABLE_NORMAL_CAPTURE,{recursive:true});await page.screenshot({path:path.join(process.env.PRINTABLE_NORMAL_CAPTURE,'normal-printable-desktop.png'),fullPage:true});await page.setViewportSize({width:390,height:844});await page.screenshot({path:path.join(process.env.PRINTABLE_NORMAL_CAPTURE,'normal-printable-mobile.png'),fullPage:true});}
 // A same-owner candidate renderer pin changes on the actual capability
 // response: existing recovered private draft must disappear immediately.
 const pinMismatch=async route=>{const actual=await route.fetch();const data=await actual.json();assert.equal(data.ownerId,owner);data.candidates[0].pins.renderer=2;await route.fulfill({status:200,contentType:'application/json',body:JSON.stringify(data)});};
 await page.route('**/api/printable/capabilities',pinMismatch);await page.getByRole('button',{name:'Check account'}).click();await page.getByText('Printable account preview is unavailable here.').waitFor();assert.equal(await page.locator('.pa-app').count(),0);await page.unroute('**/api/printable/capabilities',pinMismatch);
 // Re-open exact current capability and recover real account draft.
 const restore=async()=>{await page.reload();await page.getByText('Account ready. Save the current card or restore a saved card.').waitFor();await page.locator('#pa-account-list').selectOption(draft);page.once('dialog',d=>d.accept());await page.getByRole('button',{name:'Restore selected card'}).click();await page.getByText('Recovered account version 1.').waitFor();assert.equal(await page.getByLabel('First name',{exact:true}).inputValue(),'ಅನನ್ಯ');};
 await restore();
 // Same account, different lease expiry: old mount must NOT silently renew.
 // Allow a cold browser to reload and restore before testing automatic expiry.
 const restoreLeaseMs=45000;
 env.PRINTABLE_REVIEW_EXPIRES_MS=String(Date.now()+restoreLeaseMs);
 await page.getByRole('button',{name:'Check account'}).click();await page.getByText('Printable account preview is unavailable here.').waitFor();assert.equal(await page.locator('.pa-app').count(),0);
 // Explicit re-entry under new exact lease, then expiry without a new click.
 await restore();await page.getByText('Printable account preview is unavailable here.').waitFor({timeout:restoreLeaseMs+5000});assert.equal(await page.locator('.pa-app').count(),0);assert.equal((await context.request.get(origin+'/api/printable/drafts')).status(),403);
 // Re-authorize only this synthetic fixture to reproduce a D1 write crossing
 // the explicit expiry boundary. The actual native session remains valid.
 env.PRINTABLE_REVIEW_EXPIRES_MS=String(Date.now()+300000);const savedRow=await (await context.request.get(origin+'/api/printable/drafts/'+draft)).json();
 // Let local D1 reach the insert before the proxy holds it across expiry.
 let fired=false;const expires=Date.now()+20000;
 env.PRINTABLE_REVIEW_EXPIRES_MS=String(expires);env.DB=new Proxy(DB,{get(target,prop){if(prop!=='prepare'){const value=Reflect.get(target,prop,target);return typeof value==='function'?value.bind(target):value;}return q=>{const statement=target.prepare(q);if(!q.startsWith('INSERT OR IGNORE INTO printable_private_versions'))return statement;return {bind(...args){const inner=statement.bind(...args);return {async run(){fired=true;while(Date.now()<=expires+20)await new Promise(r=>setTimeout(r,10));return inner.run()}}}}}}});
 const crossDeadline=await context.request.put(origin+'/api/printable/drafts/'+draft,{headers:{origin},data:{expectedOwnerId:owner,version:1,content:{...savedRow.content,draft:{...savedRow.content.draft,one:'Never saved after expiry'}}}});
 assert.equal(fired,true,'actual D1 insert was not reached');assert.equal(crossDeadline.status(),403);assert.equal((await DB.prepare('SELECT count(*) n FROM printable_private_versions').first()).n,1);
 env.DB=DB;env.PRINTABLE_REVIEW_EXPIRES_MS=String(Date.now()+300000);await restore();
 // Same verified owner, held refresh: hide private DOM immediately, retain
 // pending text only in memory and reveal after exact same owner proof.
 await page.getByLabel('First name',{exact:true}).fill('Private pending owner edit');
 let heldSame,releaseSame,deliveredSame;const heldSameP=new Promise(r=>heldSame=r),sameGate=new Promise(r=>releaseSame=r),deliveredSameP=new Promise(r=>deliveredSame=r);
 let sameIntercepted=false;const delaySame=async route=>{if(sameIntercepted)return route.continue();sameIntercepted=true;const response=await route.fetch();heldSame();await sameGate;await route.fulfill({response});deliveredSame();};
 await page.route('**/api/printable/capabilities',delaySame);
 await page.evaluate(()=>{window.dispatchEvent(new Event('focus'));if(!document.querySelector('#normal-printable').hidden||!document.querySelector('#normal-printable').inert)throw Error('private card not synchronously masked');});
 await heldSameP;assert.equal(await page.locator('#normal-printable').isVisible(),false);await page.evaluate(()=>window.dispatchEvent(new PageTransitionEvent('pagehide',{persisted:true})));releaseSame();await deliveredSameP;assert.equal(await page.locator('#normal-printable').isVisible(),false);await page.evaluate(()=>window.dispatchEvent(new PageTransitionEvent('pageshow',{persisted:true})));await page.locator('#normal-printable').waitFor();assert.equal(await page.getByLabel('First name',{exact:true}).inputValue(),'Private pending owner edit');await page.unroute('**/api/printable/capabilities',delaySame);
 // Connectivity uncertainty does not expose private content, erase the pending
 // same-owner card, or claim a loss. Explicit recheck recovers only same owner.
 const abortRefresh=route=>route.abort();await page.route('**/api/printable/capabilities',abortRefresh);await page.evaluate(()=>window.dispatchEvent(new Event('focus')));await page.getByRole('button',{name:'Recheck printable access'}).waitFor();assert.equal(await page.locator('#normal-printable').isVisible(),false);await page.unroute('**/api/printable/capabilities',abortRefresh);await page.getByRole('button',{name:'Recheck printable access'}).click();await page.locator('#normal-printable').waitFor();assert.equal(await page.getByLabel('First name',{exact:true}).inputValue(),'Private pending owner edit');
 // Hold a genuinely successful old owner A capability response. Switch the
 // real account in another normal application tab before allowing it back.
 let heldOld,releaseOld;const heldOldP=new Promise(r=>heldOld=r),oldGate=new Promise(r=>releaseOld=r);let firstOld=true;
 const holdOld=async route=>{if(!firstOld)return route.continue();firstOld=false;const response=await route.fetch();assert.equal((await response.json()).ownerId,owner);heldOld();await oldGate;await route.fulfill({response}).catch(()=>{});};
 await page.route('**/api/printable/capabilities',holdOld);await page.evaluate(()=>window.dispatchEvent(new Event('focus')));await heldOldP;assert.equal(await page.locator('#normal-printable').isVisible(),false);
 const otherTab=await context.newPage();await context.clearCookies();await otherTab.goto(origin+'/app/');await otherTab.locator('#auth-form [name=email]').fill(otherEmail);await otherTab.locator('#auth-form [name=password]').fill(password);await otherTab.locator('#auth-submit').click();await otherTab.locator('#sign-out').waitFor({state:'visible'});
 const forbidden=await context.request.get(origin+'/api/printable/capabilities');assert.equal(forbidden.status(),403);assert.equal((await forbidden.json()).error,'printable_evaluation_not_granted');
 assert.equal((await context.request.get(origin+'/api/printable/drafts')).status(),403);assert.equal((await context.request.get(origin+'/api/printable/drafts/'+draft)).status(),403);
 await page.bringToFront();await page.evaluate(()=>window.dispatchEvent(new Event('focus')));await page.getByText('Printable account preview is unavailable here.').waitFor();assert.equal(await page.locator('.pa-app').count(),0);
 releaseOld();await page.unroute('**/api/printable/capabilities',holdOld);assert.equal(await page.locator('.pa-app').count(),0);assert.doesNotMatch(await page.locator('body').textContent(),/Private pending owner edit/);await otherTab.close();
 
 assert.equal((await DB.prepare('SELECT count(*) n FROM printable_private_versions').first()).n,1);

});
