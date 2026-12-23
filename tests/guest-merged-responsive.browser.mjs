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
const root=fileURLToPath(new URL('../',import.meta.url)),dist=resolve(root,'dist');
const types={'.js':'text/javascript','.mjs':'text/javascript','.html':'text/html','.css':'text/css','.webp':'image/webp','.svg':'image/svg+xml','.png':'image/png','.woff2':'font/woff2','.mp3':'audio/mpeg'};
test('merged guest-first editor remains usable, locally recoverable and private at five widths', {timeout:120000},async t=>{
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
 const browser=await chromium.launch({executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE||undefined});t.after(()=>browser.close());

 const network=[],external=[],unexpected=[],layout=[];
 for(const width of [320,360,390,768,1440]) {
 const context=await browser.newContext({viewport:{width,height:820}}),page=await context.newPage();
 try{
 await context.route('**/*',r=>{const u=new URL(r.request().url());if(u.origin!==local){external.push(u.origin);return r.abort();}if(u.pathname.startsWith('/api/'))network.push(r.request().method()+' '+u.pathname);return r.continue();});
 page.on('pageerror',e=>unexpected.push(e.message));
 await page.goto(local+'/app/?template=naadu');await page.locator('#guest-workspace').waitFor();
 await page.locator('#guest-account-note').waitFor({state:'visible'});
 await page.locator('#guest-title').fill('Fictional welcome '+width);
 await page.locator('#guest-celebrants').fill('ಮಿಥುನ್ ಮತ್ತು ಸಾಹಿತ್ಯ — rehearsal');
 for(let i=1;i<=3;i++){
  await page.getByRole('button',{name:'Add a ceremony'}).focus();await page.keyboard.press('Enter');
  await page.getByLabel('Ceremony '+i+' name',{exact:true}).fill('Fictional ceremony '+i);
  await page.getByLabel('Ceremony '+i+' date',{exact:true}).fill('2028-02-14');
  await page.getByLabel('Ceremony '+i+' time zone',{exact:true}).fill('Asia/Kolkata');
  await page.getByLabel('Ceremony '+i+' time',{exact:true}).fill('18:15');
  await page.getByLabel('Ceremony '+i+' venue',{exact:true}).fill('Courtyard '+i);
 }
 await page.getByRole('button',{name:'Move up ceremony 3',exact:true}).focus();await page.keyboard.press('Enter');
 assert.equal(await page.getByLabel('Ceremony 2 name',{exact:true}).inputValue(),'Fictional ceremony 3');
 await page.getByRole('checkbox',{name:'Show ceremony 2',exact:true}).focus();await page.keyboard.press('Space');
 for(let i=1;i<=3;i++){
  await page.getByRole('button',{name:'Add a text section'}).focus();await page.keyboard.press('Enter');
  await page.getByLabel('Section '+i+' title',{exact:true}).fill('Fictional section '+i);
  await page.getByLabel('Section '+i+' text',{exact:true}).fill('Sample content '+i);
 }
 await page.getByRole('button',{name:'Move up section 3',exact:true}).focus();await page.keyboard.press('Enter');
 await page.getByRole('checkbox',{name:'Show section 2',exact:true}).focus();await page.keyboard.press('Space');
 await page.waitForFunction(()=>document.querySelector('#guest-save-status').textContent==='Saved on this device'&&
    JSON.parse(localStorage.getItem('shubhavele:guest:naadu:v1')||'null')?.draft.sections[1]?.enabled===false);
 const expected=await page.evaluate(()=>JSON.parse(localStorage.getItem('shubhavele:guest:naadu:v1')));
 assert.deepEqual(expected.draft.ceremonies.map(c=>[c.title,c.enabled]),[['Fictional ceremony 1',true],['Fictional ceremony 3',false],['Fictional ceremony 2',true]]);
 assert.deepEqual(expected.draft.sections.map(c=>[c.title,c.enabled]),[['Fictional section 1',true],['Fictional section 3',false],['Fictional section 2',true]]);
 await page.reload();await page.locator('#guest-workspace').waitFor();
 assert.equal(await page.locator('#guest-title').inputValue(),'Fictional welcome '+width);
 assert.equal(await page.getByRole('checkbox',{name:'Show ceremony 2',exact:true}).isChecked(),false);
 assert.equal(await page.getByRole('checkbox',{name:'Show section 2',exact:true}).isChecked(),false);
 assert.equal(await page.locator('#auth-form').isVisible(),false);assert.equal(await page.locator('#checkout').isVisible(),false);
 assert.equal(await page.locator('#guest-sign-in').isVisible(),false);assert.equal(await page.locator('#guest-claim').isVisible(),false);
 const action=page.locator('#guest-open-preview');await action.scrollIntoViewIfNeeded();await action.focus();await page.keyboard.press('Enter');
 await page.frameLocator('#guest-preview').locator('h1').waitFor();
 const rendered=await page.frameLocator('#guest-preview').locator('body').innerText();
 assert.match(rendered,new RegExp('Fictional welcome '+width));assert.match(rendered,/Fictional ceremony 1/);
 assert.match(rendered,/Fictional section 1/);assert.doesNotMatch(rendered,/Fictional ceremony 3|Fictional section 3/);
 const rect=await page.locator('#guest-preview').evaluate(el=>{const r=el.getBoundingClientRect();return {top:r.top,bottom:r.bottom,viewport:innerHeight,focus:document.activeElement?.id,scrollWidth:document.documentElement.scrollWidth};});
 layout.push({width,...rect});assert.ok(rect.scrollWidth<=width+1);
 assert.equal(await page.evaluate(()=>Object.keys(localStorage).sort().join(',')),'shubhavele:guest:naadu:v1');
 assert.equal(await page.evaluate(()=>Object.keys(window).filter(x=>/gtag|fbq|dataLayer/.test(x)).length),0);
 assert.equal(await page.locator('[data-private-cookie-choices]').count(),0);
 await page.keyboard.press('Tab');assert.equal(await page.evaluate(()=>document.activeElement?.id),'guest-back-to-edit');
 await page.keyboard.press('Enter');assert.equal(await page.evaluate(()=>document.activeElement?.id),'guest-title');
 await page.locator('#guest-title').fill('Modified fixture '+width);assert.equal(await page.locator('#guest-preview').isVisible(),false);assert.equal(await page.locator('#guest-preview-controls').isVisible(),false);
 await page.waitForFunction(()=>JSON.parse(localStorage.getItem('shubhavele:guest:naadu:v1')||'null')?.draft.title===document.querySelector('#guest-title').value);
 // The genuine locked endpoint was checked above. Independently degrade the HTTP
 // capabilities service and ensure data recovery remains local and no purchase UI appears.
 unavailable=true;await page.reload();await page.locator('#guest-workspace').waitFor();
 await page.waitForFunction(()=>document.querySelector('#guest-workspace').dataset.sessionState==='unavailable');
 assert.equal(await page.locator('#guest-title').inputValue(),'Modified fixture '+width);
 assert.equal(await page.locator('#guest-sign-in').isVisible(),false);assert.equal(await page.locator('#guest-claim').isVisible(),false);
 unavailable=false;
 }finally{await context.close();}
 }
 console.log('PREVIEW_LAYOUT',JSON.stringify(layout));
 assert.deepEqual([...new Set(network)],['GET /api/auth/capabilities']);assert.deepEqual(external,[]);assert.deepEqual(unexpected,[]);
 assert.ok(layout.every(r=>r.top<r.viewport&&r.bottom>0),'Every opened preview should be visible without a blind scroll');
 assert.ok(layout.every(r=>r.focus==='guest-preview-heading'),'Keyboard action must move focus to the opened preview heading');
});
