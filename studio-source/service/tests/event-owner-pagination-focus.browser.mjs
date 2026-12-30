import test from 'node:test';
import assert from 'node:assert/strict';
import {fileURLToPath} from 'node:url';
import {readFile} from 'node:fs/promises';
import {chromium} from 'playwright';
import {eventOwnerPage} from '../event-owner-page.mjs';
import {deskPage} from '../desk.mjs';

// Actual serialized current owner page and CSS, real Chromium keyboard/focus.
// Every HTTP response is isolated fictional GET-only data; no actual account,
// booking, proof, permission, provider, event mutation or outside network.
const origin='https://event-focus.fixture.invalid',pagePath='/desk/events/';
const id=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
const now=Math.floor(Date.now()/1000),row=n=>({code:id(n),state:'open',until:now+3600+n,createdAt:now-100,closedAt:null,
 gallery:'Fictional earlier record '+n,studio:'Fictional Studio',project:'Fictional Project',studioId:'fixture-studio',projectId:'fixture-project',gallery_id:'fixture-gallery',
 version:1,revisionItems:0,proofRecords:0,activeRequests:0,visibleGrants:0,downloadGrants:0});
const dto=(history,next,internal)=>({ownedStudioCount:1,galleries:[],history,historyNext:next===null?null:{code:id(next),until:now+3600+next},
 serverNow:now,...(internal?{internalOnly:true,maxMinutes:120}:{})});
const deferred=()=>{let resolve;const promise=new Promise(r=>resolve=r);return {promise,resolve}};
const asset=await readFile(fileURLToPath(new URL('../../../public/brand/brand-symbol.webp',import.meta.url)));
async function fixture(browser,width,internal,emptyFinal=false){
 const context=await browser.newContext({viewport:{width,height:850},reducedMotion:'reduce'});
 const errors=[],unexpected=[],requests=[],held=deferred(),release=deferred();
 let offset=0;
 const replies=emptyFinal?[{history:[],next:null}]:[
  {history:[row(2),row(3)],next:3},
  {history:[row(2),row(3)],next:4},
  {error:true},
  {history:[row(4)],next:5,hold:true},
  {history:[row(5)],next:null}
 ];
 const serve=async(route,response)=>route.fulfill({status:response.status,headers:Object.fromEntries(response.headers),body:await response.text()});
 await context.route('**/*',async route=>{
  const request=route.request(),url=new URL(request.url());
  if(url.origin!==origin||request.method()!=='GET'){unexpected.push([request.method(),url.origin,url.pathname]);return route.abort()}
  if([pagePath,'/desk/events/app.js','/desk/events/style.css'].includes(url.pathname))return serve(route,eventOwnerPage(url.pathname,internal));
  if(url.pathname==='/desk/style.css')return serve(route,deskPage(new Request(origin+url.pathname),url.pathname,true));
  if(url.pathname==='/brand/brand-symbol.webp')return route.fulfill({contentType:'image/webp',body:asset});
  if(url.pathname==='/favicon.ico')return route.fulfill({status:204,body:''});
  if(url.pathname==='/api/session')return route.fulfill({json:{subject:'fictional-owner',studios:[{}],...(internal?{evaluation:{eventRecords:true,publicEvents:false},teamAdmin:false}:{})}});
  if(url.pathname==='/api/events'||url.pathname==='/api/events/'){
   if(!url.search)return route.fulfill({json:dto([row(1)],1,internal)});
   requests.push(url.search);
   const reply=replies[offset++];if(!reply){unexpected.push(['extra page',url.search]);return route.abort()}
   if(reply.hold){held.resolve();await release.promise;}
   if(reply.error)return route.fulfill({status:503,json:{error:'fictional unavailable'}});
   return route.fulfill({json:dto(reply.history,reply.next,internal)});
  }
  unexpected.push(['unexpected',url.pathname]);return route.abort();
 });
 const page=await context.newPage();page.setDefaultTimeout(8000);page.on('pageerror',e=>errors.push(e.message));
 await page.goto(origin+pagePath);
 await page.locator('#event-content:not([inert])').waitFor({state:'visible'});
 await page.getByText(internal?'Owner evaluation verified.':'Owner workspace verified.',{exact:false}).waitFor();
 const more=page.locator('#event-more'),heading=page.locator('#event-list-heading'),cards=page.locator('.event-card');
 const head=n=>page.locator('.event-card[data-code="'+id(n)+'"] h3');
 const focused=locator=>locator.evaluate(el=>document.activeElement===el);
 const wait=async(message,count)=>{
  await page.getByText(message,{exact:false}).first().waitFor();
  await page.locator('#event-content:not([inert])').waitFor({state:'visible'});
  assert.equal(await cards.count(),count);
 };
 const trigger=async()=>{await more.focus();await page.keyboard.press('Enter')};
 const assertNoOverflow=async()=>assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),width+'px current serialized page overflow');
 return {context,page,more,heading,cards,head,focused,wait,trigger,held,release,requests,errors,unexpected,assertNoOverflow};
}
test('actual serialized event-owner DOM: appended record heading keyboard focus at 320/1440; duplicate, empty, failed and no-steal behavior',{timeout:120000},async t=>{
 const browser=await chromium.launch({executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE||undefined,args:['--no-sandbox','--disable-dev-shm-usage']});
 t.after(()=>browser.close());
 for(const width of [320,1440])for(const internal of [false,true]){
  const f=await fixture(browser,width,internal);try{
   assert.equal(await f.cards.count(),1);
   await f.trigger();await f.wait('Earlier event records loaded.',3);
   assert.equal(await f.focused(f.head(2)),true,'first appended heading owns keyboard focus '+width+' internal='+internal);
   assert.equal(await f.head(2).getAttribute('tabindex'),'-1');
   assert.equal(await f.head(1).getAttribute('tabindex'),'-1');
   await f.page.keyboard.press('Tab');
   const button=f.page.locator('.event-card[data-code="'+id(2)+'"] button');
   assert.equal(await f.focused(button),true,'next Tab reaches first appended record action');
   await f.trigger();await f.wait('Earlier event records loaded.',3);
   assert.equal(await f.focused(f.more),true,'duplicate-only page keeps pagination focus');
   await f.trigger();await f.wait('Connection or response unavailable.',3);
   assert.equal(await f.focused(f.more),true,'failed read restores retry focus');
   // Navigation outside the inert event content stays usable; loading a
   // history page must not steal focus back to the newly appended heading.
   await f.trigger();await f.held.promise;
   const nav=f.page.getByRole('link',{name:'Galleries',exact:true});await nav.focus();assert.equal(await f.focused(nav),true);
   f.release.resolve();await f.wait('Earlier event records loaded.',4);
   assert.equal(await f.focused(nav),true,'existing run no-steal guard remains');
   await f.trigger();await f.wait('Earlier event records loaded.',5);
   assert.equal(await f.more.isVisible(),false);
   assert.equal(await f.focused(f.head(5)),true,'final nonempty page focuses its new heading');
   await f.assertNoOverflow();assert.equal(f.requests.length,5);assert.deepEqual(f.errors,[]);assert.deepEqual(f.unexpected,[]);
  }finally{f.release.resolve();await f.context.close()}
  const z=await fixture(browser,width,internal,true);try{
   await z.trigger();await z.wait('Earlier event records loaded.',1);
   assert.equal(await z.more.isVisible(),false);assert.equal(await z.focused(z.heading),true,'empty final page keeps existing list fallback');
   assert.equal(z.requests.length,1);assert.deepEqual(z.errors,[]);assert.deepEqual(z.unexpected,[]);
  }finally{z.release.resolve();await z.context.close()}
 }
 t.diagnostic('Actual current serialized event-owner HTML/JS/CSS; isolated fictional GET only. 320/1440 manual and internal modes: keyboard appended heading/next action, duplicate, failed, no-steal and empty/nonempty final focus. No event write, actual account or hosted access.');
});
