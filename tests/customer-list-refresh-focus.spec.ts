import {expect,test,type Page} from '@playwright/test';

// Existing compiled Customer dashboard and intercepted fictional read receipts.
// Causal focus hypothesis only; no real identity, service, media or writes.
const origin='http://127.0.0.1:4322';
const owner={id:'fictional-refresh-owner',email:'refresh@example.invalid',emailVerified:true};
const otherOwner={id:'fictional-refresh-second-owner',email:'refresh-second@example.invalid',emailVerified:true};
const make=(id:string,title:string,version=1)=>({id,version,title,templateId:'classic-ivory',draft:{title,templateId:'classic-ivory',sections:[],ceremonies:[]}});
const first=make('00000000-0000-4000-8000-000000000001','Fictional first saved invitation');
const refreshed=make(first.id,'Fictional refreshed saved invitation',2);
const second=make('00000000-0000-4000-8000-000000000002','Fictional second account invitation');
function deferred(){let release!:()=>void;const promise=new Promise<void>(r=>{release=r});return {promise,release};}
async function fixture(page:Page){
 let activeOwner=owner,refreshHeld=false,fail=false;
 const arrived=deferred(),held=deferred(),lists:string[]=[],unexpected:string[]=[],errors:string[]=[];
 page.on('pageerror',e=>errors.push(e.message));
 await page.route('**/*',async route=>{
  const req=route.request(),u=new URL(req.url()),p=u.pathname;
  const reply=(value:unknown,status=200)=>route.fulfill({status,contentType:'application/json',body:JSON.stringify(value)});
  if(u.origin!==origin){unexpected.push('outside '+u.origin);return route.abort();}
  if(req.method()!=='GET'){unexpected.push(req.method()+' '+p);return route.abort();}
  if(p.startsWith('/preview/')||p.startsWith('/i/')||p.startsWith('/api/save-date/scene-assets/')){unexpected.push('GET '+p);return route.abort();}
  if(['image','media'].includes(req.resourceType())||p.startsWith('/art/')||p.startsWith('/brand/')||p.startsWith('/audio/'))return route.abort();
  if(!p.startsWith('/api/'))return route.continue();
  if(p==='/api/auth/get-session')return reply({user:activeOwner});
  if(p==='/api/auth/capabilities')return reply({password:true,google:false});
  if(p==='/api/auth/operator-capabilities'||p==='/api/save-date/capabilities')return reply({},404);
  if(p==='/api/templates')return reply({templates:[{id:'classic-ivory',name:'Classic Ivory'}],checkoutEnabled:false,sharedPreviewsEnabled:false});
  if(p==='/api/invitations'){
   const requested=req.headers()['x-invitation-context'];expect(requested).toBe(encodeURIComponent(activeOwner.id));expect(u.search).toBe('');lists.push(requested);
   const current=activeOwner.id;
   if(current===otherOwner.id)return reply({ownerId:current,invitations:[second],pageCursor:null,nextCursor:null});
   if(refreshHeld){refreshHeld=false;arrived.release();await held.promise;if(fail)return reply({error:'fixture_refresh_unavailable'},503);
    return reply({ownerId:current,invitations:[refreshed],pageCursor:null,nextCursor:null});}
   return reply({ownerId:current,invitations:[first],pageCursor:null,nextCursor:null});
  }
  unexpected.push('GET '+p);return reply({},404);
 });
 await page.goto('/app/');await expect(page.getByRole('button',{name:first.title,exact:true})).toBeVisible();
 await expect(page.locator('#invite-list-refresh')).toBeEnabled();
 return {arrived,held,lists,unexpected,errors,arm:(failure=false)=>{refreshHeld=true;fail=failure},switchOwner:()=>{activeOwner=otherOwner}};
}
const refresh=(page:Page)=>page.locator('#invite-list-refresh');
async function begin(page:Page,f:Awaited<ReturnType<typeof fixture>>,failure=false){
 f.arm(failure);await refresh(page).focus();await expect(refresh(page)).toBeFocused();await refresh(page).press('Enter');await f.arrived.promise;
 await expect(refresh(page)).toBeDisabled();await expect(page.locator('#invite-list')).toHaveAttribute('aria-busy','true');
}
function audit(f:Awaited<ReturnType<typeof fixture>>,ownerIds:string[]){
 expect(f.lists).toEqual(ownerIds.map(encodeURIComponent));expect(f.unexpected).toEqual([]);expect(f.errors).toEqual([]);
}
test.use({viewport:{width:390,height:844},serviceWorkers:'block',reducedMotion:'reduce',timezoneId:'Asia/Kolkata'});

test('Keyboard refresh retains focus on the existing refreshed control after a held successful read',async({page})=>{
 const f=await fixture(page);try{
  await begin(page,f);f.held.release();
  await expect(page.getByRole('button',{name:refreshed.title,exact:true})).toBeVisible();
  await expect(page.getByRole('button',{name:first.title,exact:true})).toHaveCount(0);
  await expect(refresh(page)).toBeEnabled();await expect(page.locator('#invite-list')).not.toHaveAttribute('aria-busy','true');
  await expect(refresh(page)).toBeFocused();audit(f,[owner.id,owner.id]);
 }finally{f.held.release();}
});

test('Keyboard refresh failure leaves prior verified rows and focuses the existing retry control',async({page})=>{
 const f=await fixture(page);try{
  await begin(page,f,true);f.held.release();
  const retry=page.locator('#invite-list-retry');await expect(retry).toBeVisible();
  await expect(page.locator('#invite-list-feedback')).toContainText('Showing drafts already verified in this tab.');
  await expect(page.getByRole('button',{name:first.title,exact:true})).toBeVisible();
  await expect(page.getByRole('button',{name:refreshed.title,exact:true})).toHaveCount(0);
  await expect(retry).toBeEnabled();await expect(retry).toBeFocused();audit(f,[owner.id,owner.id]);
 }finally{f.held.release();}
});

test('A held refresh completion does not steal keyboard focus after the user moves to Account',async({page})=>{
 const f=await fixture(page);try{
  await begin(page,f);const account=page.locator('#show-account');await account.focus();await expect(account).toBeFocused();
  f.held.release();await expect(page.getByRole('button',{name:refreshed.title,exact:true})).toBeVisible();
  await expect(refresh(page)).toBeEnabled();await expect(account).toBeFocused();audit(f,[owner.id,owner.id]);
 }finally{f.held.release();}
});

test('A held old-account refresh cannot steal current focus or restore old rows after verified account change',async({page})=>{
 const f=await fixture(page);try{
  await begin(page,f);f.switchOwner();await page.evaluate(()=>window.dispatchEvent(new Event('focus')));
  const row=page.getByRole('button',{name:second.title,exact:true});await expect(row).toBeVisible();await row.focus();await expect(row).toBeFocused();
  const response=page.waitForResponse(async r=>new URL(r.url()).pathname==='/api/invitations'&&(await r.json()).ownerId===owner.id);
  f.held.release();expect((await response).status()).toBe(200);
  await page.evaluate(()=>new Promise<void>(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r()))));
  await expect(row).toBeFocused();await expect(page.getByRole('button',{name:first.title,exact:true})).toHaveCount(0);
  await expect(page.getByRole('button',{name:refreshed.title,exact:true})).toHaveCount(0);audit(f,[owner.id,owner.id,otherOwner.id]);
 }finally{f.held.release();}
});
