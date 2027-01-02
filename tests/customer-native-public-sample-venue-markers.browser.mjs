import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFile,stat} from 'node:fs/promises';
import {resolve,sep,extname} from 'node:path';
import {chromium} from 'playwright';

// Actual compiled public fictional samples; the two designs declare the
// same editable venue marker twice. Temple Doors also has existing direction
// link synchronization. No external navigation, real data, media or API.
const root=resolve('.'),dist=resolve(process.env.CUSTOMER_NATIVE_DIST||'dist'),origin='http://127.0.0.1:4322';
const mime={'.html':'text/html; charset=utf-8','.js':'text/javascript','.mjs':'text/javascript','.css':'text/css','.woff':'font/woff','.woff2':'font/woff2'};
const cases=[
 {id:'rajdwar',original:'The Rajwada Heritage Palace, Jaipur',directions:1,preview:0},
 {id:'temple-doors',original:'Ananda Kalyana Mantapa, Mysuru',directions:2,preview:1},
 {id:'naadu',original:'The Village Green, Vellavoor',directions:1,preview:1,markerCount:1}
];
for(const {id,original,directions,preview,markerCount=2} of cases)test(id+' public sample preserves coherent declared venue labels during temporary edit and Restore',{timeout:60000},async t=>{
 const sample='/invitations/'+id+'/',descriptor=JSON.parse(await readFile(resolve(root,'src/templates',id,'demo.json'),'utf8'));
 assert.equal(descriptor.venue,original);
 const edited='Fictional Reception Hall, Example City';
 assert.notEqual(edited,original);
 assert.ok(process.env.LOCAL_CHROMIUM||process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE,'designated local Chromium required');
 const browser=await chromium.launch({executablePath:process.env.LOCAL_CHROMIUM||process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE,args:['--no-sandbox','--disable-dev-shm-usage','--mute-audio']});
 t.after(()=>browser.close());
 const context=await browser.newContext({viewport:{width:390,height:844},locale:'en-US',timezoneId:'America/Los_Angeles',reducedMotion:'reduce',serviceWorkers:'block'});
 t.after(()=>context.close());
 const page=await context.newPage(),outside=[],nonreads=[],unexpected=[],errors=[],mediaBlocked=[],served=[];
 page.setDefaultTimeout(10000);
 page.on('pageerror',error=>errors.push(error.message));
 await context.route('**/*',async route=>{
  const req=route.request(),u=new URL(req.url()),p=u.pathname,m=req.method();
  if(u.origin!==origin){outside.push(m+' '+u.origin+p);return route.abort();}
  if(m!=='GET'&&m!=='HEAD'){nonreads.push(m+' '+p);return route.abort();}
  if(['image','media'].includes(req.resourceType())||/^\/(?:art|brand|audio|music|media|video)\//.test(p)||/\.(?:webp|png|jpe?g|gif|svg|avif|ico|wav|mp3|ogg|m4a|mp4|webm|vtt)$/i.test(p)){
   mediaBlocked.push(p);return route.abort();
  }
  if(u.search||!(p==='/'||p===sample||/^\/_astro\/[A-Za-z0-9._-]+\.(?:js|mjs|css|woff2?)$/.test(p)||/^\/fonts\/[A-Za-z0-9._-]+\.woff2?$/.test(p))){
   unexpected.push(m+' '+p);return route.abort();
  }
  const f=resolve(dist,'.'+(p.endsWith('/')?p+'index.html':p));
  if(!f.startsWith(dist+sep)||!mime[extname(f)]){unexpected.push('Invalid compiled path '+p);return route.abort();}
  try{
   assert.ok((await stat(f)).isFile());const bytes=await readFile(f);served.push({path:p,method:m,bytes:bytes.length});
   return route.fulfill({status:200,contentType:mime[extname(f)],headers:{'cache-control':'no-store'},body:m==='HEAD'?Buffer.alloc(0):bytes});
  }catch(e){unexpected.push('Missing compiled resource '+p+' '+e.name);return route.abort();}
 });
 const response=await page.goto(origin+'/',{waitUntil:'load'});assert.equal(response.status(),200);
 const card=page.locator('#collection .invite-link[href="'+sample+'"]');
 assert.equal(await card.count(),1);assert.equal(await card.isVisible(),true);assert.equal(await card.getAttribute('href'),sample);
 await Promise.all([page.waitForURL(origin+sample,{waitUntil:'load'}),card.press('Enter')]);
 assert.equal(page.url(),origin+sample);
 // Use the existing non-music opening skip, not a music or share gesture.
 const cover=page.locator('[data-cover-skip]');
 if(await cover.isVisible())await cover.press('Enter');
 const panel=page.locator('details[data-edit-panel]');
 await panel.waitFor({state:'visible'});
 const summary=panel.locator('summary');
 if(await panel.getAttribute('open')===null)await summary.press('Enter');
 const form=panel.locator('form[data-edit]'),title=form.locator('[name=title]'),venue=form.locator('[name=venue]');
 await venue.waitFor({state:'visible'});assert.equal(await venue.inputValue(),original);
 const originalTitle=await title.inputValue();assert.equal(originalTitle,descriptor.title);
 const marks=page.locator('[data-invitation] [data-event-venue]');
 assert.equal(await marks.count(),markerCount);assert.equal(await marks.nth(markerCount-1).isVisible(),true,'main declared venue is visible');
 const status=form.locator('[data-edit-status]');
 const snapshot=()=>page.evaluate(()=>{
  const q=document.querySelector('[data-invitation]');
  return {marks:Array.from(q.querySelectorAll('[data-event-venue]'),x=>x.textContent.trim()),
   previews:Array.from(q.querySelectorAll('[data-preview-venue]'),x=>x.textContent.trim()),
   directions:Array.from(q.querySelectorAll('[data-directions]'),a=>({href:a.getAttribute('href'),hidden:a.hidden})),
   status:q.querySelector('[data-edit-status]').textContent.trim()};
 });
 const matchesDirections=(s,value,hidden)=>s.directions.length===directions&&s.directions.every(a=>{
  if(a.hidden!==hidden||typeof a.href!=='string')return false;
  const u=new URL(a.href);
  return u.origin==='https://www.google.com'&&u.pathname==='/maps/search/'&&u.searchParams.get('api')==='1'&&u.searchParams.get('query')===value;
 });
 const waitNative=async(predicate,label)=>{
  const deadline=Date.now()+10000;let last;
  do{last=await snapshot();if(predicate(last))return last;await new Promise(r=>setTimeout(r,25));}while(Date.now()<deadline);
  assert.fail(label+': '+JSON.stringify(last));
 };
 const baseline=await snapshot();
 assert.deepEqual(baseline.marks,Array(markerCount).fill(original));assert.deepEqual(baseline.previews,Array(preview).fill(original));
 assert.ok(matchesDirections(baseline,original,false));assert.equal(baseline.status,'');
 // When another required field is genuinely invalid, the existing live
 // edit rejects the whole temporary update; no changed venue/directions.
 await title.fill('');await venue.fill(edited);
 assert.equal(await title.inputValue(),'');assert.equal(await venue.inputValue(),edited);
 const invalid=await snapshot();assert.deepEqual(invalid,baseline);
 // Restoring the valid title applies the current valid venue through the
 // actual existing live input handler. Explicit Update is also exercised.
 await title.fill(originalTitle);
 const live=await waitNative(s=>matchesDirections(s,edited,false)&&s.previews.every(x=>x===edited),'live native form update');
 assert.equal(live.marks[0],edited);assert.equal(live.previews.length,preview);assert.equal(live.status,'');
 await form.locator('button[type=submit]').press('Enter');
 const updated=await waitNative(s=>s.status==='Preview updated.'&&matchesDirections(s,edited,false),'explicit native Update');
 assert.equal(updated.marks[0],edited);assert.deepEqual(updated.previews,Array(preview).fill(edited));
 // Existing optional blank venue wording and hidden direction actions.
 await venue.fill('');
 const blank=await waitNative(s=>matchesDirections(s,'',true)&&s.previews.every(x=>x==='Venue to be announced'),'optional blank venue');
 assert.equal(blank.marks[0],'Venue to be announced');assert.equal(blank.previews.length,preview);
 assert.equal(blank.status,'');
 await form.locator('button[type=reset]').press('Enter');
 const restored=await waitNative(s=>s.status==='Demo values restored.'&&matchesDirections(s,original,false),'existing Restore');
 assert.deepEqual(restored.marks,Array(markerCount).fill(original));assert.deepEqual(restored.previews,Array(preview).fill(original));
 assert.equal(await venue.inputValue(),original);assert.equal(await title.inputValue(),originalTitle);
 assert.ok(page.url()===origin+sample||page.url()===origin+sample+'#details'||page.url()===origin+sample+'#details-title');
 assert.ok(served.some(x=>x.path==='/'&&x.method==='GET'));assert.ok(served.some(x=>x.path===sample&&x.method==='GET'));
 assert.ok(served.some(x=>/^\/_astro\/.*\.m?js$/.test(x.path)));
 assert.deepEqual(outside,[]);assert.deepEqual(nonreads,[]);assert.deepEqual(unexpected,[]);assert.deepEqual(errors,[]);
 t.diagnostic('PUBLIC_SAMPLE_DECLARED_VENUE '+JSON.stringify({id,baseline,invalid,live,updated,blank,restored,blockedMedia:mediaBlocked.length,external:outside.length,nonreads:nonreads.length,unexpected:unexpected.length}));
 // Last causal oracle: all declared labels must agree with the genuine
 // currently applied input and existing direction action, not just the first.
 assert.deepEqual({live:live.marks,updated:updated.marks,blank:blank.marks},
  {live:Array(markerCount).fill(edited),updated:Array(markerCount).fill(edited),blank:Array(markerCount).fill('Venue to be announced')});
});