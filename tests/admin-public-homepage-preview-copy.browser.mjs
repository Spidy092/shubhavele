import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFile} from 'node:fs/promises';
import {resolve,sep,extname} from 'node:path';
import {createHash} from 'node:crypto';
import {chromium} from '@playwright/test';

// Read-only public homepage fixture. Serve a compiled static artifact from disk;
// abort everything else. No account, API, real network, or writes.
assert.ok(process.env.CUSTOMER_PUBLIC_TRIAL_DIST,'Provide the compiled static dist directory');
const dist=resolve(process.env.CUSTOMER_PUBLIC_TRIAL_DIST), origin='https://catalogue.fixture.invalid';
const mime={'.html':'text/html; charset=utf-8','.js':'text/javascript','.css':'text/css','.woff':'font/woff','.woff2':'font/woff2','.svg':'image/svg+xml'};
const html=await readFile(resolve(dist,'index.html'));
const digest=createHash('sha256').update(html).digest('hex');
const heading='Preview your wording.';
const copy='Select Preview invitation to check your sample wording on this device. Nothing is shared or published.';

for(const {width,javascript} of [{width:390,javascript:true},{width:1280,javascript:true},{width:390,javascript:false}])test('public How it works: private wording preview '+width+'px '+(javascript?'scripted':'scriptless'),{timeout:60000},async t=>{
 const browser=await chromium.launch({headless:true,args:['--mute-audio','--blink-settings=defaultFontSize='+(width<500?32:16)]});
 let ctx;t.after(async()=>{try{if(ctx)await ctx.close();}finally{await browser.close();}});
 ctx=await browser.newContext({viewport:{width,height:844},javaScriptEnabled:javascript,serviceWorkers:'block',reducedMotion:'reduce'});
 const page=await ctx.newPage(),outside=[],unknown=[],mutations=[],errors=[];
 page.on('pageerror',e=>errors.push(e.message));
 await ctx.route('**/*',async route=>{
  const req=route.request(),u=new URL(req.url()),p=u.pathname;
  if(u.origin!==origin){outside.push(u.origin);return route.abort();}
  if(!['GET','HEAD'].includes(req.method())){mutations.push(req.method()+' '+p);return route.abort();}
  if(['image','media'].includes(req.resourceType())||/^\/(?:art|brand|audio|music|media)\//.test(p))return route.abort();
  if(u.search||!(p==='/'||/^\/_astro\/[A-Za-z0-9._-]+\.(?:js|css|woff2?|svg)$/.test(p))){unknown.push(p);return route.abort();}
  const f=resolve(dist,p==='/'?'index.html':'.'+p);assert.ok(f.startsWith(dist+sep));
  try{return route.fulfill({body:await readFile(f),contentType:mime[extname(f)]});}catch{unknown.push(p);return route.abort();}
 });
 await page.goto(origin+'/',{waitUntil:'load'});
 await page.evaluate(()=>document.fonts.ready.then(()=>true));
 const how=page.locator('#how'),steps=how.locator('ol > li'),last=steps.nth(2);
 assert.equal(await how.count(),1);assert.equal(await steps.count(),3);
 assert.equal(await steps.nth(0).locator('strong').textContent(),'Find your invitation.');
 assert.equal(await steps.nth(1).locator('strong').textContent(),'Make it yours.');
 assert.equal(await last.locator('strong').textContent(),heading);
 assert.equal(await last.locator('p').textContent(),copy);
 assert.doesNotMatch(await how.textContent(),/See what guests see|try the sharing controls/i);
 await last.scrollIntoViewIfNeeded();
 await page.waitForFunction(()=>{const li=document.querySelector('#how ol > li:nth-child(3)');if(!li)return false;for(let a=li;a;a=a.parentElement){const s=getComputedStyle(a);if(s.visibility!=='visible'||s.display==='none'||Number(s.opacity)<.99)return false;}return true;},{},{timeout:8000});
 const visible=await last.evaluate(e=>{const r=e.getBoundingClientRect();return r.width>0&&r.height>0&&r.right>0&&r.left<innerWidth&&r.bottom>0&&r.top<innerHeight;});
 assert.equal(visible,true);
 const cards=page.locator('.invite-grid article[data-category]');assert.equal(await cards.count(),29);
 assert.deepEqual(outside,[]);assert.deepEqual(unknown,[]);assert.deepEqual(mutations,[]);assert.deepEqual(errors,[]);
 t.diagnostic(JSON.stringify({width,javascript,htmlSha256:digest,heading,copy,visible,cards:29,outside,unknown,mutations,errors}));
});
