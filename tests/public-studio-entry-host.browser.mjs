import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {resolve,sep,extname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {chromium} from 'playwright';
import {Miniflare} from 'miniflare';
import {build} from 'esbuild';
import {publicStudioEntry} from '../src/studio/guest-entry.mjs';
const root=fileURLToPath(new URL('../',import.meta.url)),dist=resolve(process.env.SHUBHAVELE_QA_STATIC_DIST||resolve(root,'dist'));
const apex='https://shubhavele.life',live='https://live.shubhavele.life',localPath='/app/?template=naadu';
const storage='shubhavele:guest:naadu:v1';
const declared=process.env.SHUBHAVELE_QA_PRIMARY_ORIGIN;
const hostMarker=(await readFile(resolve(dist,'app/index.html'),'utf8')).match(/data-primary-origin="([^"]+)"/)?.[1];
const primary=declared===undefined?hostMarker||null:declared==='preview'?null:declared;
assert.ok(primary===null||[apex,live].includes(primary));
assert.equal(hostMarker||null,primary);
const alias=primary===apex?live:apex;

const mime={'.js':'text/javascript','.mjs':'text/javascript','.html':'text/html','.css':'text/css','.webp':'image/webp','.svg':'image/svg+xml','.png':'image/png','.woff2':'font/woff2','.mp3':'audio/mpeg'};
test('only the explicit final-site target produces an absolute public entry; arbitrary paths/origins cannot be injected',()=>{
 assert.equal(publicStudioEntry(undefined),'/app/');
 assert.equal(publicStudioEntry(new URL(apex),{customize:true}),localPath);
 assert.equal(publicStudioEntry(new URL(apex),{customize:true,target:'apex-primary'}),apex+localPath);
 assert.equal(publicStudioEntry(new URL('https://live.shubhavele.life.example.test'),{customize:true}),localPath);
 assert.equal(publicStudioEntry(new URL(live)) , live+'/app/');
 assert.equal(publicStudioEntry(new URL(live),{customize:true}),live+localPath);
});
test('actual static catalogue and readiness links direct new visits to the final origin; same-browser apex data and protected return links never move',{timeout:90000},async t=>{
 const bundle=await build({entryPoints:[resolve(root,'workers/application/index.mjs')],bundle:true,write:false,platform:'browser',format:'esm',conditions:['workerd','worker','module'],external:['node:*','cloudflare:*']});
 const mf=new Miniflare({telemetry:{enabled:false},workers:[{config:{name:'host-entry-fixture',compatibilityFlags:['nodejs_compat'],compatibilityDate:'2026-12-01',manifest:{mainModule:'app.mjs',modules:{'app.mjs':{type:'esm',contents:bundle.outputFiles[0].text}}},env:{APP_ENV:{type:'text',value:'production'},APP_ORIGIN:{type:'text',value:primary||live},AUTH_PRODUCTION_APPROVED:{type:'text',value:'false'},...(primary?{APP_PRIMARY_HOST_TARGET:{type:'text',value:primary===apex?'apex-primary':'live'}}:{})}}}]});
 t.after(()=>mf.dispose());
 const browser=await chromium.launch({executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE||undefined,args:['--disable-dev-shm-usage']});t.after(()=>browser.close());
 const context=await browser.newContext({viewport:{width:390,height:844}}),page=await context.newPage(),outside=[],api=[],nav=[];
 // Every request for either logical production hostname is fulfilled inside Chromium.
 // No request is made to the real internet; other hosts/egress are recorded and aborted.
 await context.route('**/*',async r=>{
  const req=r.request(),u=new URL(req.url());
  if(![apex,live].includes(u.origin)){outside.push(u.origin);return r.abort();}
  if(req.isNavigationRequest())nav.push(u.href);
  if(u.pathname.startsWith('/api/')){
    api.push([u.origin,req.method(),u.pathname,req.postData()]);
    const resp=await mf.dispatchFetch(u.origin+u.pathname,{method:req.method()});
    return r.fulfill({status:resp.status,contentType:resp.headers.get('content-type')||'text/plain',body:Buffer.from(await resp.arrayBuffer())});
  }
  const file=resolve(dist,'.'+u.pathname+(u.pathname.endsWith('/')?'index.html':''));
  if(!file.startsWith(dist+sep))return r.fulfill({status:404,body:'Not found'});
  try{return r.fulfill({status:200,contentType:mime[extname(file)]||'application/octet-stream',body:await readFile(file)});}catch{return r.fulfill({status:404,body:'Not found'});}
 });
 await page.goto(alias);const final=primary!==null;
 const expected=final?primary:'';
 assert.equal(await page.getByRole('link',{name:'Customize Naadu',exact:true}).getAttribute('href'),expected+localPath);
 await page.goto(alias+'/invitations/naadu/');
 assert.equal(await page.getByRole('link',{name:'Customize Naadu',exact:true}).getAttribute('href'),expected+localPath);

 await page.goto(alias+'/invitations/naadu/');
 assert.equal(await page.getByRole('link',{name:'Customize Naadu',exact:true}).getAttribute('href'),expected+localPath);
 await page.goto(alias+'/product-readiness/');
 assert.equal(await page.getByRole('link',{name:'Open the invitation studio'}).getAttribute('href'),expected+'/app/');
 assert.equal(await page.getByRole('link',{name:'Invitation studio',exact:true}).getAttribute('href'),expected+'/app/');
 if(!final){assert.ok(nav.every(n=>new URL(n).origin===alias));return;}
 await page.goto(alias+localPath);
 await page.locator('#guest-title').fill('Fictional old-origin draft');
 await page.waitForFunction(()=>JSON.parse(localStorage.getItem('shubhavele:guest:naadu:v1')||'null')?.draft.title==='Fictional old-origin draft');
 const prior=await page.evaluate(key=>localStorage.getItem(key),storage);
 await page.goto(alias+'/app/');await page.locator('#studio-status').waitFor();
 const old=page.getByRole('link',{name:'Try Naadu on this device',exact:true});
 assert.equal(await old.getAttribute('href'),localPath);
 const explicit=page.getByRole('link',{name:'Start a draft on the live website'});
 assert.equal(await explicit.getAttribute('href'),primary+localPath);assert.equal(await explicit.isVisible(),true);
 await explicit.click();assert.equal(new URL(page.url()).origin,primary);
 await page.locator('#guest-workspace').waitFor();assert.equal(await page.locator('#guest-title').inputValue(),'');
 await page.locator('#guest-title').fill('Separate new-origin draft');
 await page.waitForFunction(()=>JSON.parse(localStorage.getItem('shubhavele:guest:naadu:v1')||'null')?.draft.title==='Separate new-origin draft');
 await page.goto(primary+'/app/');await page.locator('#studio-status').waitFor();
 assert.equal(await explicit.isVisible(),false);
 await page.goto(alias);await page.getByRole('link',{name:'Customize Naadu',exact:true}).click();
 await page.locator('#guest-workspace').waitFor();assert.equal(new URL(page.url()).origin,primary);
 assert.equal(await page.locator('#guest-title').inputValue(),'Separate new-origin draft');
 for(const q of ['?order_id=shv_01234567890123456789012345678901','?mode=reset&token=fixture-token','?invitation=fixture-private','#fixture']){
  const n=nav.length;await page.goto(alias+'/app/'+q);await page.locator('#studio-status').waitFor();
  assert.equal(new URL(page.url()).origin,alias);assert.equal(await explicit.isVisible(),false);assert.equal(await old.isVisible(),false);
  assert.ok(nav.slice(n).every(a=>new URL(a).origin===alias));
 }
 await page.goto(alias+localPath);await page.locator('#guest-workspace').waitFor();
 assert.equal(await page.locator('#guest-title').inputValue(),'Fictional old-origin draft');
 assert.equal(await page.evaluate(key=>localStorage.getItem(key),storage),prior);
 assert.deepEqual(outside,[]);assert.ok(api.every(x=>x[1]==='GET'&&x[2]==='/api/auth/capabilities'&&!x[3]));
});
