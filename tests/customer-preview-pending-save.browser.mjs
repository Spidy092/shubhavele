import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile,stat} from 'node:fs/promises';
import {resolve,extname,sep} from 'node:path';
import {chromium,expect} from '@playwright/test';
import {emptyInvitation,INVITATION_TEMPLATES} from '../workers/shared/invitations.mjs';

// Actual compiled normal Customer /app/ shell + script. All requests are
// intercepted locally; fictional read/session DTOs and held save responses
// only. No actual API, account, preview delivery, media or external traffic.
const dist=resolve(process.env.PREVIEW_STATIC_DIST||'dist');
const origin='http://127.0.0.1:19995',owner='fictional-preview-owner',id='fictional-preview-invitation';
const title='Fictional unsaved preview title';
const mime={'.html':'text/html','.js':'text/javascript','.css':'text/css','.woff2':'font/woff2'};
let browser;
test.before(async()=>{assert.ok(process.env.LOCAL_CHROMIUM);browser=await chromium.launch({headless:true,executablePath:process.env.LOCAL_CHROMIUM,args:['--no-sandbox','--disable-dev-shm-usage','--mute-audio']})});
test.after(async()=>{await browser?.close()});
const until=async(predicate,ms=15000)=>{const end=Date.now()+ms;while(!predicate()&&Date.now()<end)await new Promise(r=>setTimeout(r,40));assert.ok(predicate(),'Expected local fixture request did not occur')};

async function fixture(t,{blocked=false}={}){
 const ctx=await browser.newContext({viewport:{width:390,height:844},reducedMotion:'reduce'});
 const writes=[],previews=[],unexpected=[],errors=[],held=[];
 let currentOwner=owner;
 let draft={...emptyInvitation('classic-ivory'),title:'Fictional initial invitation',celebrants:'Synthetic A & B'},version=1;
 const row=()=>({id,title:draft.title,version,draft});
 const release=async(status=200)=>{
  assert.ok(held.length,'No held request');
  const {route,body,done}=held.shift();
  if(status===200){draft=body.draft;version=body.version+1;await route.fulfill({status:200,contentType:'application/json',body:JSON.stringify({invitation:row()})})}
  else await route.fulfill({status,contentType:'application/json',body:'{"error":"fictional_save_unavailable"}'});
  done();
 };
 t.after(async()=>{for(const h of held.splice(0)){await h.route.abort().catch(()=>{});h.done()}await ctx.close()});
 await ctx.route('**/*',async route=>{
  const req=route.request(),u=new URL(req.url()),method=req.method();
  const json=(body,status=200)=>route.fulfill({status,contentType:'application/json',body:JSON.stringify(body)});
  if(u.origin!==origin||req.resourceType()==='media'||u.pathname.startsWith('/brand/')||u.pathname.startsWith('/api/save-date/scene-assets/'))return route.abort();
  if(u.pathname.startsWith('/preview/')){
   if(method!=='GET'){unexpected.push(method+' '+u.pathname);return route.abort()}
   previews.push(u.pathname);return route.fulfill({status:200,contentType:'text/html',body:'<!doctype html><title>Intercepted fictional preview</title>'});
  }
  if(u.pathname.startsWith('/api/')){
   const path=u.pathname;
   if(method==='GET'){
    if(path==='/api/auth/capabilities')return json({password:true,google:false});
    if(path==='/api/auth/get-session')return json({user:{id:currentOwner,email:'fictional@example.invalid',emailVerified:true}});
    if(path==='/api/auth/operator-capabilities'||path==='/api/save-date/capabilities')return json({},404);
    if(path==='/api/templates')return json({templates:Object.values(INVITATION_TEMPLATES),invitationCreateIntentVersion:1,checkoutEnabled:false,sharedPreviewsEnabled:false});
    if(path==='/api/invitations')return json({ownerId:currentOwner,invitations:currentOwner===owner?[row()]:[]});
    if(path==='/api/invitations/'+id)return json({invitation:row()});
    if(path==='/api/invitations/'+id+'/publication')return json({state:'not-published',entitled:false});
    if(path==='/api/invitations/'+id+'/orders')return json({order:null});
   }
   if(method==='PUT'&&path==='/api/invitations/'+id){
    const body=req.postDataJSON();writes.push(body);
    await new Promise(done=>held.push({route,body,done}));return;
   }
   unexpected.push(method+' '+path);return json({},404);
  }
  if(method!=='GET'){unexpected.push(method+' '+u.pathname);return route.abort()}
  try{let path=resolve(dist,'.'+decodeURIComponent(u.pathname));assert.ok(path===dist||path.startsWith(dist+sep));if((await stat(path)).isDirectory())path=resolve(path,'index.html');return route.fulfill({status:200,contentType:mime[extname(path)]||'application/octet-stream',body:await readFile(path)})}catch{return route.fulfill({status:404,body:''})}
 });
 const page=await ctx.newPage();page.on('pageerror',e=>errors.push(e.message));page.setDefaultTimeout(10000);
 await page.goto(origin+'/app/',{waitUntil:'domcontentloaded',timeout:30000});
 await page.getByRole('button',{name:'Fictional initial invitation',exact:true}).click();
 const input=page.locator('#draft-form [name=title]'),link=page.locator('#private-preview'),feedback=page.locator('#private-preview-feedback'),save=page.locator('#save-state');
 await expect(link).toBeVisible();await expect(save).toHaveText('Saved');
 if(blocked)await page.evaluate(()=>{window.open=()=>null});
 await input.fill(title);
 const pop=blocked?null:ctx.waitForEvent('page');await link.click();
 const popup=pop?await pop:null;
 await until(()=>writes.length===1);
 assert.equal(writes[0].draft.title,title);assert.equal(writes[0].version,1);
 await expect(save).toHaveText('Saving…');await expect(link).toHaveAttribute('aria-busy','true');
 if(popup)assert.ok(popup.url()==='about:blank'||popup.url()==='');
 return {page,ctx,popup,input,link,feedback,save,writes,previews,unexpected,errors,release,switchAccount:()=>{currentOwner='fictional-second-owner'}};
}
const finish=f=>{assert.deepEqual(f.unexpected,[]);assert.deepEqual(f.errors,[])};
async function expire(f){
 await expect(f.feedback).toContainText('Your draft is still saving',{timeout:13000});
 await expect(f.link).not.toHaveAttribute('aria-busy','true');
 if(f.popup)await until(()=>f.popup.isClosed(),3000);
 await expect(f.save).toHaveAttribute('data-save-status','saving');
 await expect(f.save).toHaveText('Still saving. Keep this tab open until the save is confirmed.');
 assert.equal(f.writes.length,1);assert.deepEqual(f.previews,[]);
}
test('actual pending preview expires, one held save retains edits, late acknowledgement never auto opens',{timeout:55000},async t=>{
 const f=await fixture(t);await expire(f);
 assert.equal(f.ctx.pages().length,1);await f.link.click();await f.link.click();
 assert.equal(f.ctx.pages().length,1);assert.equal(f.writes.length,1);assert.deepEqual(f.previews,[]);
 await expect(f.feedback).toContainText('Your draft is still saving');
 await f.release();await expect(f.save).toHaveText('Saved');await expect(f.input).toHaveValue(title);
 await expect(f.feedback).toHaveText('Save check finished. Choose Open private preview again.');
 assert.deepEqual(f.previews,[]);assert.equal(f.ctx.pages().length,1);
 const explicit=f.ctx.waitForEvent('page');await f.link.click();const tab=await explicit;
 await until(()=>f.previews.length===1);assert.deepEqual(f.previews,['/preview/'+id+'/']);assert.equal(f.writes.length,1);
 await expect(tab).toHaveTitle('Intercepted fictional preview');finish(f);
});
test('actual pending preview expires, late failed save retains unsaved title and allows only explicit retry',{timeout:55000},async t=>{
 const f=await fixture(t);await expire(f);await f.release(503);
 await expect(f.save).toHaveText('Not saved');await expect(f.input).toHaveValue(title);
 await expect(f.feedback).toContainText('Preview didn’t open');
 await expect(f.page.locator('#draft-save-failure')).toBeVisible();assert.equal(f.writes.length,1);assert.deepEqual(f.previews,[]);
 const retry=f.ctx.waitForEvent('page');await f.link.click();const newTab=await retry;
 await until(()=>f.writes.length===2);assert.equal(f.writes[1].draft.title,title);assert.equal(f.writes[1].version,1);
 await f.release();await expect(f.save).toHaveText('Saved');await until(()=>f.previews.length===1);
 await expect(newTab).toHaveTitle('Intercepted fictional preview');finish(f);
});
test('actual current account changes after timeout and late prior save cannot navigate or re-expose editor',{timeout:55000},async t=>{
 const f=await fixture(t);await expire(f);f.switchAccount();
 await f.page.evaluate(()=>window.dispatchEvent(new Event('focus')));
 await expect(f.page.locator('#studio-status')).toHaveText('Your account changed. Only the current account is shown.');
 await expect(f.page.locator('#editor')).toBeHidden();
 await f.release();await f.page.waitForTimeout(300);
 await expect(f.page.locator('#editor')).toBeHidden();assert.deepEqual(f.previews,[]);assert.equal(f.writes.length,1);
 assert.equal(f.ctx.pages().length,1);finish(f);
});
test('actual timely save still navigates its own pending blank only after acknowledgement',{timeout:45000},async t=>{
 const f=await fixture(t);assert.deepEqual(f.previews,[]);await f.release();
 await expect(f.save).toHaveText('Saved');await until(()=>f.previews.length===1);
 await expect(f.popup).toHaveTitle('Intercepted fictional preview');await expect(f.link).not.toHaveAttribute('aria-busy','true');
 assert.equal(f.writes.length,1);finish(f);
});
test('actual blocked-popup timeout does not navigate same tab after late save',{timeout:55000},async t=>{
 const f=await fixture(t,{blocked:true});await expire(f);
 assert.equal(f.ctx.pages().length,1);await f.release();await expect(f.save).toHaveText('Saved');
 await expect(f.feedback).toHaveText('Save check finished. Choose Open private preview again.');
 assert.equal(f.page.url(),origin+'/app/');assert.deepEqual(f.previews,[]);assert.equal(f.writes.length,1);finish(f);
});

test('actual account changes before preview deadline and acknowledgement; prior blank closes without navigation',{timeout:45000},async t=>{
 const f=await fixture(t);await expect(f.feedback).toHaveText('Saving your changes before opening the preview…');
 f.switchAccount();await f.page.evaluate(()=>window.dispatchEvent(new Event('focus')));
 await expect(f.page.locator('#studio-status')).toHaveText('Your account changed. Only the current account is shown.');
 await expect(f.page.locator('#editor')).toBeHidden();
 assert.equal(f.popup.isClosed(),false,'Original preview wait must still be pending before release');
 await f.release();await until(()=>f.popup.isClosed(),3000);
 await expect(f.link).not.toHaveAttribute('aria-busy','true');
 await expect(f.page.locator('#editor')).toBeHidden();assert.deepEqual(f.previews,[]);assert.equal(f.writes.length,1);finish(f);
});
test('actual user-navigated pending tab is not closed or navigated after preview deadline or acknowledgement',{timeout:55000},async t=>{
 const f=await fixture(t);await f.popup.goto('about:blank#fictional-other-task');
 await expect(f.feedback).toContainText('Your draft is still saving',{timeout:13000});
 await expect(f.link).not.toHaveAttribute('aria-busy','true');
 assert.equal(f.popup.isClosed(),false);assert.equal(f.popup.url(),'about:blank#fictional-other-task');assert.deepEqual(f.previews,[]);
 await f.release();await expect(f.save).toHaveText('Saved');await expect(f.feedback).toHaveText('Save check finished. Choose Open private preview again.');
 assert.equal(f.popup.isClosed(),false);assert.equal(f.popup.url(),'about:blank#fictional-other-task');
 assert.equal(f.writes.length,1);assert.deepEqual(f.previews,[]);finish(f);
});
