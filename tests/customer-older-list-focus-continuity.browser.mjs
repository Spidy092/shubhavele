import assert from 'node:assert/strict';
import {test} from 'node:test';
import {stat} from 'node:fs/promises';
import {resolve,sep} from 'node:path';
import {chromium} from 'playwright';
import {expect} from '@playwright/test';

// Existing actual compiled Customer dashboard with fictional intercepted GETs
// only. No session creation, data mutation, actual account or provider.
const origin='http://127.0.0.1:4322',template='classic-ivory';
const owner={id:'fictional-saved-list-owner',email:'saved-list@example.invalid',emailVerified:true};
const make=(id,title)=>({id,title,templateId:template,version:3,draft:{templateId:template,title,description:'Fictional retained wording',sections:[],ceremonies:[]}});
const a=make('a1111111-1111-4111-8111-111111111111','Fictional current saved invitation');
const b=make('b2222222-2222-4222-8222-222222222222','Fictional second saved invitation');
const good=make('c3333333-3333-4333-8333-333333333333','Fictional older saved invitation');
const cursor='1700000000000:'+b.id;
const dist=resolve(process.env.CUSTOMER_NATIVE_DIST||'dist');
function deferred(){let release;const promise=new Promise(r=>{release=r;});return {release,promise};}

for(const mode of ['uninterrupted success','intervening focus and pointer movement','intervening pointer movement','uninterrupted failure'])test('Ordinary older-page focus continuity: '+mode,{timeout:45000},async t=>{
 assert.ok(process.env.LOCAL_CHROMIUM,'Use designated existing Chromium');
 const browser=await chromium.launch({executablePath:process.env.LOCAL_CHROMIUM,headless:true,args:['--no-sandbox','--disable-dev-shm-usage','--mute-audio']});
 const ctx=await browser.newContext({viewport:{width:390,height:844},serviceWorkers:'block',reducedMotion:'reduce',timezoneId:'Asia/Kolkata'});
 const arrived=deferred(),held=deferred();
 t.after(async()=>{held.release();try{await ctx.close();}finally{await browser.close();}});
 const page=await ctx.newPage(),outside=[],writes=[],unexpected=[],errors=[],lists=[],details=[];
 page.on('pageerror',e=>errors.push(e.message));
 let olderAttempts=0;
 await ctx.route('**/*',async route=>{
  const req=route.request(),u=new URL(req.url()),p=u.pathname;
  const json=(body,status=200)=>route.fulfill({status,contentType:'application/json',body:JSON.stringify(body)});
  if(u.origin!==origin){outside.push(u.origin);return route.abort();}
  if(!['GET','HEAD'].includes(req.method())){writes.push(req.method()+' '+p);return route.abort();}
  if(p.startsWith('/preview/')||p.startsWith('/i/')||(/^\/api\//.test(p)&&/\/(?:uploads|media|assets|scene-assets|qr)(?:\/|$)/.test(p))){unexpected.push(req.method()+' '+p);return route.abort();}
  if(['image','media'].includes(req.resourceType())||/^\/(art|brand|audio|music)\//.test(p))return route.abort();
  if(p==='/api/auth/capabilities')return json({password:true,google:false});
  if(p==='/api/auth/get-session')return json({user:owner});
  if(p==='/api/auth/operator-capabilities'||p==='/api/save-date/capabilities')return json({},404);
  if(p==='/api/templates')return json({invitationCreateIntentVersion:1,templates:[{id:template,name:'Classic Ivory'}],checkoutEnabled:false,sharedPreviewsEnabled:false});
  if(p==='/api/invitations'){
   assert.equal(req.headers()['x-invitation-context'],encodeURIComponent(owner.id));
   const before=u.searchParams.get('before');lists.push(before);
   if(before===null){assert.equal(u.search,'');return json({ownerId:owner.id,invitations:[a,b],pageCursor:null,nextCursor:cursor});}
   assert.equal(before,cursor);assert.equal([...u.searchParams.keys()].length,1);olderAttempts++;
   if(olderAttempts===1){
    arrived.release();await held.promise;
    return mode==='uninterrupted failure'?json({},503):json({ownerId:owner.id,invitations:[good],pageCursor:cursor,nextCursor:null});
   }
   unexpected.push('Unexpected older-page read');return json({},503);
  }
  const base='/api/invitations/'+a.id;
  if(p===base){details.push(p);return json(a);}
  if(p===base+'/orders')return json({order:null});
  if(p===base+'/publication')return json({state:'not-published',entitled:false,url:null,pending:null});
  if(p===base+'/previews')return json({previews:[]});
  if(p.startsWith('/api/')){unexpected.push('GET '+p);return json({},404);}
  if(p!=='/app/'&&!/^\/app\/[A-Za-z0-9._-]+\.(?:js|css)$/.test(p)&&!/^\/_astro\/[A-Za-z0-9._-]+\.(?:js|css|woff2?|svg)$/.test(p)){unexpected.push('static '+p);return route.abort();}
  try{let f=resolve(dist,'.'+decodeURIComponent(p));assert.ok(f.startsWith(dist+sep));if((await stat(f)).isDirectory())f=resolve(f,'index.html');return route.fulfill({path:f});}
  catch{return route.fulfill({status:404,body:''});}
 });
 try{
  await page.goto(origin+'/app/');
  const list=page.locator('#invite-list'),more=page.locator('#invite-list-more'),refresh=page.locator('#invite-list-refresh'),note=page.locator('#invite-list-feedback'),title=page.locator('#draft-form [name=title]');
  const row=x=>list.getByRole('button',{name:x.title,exact:true});
  await expect(row(a)).toBeVisible();await expect(row(b)).toBeVisible();
  await row(a).click();await expect(title).toHaveValue(a.title);await expect(row(a)).toHaveAttribute('aria-current','true');
  await expect(more).toBeEnabled();await expect(more).toHaveText('Load older saved drafts');
  assert.deepEqual(lists,[null]);assert.deepEqual(details,['/api/invitations/'+a.id]);
  await more.focus();await expect(more).toBeFocused();await more.press('Enter');await arrived.promise;
  await expect(more).toBeDisabled();await expect(list).toHaveAttribute('aria-busy','true');
  const position=()=>page.evaluate(()=>({scrollY,active:document.activeElement?.tagName,activeText:document.activeElement===document.body?'':document.activeElement?.textContent?.trim().slice(0,120)}));
  let before;
  if(mode.startsWith('intervening')){
   // The customer deliberately navigates away during the pending GET.
   // The page margin is noninteractive, leaving BODY as the focused node.
   if(mode==='intervening focus and pointer movement'){const account=page.locator('#show-account');await account.focus();await expect(account).toBeFocused();}
   else{await page.mouse.wheel(0,-1500);await expect.poll(()=>page.evaluate(()=>scrollY)).toBe(0);}
   await page.mouse.click(2,2);
   assert.equal(await page.evaluate(()=>document.activeElement===document.body),true);
   before=await position();
  }
  held.release();
  if(mode==='uninterrupted failure'){
   await expect(note).toContainText('Could not check older drafts.');
   await expect(more).toHaveText('Retry loading older drafts');
   await expect(more).toBeEnabled();await expect(more).toBeFocused();
   await expect(row(good)).toHaveCount(0);
  }else{
   await expect(row(good)).toBeVisible();await expect(more).toBeHidden();
   if(mode==='uninterrupted success')await expect(row(good)).toBeFocused();
   else{
    await page.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done))));
    const after=await position();
    t.diagnostic(JSON.stringify({before,after,lists,details}));
    assert.equal(after.active,'BODY','A completed earlier-page read must not steal focus after intervening user navigation');
    assert.equal(after.scrollY,before.scrollY,'No unsolicited scroll to the new older row');
   }
  }
  await expect(row(a)).toHaveAttribute('aria-current','true');await expect(title).toHaveValue(a.title);
  await expect(row(b)).toBeVisible();await expect(list).not.toHaveAttribute('aria-busy','true');
  assert.deepEqual(lists,[null,cursor]);assert.deepEqual(details,['/api/invitations/'+a.id]);
  assert.deepEqual(writes,[]);assert.deepEqual(outside,[]);assert.deepEqual(unexpected,[]);assert.deepEqual(errors,[]);
 }finally{held.release();}
});
