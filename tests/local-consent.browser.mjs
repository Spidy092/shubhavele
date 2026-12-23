import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {readFile,access} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {extname,resolve,sep} from 'node:path';
import {chromium} from 'playwright';
import {CHOICE_KEY} from '../public/privacy/local-consent.mjs';

const dist=fileURLToPath(new URL('../dist/',import.meta.url)), mime={'.mjs':'application/javascript','.js':'application/javascript','.html':'text/html','.css':'text/css','.json':'application/json','.webp':'image/webp','.woff2':'font/woff2','.ico':'image/x-icon'};
test('real marketing and customer pages: optional purposes, attribution, revocation, route and storage boundaries',{timeout:120000},async t=>{
 const server=createServer(async(req,res)=>{
  const u=new URL(req.url,'http://localhost'),path=u.pathname;
  if(path==='/api/auth/capabilities'){res.writeHead(200,{'Content-Type':'application/json'});res.end('{"password":false,"google":false}');return;}
  if(path.startsWith('/api/')){res.writeHead(404);res.end();return;}
  let file=resolve(dist,'.'+path+(path.endsWith('/')?'index.html':''));
  if(!file.startsWith(resolve(dist)+sep)){res.writeHead(404);res.end();return;}
  try{const buffer=await readFile(file);res.writeHead(200,{'Content-Type':mime[extname(file)]||'application/octet-stream'});res.end(buffer);}
  catch{res.writeHead(404);res.end();}
 });
 server.listen(0,'127.0.0.1');await once(server,'listening');t.after(()=>{server.closeAllConnections();server.close();});
 const origin='http://127.0.0.1:'+server.address().port;
 const browser=await chromium.launch({executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE||undefined,headless:true});t.after(()=>browser.close());
 const ctx=await browser.newContext({viewport:{width:390,height:844}}),page=await ctx.newPage(),unexpected=[],events=[];
 await ctx.route('**/*',route=>{const u=new URL(route.request().url());if(u.origin!==origin){unexpected.push(u.origin);return route.abort();}
  if(['fetch','xhr','ping','websocket'].includes(route.request().resourceType()))events.push(u.pathname);
  return route.continue();});
 const landing=origin+'/?utm_source=ig&utm_medium=paid_social&utm_campaign=FictionalPrivateCase&fbclid=SYNTHETIC_CLICK_9';
 const panel=pg=>pg.locator('[data-private-cookie-choices]'), summary=pg=>panel(pg).locator('[data-summary]');
 const btn=(pg,label)=>panel(pg).getByRole('button',{name:label,exact:true});
 await page.goto(landing);await btn(page,'Reject optional').waitFor();
 await page.locator('.filters [data-filter="birthday"]').click();
 assert.deepEqual(await page.evaluate(()=>Object.entries(localStorage)),[]);
 assert.equal((await ctx.cookies()).length,0);assert.equal(events.length,0);
 await btn(page,'Manage choices').click();assert.equal(await panel(page).getByRole('checkbox',{name:/Analytics/}).isChecked(),false);
 await panel(page).getByRole('checkbox',{name:/Analytics/}).check();
 await btn(page,'Save choices').click();
 await page.locator('.filters [data-filter="wedding"]').click();
 await btn(page,'Cookie settings').click();assert.match(await summary(page).textContent(),/Filter used: 1/);
 assert.doesNotMatch(await summary(page).textContent(),/Arrival|FictionalPrivateCase|SYNTHETIC_CLICK/);
 await panel(page).getByRole('checkbox',{name:/Marketing attribution/}).check();await btn(page,'Save choices').click();
 await btn(page,'Cookie settings').click();assert.match(await summary(page).textContent(),/instagram · paid-social · unlisted/);
 assert.deepEqual(await page.evaluate(()=>Object.entries(localStorage)),[[CHOICE_KEY,'1:11']]);
 const second=await ctx.newPage();await second.goto(landing);await btn(second,'Cookie settings').click();await btn(second,'Reject optional').click();
 await page.waitForFunction(()=>document.querySelector('[data-summary]').textContent==='No optional measurement in this tab.');
 await btn(page,'Cookie settings').click();assert.equal(await panel(page).getByRole('checkbox',{name:/Analytics/}).isChecked(),false);
 assert.equal((await ctx.cookies()).length,0);
 // Do not overwrite preferences merely because the owner cancels editing the form.
 await panel(page).getByRole('checkbox',{name:/Analytics/}).check();await btn(page,'Cancel').click();
 assert.equal(await page.evaluate(k=>localStorage.getItem(k),CHOICE_KEY),'1:00');
 await page.reload();await btn(page,'Cookie settings').click();await panel(page).getByRole('checkbox',{name:/Marketing attribution/}).check();
 await btn(page,'Save choices').click();await btn(page,'Cookie settings').click();
 assert.match(await summary(page).textContent(),/instagram/);assert.doesNotMatch(await summary(page).textContent(),/Catalogue viewed|Filter used|FictionalPrivateCase|SYNTHETIC_CLICK/);
 for(const width of [320,360,390,768,1440]){await page.setViewportSize({width,height:844});
   assert.ok(await panel(page).evaluate(n=>n.scrollWidth<=n.clientWidth),'panel width '+width);}
 assert.deepEqual(events,[],'no analytics, measurement, or marketing requests on the landing');
 await btn(page,'Cancel').click();await page.goto(origin+'/app/?template=naadu');
 await btn(page,'Cookie settings').click();await panel(page).getByRole('checkbox',{name:/Analytics/}).check();await btn(page,'Save choices').click();
 await page.locator('#guest-add-section').click();await btn(page,'Cookie settings').click();
 assert.match(await summary(page).textContent(),/Section addition requested: 1/);assert.doesNotMatch(await summary(page).textContent(),/Arrival|instagram|http|token=|SYNTHETIC/);
 assert.deepEqual(events.filter(p=>!p.startsWith('/api/auth/')),[],'customer editor sends no optional measurement');
 for(const dest of ['/app/?order_id=synthetic','/app/?invitation=synthetic','/app/?reset_token=synthetic','/?private=not-public']){
   await page.goto(origin+dest);await page.waitForLoadState('load');assert.equal(await panel(page).isVisible(),false,dest);
 }
 const blocked=await browser.newContext();await blocked.addInitScript(()=>{Object.defineProperty(window,'localStorage',{get(){throw new Error('denied');}});});
 const bp=await blocked.newPage();await bp.goto(landing);await btn(bp,'Accept both').click();assert.match(await panel(bp).locator('[data-message]').textContent(),/off in this tab/);assert.equal(await summary(bp).textContent(),'No optional measurement in this tab.');await blocked.close();
 assert.deepEqual(unexpected,[]);
});
