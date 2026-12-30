import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFile} from 'node:fs/promises';
import {resolve,sep,extname} from 'node:path';
import {createHash} from 'node:crypto';
import {chromium} from '@playwright/test';
// Read-only, exact local static artifact. No network, account, API, or writes.
assert.ok(process.env.CUSTOMER_PUBLIC_TRIAL_DIST);
const dist=resolve(process.env.CUSTOMER_PUBLIC_TRIAL_DIST), origin='https://catalogue.fixture.invalid';
const mime={'.html':'text/html; charset=utf-8','.js':'text/javascript','.css':'text/css','.woff':'font/woff','.woff2':'font/woff2','.svg':'image/svg+xml'};
const digest=b=>createHash('sha256').update(b).digest('hex');
const html=await readFile(resolve(dist,'index.html'));
const scripts=[...html.toString().matchAll(/<script\b[^>]*\bsrc="([^"\s]+)"[^>]*>/g)].map(m=>m[1]).filter(p=>/^\/_astro\/[A-Za-z0-9._-]+\.js$/.test(p));
const matches=[];
for(const p of scripts){const b=await readFile(resolve(dist,'.'+p));const s=b.toString();if(s.includes('[data-filter-result]')&&s.includes('.invite-grid article'))matches.push({p,sha256:digest(b)});}
assert.equal(matches.length,1,'Exactly one actual compiled reveal/filter module');
const target=matches[0], selector='.invite-grid article[data-category]';
const scenarios=[...[320,390,1280].flatMap(width=>[false,true].map(fault=>({width,fault}))),{width:390,fault:false,late:true},{width:390,fault:false,noIO:true},{width:390,fault:true,reduced:true}];
for(const {width,fault,late=false,noIO=false,reduced=false} of scenarios)test('home catalogue '+width+'px '+(fault?'missing reveal module':'control')+(late?' delayed':noIO?' no observer':reduced?' reduced motion':''),{timeout:120000},async t=>{
 const browser=await chromium.launch({headless:true,args:['--mute-audio','--blink-settings=defaultFontSize='+(width<500?32:16)]});
 let ctx; t.after(async()=>{try{if(ctx)await ctx.close();}finally{await browser.close();}});
 ctx=await browser.newContext({viewport:{width,height:844},serviceWorkers:'block',reducedMotion:reduced?'reduce':'no-preference'});
 if(noIO)await ctx.addInitScript(()=>{delete window.IntersectionObserver;});
 const page=await ctx.newPage(),outside=[],unknown=[],mutations=[],errors=[];let blocked=0,served=0;
 let releaseModule,markModule;const held=new Promise(resolve=>{releaseModule=resolve;});const requested=new Promise(resolve=>{markModule=resolve;});
 page.on('pageerror',e=>errors.push(e.message));
 await ctx.route('**/*',async route=>{const req=route.request(),u=new URL(req.url()),p=u.pathname;
  if(u.origin!==origin){outside.push(u.origin);return route.abort();}
  if(!['GET','HEAD'].includes(req.method())){mutations.push(req.method()+' '+p);return route.abort();}
  if(p===target.p){if(fault){blocked++;return route.abort();}served++;if(late){markModule();await held;}}
  if(['image','media'].includes(req.resourceType())||/^\/(?:art|brand|audio|music|media)\//.test(p))return route.abort();
  if(u.search||!(p==='/'||/^\/_astro\/[A-Za-z0-9._-]+\.(?:js|css|woff2?|svg)$/.test(p))){unknown.push(p);return route.abort();}
  const f=resolve(dist,p==='/'?'index.html':'.'+p);assert.ok(f.startsWith(dist+sep));
  try{return route.fulfill({body:await readFile(f),contentType:mime[extname(f)]});}catch{unknown.push(p);return route.abort();}
 });
 if(late){
  try{
   await page.goto(origin+'/',{waitUntil:'commit'});await requested;
   const first=page.locator(selector).first().locator('a.invite-link');
   await first.scrollIntoViewIfNeeded();await first.focus();
   assert.equal(await first.evaluate(e=>{const a=e.closest('article'),r=e.getBoundingClientRect();return !document.documentElement.classList.contains('js')&&Number(getComputedStyle(a).opacity)>=.99&&r.bottom>0&&r.top<innerHeight&&e===document.activeElement;}),true,'First card usable before delayed module');
  }finally{releaseModule();}
  await page.waitForLoadState('load');
  await page.waitForFunction(sel=>{const a=document.querySelector(sel);return document.documentElement.classList.contains('js')&&a.contains(document.activeElement)&&Number(getComputedStyle(a).opacity)>=.99;},selector,{timeout:8000});
 } else await page.goto(origin+'/',{waitUntil:'load'});
 await page.evaluate(()=>document.fonts.ready.then(()=>true));
 assert.equal(await page.evaluate(()=>document.documentElement.classList.contains('js')),!fault);
 if(noIO){assert.equal(await page.evaluate(()=>!('IntersectionObserver' in window)),true);assert.equal(await page.locator(selector+'.is-revealed').count(),29);}
 assert.equal(await page.evaluate(()=>parseFloat(getComputedStyle(document.documentElement).fontSize)),width<500?32:16);
 const cards=page.locator(selector);assert.equal(await cards.count(),29);
 const observations=[];
 for(let i=0;i<29;i++){
  const name=cards.nth(i).locator('h3');await name.scrollIntoViewIfNeeded();
  if(!fault)await page.waitForFunction(({sel,i})=>Number(getComputedStyle(document.querySelectorAll(sel)[i]).opacity)>=.99,{sel:selector,i},{timeout:8000});
  const m=await name.evaluate(e=>{const card=e.closest('article'),r=e.getBoundingClientRect(),s=getComputedStyle(card);
   let ancestorVisible=true;for(let a=e;a;a=a.parentElement){const st=getComputedStyle(a);if(st.visibility!=='visible'||st.display==='none'||Number(st.opacity)<.99)ancestorVisible=false;}
   return {name:e.textContent.trim(),href:e.closest('a')?.getAttribute('href'),opacity:Number(s.opacity),ancestorVisible,inViewport:r.width>0&&r.height>0&&r.right>0&&r.left<innerWidth&&r.bottom>0&&r.top<innerHeight,left:r.left,right:r.right};
  });observations.push(m);
 }
 const visible=observations.filter(m=>m.opacity>=.99&&m.ancestorVisible&&m.inViewport).length;
 const interactions={};
 if(!fault){
  const filters=page.locator('[data-filters-wrap]');
  const category=filters.locator('button[data-filter]:not([data-filter="all"])').first();
  const selected=await category.getAttribute('data-filter');assert.ok(selected);
  const selectedCount=await cards.evaluateAll((nodes,key)=>nodes.filter(n=>n.dataset.category===key).length,selected);assert.ok(selectedCount>0&&selectedCount<29);
  await category.click();
  assert.equal(await category.getAttribute('aria-pressed'),'true');
  assert.equal(await cards.evaluateAll(nodes=>nodes.filter(n=>!n.hidden).length),selectedCount);
  assert.ok(await cards.evaluateAll((nodes,key)=>nodes.every(n=>n.hidden===(n.dataset.category!==key)),selected));
  const all=filters.locator('button[data-filter="all"]');await all.click();
  assert.equal(await all.getAttribute('aria-pressed'),'true');
  assert.equal(await cards.evaluateAll(nodes=>nodes.filter(n=>!n.hidden).length),29);
  interactions.filter={selected,selectedCount,resetCount:29};
 }
 const faq=page.locator('.faq details').first(), summary=faq.locator('summary'), paragraph=faq.locator('.faq-panel-inner p');
 await summary.scrollIntoViewIfNeeded();await summary.focus();await summary.press('Enter');
 await page.waitForFunction(()=>{const d=document.querySelector('.faq details'),p=d.querySelector('.faq-panel-inner p'),r=p.getBoundingClientRect();return d.open&&r.width>0&&r.height>0&&p.parentElement.getBoundingClientRect().height>=r.height-1&&[p,p.closest('.faq')].every(e=>Number(getComputedStyle(e).opacity)>=.99);});
 assert.match(await paragraph.textContent(),/demos open in a browser/);
 assert.equal(await summary.evaluate(e=>e===document.activeElement),true);
 await summary.press('Enter');await page.waitForFunction(()=>!document.querySelector('.faq details').open);
 interactions.faq={opened:true,focused:true,closed:true};
 t.diagnostic(JSON.stringify({width,fault,late,noIO,reduced,interactions,htmlSha256:digest(html),target,blocked,served,visible,observations,outside,unknown,mutations,errors}));
 assert.equal(new Set(observations.map(m=>m.href)).size,29);assert.ok(observations.every(m=>m.name&&/^\/invitations\/[a-z0-9-]+\/$/.test(m.href)));
 assert.deepEqual(outside,[]);assert.deepEqual(unknown,[]);assert.deepEqual(mutations,[]);assert.deepEqual(errors,[]);
 assert.equal(blocked,fault?1:0);assert.equal(served,fault?0:1);
 assert.equal(visible,29,'All catalogue names should remain visible with or without reveal module');
});
