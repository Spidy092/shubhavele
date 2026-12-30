import test from 'node:test';
import assert from 'node:assert/strict';
import {fileURLToPath} from 'node:url';
import {readFile} from 'node:fs/promises';
import {chromium} from 'playwright';
import {eventOwnerPage} from '../event-owner-page.mjs';
import {deskPage} from '../desk.mjs';

// Actual serialized current owner page and CSS, real Chromium reflow and invalid input.
// Every HTTP response is isolated fictional GET-only data; no actual account,
// booking, proof, permission, provider, event mutation or outside network.
const origin='https://event-reflow.fixture.invalid',pagePath='/desk/events/';
const id=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
const now=Math.floor(Date.now()/1000),row=n=>({code:id(n),state:'open',until:now+3600+n,createdAt:now-100,closedAt:null,
 gallery:'Fictional earlier record '+n,studio:'Fictional Studio',project:'Fictional Project',studioId:'fixture-studio',projectId:'fixture-project',gallery_id:'fixture-gallery',
 version:1,revisionItems:0,proofRecords:0,activeRequests:0,visibleGrants:0,downloadGrants:0});
const dto=(history,next,internal)=>({ownedStudioCount:1,galleries:[{id:"fixture-gallery",name:"Fictional saved gallery",studio:"Fictional Studio",studioId:"fixture-studio",projectId:"fixture-project",version:1,revisionItems:1,proofRecords:1}],history,historyNext:next===null?null:{code:id(next),until:now+3600+next},
 serverNow:now,...(internal?{internalOnly:true,maxMinutes:120}:{})});

const asset=await readFile(fileURLToPath(new URL('../../../public/brand/brand-symbol.webp',import.meta.url)));
async function fixture(browser,width,internal){
 const context=await browser.newContext({viewport:{width,height:850},reducedMotion:'reduce'});
 const errors=[],unexpected=[];
 const serve=async(route,response)=>route.fulfill({status:response.status,headers:Object.fromEntries(response.headers),body:await response.text()});
 await context.route('**/*',async route=>{
  const request=route.request(),url=new URL(request.url());
  if(url.origin!==origin||request.method()!=='GET'){unexpected.push([request.method(),url.origin,url.pathname]);return route.abort()}
  if([pagePath,'/desk/events/app.js','/desk/events/style.css'].includes(url.pathname))return serve(route,eventOwnerPage(url.pathname,internal));
  if(url.pathname==='/desk/style.css')return serve(route,deskPage(new Request(origin+url.pathname),url.pathname,true));
  if(url.pathname==='/brand/brand-symbol.webp')return route.fulfill({contentType:'image/webp',body:asset});
  if(url.pathname==='/favicon.ico')return route.fulfill({status:204,body:''});
  if(url.pathname==='/api/session')return route.fulfill({json:{subject:'fictional-owner',studios:[{}],...(internal?{evaluation:{eventRecords:true,publicEvents:false},teamAdmin:false}:{})}});
  if(url.pathname==='/api/events'||url.pathname==='/api/events/')return route.fulfill({json:dto([row(1)],null,internal)});
  unexpected.push(['unexpected',url.pathname]);return route.abort();
 });
 const page=await context.newPage();page.setDefaultTimeout(5000);page.on('pageerror',e=>errors.push(e.message));
 await page.goto(origin+pagePath);
 await page.locator('#event-content:not([inert])').waitFor({state:'visible'});
 await page.getByText(internal?'Owner evaluation verified.':'Owner workspace verified.',{exact:false}).waitFor();
 return {context,page,errors,unexpected};
}
test('actual event owner page normal and evaluation reflow, visible labels and computed controls',{timeout:120000},async t=>{
 const browser=await chromium.launch({executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE||undefined,args:['--no-sandbox']});t.after(()=>browser.close());
 for(const internal of [false,true])for(const width of [320,360,390,768,1440]){
  const x=await fixture(browser,width,internal);
  try{
   const {page}=x;
   assert.equal(await page.locator('main#studio-main').count(),1);
   await page.keyboard.press('Tab');assert.equal(await page.locator('.studio-skip').evaluate(e=>document.activeElement===e),true);
   const metrics=await page.evaluate(()=>{
    const css=e=>getComputedStyle(e),button=document.querySelector('#event-create-button'),outline=css(document.querySelector('.studio-skip'));
    const contrast=(a,b)=>{const lum=c=>{const v=c.match(/[\d.]+/g).slice(0,3).map(n=>Number(n)/255).map(x=>x<=.04045?x/12.92:((x+.055)/1.055)**2.4);return .2126*v[0]+.7152*v[1]+.0722*v[2]};const [hi,lo]=[lum(a),lum(b)].sort((a,b)=>b-a);return (hi+.05)/(lo+.05)};
    const pairs=['.event-state','.event-warning','.event-metrics dt'].map(selector=>{const e=document.querySelector(selector),bg=selector.endsWith('dt')?e.parentElement:e;return [selector,contrast(css(e).color,css(bg).backgroundColor)]});
    return {overflow:document.documentElement.scrollWidth-innerWidth,minHeight:button.getBoundingClientRect().height,pairs,focus:outline.outlineStyle,focusWidth:parseFloat(outline.outlineWidth),reduced:matchMedia('(prefers-reduced-motion: reduce)').matches};
   });
   assert.ok(metrics.overflow<=0,JSON.stringify({width,internal,...metrics}));assert.ok(metrics.minHeight>=44);assert.ok(metrics.pairs.every(([,n])=>n>=4.5),JSON.stringify(metrics));
   assert.notEqual(metrics.focus,'none');assert.ok(metrics.focusWidth>=2);assert.equal(metrics.reduced,true);
   assert.equal(await page.getByLabel('Gallery revision').count(),1);
   assert.equal(await page.locator('#event-minutes').evaluate(e=>e.labels.length),1);
   assert.deepEqual(x.errors,[]);assert.deepEqual(x.unexpected,[]);
  }finally{await x.context.close()}
 }
});
test('actual event owner invalid duration is focused, persistent and associated, corrected input clears without POST',{timeout:120000},async t=>{
 const browser=await chromium.launch({executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE||undefined,args:['--no-sandbox']});t.after(()=>browser.close());
 for(const internal of [false,true])for(const width of [320,1440]){
  const x=await fixture(browser,width,internal);try{
   const {page}=x,minutes=page.locator('#event-minutes'),create=page.locator('#event-create-button'),error=page.locator('#event-minutes-error');
   for(const invalid of ['','0','1.5',internal?'121':'1441']){
    await minutes.fill(invalid);await create.focus();await page.keyboard.press('Enter');
    assert.equal(await minutes.evaluate(e=>document.activeElement===e),true,'native invalid input focus');
    assert.equal(await minutes.getAttribute('aria-invalid'),'true','persistent programmatic invalid state');
    assert.equal(await error.isVisible(),true,'persistent visible validation message');
    assert.equal(await error.getAttribute('role'),'alert');assert.match(await minutes.getAttribute('aria-describedby'),/event-minutes-error/);
    assert.match(await error.innerText(),new RegExp(internal?'120':'1440'));
    await minutes.fill('35');assert.equal(await error.isVisible(),false);assert.equal(await minutes.getAttribute('aria-invalid'),null);
   }
   assert.equal(await minutes.inputValue(),'35');assert.deepEqual(x.errors,[]);assert.deepEqual(x.unexpected,[]);
  }finally{await x.context.close()}
 }
});
