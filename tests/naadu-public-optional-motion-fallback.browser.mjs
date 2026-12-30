import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {resolve,sep,extname} from 'node:path';
import {chromium,expect} from '@playwright/test';

// Compiled original public sample only. No customer data, account, publication,
// provider contact, clipboard/device share, or music playback. Faults are local.
assert.ok(process.env.CUSTOMER_PUBLIC_TRIAL_DIST,'Provide compiled static dist');
const dist=resolve(process.env.CUSTOMER_PUBLIC_TRIAL_DIST);
const origin='https://public-sample.fixture.invalid',path='/invitations/naadu/';
const mime={'.html':'text/html; charset=utf-8','.js':'text/javascript','.css':'text/css','.woff':'font/woff','.woff2':'font/woff2','.svg':'image/svg+xml'};
async function exercise(t,width,scripts){
 const browser=await chromium.launch({headless:true,args:['--mute-audio','--disable-webgl']});
 const ctx=await browser.newContext({viewport:{width,height:844},javaScriptEnabled:scripts,reducedMotion:'no-preference',serviceWorkers:'block'});
 const page=await ctx.newPage(),errors=[],unexpected=[],outside=[],writes=[],blockedImages=[],blockedAudio=[],pending=new Set();
 let delayed=false;
 page.on('pageerror',e=>errors.push(e.message));
 if(scripts)await page.addInitScript(()=>{
  // Naadu uses a 2D petal canvas, not the other template's dynamic
  // wedding-motion module. Simulate unavailable optional canvas capability.
  const native=HTMLCanvasElement.prototype.getContext;
  window.__fallbackTrace={petalContextDenied:0,shareCalls:0,clipboardCalls:0,audioPlayDenied:0};
  HTMLCanvasElement.prototype.getContext=function(kind,...args){
   if(this.hasAttribute('data-na-petals-canvas')&&kind==='2d'){window.__fallbackTrace.petalContextDenied++;return null;}
   if(['webgl','webgl2','experimental-webgl'].includes(kind))return null;
   return native.call(this,kind,...args);
  };
  // Prevent any audio playback or actual share/clipboard operation.
  HTMLMediaElement.prototype.play=function(){window.__fallbackTrace.audioPlayDenied++;return Promise.reject(new DOMException('Offline test','NotAllowedError'));};
  Object.defineProperty(navigator,'share',{configurable:true,value:undefined});
  Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:async()=>{window.__fallbackTrace.clipboardCalls++;throw new DOMException('Offline test','NotAllowedError')}}});
 });
 try{
 await ctx.route('**/*',route=>{
  const op=(async()=>{
   const req=route.request(),u=new URL(req.url()),p=u.pathname;
   if(u.origin!==origin){outside.push(req.method()+' '+u.origin);return route.abort();}
   if(!['GET','HEAD'].includes(req.method())){writes.push(req.method()+' '+p);return route.abort();}
   if(req.resourceType()==='media'||/\\.(?:mp3|wav|ogg|m4a)$/i.test(p)){blockedAudio.push(p);return route.abort();}
   if(req.resourceType()==='image'||/^\\/(?:art|brand)\\//.test(p)){
    blockedImages.push(p);if(!delayed&&p.startsWith('/art/')){delayed=true;await new Promise(r=>setTimeout(r,350));}return route.abort();
   }
   if(p==='/favicon.ico')return route.fulfill({status:204,body:''});
   if(!(p===path||/^\\/_astro\\/[A-Za-z0-9._-]+\\.(?:js|css|woff2?|svg)$/.test(p)||/^\\/fonts\\/[A-Za-z0-9_./-]+\\.woff2?$/.test(p))||(u.search&&p!==path)){unexpected.push(p);return route.abort();}
   const f=resolve(dist,p===path?'.'+p+'index.html':'.'+p);assert.ok(f.startsWith(dist+sep));
   try{if(p===path)await new Promise(r=>setTimeout(r,350));return route.fulfill({body:await readFile(f),contentType:mime[extname(f)]});}
   catch{unexpected.push(p);return route.abort();}
  })();
  pending.add(op);op.finally(()=>pending.delete(op)).catch(()=>{});return op;
 });
 assert.equal((await page.goto(origin+path+'?guest=Fictional%20Guest',{waitUntil:'load'})).status(),200);
 const root=page.locator('[data-invitation]'),scene=page.locator('#opening-scene'),skip=page.locator('[data-skip]'),open=page.locator('[data-open]'),details=page.locator('#details-title'),share=page.locator('[data-share]'),direction=page.locator('[data-directions]');
 const essentials=async()=>{
  await expect(page.locator('#invite-title')).toContainText('Anand');await expect(page.locator('#invite-title')).toContainText('Divya');
  await expect(root.locator('[data-dayof-banner]')).toHaveAttribute('data-event-day','2027-01-23');
  await expect(root.locator('[data-event-venue]')).not.toHaveText('');await expect(root.locator('[data-event-venue]')).toBeVisible();
  await expect(direction).toBeVisible();assert.match(await direction.getAttribute('href'),/^https:\/\//);
  await expect(root.locator('.na-contacts-note')).toContainText('no real phone numbers or group');
  assert.equal(await root.locator('.na-contacts a').count(),0,'no actionable event contact claimed for the fictional sample');
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'no horizontal overflow');
 };
 await expect(skip).toBeVisible();
 if(scripts){
  await expect(open).toBeVisible();
  await expect.poll(()=>page.evaluate(()=>window.__fallbackTrace.petalContextDenied)).toBeGreaterThan(0);
  // Normal pointer opening despite optional canvas unavailable.
  await open.click();await expect(scene).toHaveClass(/\\bopened\\b/);await expect(open).toHaveText('View event details');
  await open.focus();await page.keyboard.press('Enter');await expect(details).toBeFocused();await essentials();
  // Replay and use independent keyboard bypass, no animation prerequisite.
  const replay=root.locator('[data-replay]');await expect(replay).toBeVisible();await replay.click();await expect(scene).not.toHaveClass(/\\bopened\\b/);
  await skip.focus();await page.keyboard.press('Enter');await expect(details).toBeFocused();await expect(scene).toHaveClass(/\\bskipped\\b/);await essentials();
  await expect(share).toBeVisible();await share.click();
  await expect(root.locator('[data-status]')).toHaveText('Copy this demo link: '+origin+path);
  const trace=await page.evaluate(()=>window.__fallbackTrace);
  assert.equal(trace.clipboardCalls,1);assert.equal(trace.shareCalls,0);assert.ok(trace.petalContextDenied>0);
  assert.equal(await page.evaluate(()=>[...document.querySelectorAll('audio,video')].every(m=>m.paused)),true);
  t.diagnostic(JSON.stringify({width,scripts,trace}));
 }else{
  await expect(open).toBeHidden();await expect(share).toBeHidden();
  assert.equal(await skip.getAttribute('href'),'#details-title');
  await skip.focus();await page.keyboard.press('Enter');assert.match(page.url(),/#details-title$/);await essentials();
 }
 assert.ok(delayed&&blockedImages.length>0,'optional artwork actually requested and blocked after delay');
 assert.deepEqual(outside,[]);assert.deepEqual(writes,[]);assert.deepEqual(unexpected,[]);assert.deepEqual(errors,[]);
 t.diagnostic(JSON.stringify({width,scripts,blockedImages:blockedImages.length,blockedAudio:blockedAudio.length,outside,writes,errors}));
 }finally{
  await Promise.allSettled([...pending]);await ctx.close();await browser.close();
 }
}
for(const width of [320,1440])for(const scripts of [true,false]){
 test('Naadu optional canvas/art fallback '+width+'px '+(scripts?'scripted':'scriptless'),{timeout:60000},t=>exercise(t,width,scripts));
}
