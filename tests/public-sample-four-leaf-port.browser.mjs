import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFile} from 'node:fs/promises';
import {resolve,sep,extname} from 'node:path';
import {chromium,expect} from '@playwright/test';

// Actual compiled public sample routes, isolated Chromium, no external network
// or account/API/storage/payment/publication operations.
assert.ok(process.env.CUSTOMER_PUBLIC_TRIAL_DIST,'Provide compiled static dist');
const dist=resolve(process.env.CUSTOMER_PUBLIC_TRIAL_DIST),origin='https://public-sample.fixture.invalid';
const mime={'.html':'text/html; charset=utf-8','.js':'text/javascript','.css':'text/css','.woff':'font/woff','.woff2':'font/woff2','.svg':'image/svg+xml'};
const leaves=[
 {id:'deepa-muhurtham',name:'Nandini & Aditya',date:'2027-03-14T07:45',venue:'Mysuru, Karnataka',heading:'#aa-title',skip:'[data-aa-skip]',wish:'[data-aa-wish]'},
 {id:'kankotri',name:'Parth Trivedi & Hetvi Shah',date:'2027-02-21T09:00',venue:'The Heritage Pol Courtyard, Ahmedabad',heading:'#kan-title',skip:'[data-kan-skip]',wish:'form[data-wish-form]'},
 {id:'bengaluru-in-bloom',name:'Ira & Karthik',date:'2027-02-21T09:15',venue:'The Copper Fern, Bengaluru',heading:'#bloom-names',skip:'[data-bloom-skip]',wish:'form[data-wish-form]'},
 {id:'thiruvathira',name:'Vivek Chandran & Anjali Kurup',date:'2027-01-17T10:30',venue:'The Kasavu Courtyard, Thrissur',heading:'#thv-title',skip:'[data-thv-skip]',wish:'[data-thv-wish]'},
];
const absent=process.env.PUBLIC_SAMPLE_PORT_BASELINE==='1';
const viewports=absent?[{width:390,javascript:false}]:[{width:390,javascript:true},{width:1280,javascript:true},{width:390,javascript:false}];
for(const leaf of leaves)for(const {width,javascript} of viewports)test(leaf.id+' '+width+'px '+(javascript?'scripted':'scriptless')+(absent?' baseline':''),{timeout:60000},async t=>{
 const browser=await chromium.launch({headless:true,args:['--mute-audio']});
 let ctx;t.after(async()=>{try{if(ctx)await ctx.close();}finally{await browser.close();}});
 ctx=await browser.newContext({viewport:{width,height:844},javaScriptEnabled:javascript,serviceWorkers:'block',reducedMotion:'reduce'});
 const page=await ctx.newPage(),outside=[],unexpected=[],mutations=[],errors=[];
 page.on('pageerror',error=>errors.push(error.message));
 const publicPath='/invitations/'+leaf.id+'/';
 await ctx.route('**/*',async route=>{
  const req=route.request(),u=new URL(req.url()),p=u.pathname;
  if(u.origin!==origin){outside.push(req.method()+' '+u.origin);return route.abort();}
  if(!['GET','HEAD'].includes(req.method())){mutations.push(req.method()+' '+p);return route.abort();}
  if(['image','media'].includes(req.resourceType())||/^\/(?:art|brand|audio|music|media)\//.test(p)||/\.(?:mp3|wav|ogg|m4a)$/i.test(p))return route.abort();
  const localDeepaFont=leaf.id==='deepa-muhurtham'&&['/fonts/deepa/marcellus.woff2','/fonts/deepa/jost.woff2'].includes(p);
  if(u.search||!(p===publicPath||localDeepaFont||/^\/_astro\/[A-Za-z0-9._-]+\.(?:js|css|woff2?|svg)$/.test(p))){unexpected.push(p);return route.abort();}
  const f=resolve(dist,p===publicPath?'.'+p+'index.html':'.'+p);assert.ok(f.startsWith(dist+sep));
  try{return route.fulfill({body:await readFile(f),contentType:mime[extname(f)]});}catch{unexpected.push(p);return route.abort();}
 });
 assert.equal((await page.goto(origin+publicPath,{waitUntil:'load'})).status(),200);
 const original=()=>page.evaluate(({heading,wish})=>{
  const title=document.querySelector(heading);
  const wishForm=document.querySelector(wish);
  const calendar=[...document.querySelectorAll('a[href*=".ics"]')].map(a=>a.getAttribute('href'));
  const originalLinks=[...document.querySelectorAll('a[href]')].filter(a=>!a.closest('[data-public-invitation-sample]')).map(a=>a.getAttribute('href'));
  return {title:title?.textContent.trim(),calendar,originalLinks,wishText:wishForm?.textContent.trim(),wishFields:wishForm?[...wishForm.querySelectorAll('input,textarea,button')].map(x=>[x.tagName,x.getAttribute('name'),x.getAttribute('type')]):[]};
 },leaf);
 const initialOriginal=await original();
 assert.ok(initialOriginal.title,'original heading exists');
 assert.ok(initialOriginal.calendar.length>0,'original calendar links exist');
 assert.ok(initialOriginal.wishFields.length>0,'original wish form controls exist');
 const root=page.locator('[data-public-invitation-sample]');
 if(absent){assert.equal(await root.count(),0,'current baseline has no sample card on this leaf');}
 else {
  assert.equal(await root.count(),1,'one isolated sample card only');
  if(!javascript){assert.equal(await root.getAttribute('hidden'),'');await expect(root).toBeHidden();}
  else{
   const skip=page.locator(leaf.skip);
   if(await skip.isVisible())await skip.click();
   await expect(root).toBeVisible({timeout:12000});
   const title=root.locator('[data-pis-input="title"]'),date=root.locator('[data-pis-input="date"]'),venue=root.locator('[data-pis-input="venue"]');
   const previewTitle=root.locator('[data-pis-preview-title]'),previewDate=root.locator('[data-pis-preview-date]'),previewVenue=root.locator('[data-pis-preview-venue]');
   await expect(title).toHaveValue(leaf.name);await expect(date).toHaveValue(leaf.date);await expect(venue).toHaveValue(leaf.venue);
   await expect(previewTitle).toHaveText(leaf.name);await expect(previewDate).toHaveAttribute('datetime',leaf.date+':00+05:30');await expect(previewVenue).toHaveText(leaf.venue);
   const before=await original(),beforeUrl=page.url(),storage=()=>page.evaluate(()=>({local:Object.entries(localStorage).sort(),session:Object.entries(sessionStorage).sort()}));
   const beforeStorage=await storage();
   const submit=root.getByRole('button',{name:'Update preview',exact:true});
   await title.fill('Fictional sample & guest');await date.fill('2028-02-29T06:35');await venue.fill('Fictional sample hall');await submit.click();
   await expect(previewTitle).toHaveText('Fictional sample & guest');
   await expect(previewDate).toHaveAttribute('datetime','2028-02-29T06:35:00+05:30');
   await expect(previewVenue).toHaveText('Fictional sample hall');
   await title.fill(' ');await venue.fill('Not applied invalid venue');await submit.click();
   await expect(title).toBeFocused();await expect(title).toHaveAttribute('aria-invalid','true');
   await expect(previewTitle).toHaveText('Fictional sample & guest');
   await expect(previewDate).toHaveAttribute('datetime','2028-02-29T06:35:00+05:30');
   await expect(previewVenue).toHaveText('Fictional sample hall');
   await root.getByRole('button',{name:'Restore original sample',exact:true}).click();
   await expect(title).toHaveValue(leaf.name);await expect(date).toHaveValue(leaf.date);await expect(venue).toHaveValue(leaf.venue);
   await expect(previewTitle).toHaveText(leaf.name);await expect(previewDate).toHaveAttribute('datetime',leaf.date+':00+05:30');await expect(previewVenue).toHaveText(leaf.venue);
   assert.equal(await title.getAttribute('aria-invalid'),null);
   assert.deepEqual(await original(),before,'original heading/calendar/wish/links remain byte-identical through sample interactions');
   assert.equal(page.url(),beforeUrl);assert.deepEqual(await storage(),beforeStorage);
   const within=await root.evaluate(e=>{const b=e.getBoundingClientRect();return b.width>0&&b.left>=-1&&b.right<=innerWidth+1&&e.scrollWidth<=e.clientWidth+1;});
   assert.equal(within,true,'sample card fits viewport');
  }
 }
 assert.deepEqual(outside,[]);assert.deepEqual(unexpected,[]);assert.deepEqual(mutations,[]);assert.deepEqual(errors,[]);
 t.diagnostic(JSON.stringify({leaf:leaf.id,width,javascript,baseline:absent,originalTitle:initialOriginal.title,calendar:initialOriginal.calendar.length,wishFields:initialOriginal.wishFields.length,previewCount:await root.count(),outside,unexpected,mutations,errors}));
});
