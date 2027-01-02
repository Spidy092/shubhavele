import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFile,stat} from 'node:fs/promises';
import {resolve,sep,extname} from 'node:path';
import {chromium} from 'playwright';

// Actual compiled public fictional sample only. No auth, app API, guest
// private access, payment, publication, media bytes, share or sound gesture.
const root=resolve('.'),dist=resolve(process.env.CUSTOMER_NATIVE_DIST||'dist'),origin='http://127.0.0.1:4322';
const sample='/invitations/naadu/';
const mime={'.html':'text/html; charset=utf-8','.js':'text/javascript','.mjs':'text/javascript','.css':'text/css','.woff':'font/woff','.woff2':'font/woff2'};
const eventDate='2027-01-23T10:30:00+05:30';
const midnight=Date.parse('2027-01-23T00:00:00+05:30');
const today="Today is the day — we can't wait to celebrate with you.";
const eventDay='2027-01-23';

for(const timezoneId of ['America/Los_Angeles','Pacific/Auckland'])test('Naadu public sample day-of banner follows live venue-day boundary, visitor '+timezoneId,{timeout:60000},async t=>{
 const descriptor=JSON.parse(await readFile(resolve(root,'src/templates/naadu/demo.json'),'utf8'));
 assert.equal(descriptor.date,eventDate);
 assert.equal(descriptor.features.countdown,true);
 assert.ok(process.env.LOCAL_CHROMIUM||process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE,'designated local Chromium required');
 const browser=await chromium.launch({executablePath:process.env.LOCAL_CHROMIUM||process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE,args:['--no-sandbox','--disable-dev-shm-usage','--mute-audio']});
 t.after(()=>browser.close());
 const context=await browser.newContext({viewport:{width:390,height:844},locale:'en-US',timezoneId,reducedMotion:'reduce',serviceWorkers:'block'});
 t.after(()=>context.close());
 const page=await context.newPage(),outside=[],nonreads=[],unexpected=[],errors=[],mediaBlocked=[],served=[];
 page.setDefaultTimeout(10000);
 page.on('pageerror',error=>errors.push(error.message));
 await context.route('**/*',async route=>{
  const req=route.request(),u=new URL(req.url()),p=u.pathname,m=req.method();
  if(u.origin!==origin){outside.push(m+' '+u.origin+p);return route.abort();}
  if(m!=='GET'&&m!=='HEAD'){nonreads.push(m+' '+p);return route.abort();}
  // Deny all image/audio/video/decoration bytes before any filesystem read,
  // including explicit paths or resource types. Do not activate a sound or
  // share control; any background attempt still receives no bytes.
  if(['image','media'].includes(req.resourceType())||/^\/(?:art|brand|audio|music|media|video)\//.test(p)||/\.(?:webp|png|jpe?g|gif|svg|avif|ico|wav|mp3|ogg|m4a|mp4|webm|vtt)$/i.test(p)){
   mediaBlocked.push(p);return route.abort();
  }
  if(u.search||!(p==='/'||p===sample||/^\/_astro\/[A-Za-z0-9._-]+\.(?:js|mjs|css|woff2?)$/.test(p)||/^\/fonts\/[A-Za-z0-9._-]+\.woff2?$/.test(p))){
   unexpected.push(m+' '+p);return route.abort();
  }
  const f=resolve(dist,'.'+(p.endsWith('/')?p+'index.html':p));
  if(!f.startsWith(dist+sep)||!mime[extname(f)]){unexpected.push('Invalid compiled path '+p);return route.abort();}
  try{
   assert.ok((await stat(f)).isFile());
   const bytes=await readFile(f);served.push({path:p,method:m,bytes:bytes.length});
   return route.fulfill({status:200,contentType:mime[extname(f)],headers:{'cache-control':'no-store'},body:m==='HEAD'?Buffer.alloc(0):bytes});
  }catch(e){unexpected.push('Missing compiled resource '+p+' '+e.name);return route.abort();}
 });
 // Pause the native browser clock at 23:59:58 venue time, before any
 // page scripts/timers are registered. Only run two real timer seconds.
 await page.clock.install({time:new Date(midnight-10000)});
 await page.clock.pauseAt(new Date(midnight-2000));
 const homepage=await page.goto(origin+'/',{waitUntil:'load'});
 assert.equal(homepage.status(),200);
 const card=page.locator('#collection .invite-link[href="'+sample+'"]');
 assert.equal(await card.count(),1);
 assert.equal(await card.isVisible(),true);
 assert.match((await card.innerText()).replace(/\s+/g,' '),/Open demo/);
 assert.equal(await card.getAttribute('href'),sample);
 await Promise.all([page.waitForURL(origin+sample,{waitUntil:'load'}),card.press('Enter')]);
 assert.equal(page.url(),origin+sample);
 const snapshot=()=>page.evaluate(()=>{
  const root=document.querySelector('[data-invitation]');
  const row=root?.querySelector('[data-dayof-banner]');
  const text=row?.querySelector('[data-dayof-text]');
  const countdown=root?.querySelector('[data-countdown]');
  if(!root||!row||!text||!countdown)throw Error('Missing real compiled Naadu timer/day banner');
  const tile=selector=>Array.from(root.querySelectorAll(selector),x=>x.textContent.trim());
  return {now:Date.now(),date:root.dataset.date,eventDay:row.dataset.eventDay,today:row.hasAttribute('data-today'),banner:text.textContent.trim(),countdown:countdown.textContent.trim(),countdownHidden:countdown.hidden,seconds:tile('[data-cd-secs]')};
 });
 const waitNative=async expected=>{
  // Poll in Node, not through the intentionally paused in-page clock.
  const deadline=Date.now()+10000;
  let last;
  do{
   last=await snapshot();
   if(last.now===expected.now&&last.countdownHidden===false&&last.seconds.length>1&&last.seconds.every(x=>x===expected.seconds))return last;
   await new Promise(r=>setTimeout(r,25));
  }while(Date.now()<deadline);
  assert.fail('Native frozen-clock initialization/tick was not proven: '+JSON.stringify(last));
 };
 const prior=await waitNative({now:midnight-2000,seconds:'02'});
 assert.equal(prior.date,eventDate);assert.equal(prior.eventDay,eventDay);assert.equal(prior.today,false);
 assert.match(prior.banner,/^Save the date — /);assert.match(prior.countdown,/to go$/);
 // Within-day control. The actual native timer advances but the banner
 // must not change just because one ordinary second elapsed.
 await page.clock.runFor(1000);
 const stillPrior=await waitNative({now:midnight-1000,seconds:'01'});
 assert.equal(stillPrior.banner,prior.banner);assert.equal(stillPrior.today,false);
 await page.clock.runFor(1000);
 const crossed=await waitNative({now:midnight,seconds:'00'});
 assert.equal(crossed.date,eventDate);assert.equal(crossed.eventDay,eventDay);
 assert.match(crossed.countdown,/to go$/);
 // Fresh independent document at exactly the same native instant and
 // visitor timezone provides the existing intended wording oracle.
 const freshResponse=await page.reload({waitUntil:'load'});
 assert.equal(freshResponse.status(),200);assert.equal(page.url(),origin+sample);
 const fresh=await waitNative({now:midnight,seconds:'00'});
 assert.equal(fresh.date,eventDate);assert.equal(fresh.eventDay,eventDay);
 assert.equal(fresh.today,true);assert.equal(fresh.banner,today);
 assert.equal(fresh.countdown,crossed.countdown);
 assert.deepEqual(fresh.seconds,crossed.seconds);
 assert.ok(served.some(x=>x.path==='/'&&x.method==='GET'));
 assert.ok(served.filter(x=>x.path===sample&&x.method==='GET').length>=2);
 assert.ok(served.some(x=>/^\/_astro\/.*\.m?js$/.test(x.path)));
 assert.deepEqual(outside,[]);assert.deepEqual(nonreads,[]);assert.deepEqual(unexpected,[]);assert.deepEqual(errors,[]);
 t.diagnostic('NAADU_NATIVE_DAY_BOUNDARY '+JSON.stringify({timezoneId,prior,stillPrior,crossed,fresh,blockedMedia:mediaBlocked.length,external:outside.length,nonreads:nonreads.length,unexpected:unexpected.length}));
 // Intentionally last: existing same-document view must agree with the
 // fresh native sample at the same instant, not require manual refresh.
 assert.deepEqual({today:crossed.today,banner:crossed.banner},{today:fresh.today,banner:fresh.banner});
});
