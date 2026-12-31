import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFile,stat} from 'node:fs/promises';
import {resolve,extname,sep} from 'node:path';
import {chromium} from '@playwright/test';
import {SAVE_DATE_V1_PINS} from '../src/lib/save-date-draft-contract.mjs';
import {INVITATION_TEMPLATES} from '../workers/shared/invitation-themes.mjs';

// Ordinary compiled local application, fictional disposable read responses only.
const dist=resolve(process.env.SAVE_DATE_STATIC_DIST||'dist');
const owner='fictional-saved-cards-owner';
const id='00000000-0000-4000-8000-000000000001';
const cap={privateDrafts:true,ownerId:owner,pins:SAVE_DATE_V1_PINS,sharedPreviewAvailable:false,checkoutAvailable:false,mode:'local-development',templates:['rose-post'],artwork:{'rose-post':'a'.repeat(64)}};
const drafts=[{id,templateId:'rose-post',version:1,pins:SAVE_DATE_V1_PINS,draft:{first:'Fictional',second:'Family',date:'2027-02-14',city:''}}];
const mime={'.html':'text/html','.js':'text/javascript','.css':'text/css','.woff':'font/woff','.woff2':'font/woff2','.svg':'image/svg+xml'};
for(const mode of ['wheel','navigation-key','margin-pointer','uninterrupted-card','uninterrupted-empty']) test('Saved Cards ordinary retry navigation: '+mode,{timeout:30000},async t=>{
 let reads=0,caps=0,held;
 const unexpected=[],outside=[],errors=[];
 const json=(res,value,status=200)=>{res.writeHead(status,{'content-type':'application/json','cache-control':'no-store'});res.end(JSON.stringify(value))};
 const server=createServer(async(req,res)=>{
  const u=new URL(req.url,'http://127.0.0.1');
  if(req.method!=='GET'){unexpected.push(req.method+' '+u.pathname);return json(res,{},405)}
  switch(u.pathname){
   case '/api/auth/capabilities':return json(res,{password:true,google:false});
   case '/api/auth/get-session':return json(res,{user:{id:owner,email:'fictional@example.invalid',emailVerified:true}});
   case '/api/auth/operator-capabilities':return json(res,{},404);
   case '/api/templates':return json(res,{templates:Object.values(INVITATION_TEMPLATES),invitationCreateIntentVersion:1,sharedPreviewsEnabled:false,checkoutEnabled:false});
   case '/api/invitations':return json(res,{ownerId:owner,invitations:[]});
   case '/api/save-date/capabilities':caps++;return json(res,cap);
   case '/api/save-date/drafts':
    reads++;
    if(reads===1)return json(res,{},503);
    if(reads===2){held=res;return}
    unexpected.push('extra Saved Cards list read');return json(res,{},503);
  }
  if(u.pathname.startsWith('/api/')){unexpected.push(req.method+' '+u.pathname);return json(res,{},404)}
  try{
   let path=resolve(dist,'.'+decodeURIComponent(u.pathname));
   assert.ok(path===dist||path.startsWith(dist+sep));
   if((await stat(path)).isDirectory())path=resolve(path,'index.html');
   res.writeHead(200,{'content-type':mime[extname(path)]||'application/octet-stream'});
   res.end(await readFile(path))
  }catch{res.writeHead(404);res.end()}
 });
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 t.after(()=>{held?.destroy();server.closeAllConnections();return new Promise(r=>server.close(r))});
 const origin='http://127.0.0.1:'+server.address().port;
 assert.ok(process.env.LOCAL_CHROMIUM);
 const browser=await chromium.launch({executablePath:process.env.LOCAL_CHROMIUM,headless:true,args:['--no-sandbox','--disable-dev-shm-usage','--mute-audio']});t.after(()=>browser.close());
 const context=await browser.newContext({viewport:{width:390,height:844},reducedMotion:'reduce'});t.after(()=>context.close());
 await context.route('**/*',route=>{
  const req=route.request(),u=new URL(req.url());
  if(u.origin!==origin){outside.push(req.method()+' '+u.origin);return route.abort()}
  if(req.method()!=='GET'){unexpected.push(req.method()+' '+u.pathname);return route.abort()}
  if(['image','media'].includes(req.resourceType())||/^\/(?:brand|art|audio|music|media)\//.test(u.pathname)||u.pathname.startsWith('/api/save-date/scene-assets/'))return route.abort();
  return route.continue()
 });
 const page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));
 await page.goto(origin+'/app/',{waitUntil:'load'});
 const root=page.locator('#save-date-account'),retry=root.locator('[data-save-date-retry]'),status=root.locator('[data-save-date-status]');
 await retry.waitFor({state:'visible'});
 assert.equal(await status.textContent(),'Saved cards could not be loaded. Your existing drafts are unchanged.');
 assert.equal(reads,1);assert.equal(caps,2);
 await retry.focus();await page.keyboard.press('Enter');
 const until=async(predicate,ms=5000)=>{let end=Date.now()+ms;while(!predicate()&&Date.now()<end)await new Promise(r=>setTimeout(r,25));assert.ok(predicate(),'Expected held retry read')};
 await until(()=>Boolean(held));
 assert.equal(await root.isVisible(),false);assert.equal(await retry.isVisible(),false);
 const position=()=>page.evaluate(()=>({scrollY,scrollMax:document.documentElement.scrollHeight-innerHeight,active:document.activeElement?.tagName}));
 assert.equal((await position()).active,'BODY','Native hidden retry must leave BODY; fixture precondition');
 let before,deliberate;
 if(!mode.startsWith('uninterrupted')){
  before=await position();
  // Observe trusted native navigation without altering the application or focus.
  await page.evaluate(()=>{
   window.fixtureNavigation=[];
   for(const type of ['wheel','keydown','pointerdown'])document.addEventListener(type,event=>{
    if(event.isTrusted)window.fixtureNavigation.push({type,key:event.key})
   },{capture:true})
  });
  if(mode==='wheel'){
   await page.mouse.move(195,420);await page.mouse.wheel(0,before.scrollY<before.scrollMax/2?650:-650);
  }else if(mode==='navigation-key'){
   await page.keyboard.press(before.scrollY<before.scrollMax/2?'PageDown':'PageUp');
  }else{
   await page.mouse.click(2,420);
  }
  const type=mode==='wheel'?'wheel':mode==='navigation-key'?'keydown':'pointerdown';
  await page.waitForFunction(type=>window.fixtureNavigation.some(x=>x.type===type),type,{timeout:2000});
  await page.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done))));
  deliberate=await position();
  assert.equal(deliberate.active,'BODY','Deliberate native interaction must leave BODY; fixture precondition');
 }
 json(held,{ownerId:owner,drafts:mode==='uninterrupted-empty'?[]:drafts});held=null;
 const card=root.getByRole('link',{name:'Fictional & Family'}),choice=root.locator('[data-save-date-templates] a').first();
 if(mode==='uninterrupted-empty'){
  await choice.waitFor({state:'visible'});assert.equal(await card.count(),0);
  assert.equal(await choice.getAttribute('href'),'/api/save-date/editor/rose-post/');
  assert.equal(await status.textContent(),'No Save-the-Date drafts yet. Choose a design to start.');
  await choice.waitFor({state:'visible'});assert.equal(await choice.evaluate(e=>document.activeElement===e),true,'Uninterrupted empty result must focus existing design');
 }else{
  await card.waitFor({state:'visible'});
  assert.equal(await card.getAttribute('href'),'/api/save-date/editor/rose-post/?draft='+id);
  assert.equal(await status.textContent(),'Choose a saved card to reopen it.');
  if(mode==='uninterrupted-card')assert.equal(await card.evaluate(e=>document.activeElement===e),true,'Uninterrupted retry must focus recovered card');
 }
 await page.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done))));
 if(deliberate){
  const after=await position();
  t.diagnostic(JSON.stringify({mode,before,deliberate,after,reads,caps}));
  // Reinserted cards change geometry naturally. Focus is the causal invariant;
  // scroll positions are diagnostic, not a false fixed-scroll oracle.
  assert.equal(after.active,'BODY','A finished Saved Cards retry must not steal focus after deliberate native navigation');
 }
 assert.equal(await retry.isVisible(),false);
 assert.equal(reads,2);assert.equal(caps,4);
 assert.deepEqual(unexpected,[]);assert.deepEqual(outside,[]);assert.deepEqual(errors,[]);
});
