import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFile,stat} from 'node:fs/promises';
import {resolve,sep,extname} from 'node:path';
import {chromium} from 'playwright';

// Distinct uninstrumented native real-wall-clock public sample. No page.clock
// replacement or native MQL event listener. The actual opening start and
// cancellation are observed in the DOM; no physical/AT-F04 acceptance.
const root=resolve('.'),dist=resolve(process.env.CUSTOMER_NATIVE_DIST||'dist'),origin='http://127.0.0.1:4322',path='/invitations/little-moon/';
const mime={'.html':'text/html; charset=utf-8','.js':'text/javascript','.mjs':'text/javascript','.css':'text/css','.woff':'font/woff','.woff2':'font/woff2'};
const openingMs=3400;
test('Little Moon real wall-clock browser preference interruption before normal autoplay deadline',{timeout:60000},async t=>{
 const descriptor=JSON.parse(await readFile(resolve(root,'src/templates/little-moon/demo.json'),'utf8'));
 assert.ok(process.env.LOCAL_CHROMIUM||process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE,'designated local Chromium required');
 const browser=await chromium.launch({executablePath:process.env.LOCAL_CHROMIUM||process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE,args:['--no-sandbox','--disable-dev-shm-usage','--mute-audio']});
 t.after(()=>browser.close());
 const context=await browser.newContext({viewport:{width:390,height:844},locale:'en-US',timezoneId:'America/Los_Angeles',reducedMotion:'no-preference',serviceWorkers:'block'});
 t.after(()=>context.close());
 // Observe the actual DOM marker mutation on the document, without holding
 // the native MQL, adding a native MQL listener, or replacing browser time.
 await context.addInitScript(()=>{
  window.__lmOpeningChanges=[];
  window.__lmPlayEvents=0;
  const observer=new MutationObserver(records=>{
   for(const record of records){
    const target=record.target;
    if(target instanceof Element&&target.matches('[data-invitation]')){
     window.__lmOpeningChanges.push({at:performance.now(),absolute:performance.timeOrigin+performance.now(),
      old:record.oldValue,playing:target.hasAttribute('data-opening-playing')});
    }
   }
  });
  observer.observe(document,{subtree:true,attributes:true,attributeFilter:['data-opening-playing'],attributeOldValue:true});
  document.addEventListener('play',()=>window.__lmPlayEvents++,true);
 });
 const page=await context.newPage(),outside=[],nonreads=[],unexpected=[],errors=[],mediaBlocked=[],served=[];
 page.setDefaultTimeout(10000);
 page.on('pageerror',error=>errors.push(error.message));
 await context.route('**/*',async route=>{
  const req=route.request(),u=new URL(req.url()),p=u.pathname,m=req.method();
  if(u.origin!==origin){outside.push(m+' '+u.origin+p);return route.abort();}
  if(m!=='GET'&&m!=='HEAD'){nonreads.push(m+' '+p);return route.abort();}
  // Decline every image, video, audio and decorative request before reading
  // filesystem bytes. No direction, calendar, share or music action invoked.
  if(['image','media'].includes(req.resourceType())||/^\/(?:art|brand|audio|music|media|video)\//.test(p)||/\.(?:webp|png|jpe?g|gif|svg|avif|ico|wav|mp3|ogg|m4a|mp4|webm|vtt)$/i.test(p)){
   mediaBlocked.push(p);return route.abort();
  }
  if(u.search||!(p===path||/^\/_astro\/[A-Za-z0-9._-]+\.(?:js|mjs|css|woff2?)$/.test(p)||/^\/fonts\/[A-Za-z0-9._-]+\.woff2?$/.test(p))){
   unexpected.push(m+' '+p);return route.abort();
  }
  const f=resolve(dist,'.'+(p.endsWith('/')?p+'index.html':p));
  if(!f.startsWith(dist+sep)||!mime[extname(f)]){unexpected.push('Invalid compiled path '+p);return route.abort();}
  try{
   assert.ok((await stat(f)).isFile());const bytes=await readFile(f);served.push({path:p,method:m,bytes:bytes.length});
   return route.fulfill({status:200,contentType:mime[extname(f)],headers:{'cache-control':'no-store'},body:m==='HEAD'?Buffer.alloc(0):bytes});
  }catch(e){unexpected.push('Missing compiled resource '+p+' '+e.name);return route.abort();}
 });
 // Use ordinary real Chromium wall-clock and native rendering. DOMContentLoaded
 // waits for compiled modules, not optional decorative requests.
 const response=await page.goto(origin+path,{waitUntil:'domcontentloaded'});assert.equal(response.status(),200);assert.equal(page.url(),origin+path);
 const scene=page.locator('[data-scene]'),opener=page.locator('[data-open]'),direct=page.getByRole('link',{name:'Go to event details',exact:true}),heading=page.locator('#details-title');
 const snapshot=()=>page.evaluate(()=>{
  const root=document.querySelector('[data-invitation]'),scene=root?.querySelector('[data-scene]'),opener=root?.querySelector('[data-open]'),direct=root?.querySelector('[data-skip]');
  if(!root||!scene||!opener||!direct)throw Error('Missing native Little Moon opening');
  const visible=x=>Boolean(x.getClientRects().length&&getComputedStyle(x).visibility==='visible'&&getComputedStyle(x).display!=='none');
  const reveal=Array.from(root.querySelectorAll('.lm-rv'));
  // The actual reduced-motion stylesheet may reveal content and make
  // clouds transparent even if a JS class or opening state has not changed.
  const readStyle=selector=>{
   const elements=root.querySelectorAll(selector);
   if(elements.length!==1)throw Error('Missing representative computed style '+selector);
   const css=getComputedStyle(elements[0]);
   return {selector,opacity:css.opacity,transform:css.transform,transitionDuration:css.transitionDuration,
    animationDuration:css.animationDuration,visibility:css.visibility,display:css.display};
  };
  const visual={reveals:['#invite-title.lm-rv','#story-title.lm-rv','.lm-scratch-wrap.lm-rv'].map(readStyle),
   clouds:['.lm-cloud-layer--left','.lm-cloud-layer--right'].map(readStyle)};
  return {now:performance.now(),absolute:performance.timeOrigin+performance.now(),wall:Date.now(),visual,reduced:matchMedia('(prefers-reduced-motion: reduce)').matches,
   changes:window.__lmOpeningChanges.slice(),opening:scene.classList.contains('opening'),opened:scene.classList.contains('opened'),
   playing:root.hasAttribute('data-opening-playing'),autoplay:Number(root.dataset.autoplayMs),
   openerVisible:visible(opener),directVisible:visible(direct),openerFocused:document.activeElement===opener,directFocused:document.activeElement===direct,
   directHref:direct.getAttribute('href'),revealCount:reveal.length,revealReady:reveal.filter(x=>x.classList.contains('in')).length,
   playEvents:window.__lmPlayEvents,allMediaPaused:Array.from(document.querySelectorAll('audio,video')).every(x=>x.paused)};
 });
 assert.equal(await scene.count(),1);assert.equal(await opener.count(),1);assert.equal(await direct.count(),1);
 await opener.focus();
 const before=await snapshot();
 const starts=before.changes.filter(x=>x.old===null&&x.playing);
 assert.equal(starts.length,1,'Wall-clock fixture unavailable: actual initial opening marker not observed exactly once');
 const start=starts[0].at;
 const age=s=>s.now-start;
 assert.equal(before.autoplay,openingMs);
 assert.equal(before.reduced,false);assert.equal(before.opening,true);assert.equal(before.playing,true);assert.equal(before.opened,false);
 assert.equal(before.openerVisible,true);assert.equal(before.openerFocused,true);assert.equal(before.directVisible,true);assert.equal(before.directHref,'#details-title');
 assert.ok(before.revealCount>0);assert.equal(before.playEvents,0);assert.equal(before.allMediaPaused,true);
 assert.ok(age(before)>=0&&age(before)<=1000,'Wall-clock fixture unavailable: opener not reached sufficiently before normal autoplay');
 assert.ok(Math.abs(before.wall-before.absolute)<100,'Wall-clock fixture unavailable: native Date/performance clock disagreement');
 // Actual browser preference, not a dispatchEvent or additional MQL listener.
 await page.emulateMedia({reducedMotion:'reduce'});
 const switched=await snapshot();
 assert.equal(switched.reduced,true,'Wall-clock fixture unavailable: native reduced-motion preference did not change');
 assert.ok(age(switched)<=1500,'Wall-clock fixture unavailable: preference changed too near original autoplay');
 // One bounded native RAF wait. A settled scene + handoff may arrive sooner;
 // otherwise stop well before old timer and preserve that actual state.
 const boundary=Math.min(switched.now+950,start+2450);
 let settleTimeout=false;
 try{
  await page.waitForFunction(deadline=>{
   const root=document.querySelector('[data-invitation]'),scene=root?.querySelector('[data-scene]'),direct=root?.querySelector('[data-skip]');
   const settled=root&&scene&&direct&&scene.classList.contains('opened')&&!scene.classList.contains('opening')&&!root.hasAttribute('data-opening-playing')&&document.activeElement===direct;
   return Boolean(settled||performance.now()>=deadline);
  },boundary,{polling:'raf',timeout:1600});
 }catch(error){if(error.name!=='TimeoutError')throw error;settleTimeout=true;}
 const interrupted=await snapshot();
 assert.equal(interrupted.reduced,true);
 assert.ok(age(interrupted)<2700,'Wall-clock fixture unavailable: bounded native observation did not exclude normal autoplay');
 const stoppedBefore=interrupted.changes.find(x=>x.old!==null&&!x.playing);
 const firstSettledMarkerAt=stoppedBefore?.at??null;
 // Preserve the immediate computed-style sample above. Existing normal
 // reveal/cloud transitions (700ms/650ms) may have begun before the reduced
 // preference took effect. Give actual Chromium a separate bounded real
 // render window; do not use the normal 3400ms autoplay as a style oracle.
 const visualBoundary=Math.min(interrupted.now+900,start+2450);
 assert.ok(visualBoundary>interrupted.now,'Wall-clock fixture unavailable: no pre-autoplay visual observation window');
 let visualTimeout=false;
 try{
  await page.waitForFunction(deadline=>{
   const root=document.querySelector('[data-invitation]');
   const durationOk=value=>value.split(',').every(item=>{
    const d=item.trim(),n=Number.parseFloat(d),ms=d.endsWith('ms')?n:d.endsWith('s')?1000*n:NaN;
    return Number.isFinite(ms)&&ms>=0&&ms<=1;
   });
   const revealOk=['#invite-title.lm-rv','#story-title.lm-rv','.lm-scratch-wrap.lm-rv'].every(selector=>{
    const node=root?.querySelector(selector);if(!node)return false;
    const css=getComputedStyle(node);return Number(css.opacity)===1&&css.transform==='none'&&durationOk(css.transitionDuration);
   });
   const cloudOk=['.lm-cloud-layer--left','.lm-cloud-layer--right'].every(selector=>{
    const node=root?.querySelector(selector);if(!node)return false;
    const css=getComputedStyle(node);return Number(css.opacity)===0&&durationOk(css.transitionDuration);
   });
   return (revealOk&&cloudOk)||performance.now()>=deadline;
  },visualBoundary,{polling:'raf',timeout:1500});
 }catch(error){if(error.name!=='TimeoutError')throw error;visualTimeout=true;}
 const visualObserved=await snapshot();
 assert.equal(visualObserved.reduced,true);
 assert.ok(age(visualObserved)<2700,'Wall-clock fixture unavailable: separate visual observation did not exclude normal autoplay');
 // Continue through the original normal timer deadline, then change back to
 // no-preference without reloading. These controls distinguish failure to
 // interrupt from a permanently broken opening or keyboard link.
 await page.waitForFunction(deadline=>performance.now()>=deadline,start+openingMs+250,{polling:'raf',timeout:5000});
 const afterOldTimer=await snapshot();
 assert.ok(age(afterOldTimer)>=openingMs);
 await page.emulateMedia({reducedMotion:'no-preference'});
 const reenabled=await snapshot();assert.equal(reenabled.reduced,false);
 await page.waitForFunction(deadline=>performance.now()>=deadline,reenabled.now+openingMs+250,{polling:'raf',timeout:5000});
 const later=await snapshot();
 const neededFocusRecovery=!later.directFocused;
 if(neededFocusRecovery)await direct.focus();
 assert.equal(await direct.isVisible(),true);
 await page.keyboard.press('Enter');
 assert.equal(await heading.evaluate(x=>document.activeElement===x),true);
 assert.equal(await heading.isVisible(),true);
 assert.equal(await page.locator('#details .lm-schedule-list li').first().isVisible(),true);
 assert.equal((await page.locator('[data-event-venue]').last().textContent()).trim(),descriptor.venue);
 const final=await snapshot();
 assert.equal(final.playEvents,0);assert.equal(final.allMediaPaused,true);
 assert.ok(served.some(x=>x.path===path&&x.method==='GET'));assert.ok(served.some(x=>/^\/_astro\/.*\.m?js$/.test(x.path)));
 assert.deepEqual(outside,[]);assert.deepEqual(nonreads,[]);assert.deepEqual(unexpected,[]);assert.deepEqual(errors,[]);
 t.diagnostic('LITTLE_MOON_REAL_WALL_CLOCK '+JSON.stringify({start,openingMs,before,switched,boundary,settleTimeout,firstSettledMarkerAt,interrupted,visualBoundary,visualTimeout,visualObserved,afterOldTimer,reenabled,later,neededFocusRecovery,final,blockedMedia:mediaBlocked.length,external:outside.length,nonreads:nonreads.length,unexpected:unexpected.length}));
 const settled=s=>({opening:s.opening,playing:s.playing,opened:s.opened,openerVisible:s.openerVisible,directVisible:s.directVisible,directFocused:s.directFocused,playEvents:s.playEvents,allMediaPaused:s.allMediaPaused});
 const expected={opening:false,playing:false,opened:true,openerVisible:false,directVisible:true,directFocused:true,playEvents:0,allMediaPaused:true};
 // Independently assess representative computed visual properties under the
 // real reduced preference at the already bounded pre-autoplay timestamp.
 // Class counts remain diagnostic; a CSS still is not proof the opening
 // state/timer and keyboard focus were retired.
 const nearZeroDuration=value=>typeof value==='string'&&value.split(',').every(item=>{
  const duration=item.trim(),n=Number.parseFloat(duration),ms=duration.endsWith('ms')?n:duration.endsWith('s')?1000*n:NaN;
  return Number.isFinite(ms)&&ms>=0&&ms<=1;
 });
 assert.ok(visualObserved.visual.reveals.every(x=>Number(x.opacity)===1&&x.transform==='none'&&nearZeroDuration(x.transitionDuration)),
  'Native reduced-motion representative reveal opacity/transform/transition');
 assert.ok(visualObserved.visual.clouds.every(x=>Number(x.opacity)===0&&nearZeroDuration(x.transitionDuration)),
  'Native reduced-motion representative cloud transparency/transition');
 // This separate oracle only counts a genuine preference cancellation well
 // before the original 3400ms timer. Later success does not erase an earlier
 // failure; computed visual stills alone do not satisfy keyboard handoff.
 assert.deepEqual([interrupted,visualObserved,afterOldTimer,reenabled,later].map(settled),[expected,expected,expected,expected,expected]);
 assert.ok(firstSettledMarkerAt!==null&&firstSettledMarkerAt-start<2700,'actual opening marker retired before normal autoplay');
 assert.equal(neededFocusRecovery,false);
});