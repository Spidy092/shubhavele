import test from 'node:test';
import assert from 'node:assert/strict';
import {renderNativeAdminDashboard} from '../workers/application/admin-dashboard.mjs';

const summary={customers:0,verifiedCustomers:0,invitations:0,privateMediaBytes:0,liveHostedSites:0,publicationRetries:0,paidOrders:0,commerceEvents:0};
const customer={href:'/admin/customer-settings/'}, pricing={href:'/admin/pricing/'};
const render=tools=>renderNativeAdminDashboard(summary,{scopedTools:tools});
const nav=html=>html.match(/<nav class="nav"[^>]*>.*?<\/nav>/s)?.[0]??'';
test('settings-only dashboard leads to existing local labelled operator tools, not unavailable hub',async()=>{
 const response=render([customer]);assert.equal(response.status,200);const html=await response.text();
 assert.match(nav(html),/<a href="#tools-title">Operator tools<\/a>/);
 assert.doesNotMatch(nav(html),/href="\/admin\/tools\//);
 assert.match(html,/<h2 id="tools-title" tabindex="-1">Scoped operator tools<\/h2>/);
 assert.match(html,/#tools-title:focus-visible\{outline:3px solid/);
 assert.match(html,/<a class="tool-link" href="\/admin\/customer-settings\/">Open customer settings →<\/a>/);
 assert.match(html,/Separate permissions required/);
 assert.match(response.headers.get('cache-control'),/no-store/);
});
test('actual workbench tools keep the original hub link; neither an empty nor unknown tool list gains navigation',async()=>{
 for(const list of [[pricing],[customer,pricing]]){
  const html=await render(list).text();
  assert.match(nav(html),/<a href="\/admin\/tools\/">Operator tools<\/a>/);
  assert.doesNotMatch(nav(html),/href="#tools-title"/);
  assert.match(html,/<h2 id="tools-title">Scoped operator tools<\/h2>/);
 }
 for(const list of [[],[{href:'/unexpected/'}]]){
  const html=await render(list).text();
  assert.doesNotMatch(nav(html),/>Operator tools</);
  assert.match(html,/No additional operator tool is available/);
 }
});
const executable=process.env.SHUBHAVELE_TEST_CHROMIUM||process.env.LOCAL_CHROMIUM;
test('actual dashboard HTML keyboard link focuses existing settings-only section without a remote navigation',{skip:!executable},async t=>{
 const {chromium}=await import('playwright');
 const browser=await chromium.launch({executablePath:executable,headless:true,args:['--no-sandbox']});t.after(()=>browser.close());
 const context=await browser.newContext({viewport:{width:390,height:844},serviceWorkers:'block'});t.after(()=>context.close());
 const origin='https://fiction.invalid',url=origin+'/admin/',requests=[],outside=[],errors=[];
 await context.route('**/*',async route=>{
  const u=new URL(route.request().url());
  if(u.origin!==origin){outside.push(u.href);return route.abort();}
  if(u.pathname==='/brand/brand-symbol.webp')return route.abort();
  requests.push(u.pathname);
  if(u.pathname!=='/admin/')return route.fulfill({status:404,body:'Not found in fictional fixture'});
  const response=render([customer]);return route.fulfill({status:response.status,headers:Object.fromEntries(response.headers),body:await response.text()});
 });
 const page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));
 for(const width of [320,390]){
  await page.setViewportSize({width,height:844});
  await page.goto(url);await page.getByRole('link',{name:'Operator tools',exact:true}).focus();
  const before=requests.length;await page.keyboard.press('Enter');
  await page.waitForFunction(()=>location.hash==='#tools-title'&&document.activeElement?.id==='tools-title');
  assert.equal(requests.length,before);assert.equal(new URL(page.url()).pathname,'/admin/');
  const focus=await page.locator('#tools-title').evaluate(el=>({width:getComputedStyle(el).outlineWidth,style:getComputedStyle(el).outlineStyle}));
  assert.equal(focus.width,'3px');assert.equal(focus.style,'solid');
  assert.equal(await page.locator('a.tool-link[href="/admin/customer-settings/"]').count(),1);
 }
 assert.deepEqual(outside,[]);assert.deepEqual(errors,[]);
});
