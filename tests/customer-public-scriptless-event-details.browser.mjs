import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFile,readdir,stat} from 'node:fs/promises';
import {resolve,sep,extname} from 'node:path';
import {chromium} from 'playwright';
const root=resolve('.'),dist=resolve('dist'),origin='http://127.0.0.1:4322';
const mime={'.html':'text/html','.css':'text/css','.woff':'font/woff','.woff2':'font/woff2','.js':'text/javascript','.mjs':'text/javascript'};
const routes=(await readdir(resolve(dist,'invitations'),{withFileTypes:true})).filter(x=>x.isDirectory()).map(x=>x.name);
assert.equal(routes.length,30,'current exact compiled route roster');
let browser;
test.before(async()=>{browser=await chromium.launch({executablePath:process.env.LOCAL_CHROMIUM,args:['--no-sandbox','--disable-dev-shm-usage','--mute-audio']});});
test.after(()=>browser?.close());
for(const id of routes)test('scriptless essential details '+id,{timeout:20000},async t=>{
 const ctx=await browser.newContext({javaScriptEnabled:false,viewport:{width:320,height:844},reducedMotion:'reduce',serviceWorkers:'block'});
 t.after(()=>ctx.close());const page=await ctx.newPage(),outside=[],nonreads=[];
 await ctx.route('**/*',async route=>{
  const r=route.request(),u=new URL(r.url()),p=u.pathname;
  if(['image','media'].includes(r.resourceType())||/^\/(art|brand|audio|music)\//.test(p)||/\.(?:wav|mp3|ogg|m4a)$/i.test(p))return route.abort();
  if(u.origin!==origin){outside.push(r.method()+' '+u.origin+p);return route.abort();}
  if(!['GET','HEAD'].includes(r.method())){nonreads.push(r.method()+' '+p);return route.abort();}
  let file=resolve(dist,'.'+p);if(!file.startsWith(dist+sep))return route.abort();
  try{if((await stat(file)).isDirectory())file=resolve(file,'index.html');if(!mime[extname(file)])return route.abort();return route.fulfill({contentType:mime[extname(file)],body:await readFile(file)});}
  catch{return route.abort();}
 });
 let descriptor=null;try{descriptor=JSON.parse(await readFile(resolve(root,'src/templates',id,'demo.json'),'utf8'));}catch{}
 assert.ok(descriptor||id==='vikram-kavya','only the known bespoke route lacks an ordinary descriptor');
 const dates=descriptor?.date?[descriptor.date]:descriptor?.events?.flatMap(e=>e.startsAt?[e.startsAt]:e.date?[e.date]:[])??[];
 const venues=[...new Set([descriptor?.venue,...(descriptor?.events??[]).map(e=>e.venue)].filter(Boolean))];
 if(descriptor){assert.ok(dates.length>0,'registered event dates supplied');assert.ok(venues.length>0,'registered event venues supplied');}
 const response=await page.goto(origin+'/invitations/'+id+'/');assert.equal(response.status(),200);
 const initialHeading=await page.locator('h1:visible').count();
 const actions=[];
 // Native details and fragment navigation are the intended no-script fallback.
 const summaries=page.locator('details:has(time[datetime]) > summary:visible');
 for(const summary of await summaries.all()){if(!(await summary.evaluate(e=>e.parentElement.open))){await summary.press('Enter');assert.equal(await summary.evaluate(e=>e.parentElement.open),true);actions.push('native date reveal');}}
 if(id==='midnight-groove'){const skip=page.locator('[data-cover-skip]:visible');await skip.press('Enter');assert.match(page.url(),/#details$/);actions.push('native skip fragment');}
 if(id==='vikram-kavya'){
  assert.ok(await page.getByText('21 March 2027 · 8:30 a.m. IST',{exact:true}).isVisible());
  assert.ok(await page.getByRole('heading',{name:'The venue',exact:true}).isVisible());
  assert.ok(await page.getByText('Karnataka, India',{exact:true}).first().isVisible());
  assert.ok(await page.getByText('Sample invitation. No real venue or booking is implied.',{exact:true}).isVisible());
  const calendar=page.getByRole('link',{name:'Save both demo events',exact:true});assert.ok(await calendar.isVisible());
  assert.equal(await calendar.getAttribute('href'),'/invitations/vikram-kavya.ics');
  actions.push('bespoke static date/venue disclosure and calendar link');
 }
 const observed=await page.evaluate(({dates,venues})=>{
  const visible=e=>Boolean(e.getClientRects().length&&e.checkVisibility({checkOpacity:true,checkVisibilityCSS:true})&&!e.closest('[data-public-invitation-sample]'));
  const text=e=>e.innerText?.replace(/\s+/g,' ').trim()||'';
  const times=[...document.querySelectorAll('time,[data-event-date]')].filter(visible).map(e=>({text:text(e),datetime:e.getAttribute('datetime')}));
  const exactDates=dates.map(expected=>({expected,matched:times.some(x=>x.datetime&&(x.datetime===expected||Number.isFinite(Date.parse(expected))&&Date.parse(x.datetime)===Date.parse(expected)))}));
  const venueMatches=venues.map(expected=>{
    const leaves=[...document.querySelectorAll('p,span,dd,address,h1,h2,h3,div')].filter(e=>visible(e)&&text(e).includes(expected)&&![...e.children].some(x=>visible(x)&&text(x).includes(expected)));
    return {expected,matched:leaves.length>0,examples:leaves.slice(0,3).map(e=>text(e).slice(0,160))};
  });
  const venueMarkers=[...document.querySelectorAll('[data-event-venue]')].filter(visible).map(text);
  const contacts=[...document.querySelectorAll('a[href]')].filter(e=>visible(e)&&(/^(mailto:|tel:)/i.test(e.getAttribute('href'))||/direction|map|contact/i.test(text(e)+' '+(e.getAttribute('aria-label')||'')))).map(e=>({label:text(e)||e.getAttribute('aria-label'),protocol:new URL(e.href).protocol,valid:/^(https?:|mailto:|tel:)/.test(e.href)}));
  return {h1:[...document.querySelectorAll('h1')].filter(visible).map(text),dates:exactDates,times:times.slice(0,10),venues:venueMatches,venueMarkers,contacts,overflow:document.documentElement.scrollWidth>innerWidth};
 },{dates,venues});
 t.diagnostic('DETAILS '+JSON.stringify({id,registered:Boolean(descriptor),initialHeading,actions,observed,outside,nonreads}));
 assert.ok(initialHeading>0);assert.ok(!observed.overflow);
 assert.ok(observed.dates.every(z=>z.matched),JSON.stringify(observed.dates));
 assert.ok(observed.venues.every(z=>z.matched),JSON.stringify(observed.venues));
 assert.ok(observed.contacts.every(z=>z.valid),JSON.stringify(observed.contacts));
 assert.deepEqual(outside,[]);assert.deepEqual(nonreads,[]);
});
