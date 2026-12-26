import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile,mkdir} from 'node:fs/promises';
import {resolve} from 'node:path';
import {chromium} from '@playwright/test';
import {renderNativeAdminDashboard} from '../workers/application/admin-dashboard.mjs';

// Inert existing presentation renderer only: no actual session, dashboard
// route, operator tool, scope, account, private data or action is exercised.
const origin='http://127.0.0.1:48915',path='/fixture';
const logo=await readFile(new URL('../public/brand/brand-symbol.webp',import.meta.url));
const summary={invitations:0,liveHostedSites:0,customers:1,privateMediaBytes:0}; // fictional fixture, not live counts
const values=[['invitations','0'],['liveHostedSites','0'],['customers','1'],['verifiedCustomers','Unavailable'],['publicationRetries','Unavailable'],['privateMediaBytes','0 B'],['paidOrders','Unavailable'],['commerceEvents','Unavailable']];
const support=[{href:'/admin/support/'}];
const all=[{href:'/admin/template-reviews/'},{href:'/admin/pricing/'},{href:'/admin/support/'},{href:'/admin/support/'},{href:'/not-a-tool/'}];
const links=['/admin/pricing/','/admin/support/','/admin/template-reviews/'];
const headers={
 'cache-control':'private, no-store, max-age=0','content-security-policy':"default-src 'none'; style-src 'unsafe-inline'; img-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",'content-type':'text/html; charset=utf-8','referrer-policy':'no-referrer','vary':'Accept','x-content-type-options':'nosniff','x-robots-tag':'noindex, nofollow, noarchive',
};

test('existing scoped dashboard tools precede aggregate metrics without modifying their data or exposing additional routes',{timeout:120000},async t=>{
 assert.ok(process.env.LOCAL_CHROMIUM);
 const browser=await chromium.launch({executablePath:process.env.LOCAL_CHROMIUM,headless:true,args:['--no-sandbox','--disable-dev-shm-usage','--mute-audio']});t.after(()=>browser.close());
 const context=await browser.newContext({reducedMotion:'reduce'});t.after(()=>context.close());
 let response,html;const outside=[];
 await context.route('**/*',async route=>{
  const url=route.request().url();
  if(url===origin+path)return route.fulfill({status:200,headers:Object.fromEntries(response.headers),body:html});
  if(url===origin+'/brand/brand-symbol.webp')return route.fulfill({status:200,contentType:'image/webp',body:logo});
  outside.push(url);return route.abort();
 });
 const page=await context.newPage();const capture=process.env.ADMIN_TOOLS_CAPTURE_DIR;if(capture)await mkdir(capture,{recursive:true});const measured=[];
 async function render(scopedTools){
  response=renderNativeAdminDashboard(summary,{scopedTools});assert.equal(response.status,200);assert.deepEqual(Object.fromEntries(response.headers),headers);
  const head=renderNativeAdminDashboard(summary,{scopedTools,head:true});assert.equal(head.status,200);assert.deepEqual(Object.fromEntries(head.headers),headers);assert.equal(await head.text(),'');
  html=await response.text();assert.doesNotMatch(html,/<(?:script|form)\b/i);
 }
 async function inspect(name,scope,width,scale){
  await render(scope);const height=width>=768?900:844;await page.setViewportSize({width,height});
  const res=await page.goto(origin+path,{waitUntil:'load'});assert.equal(res.status(),200);
  if(scale===200)await page.addStyleTag({content:'html{font-size:200% !important}'});
  await page.getByRole('heading',{name:'Super Admin',exact:true}).waitFor();
  assert.deepEqual(await page.locator('[data-metric]').evaluateAll(nodes=>nodes.map(e=>[e.dataset.metric,e.textContent])),values);
  assert.equal(await page.locator('.metric .unavailable').count(),4);
  assert.ok(await page.locator('.brand img').evaluate(e=>e.complete&&e.naturalWidth>0));
  const existing=scope===support?['/admin/support/']:scope===all?links:[];
  assert.deepEqual(await page.locator('.tool-link').evaluateAll(nodes=>nodes.map(e=>e.getAttribute('href'))),existing);
  assert.equal(await page.getByRole('navigation',{name:'Administration navigation'}).getByRole('link',{name:'Operator tools',exact:true}).count(),existing.length?1:0);
  assert.equal(await page.locator('.empty').count(),existing.length?0:1);
  if(!existing.length)assert.match(await page.locator('.empty').textContent(),/dashboard access does not grant other actions/);
  const geometry=await page.evaluate(()=>{const bounds=e=>{const r=e.getBoundingClientRect();return {left:r.left,right:r.right,top:r.top,bottom:r.bottom,width:r.width,height:r.height};};const tools=document.querySelector('[aria-labelledby="tools-title"]'),hero=document.querySelector('.hero'),intro=document.querySelector('.intro'),ops=document.querySelector('[aria-labelledby="operations-title"]');return {tool:bounds(tools),hero:bounds(hero),intro:bounds(intro),ops:bounds(ops),direct:[...tools.querySelectorAll('.tool-link')].map(bounds),afterIntro:intro.nextElementSibling===tools,afterOps:ops.nextElementSibling===tools,oneSection:document.querySelectorAll('[aria-labelledby="tools-title"]').length,scroll:document.documentElement.scrollWidth,viewport:innerWidth};});
  measured.push({name,viewportWidth:width,scale,viewportHeight:height,...geometry});
  if(capture)await page.screenshot({path:resolve(capture,`${name}-${width}-${scale}.png`),fullPage:true});
 }
 for(const width of [320,360,390,768,1440])for(const scale of [100,200])await inspect('support-only',support,width,scale);
 for(const [width,scale] of [[320,200],[1440,100]])await inspect('all-three',all,width,scale);
 await inspect('none',[],320,200);await inspect('none',[],1440,100);
 // Native sequential keyboard navigation only; never activate a tool route.
 await render(support);await page.setViewportSize({width:320,height:844});await page.goto(origin+path);
 const focus=[];for(let i=0;i<8;i++){await page.keyboard.press('Tab');focus.push(await page.evaluate(()=>({href:document.activeElement?.getAttribute('href'),outline:getComputedStyle(document.activeElement).outlineStyle})));}
 assert.deepEqual(focus.map(x=>x.href),['#dashboard-main','/','/admin/','/admin/tools/','/app/operator-mfa/','/app/','/admin/','/admin/support/']);assert.ok(focus.every(x=>x.outline!=='none'));
 assert.deepEqual(outside,[]);
 // Baseline captures and complete content/keyboard checks precede the
 // distinguishing ordering/geometry assertions, rather than faking a red.
 for(const m of measured){const label=`${m.name} ${m.viewportWidth}px ${m.scale}% text`;assert.ok(m.scroll<=m.viewport+1,`no page overflow ${label}`);assert.equal(m.oneSection,1,`one tools section ${label}`);
  if(m.name==='none'){assert.equal(m.afterOps,true,`empty-tools layout retained ${label}`);continue;}
  assert.equal(m.afterIntro,true,`scoped tool section directly follows intro ${label}`);assert.ok(m.tool.bottom<=m.hero.top+1&&m.hero.bottom<=m.ops.top+1,`tools precede both metric sections ${label}`);
  for(const a of m.direct){assert.ok(a.width>=44&&a.height>=44&&a.left>=0&&a.right<=m.viewport+1,`visible scoped target ${label}`);assert.ok(a.bottom<=m.hero.top+1,`direct action before metrics ${label}`);}
  if(m.scale===100&&(m.name==='support-only'||m.viewportWidth===1440))assert.ok(m.direct[0].bottom<=m.viewportHeight,`first direct tool in first regular-text viewport ${label}`);
 }
});
