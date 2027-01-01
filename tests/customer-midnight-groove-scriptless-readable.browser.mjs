import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFile,stat} from 'node:fs/promises';
import {resolve,sep,extname} from 'node:path';
import {chromium} from 'playwright';

const root=resolve('.'),dist=resolve(process.env.SCRIPTLESS_STATIC_DIST||'dist'),origin='http://127.0.0.1:4322';
const id='midnight-groove';
const mime={'.html':'text/html; charset=utf-8','.css':'text/css','.woff':'font/woff','.woff2':'font/woff2','.js':'text/javascript','.mjs':'text/javascript'};
const normalize=value=>(value||'').replace(/[\u00a0\u202f]/g,' ').replace(/\s+/g,' ').trim().toLowerCase();

test('fictional Midnight Groove public sample exposes readable dates and its expected email link without JavaScript',{timeout:30000},async t=>{
 const descriptor=JSON.parse(await readFile(resolve(root,'src/templates',id,'demo.json'),'utf8'));
 // Independent frozen demo facts; this is a public sample, not a paid-template approval.
 assert.equal(descriptor.date,'2026-12-31T20:00:00+05:30');
 assert.equal(descriptor.timeZone,'Asia/Kolkata');
 assert.deepEqual(descriptor.languages,['en']);
 assert.deepEqual(descriptor.links,[{label:'Email the hosts',href:'mailto:hello@sideb.example'}]);
 assert.ok(process.env.LOCAL_CHROMIUM,'set the authorized local Chromium executable');
 const browser=await chromium.launch({executablePath:process.env.LOCAL_CHROMIUM,args:['--no-sandbox','--disable-dev-shm-usage','--mute-audio']});
 t.after(()=>browser.close());
 // Deliberately use a different visitor locale/zone: labels are server-rendered for the venue.
 const context=await browser.newContext({javaScriptEnabled:false,viewport:{width:320,height:844},locale:'en-US',timezoneId:'America/Los_Angeles',reducedMotion:'reduce',serviceWorkers:'block'});
 t.after(()=>context.close());
 const page=await context.newPage(),outside=[],nonreads=[],media=[],errors=[];
 page.on('pageerror',error=>errors.push(error.message));
 await context.route('**/*',async route=>{
  const request=route.request(),url=new URL(request.url()),p=url.pathname;
  if(url.origin!==origin){outside.push(request.method()+' '+url.origin+p);return route.abort();}
  if(!['GET','HEAD'].includes(request.method())){nonreads.push(request.method()+' '+p);return route.abort();}
  // Never fetch/store any media bytes; only ordinary compiled HTML/CSS/fonts.
  if(['image','media'].includes(request.resourceType())||/^\/(art|brand|audio|music|media)\//.test(p)||/\.(?:wav|mp3|ogg|m4a|mp4|webm|vtt|webp|png|jpe?g|gif)$/i.test(p)){media.push(p);return route.abort();}
  let file=resolve(dist,'.'+p);
  if(!file.startsWith(dist+sep))return route.abort();
  try{
   if((await stat(file)).isDirectory())file=resolve(file,'index.html');
   if(!mime[extname(file)])return route.abort();
   return route.fulfill({contentType:mime[extname(file)],body:await readFile(file)});
  }catch{return route.abort();}
 });
 const response=await page.goto(origin+'/invitations/'+id+'/');
 assert.equal(response.status(),200);
 const requireVisible=async(locator,description)=>{
  assert.equal(await locator.count(),1,description+' must be uniquely present');
  assert.equal(await locator.isVisible(),true,description+' must be visible');
  const box=await locator.boundingBox();assert.ok(box&&box.width>0&&box.height>0,description+' must render a nonzero box');
  return normalize(await locator.innerText());
 };
 const coverDate=page.locator('.mg-date time[data-date-part="date"]');
 const coverTime=page.locator('.mg-date time[data-date-part="time"]');
 assert.equal(await requireVisible(coverDate,'Cover date'),'31 dec 2026');
 assert.equal(await requireVisible(coverTime,'Cover clock'),'8:00 pm');
 assert.equal(await coverDate.getAttribute('datetime'),descriptor.date);
 assert.equal(await coverTime.getAttribute('datetime'),descriptor.date);

 // Existing genuine no-script native navigation path; do not click or invoke contact link.
 const skip=page.locator('[data-cover-skip]');
 assert.equal(await skip.isVisible(),true);
 await skip.press('Enter');
 assert.match(page.url(),/#details$/);
 const full=page.locator('.mg-place time[data-date-part="full"]');
 const clock=page.locator('.mg-place time[data-date-part="clock"]');
 const fullText=await requireVisible(full,'Venue full date');
 assert.match(fullText,/^thursday,? 31 december,? 2026$/);
 assert.equal(await requireVisible(clock,'Venue clock'),'8:00 pm ist');
 assert.equal(await full.getAttribute('datetime'),descriptor.date);
 assert.equal(await clock.getAttribute('datetime'),descriptor.date);
 const contact=page.locator('.mg-place').getByRole('link',{name:/^Email the hosts\s*↗$/});
 assert.match(await requireVisible(contact,'Expected email link'),/^email the hosts\s*↗$/);
 assert.equal(await contact.getAttribute('href'),descriptor.links[0].href);
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false,'no document horizontal overflow');
 assert.deepEqual(outside,[]);
 assert.deepEqual(nonreads,[]);
 assert.deepEqual(errors,[]);
 t.diagnostic('Actual scriptless compiled fictional public sample: exact readable date and venue-time wording, native skip fragment and expected visible email link (not activated), visitor-zone independence, zero external/nonread requests; media blocked '+media.length+'. No paid-design or formal acceptance.');
});
