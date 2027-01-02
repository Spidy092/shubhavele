import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFile,stat} from 'node:fs/promises';
import {resolve,sep,extname} from 'node:path';
import {chromium} from 'playwright';

// Bounded ordinary compiled public sample: native reduced-motion preference
// changes while the original autoplay opening is held. This is not physical
// device/touch, audio control, publication or formal AT-F04 acceptance.
const root=resolve('.'),dist=resolve(process.env.CUSTOMER_NATIVE_DIST||'dist'),origin='http://127.0.0.1:4322',path='/invitations/little-moon/';
const mime={'.html':'text/html; charset=utf-8','.js':'text/javascript','.mjs':'text/javascript','.css':'text/css','.woff':'font/woff','.woff2':'font/woff2'};
const held=Date.parse('2026-12-22T14:00:00.500Z'),openingMs=3400;
test('Little Moon real browser preference change retires held opening and preserves keyboard details access',{timeout:60000},async t=>{
 const descriptor=JSON.parse(await readFile(resolve(root,'src/templates/little-moon/demo.json'),'utf8'));
 assert.ok(process.env.LOCAL_CHROMIUM||process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE,'designated local Chromium required');
 const browser=await chromium.launch({executablePath:process.env.LOCAL_CHROMIUM||process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE,args:['--no-sandbox','--disable-dev-shm-usage','--mute-audio']});
 t.after(()=>browser.close());
 const context=await browser.newContext({viewport:{width:390,height:844},locale:'en-US',timezoneId:'America/Los_Angeles',reducedMotion:'no-preference',serviceWorkers:'block'});
 t.after(()=>context.close());
 // Read native preference events and actual playback events without
 // substituting any media, route, animation, timer, focus or source behavior.
 await context.addInitScript(()=>{
  window.__lmPreferenceEvents=[];
  window.__lmPlayEvents=0;
  const preference=matchMedia('(prefers-reduced-motion: reduce)');
  preference.addEventListener('change',event=>window.__lmPreferenceEvents.push(event.matches));
  document.addEventListener('play',()=>window.__lmPlayEvents++,true);
 });
 const page=await context.newPage(),outside=[],nonreads=[],unexpected=[],errors=[],mediaBlocked=[],served=[];
 page.setDefaultTimeout(10000);
 page.on('pageerror',error=>errors.push(error.message));
 const nativeTrace=[],traceErrors=[];
 // The ephemeral diagnostic source emits primitive snapshots from the
 // existing shared listener only. Do not attach/retain another native MQL.
 page.on('console',message=>{
  const text=message.text(),prefix='SW_LM_AUTOPLAY_TRACE ';
  if(!text.startsWith(prefix))return;
  try{nativeTrace.push(JSON.parse(text.slice(prefix.length)));}
  catch(error){traceErrors.push(error.name);}
 });
 t.after(()=>t.diagnostic('LITTLE_MOON_SHARED_AUTOPLAY_CALLBACK '+JSON.stringify({nativeTrace,traceErrors})));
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
 // Same actual Playwright hold technique as the previously verified Little
 // Moon timed opening, but interrupt by genuine in-document media preference.
 await page.clock.install({time:new Date(held-500)});
 await page.clock.pauseAt(new Date(held));
 const response=await page.goto(origin+path,{waitUntil:'load'});assert.equal(response.status(),200);assert.equal(page.url(),origin+path);
 const scene=page.locator('[data-scene]'),opener=page.locator('[data-open]'),direct=page.getByRole('link',{name:'Go to event details',exact:true}),heading=page.locator('#details-title');
 const snapshot=()=>page.evaluate(()=>{
  const root=document.querySelector('[data-invitation]'),scene=root?.querySelector('[data-scene]'),opener=root?.querySelector('[data-open]'),direct=root?.querySelector('[data-skip]');
  if(!root||!scene||!opener||!direct)throw Error('Missing native Little Moon opening');
  const visible=x=>Boolean(x.getClientRects().length&&getComputedStyle(x).visibility==='visible'&&getComputedStyle(x).display!=='none');
  const reveal=Array.from(root.querySelectorAll('.lm-rv'));
  return {now:Date.now(),reduced:matchMedia('(prefers-reduced-motion: reduce)').matches,
   events:window.__lmPreferenceEvents.slice(),opening:scene.classList.contains('opening'),opened:scene.classList.contains('opened'),
   playing:root.hasAttribute('data-opening-playing'),autoplay:Number(root.dataset.autoplayMs),
   openerVisible:visible(opener),directVisible:visible(direct),openerFocused:document.activeElement===opener,directFocused:document.activeElement===direct,
   directHref:direct.getAttribute('href'),revealCount:reveal.length,revealReady:reveal.filter(x=>x.classList.contains('in')).length,
   playEvents:window.__lmPlayEvents,allMediaPaused:Array.from(document.querySelectorAll('audio,video')).every(x=>x.paused)};
 });
 assert.equal(await scene.count(),1);assert.equal(await opener.count(),1);assert.equal(await direct.count(),1);
 await opener.focus();
 const before=await snapshot();
 assert.equal(before.now,held);assert.equal(before.autoplay,openingMs);
 assert.equal(before.reduced,false);assert.deepEqual(before.events,[]);assert.equal(before.opening,true);assert.equal(before.playing,true);assert.equal(before.opened,false);
 assert.equal(before.openerVisible,true);assert.equal(before.openerFocused,true);assert.equal(before.directVisible,true);assert.equal(before.directHref,'#details-title');
 assert.ok(before.revealCount>0);assert.equal(before.playEvents,0);assert.equal(before.allMediaPaused,true);
 // Console delivery is independent of the paused in-page clock. Establish
 // the real instrumented shared registration/start before interpreting a
 // missing callback. No virtual timer advancement or new MQL here.
 const traceDeadline=Date.now()+3000;
 while(Date.now()<traceDeadline&&(!nativeTrace.some(x=>x.point==='register')||!nativeTrace.some(x=>x.point==='started'))){
  await new Promise(r=>setTimeout(r,25));
 }
 assert.deepEqual(traceErrors,[],'Diagnostic fixture unavailable: unreadable shared trace');
 const mountTrace=nativeTrace.filter(x=>x.point==='register'||x.point==='started');
 assert.deepEqual(mountTrace.map(x=>x.point),['register','started'],'Diagnostic fixture unavailable: exact shared registration/start not observed');
 const [registered,started]=mountTrace;
 assert.deepEqual(
  {at:registered.at,eventMatches:registered.eventMatches,matches:registered.matches,autoplayMs:registered.autoplayMs,timerSet:registered.timerSet,opened:registered.opened},
  {at:held,eventMatches:null,matches:false,autoplayMs:openingMs,timerSet:false,opened:false},
  'Diagnostic fixture unavailable: unexpected registration state');
 assert.deepEqual(
  {at:started.at,eventMatches:started.eventMatches,matches:started.matches,autoplayMs:started.autoplayMs,timerSet:started.timerSet,opening:started.opening,playing:started.playing,opened:started.opened},
  {at:held,eventMatches:null,matches:false,autoplayMs:openingMs,timerSet:true,opening:true,playing:true,opened:false},
  'Diagnostic fixture unavailable: actual shared autoplay did not start');
 assert.equal(await page.evaluate(()=>Date.now()),held,'Diagnostic fixture unavailable: opening clock advanced before preference change');
 // Native media-query dispatch may run during the next render turn. Permit
 // only small virtual render increments, strictly before the original timer.
 const observePreference=async wanted=>{
  await page.emulateMedia({reducedMotion:wanted?'reduce':'no-preference'});
  let last;
  for(let i=0;i<20;i++){
   await page.clock.runFor(16);last=await snapshot();
   if(last.reduced===wanted&&last.events.at(-1)===wanted)return last;
   await new Promise(r=>setTimeout(r,15));
  }
  assert.fail('Native media preference change not established: '+JSON.stringify(last));
 };
 const preferenceObserved=await observePreference(true);
 // Multiple native MediaQueryList instances may dispatch on separate render
 // turns. Give the real scene and focus observer a bounded window after the
 // observed preference, but never advance to the old 3400ms autoplay.
 const settleUntil=Math.min(preferenceObserved.now+960,held+openingMs-16);
 const sceneSettled=s=>s.opened&&!s.opening&&!s.playing;
 let interrupted=preferenceObserved,firstSettledAt=sceneSettled(preferenceObserved)?preferenceObserved.now:null;
 do{
  await new Promise(r=>setTimeout(r,20));
  await page.clock.runFor(Math.min(32,settleUntil-interrupted.now));
  interrupted=await snapshot();
  if(firstSettledAt===null&&sceneSettled(interrupted))firstSettledAt=interrupted.now;
  if(firstSettledAt!==null&&interrupted.directFocused&&interrupted.revealReady===interrupted.revealCount)break;
 }while(interrupted.now<settleUntil);
 assert.ok(interrupted.now<=settleUntil&&settleUntil<held+openingMs,'the bounded observation never reaches ordinary autoplay');
 assert.equal(interrupted.reduced,true);assert.deepEqual(interrupted.events,[true]);
 assert.ok(interrupted.now<held+openingMs,'preference interruption occurred before the original timer');
 // Keep the user's place untouched past the original timer deadline; do not
 // repair focus early, even if the current implementation fails to hand off.
 await page.clock.fastForward(openingMs+200);
 const afterOldTimer=await snapshot();assert.ok(afterOldTimer.now>=held+openingMs);
 await observePreference(false);await page.clock.runFor(32);
 const reenabled=await snapshot();assert.equal(reenabled.reduced,false);assert.deepEqual(reenabled.events,[true,false]);
 await page.clock.fastForward(openingMs+200);
 const later=await snapshot();assert.ok(later.now>=reenabled.now+openingMs);
 // If the handoff was faulty, explicitly focus the existing direct link only
 // now to prove independent keyboard access. The final oracle still fails
 // and records that repair; no auto-focus behavior is supplied by the test.
 const neededFocusRecovery=!later.directFocused;
 if(neededFocusRecovery)await direct.focus();
 assert.equal(await direct.isVisible(),true);
 await page.keyboard.press('Enter');
 assert.equal(await heading.evaluate(x=>document.activeElement===x),true);
 assert.equal(await heading.isVisible(),true);
 assert.equal(await page.locator('#details .lm-schedule-list li').first().isVisible(),true);
 const venue=page.locator('[data-event-venue]').last();
 assert.equal((await venue.textContent()).trim(),descriptor.venue);
 const final=await snapshot();
 assert.equal(final.playEvents,0);assert.equal(final.allMediaPaused,true);
 assert.ok(served.some(x=>x.path===path&&x.method==='GET'));assert.ok(served.some(x=>/^\/_astro\/.*\.m?js$/.test(x.path)));
 assert.deepEqual(outside,[]);assert.deepEqual(nonreads,[]);assert.deepEqual(unexpected,[]);assert.deepEqual(errors,[]);
 assert.deepEqual(traceErrors,[]);
 t.diagnostic('LITTLE_MOON_NATIVE_PREFERENCE '+JSON.stringify({before,preferenceObserved,firstSettledAt,settleUntil,interrupted,afterOldTimer,reenabled,later,neededFocusRecovery,final,blockedMedia:mediaBlocked.length,external:outside.length,nonreads:nonreads.length,unexpected:unexpected.length}));
 // Existing transition/keyboard contract, not a new animation requirement.
 const settled=s=>({opening:s.opening,playing:s.playing,opened:s.opened,openerVisible:s.openerVisible,directVisible:s.directVisible,directFocused:s.directFocused,playEvents:s.playEvents,allMediaPaused:s.allMediaPaused});
 const expected={opening:false,playing:false,opened:true,openerVisible:false,directVisible:true,directFocused:true,playEvents:0,allMediaPaused:true};
 assert.deepEqual([interrupted,afterOldTimer,reenabled,later].map(settled),[expected,expected,expected,expected]);
 assert.ok(firstSettledAt!==null&&firstSettledAt<held+openingMs);
 assert.equal(interrupted.revealReady,interrupted.revealCount);
 assert.equal(neededFocusRecovery,false);
});