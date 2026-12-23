import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {readFile} from 'node:fs/promises';
import {extname,resolve,sep} from 'node:path';
import {fileURLToPath} from 'node:url';
import {chromium} from 'playwright';
import {Miniflare} from 'miniflare';
import {build} from 'esbuild';

// Offline Chromium + real workerd with external identity/payment bindings absent.
// No account, secrets, remote buckets, provider or live host: the logical host
// below is used only by mf.dispatchFetch and is never requested on the network.
const root=fileURLToPath(new URL('../',import.meta.url)),dist=resolve(process.env.SHUBHAVELE_QA_STATIC_DIST||resolve(root,'dist'));
const types={'.js':'text/javascript','.mjs':'text/javascript','.html':'text/html','.css':'text/css','.webp':'image/webp','.svg':'image/svg+xml','.png':'image/png','.woff2':'font/woff2','.mp3':'audio/mpeg'};
test('locked customer entry offers a working local draft, but never offers checkout or account actions on private returns',{timeout:90000},async t=>{
 const output=await build({entryPoints:[resolve(root,'workers/application/index.mjs')],bundle:true,write:false,platform:'browser',format:'esm',conditions:['workerd','worker','module'],external:['node:*','cloudflare:*']});
 const mf=new Miniflare({telemetry:{enabled:false},workers:[{config:{name:'locked-entry-ux',compatibilityFlags:['nodejs_compat'],compatibilityDate:'2026-12-01',manifest:{mainModule:'app.mjs',modules:{'app.mjs':{type:'esm',contents:output.outputFiles[0].text}}},env:{APP_ENV:{type:'text',value:'production'},APP_ORIGIN:{type:'text',value:'https://locked.example.invalid'},AUTH_PRODUCTION_APPROVED:{type:'text',value:'false'}}}}]});t.after(()=>mf.dispose());
 const cap=await mf.dispatchFetch('https://locked.example.invalid/api/auth/capabilities');assert.equal(cap.status,200);const flags=await cap.json();assert.equal(flags.google,false);assert.equal(flags.password,false);
 let unavailable=false;
 const host=createServer(async(req,res)=>{
  const path=new URL(req.url,'http://localhost').pathname;
  if(path.startsWith('/api/')){if(unavailable){res.writeHead(503);res.end();return;}
   const response=await mf.dispatchFetch('https://locked.example.invalid'+path,{method:req.method});res.writeHead(response.status,{'content-type':response.headers.get('content-type')||'text/plain'});res.end(Buffer.from(await response.arrayBuffer()));return;}
  const file=resolve(dist,'.'+path+(path.endsWith('/')?'index.html':''));if(!file.startsWith(dist+sep)){res.writeHead(404);return res.end();}
  try{const body=await readFile(file);res.writeHead(200,{'content-type':types[extname(file)]||'application/octet-stream'});res.end(body);}catch{res.writeHead(404);res.end();}
 });host.listen(0,'127.0.0.1');await once(host,'listening');t.after(()=>{host.closeAllConnections();host.close();});
 const local='http://127.0.0.1:'+host.address().port;
 const browser=await chromium.launch({executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE||undefined,args:['--disable-dev-shm-usage']});t.after(()=>browser.close());
 const context=await browser.newContext({viewport:{width:320,height:720}}),page=await context.newPage(),network=[],external=[],unexpected=[];
 await context.route('**/*',r=>{const u=new URL(r.request().url());if(u.origin!==local){external.push(u.origin);return r.abort();}if(u.pathname.startsWith('/api/'))network.push(r.request().method()+' '+u.pathname);return r.continue();});
 page.on('pageerror',e=>unexpected.push(e.message));
 await page.goto(local+'/');assert.match(await page.locator('#how').innerText(),/Choose Customize Naadu/);
 const localEditor=page.getByRole('link',{name:'Customize Naadu',exact:true});assert.equal(await localEditor.count(),1);
 const canonical = await page.locator('link[rel="canonical"]').getAttribute('href');
 const primaryMarker = (await readFile(resolve(dist,'app/index.html'),'utf8')).match(/data-primary-origin="([^"]+)"/)?.[1];
 const finalBuild = !!primaryMarker && new URL(canonical).origin === primaryMarker;
 const publicPrefix = finalBuild ? primaryMarker : '';
 assert.equal(await localEditor.getAttribute('href'),publicPrefix+'/app/?template=naadu');
 await page.goto(local+'/app/');await page.locator('#studio-status').waitFor();const baseline=await page.locator('main').innerText();console.log('locked entry:',baseline.replace(/\s+/g,' '));
 if(process.env.SHV_LOCKED_UX_SCREENSHOTS)await page.screenshot({path:resolve(process.env.SHV_LOCKED_UX_SCREENSHOTS,'locked-app-320.png')});
 const start=page.getByRole('link',{name:'Try Naadu on this device',exact:true});
 assert.equal(await start.count(),1,'normal locked entry must offer the functional local editor');
 await start.click();await page.locator('#guest-title').fill('Fictional rehearsal');await page.locator('#guest-open-preview').click();await page.locator('#guest-preview').waitFor();
 assert.match(await page.frameLocator('#guest-preview').locator('body').innerText(),/Fictional rehearsal/);assert.equal(await page.locator('#auth-form').isVisible(),false);assert.equal(await page.locator('#checkout').isVisible(),false);
 await page.goto(local+'/product-readiness/');const ready=page.getByRole('link',{name:'Open the invitation studio'});
 assert.equal(await ready.getAttribute('href'),publicPrefix+'/app/');
 // This harness exercises only its loopback app. The separate two-origin test
 // executes the public cross-host link without contacting either real hostname.
 await page.goto(local+'/app/');await start.waitFor();
 for(const width of [320,360,390,768,1440]){await page.setViewportSize({width,height:844});assert.ok(await start.evaluate(e=>{const r=e.getBoundingClientRect();return r.left>=0&&r.right<=innerWidth&&r.height>0;}),'local action fits '+width);}
 for(const q of ['?order_id=shv_01234567890123456789012345678901','?mode=reset&token=fake','?invitation=fake','?error=invalid','?token=fake','#sensitive']){
   await page.goto(local+'/app/'+q);await page.locator('#studio-status').waitFor();assert.equal(await start.isVisible(),false,'no misleading restart on sensitive return');assert.equal(await page.locator('#auth-form').isVisible(),false);assert.equal(await page.locator('#checkout').isVisible(),false);
 }
 unavailable=true;await page.goto(local+'/app/');await start.waitFor();assert.match(await page.locator('#studio-status').textContent(),/couldn’t check account availability/);
 assert.deepEqual([...new Set(network)],['GET /api/auth/capabilities']);assert.deepEqual(unexpected,[]);assert.deepEqual(external,[]);
});
