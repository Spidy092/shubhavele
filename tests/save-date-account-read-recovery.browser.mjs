import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFile,stat} from 'node:fs/promises';
import {resolve,extname,sep} from 'node:path';
import {chromium} from '@playwright/test';
import {SAVE_DATE_V1_PINS} from '../src/lib/save-date-draft-contract.mjs';
import {INVITATION_TEMPLATES} from '../workers/shared/invitation-themes.mjs';

const dist=resolve(process.env.SAVE_DATE_STATIC_DIST||'dist');
const owner='fictional-saved-cards-owner';
const id='00000000-0000-4000-8000-000000000001';
const cap={privateDrafts:true,ownerId:owner,pins:SAVE_DATE_V1_PINS,sharedPreviewAvailable:false,checkoutAvailable:false,mode:'local-development',templates:['rose-post'],artwork:{'rose-post':'a'.repeat(64)}};
const drafts={ownerId:owner,drafts:[{id,templateId:'rose-post',version:1,pins:SAVE_DATE_V1_PINS,draft:{first:'Fictional',second:'Family',date:'2027-02-14',city:''}}]};
const mime={'.html':'text/html','.js':'text/javascript','.css':'text/css','.woff2':'font/woff2'};
for(const mode of ['headers','body','denied','stale-owner']) test('Saved cards: '+mode+' stalled GET recovery uses fresh scope',{timeout:45000},async t=>{
 let reads=0,caps=0,closed=0;const unexpected=[],errors=[],holds=[];
 const server=createServer(async(req,res)=>{
  const u=new URL(req.url,'http://127.0.0.1');
  const json=(value,status=200)=>{res.writeHead(status,{'content-type':'application/json','cache-control':'no-store'});res.end(JSON.stringify(value))};
  if(req.method!=='GET'){unexpected.push(req.method+' '+u.pathname);return json({},405)}
  switch(u.pathname){
   case '/api/auth/capabilities':return json({password:true,google:false});
   case '/api/auth/get-session':return json({user:{id:owner,email:'fictional@example.invalid',emailVerified:true}});
   case '/api/auth/operator-capabilities':return json({},404);
   case '/api/templates':return json({templates:Object.values(INVITATION_TEMPLATES),invitationCreateIntentVersion:1,sharedPreviewsEnabled:false,checkoutEnabled:false});
   case '/api/invitations':return json({ownerId:owner,invitations:[]});
   case '/api/save-date/capabilities':caps++;return mode==='denied'&&caps>1?json({},403):mode==='stale-owner'&&caps>1?json({...cap,ownerId:'fictional-different-owner'}):json(cap);
   case '/api/save-date/drafts':
    reads++;
    if(reads!==1)return json(drafts);
    if(mode==='body'){res.writeHead(200,{'content-type':'application/json'});res.write('{"ownerId":')}
    holds.push(res);res.on('close',()=>closed++);return;
  }
  if(u.pathname.startsWith('/api/')){unexpected.push(req.method+' '+u.pathname);return json({},404)}
  try{let path=resolve(dist,'.'+decodeURIComponent(u.pathname));assert.ok(path===dist||path.startsWith(dist+sep));if((await stat(path)).isDirectory())path=resolve(path,'index.html');res.writeHead(200,{'content-type':mime[extname(path)]||'application/octet-stream'});res.end(await readFile(path))}catch{res.writeHead(404);res.end()}
 });
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 t.after(()=>{for(const res of holds)res.destroy();server.closeAllConnections();return new Promise(r=>server.close(r))});
 const origin='http://127.0.0.1:'+server.address().port;
 assert.ok(process.env.LOCAL_CHROMIUM);
 const browser=await chromium.launch({executablePath:process.env.LOCAL_CHROMIUM,headless:true,args:['--no-sandbox','--disable-dev-shm-usage','--mute-audio']});t.after(()=>browser.close());
 const context=await browser.newContext({viewport:{width:390,height:844},reducedMotion:'reduce'});t.after(()=>context.close());
 await context.route('**/*',route=>{const u=new URL(route.request().url());if(u.origin!==origin||route.request().resourceType()==='media'||u.pathname.startsWith('/api/save-date/scene-assets/')||u.pathname.startsWith('/brand/'))return route.abort();return route.continue()});
 const page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));
 await page.goto(origin+'/app/',{waitUntil:'load'});
 const root=page.locator('#save-date-account'),retry=root.locator('[data-save-date-retry]'),status=root.locator('[data-save-date-status]');
 const until=async(predicate,ms=15000)=>{let end=Date.now()+ms;while(!predicate()&&Date.now()<end)await new Promise(r=>setTimeout(r,50));assert.ok(predicate(),'Expected read did not complete')};
 await until(()=>reads===1);const started=Date.now();
 assert.equal(await root.isVisible(),false);assert.equal(await retry.isVisible(),false);
 await until(()=>caps>=2);
 assert.ok(Date.now()-started>=8500,'Recovery must not be an immediate false failure');
 assert.equal(reads,1);assert.equal(closed,1);
 if(mode==='denied'||mode==='stale-owner'){
  await page.waitForTimeout(350);
  assert.equal(await root.isVisible(),false);assert.equal(await retry.isVisible(),false);
  assert.equal(await root.locator('a').count(),0);
 }else{
  await retry.waitFor({state:'visible',timeout:3000});
  assert.equal(await status.textContent(),'Saved cards could not be loaded. Your existing drafts are unchanged.');
  assert.equal(await root.locator('[data-save-date-drafts] a').count(),0);
  await retry.focus();await page.keyboard.press('Enter');
  const card=root.getByRole('link',{name:'Fictional & Family'});
  await card.waitFor({state:'visible',timeout:10000});
  assert.equal(await card.getAttribute('href'),'/api/save-date/editor/rose-post/?draft='+id);
  assert.equal(await status.textContent(),'Choose a saved card to reopen it.');
  assert.equal(reads,2);assert.equal(caps,4);
 }
 assert.deepEqual(unexpected,[]);assert.deepEqual(errors,[]);
});
