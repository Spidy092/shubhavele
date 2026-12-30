import {expect,test,type Page} from '@playwright/test';

// Exact compiled ordinary Customer editor, intercepted fictional own-record
// CAS receipts only. No actual account, authority, provider, media or publication.
const origin='http://127.0.0.1:4322',id='00000000-0000-4000-8000-000000000001',otherId='00000000-0000-4000-8000-000000000002';
const owner={id:'conflict-fictional-owner',email:'conflict@example.invalid',emailVerified:true};
const otherOwner={id:'conflict-fictional-second-owner',email:'conflict-second@example.invalid',emailVerified:true};
const draft=(title:string)=>({templateId:'classic-ivory',title,celebrants:'Fictional names',description:'Fictional wording',eventDate:'',eventTime:'',venue:'',address:'',mapUrl:'',sections:[],ceremonies:[]});
const initial='Fictional original title',local='Fictional local unsaved title',remote='Fictional independently saved title',remoteAgain='Fictional still newer title',otherTitle='Fictional different account invitation';
const detail='/api/invitations/'+id,otherDetail='/api/invitations/'+otherId;
function deferred(){let release!:()=>void;const promise=new Promise<void>(r=>{release=r});return {promise,release};}
type Draft=ReturnType<typeof draft>;
type Sent={version:number,draft:Draft};
async function fixture(page:Page){
  let version=1,saved=draft(initial),activeOwner=owner,mode:'ack'|'conflict'='ack';
  const held=deferred(),arrived=deferred(),writes:Sent[]=[],accepted:Sent[]=[],unexpected:string[]=[];
  const pageErrors:string[]=[];page.on('pageerror',e=>pageErrors.push(e.message));
  const own=()=>({id,version,draft:saved});
  await page.route('**/*',async route=>{
    const req=route.request(),u=new URL(req.url()),path=u.pathname;
    const reply=(value:unknown,status=200)=>route.fulfill({status,contentType:'application/json',body:JSON.stringify(value)});
    if(u.origin!==origin){unexpected.push('outside '+u.origin);return route.abort();}
    if(['image','media'].includes(req.resourceType())||path.startsWith('/brand/'))return route.abort();
    if(!path.startsWith('/api/')){
      if(req.method()!=='GET'||path.startsWith('/preview/')){unexpected.push(req.method()+' '+path);return route.abort();}
      return route.continue();
    }
    if(req.method()==='GET'){
      if(path==='/api/auth/get-session')return reply({user:activeOwner});
      if(path==='/api/auth/capabilities')return reply({password:true,google:false});
      if(path==='/api/templates')return reply({templates:[{id:'classic-ivory',name:'Classic Ivory'}],sharedPreviewsEnabled:false,checkoutEnabled:false});
      if(path==='/api/invitations')return reply({ownerId:activeOwner.id,invitations:activeOwner.id===owner.id?[own()]:[{id:otherId,version:1,draft:draft(otherTitle)}],pageCursor:null,nextCursor:null});
      if(path===detail)return activeOwner.id===owner.id?reply(own()):reply({error:'not_found'},404);
      if(path===otherDetail)return activeOwner.id===otherOwner.id?reply({id:otherId,version:1,draft:draft(otherTitle)}):reply({error:'not_found'},404);
      for(const base of [detail,otherDetail]){
        if(path===base+'/previews')return reply({previews:[]});
        if(path===base+'/orders')return reply({order:null});
        if(path===base+'/publication')return reply({state:'not-published',entitled:false});
      }
      return reply({},404);
    }
    if(path===detail&&req.method()==='PUT'&&activeOwner.id===owner.id){
      const sent=req.postDataJSON() as Sent;writes.push(structuredClone(sent));
      if(sent.version!==version)return reply({error:'version_conflict',...own()},409);
      arrived.release();await held.promise;
      // The fictional old owner request was accepted or rejected independently
      // before the browser's simulated current account switch.
      if(mode==='conflict'){version++;saved=draft(remoteAgain);return reply({error:'version_conflict',...own()},409);}
      version++;saved=structuredClone(sent.draft);accepted.push({version,draft:structuredClone(saved)});
      return reply(own());
    }
    unexpected.push(req.method()+' '+path);return reply({},404);
  });
  await page.goto('/app/?invitation='+id);
  await expect(page.locator('#draft-form [name=title]')).toHaveValue(initial);
  await expect(page.locator('#save-state')).toHaveText('Saved');
  // Existing owner has a newer stored version before ordinary autosave.
  version++;saved=draft(remote);
  await page.locator('#draft-form [name=title]').fill(local);
  await expect(page.locator('#conflict')).toBeVisible();
  await expect(page.locator('#save-state')).toHaveText('Resolve conflict');
  expect(writes.map(x=>[x.version,x.draft.title])).toEqual([[1,local]]);
  expect(accepted).toEqual([]);
  return {held,arrived,writes,accepted,unexpected,pageErrors,failAgain:()=>{mode='conflict';},
    switchOwner:()=>{activeOwner=otherOwner;},saved:()=>({version,draft:structuredClone(saved)})};
}
test.use({serviceWorkers:'block',reducedMotion:'reduce',timezoneId:'Asia/Kolkata'});
const overwrite=(page:Page)=>page.getByRole('button',{name:'Save my edits over it',exact:true});
const save=(page:Page)=>page.locator('#save-state');
const conflict=(page:Page)=>page.locator('#conflict');
async function confirmOverwrite(page:Page,accept:boolean){
  const button=overwrite(page);await button.focus();await expect(button).toBeFocused();
  page.once('dialog',async d=>{expect(d.type()).toBe('confirm');expect(d.message()).toContain('whole invitation');if(accept)await d.accept();else await d.dismiss();});
  await button.press('Enter');
}

test('Confirmed conflict overwrite keeps keyboard focus on visible save receipt while ACK is held and after success',async({page})=>{
  const f=await fixture(page);
  try{
    await confirmOverwrite(page,true);await f.arrived.promise;
    await expect(conflict(page)).toBeHidden();await expect(save(page)).toHaveText('Saving…');
    // The invoking destructive choice disappears; the existing receipt is the
    // actionable contextual focus target, not body or an unrelated control.
    await expect(save(page)).toBeFocused();
    expect(f.writes.map(x=>[x.version,x.draft.title])).toEqual([[1,local],[2,local]]);
    expect(f.accepted).toEqual([]);
    f.held.release();
    await expect(save(page)).toHaveText('Saved');
    await expect(save(page)).toBeFocused();
    expect(f.accepted.map(x=>[x.version,x.draft.title])).toEqual([[3,local]]);
    expect(f.saved().draft.title).toBe(local);
    expect(f.unexpected).toEqual([]);expect(f.pageErrors).toEqual([]);
  }finally{f.held.release();}
});

test('A repeated overwrite conflict returns keyboard focus to current conflict heading without another write',async({page})=>{
  const f=await fixture(page);f.failAgain();
  try{
    await confirmOverwrite(page,true);await f.arrived.promise;f.held.release();
    await expect(conflict(page)).toBeVisible();
    await expect(save(page)).toHaveText('Resolve conflict');
    await expect(page.locator('#conflict-title')).toBeFocused();
    await expect(page.locator('#draft-form [name=title]')).toHaveValue(local);
    await expect(page.locator('#conflict-saved-text')).toHaveValue(remoteAgain);
    expect(f.writes.map(x=>[x.version,x.draft.title])).toEqual([[1,local],[2,local]]);
    expect(f.saved().version).toBe(3);expect(f.accepted).toEqual([]);
    expect(f.unexpected).toEqual([]);expect(f.pageErrors).toEqual([]);
  }finally{f.held.release();}
});

test('Refusing the destructive overwrite leaves the original conflict and keyboard choice intact',async({page})=>{
  const f=await fixture(page);
  try{
    await confirmOverwrite(page,false);
    await expect(overwrite(page)).toBeEnabled();await expect(overwrite(page)).toBeFocused();
    await expect(conflict(page)).toBeVisible();await expect(save(page)).toHaveText('Resolve conflict');
    await expect(page.locator('#draft-form [name=title]')).toHaveValue(local);
    expect(f.writes.map(x=>[x.version,x.draft.title])).toEqual([[1,local]]);
    expect(f.saved().draft.title).toBe(remote);expect(f.accepted).toEqual([]);
    expect(f.unexpected).toEqual([]);expect(f.pageErrors).toEqual([]);
  }finally{f.held.release();}
});

test('Late old-account overwrite ACK cannot steal the keyboard focus of the newly selected owner',async({page})=>{
  const f=await fixture(page);
  try{
    await confirmOverwrite(page,true);await f.arrived.promise;
    f.switchOwner();await page.evaluate(()=>window.dispatchEvent(new Event('focus')));
    const second=page.getByRole('button',{name:otherTitle,exact:true});
    await expect(second).toBeVisible();await second.press('Enter');
    await expect(page.locator('#draft-form [name=title]')).toHaveValue(otherTitle);
    const title=page.locator('#draft-form [name=title]');await title.focus();await expect(title).toBeFocused();
    const response=page.waitForResponse(r=>r.request().method()==='PUT'&&new URL(r.url()).pathname===detail);
    f.held.release();expect((await response).status()).toBe(200);
    await page.evaluate(()=>new Promise<void>(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r()))));
    await expect(title).toBeFocused();await expect(title).toHaveValue(otherTitle);
    await expect(conflict(page)).toBeHidden();await expect(save(page)).toHaveText('Saved');
    expect(f.writes.map(x=>[x.version,x.draft.title])).toEqual([[1,local],[2,local]]);
    expect(f.accepted.map(x=>[x.version,x.draft.title])).toEqual([[3,local]]);
    expect(f.unexpected).toEqual([]);expect(f.pageErrors).toEqual([]);
  }finally{f.held.release();}
});
