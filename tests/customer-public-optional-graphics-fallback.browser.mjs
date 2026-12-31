import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFile,stat} from 'node:fs/promises';
import {resolve,sep,extname} from 'node:path';
import {chromium} from 'playwright';
import {expect} from '@playwright/test';

const root=resolve('.'),dist=resolve('dist'),origin='https://public-graphics.fixture.invalid';
const mime={'.html':'text/html','.js':'text/javascript','.mjs':'text/javascript','.css':'text/css','.woff':'font/woff','.woff2':'font/woff2'};
const cases=['emerald-arch','little-moon','lotus-lights','mallige-morning','marigold-courtyard','mysuru-royal','nam-mane','peacock-hall-3d','petal-post','sealed-in-gold','silk-and-kolam','temple-doors','woodland-birthday'];
// Actual optional effect only. Do not render or request protected audio/media.
let browser;
test.before(async()=>{assert.ok(process.env.LOCAL_CHROMIUM);browser=await chromium.launch({executablePath:process.env.LOCAL_CHROMIUM,args:['--no-sandbox','--disable-dev-shm-usage','--mute-audio','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});});
test.after(()=>browser?.close());
async function exercise(t,id,mode){
 const ctx=await browser.newContext({viewport:{width:320,height:844},reducedMotion:'no-preference',serviceWorkers:'block'});
 t.after(()=>ctx.close());const page=await ctx.newPage(),external=[],writes=[],errors=[],modules=[],blocked=[],pending=new Set();
 page.on('pageerror',e=>errors.push(e.message));
 await page.addInitScript(mode=>{
  const native=HTMLCanvasElement.prototype.getContext;
  const trace={attempts:0,denied:0,created:0,lost:[],contexts:[],audioDenied:0};
  window.__graphicsTrace=trace;
  HTMLCanvasElement.prototype.getContext=function(kind,...args){
   if(!['webgl','webgl2','experimental-webgl'].includes(kind))return native.call(this,kind,...args);
   trace.attempts++;if(mode==='denied'){trace.denied++;return null;}
   const gl=native.call(this,kind,...args);
   if(gl){trace.created++;trace.contexts.push({canvas:this,gl});this.addEventListener('webglcontextlost',e=>trace.lost.push({trusted:e.isTrusted,attached:this.isConnected}));}
   return gl;
  };
  HTMLMediaElement.prototype.play=function(){trace.audioDenied++;return Promise.reject(new DOMException('Local fixture blocks media','NotAllowedError'));};
 },mode);
 let delayedArt=false;
 await ctx.route('**/*',route=>{
  const op=(async()=>{
   const req=route.request(),u=new URL(req.url()),p=u.pathname;
   if(u.origin!==origin){external.push(u.origin);return route.abort();}
   if(!['GET','HEAD'].includes(req.method())){writes.push(req.method()+' '+p);return route.abort();}
   if(['image','media'].includes(req.resourceType())||/^\/(art|brand|audio|music|media)\//.test(p)||/\.(?:svg|jpg|jpeg|png|webp|avif|mp3|wav|ogg|m4a|mp4|webm)$/i.test(p)){
    blocked.push(p);
    if(!delayedArt&&p.startsWith('/art/')){delayedArt=true;await new Promise(r=>setTimeout(r,150));}
    return route.abort();
   }
   if(p.startsWith('/_astro/wedding-petals.')){modules.push(p);if(mode==='import-fail')return route.abort();}
   if(p.startsWith('/_astro/wedding-motion.')||p.startsWith('/_astro/three.module.'))modules.push(p);
   let file=resolve(dist,'.'+p);if(!file.startsWith(dist+sep))return route.abort();
   try{if((await stat(file)).isDirectory())file=resolve(file,'index.html');if(!mime[extname(file)])return route.abort();if(p==='/invitations/'+id+'/')await new Promise(r=>setTimeout(r,150));return route.fulfill({contentType:mime[extname(file)],body:await readFile(file)});}
   catch{return route.abort();}
  })();pending.add(op);op.finally(()=>pending.delete(op)).catch(()=>{});return op;
 });
 const d=JSON.parse(await readFile(resolve(root,'src/templates',id,'demo.json'),'utf8'));
 const nav=await page.goto(origin+'/invitations/'+id+'/',{waitUntil:'domcontentloaded'});assert.equal(nav.status(),200);
 const rootNode=page.locator('[data-invitation]'),bless=rootNode.locator('[data-bless]'),status=rootNode.locator('[data-blessing-status]'),slot=rootNode.locator('[data-petals]');
 await expect(bless).toBeVisible({timeout:15000});
 const coverSkip=rootNode.locator('[data-cover-skip]:visible').first();if(await coverSkip.count())await coverSkip.press('Enter');
 // The user acts by keyboard on the mounted optional effect, not a synthetic click.
 await bless.press('Enter');await expect(status).toHaveText('Thank you for celebrating with us.');
 if(mode==='lost'){
  await expect(slot.locator('canvas')).toHaveCount(1,{timeout:10000});
  const command=await page.evaluate(()=>{
   const trace=window.__graphicsTrace;
   const active=trace.contexts.find(x=>x.canvas.isConnected&&x.canvas.closest('[data-petals]'));
   if(!active)return {active:false};
   const ext=active.gl.getExtension('WEBGL_lose_context');
   if(!ext)return {active:true,extension:false};
   const alreadyLost=active.gl.isContextLost();ext.loseContext();
   return {active:true,extension:true,alreadyLost};
  });
  assert.deepEqual(command,{active:true,extension:true,alreadyLost:false},'actual native context loss canary');
  await page.waitForFunction(()=>window.__graphicsTrace.lost.some(e=>e.trusted&&e.attached),{timeout:10000});
  await expect(slot.locator('canvas')).toHaveCount(0,{timeout:10000});
  await expect(status).toHaveText('Thank you for celebrating with us.');
  // Repeat action in reduced-motion setting: confirmation never depends on GPU.
  await page.emulateMedia({reducedMotion:'reduce'});await bless.press('Enter');await expect(status).toHaveText('Thank you for celebrating with us.');
 }else{
  await expect(slot.locator('span')).toHaveCount(16,{timeout:10000});
  await expect(slot.locator('canvas')).toHaveCount(0);
  await expect(slot.locator('span')).toHaveCount(0,{timeout:10000});
 }
 await expect(status).toBeVisible();
 // Actual reader-visible event information remains independently available.
 const time=page.locator('time[datetime]').filter({visible:true});
 let dates=await time.evaluateAll(nodes=>nodes.map(n=>n.getAttribute('datetime')));
 if(!dates.some(x=>Date.parse(x)===Date.parse(d.date))){
  for(const summary of await page.locator('details:has(time[datetime]) > summary:visible').all())if(!await summary.evaluate(e=>e.parentElement.open))await summary.press('Enter');
  dates=await time.evaluateAll(nodes=>nodes.map(n=>n.getAttribute('datetime')));
 }
 assert.ok(dates.some(x=>Date.parse(x)===Date.parse(d.date)),id+' expected visible date '+d.date);
 assert.ok(await page.getByText(d.venue,{exact:true}).filter({visible:true}).count(),id+' visible supplied venue');
 assert.ok(await page.locator('h1:visible').count());
 assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
 const trace=await page.evaluate(()=>{const {attempts,denied,created,lost,audioDenied}=window.__graphicsTrace;return {attempts,denied,created,lost,audioDenied};});
 if(mode==='denied'){assert.ok(trace.denied>0);assert.equal(trace.created,0);}
 if(mode==='lost'){assert.ok(trace.created>0);assert.ok(trace.lost.some(e=>e.trusted&&e.attached));}
 assert.ok(modules.some(x=>x.startsWith('/_astro/wedding-petals.')),'actual optional effect import');
 if(mode!=='lost')assert.ok(modules.some(x=>x.startsWith('/_astro/wedding-motion.')),'actual lightweight fallback module');
 await Promise.allSettled([...pending]);
 assert.deepEqual(external,[]);assert.deepEqual(writes,[]);assert.deepEqual(errors,[]);
 t.diagnostic(JSON.stringify({id,mode,trace,modules,blockedAssets:blocked.length,essentialDate:d.date,venue:d.venue,confirmation:'visible after fault'}));
}
for(const id of cases)test('optional WebGL denied + native DOM fallback '+id,{timeout:45000},t=>exercise(t,id,'denied'));
test('optional petal import failed + native DOM fallback',{timeout:45000},t=>exercise(t,'temple-doors','import-fail'));
for(const id of ['emerald-arch','woodland-birthday'])test('actual optional WebGL2 context lost '+id,{timeout:45000},t=>exercise(t,id,'lost'));
