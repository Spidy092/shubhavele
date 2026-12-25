import {expect,test,type Page} from '@playwright/test';

const key='shubhavele:guest:naadu:v1';
const readDraft=(page:Page)=>page.evaluate(key=>JSON.parse(localStorage.getItem(key)||'null'),key);

async function openGuest(page:Page){
  const mutations:string[]=[];
  await page.context().route('**/*',async route=>{
    const req=route.request(),u=new URL(req.url());
    if(u.hostname!=='127.0.0.1'&&u.protocol!=='about:'&&!(u.protocol==='blob:'&&u.pathname.startsWith('http://127.0.0.1:')))return route.abort();
    if(!u.pathname.startsWith('/api/'))return route.continue();
    if(req.method()!=='GET')mutations.push(u.pathname);
    const value=u.pathname==='/api/auth/capabilities'?{google:false,password:true}:
      u.pathname==='/api/auth/get-session'?null:
      u.pathname==='/api/templates'?{templates:[{id:'naadu',name:'Naadu'}],invitationCreateIntentVersion:1}:{error:'not_found'};
    return route.fulfill({status:value&&'error' in value?404:200,contentType:'application/json',body:JSON.stringify(value)});
  });
  await page.goto('/app/?template=naadu');
  await expect(page.locator('#guest-workspace')).toBeVisible();
  await expect(page.locator('#guest-sign-in')).toBeVisible();
  await page.locator('#guest-title').fill('Fictional original draft');
  await expect.poll(async()=> (await readDraft(page))?.draft?.title).toBe('Fictional original draft');
  await expect(page.locator('#guest-save-status')).toHaveText('Saved on this device');
  return mutations;
}

async function holdDraftLock(page:Page){
  await page.evaluate(key=>new Promise<void>(resolve=>{
    void navigator.locks.request(key,{mode:'exclusive'},async()=>{
      await new Promise<void>(release=>{
        (window as Window&{releaseGuestDiscardLock?:()=>void}).releaseGuestDiscardLock=release;
        resolve();
      });
    });
  }),key);
}
const releaseDraftLock=(page:Page)=>page.evaluate(()=> (window as Window&{releaseGuestDiscardLock?:()=>void}).releaseGuestDiscardLock?.());
const waitForDiscardQueued=(page:Page)=>page.waitForFunction(async key=>(await navigator.locks.query()).pending?.some(x=>x.name===key) ?? false,key);

test('confirmed local discard locks editing until browser storage acknowledges; cancel preserves and a later edit starts a fresh draft',async({page})=>{
  test.setTimeout(60000);
  const mutations=await openGuest(page),before=await readDraft(page);
  const title=page.locator('#guest-title'),discard=page.locator('#guest-discard');
  page.once('dialog',dialog=>dialog.dismiss());
  await discard.click();
  expect(await readDraft(page)).toEqual(before);
  await expect(title).toHaveValue('Fictional original draft');
  await expect(title).toBeEnabled();

  await holdDraftLock(page);
  try{
    page.once('dialog',dialog=>dialog.accept());
    await discard.click();
    await waitForDiscardQueued(page);
    // The old implementation leaves title editable, then silently persists a
    // queued edit even after the visible editor has been cleared by discard.
    await expect(title).toBeDisabled({timeout:3000});
    await expect(discard).toBeDisabled();
    await expect(page.locator('#guest-add-section')).toBeDisabled();
    await expect(page.locator('#guest-add-ceremony')).toBeDisabled();
    await expect(page.locator('#guest-open-preview')).toBeDisabled();
    await expect(page.locator('#guest-sign-in')).toBeDisabled();
    await expect(page.locator('#guest-save-status')).toHaveText('Discarding local draft…');
    expect(await readDraft(page)).toEqual(before);
  }finally{await releaseDraftLock(page);}
  await expect.poll(()=>readDraft(page)).toBeNull();
  await expect(title).toHaveValue('');
  await expect(title).toBeEnabled();
  await expect(discard).toBeDisabled();
  await expect(page.locator('#guest-save-status')).toHaveText('Nothing saved yet.');
  await page.reload();
  await expect(title).toHaveValue('');
  await title.fill('Fictional draft started after discard');
  await expect.poll(async()=> (await readDraft(page))?.draft?.title).toBe('Fictional draft started after discard');
  expect((await readDraft(page)).id).not.toBe(before.id);
  expect(mutations).toEqual([]);
});

test('a confirmed discard never deletes a different concurrent browser draft; reload recovers the changed record',async({page})=>{
  test.setTimeout(60000);
  const mutations=await openGuest(page),before=await readDraft(page),other=await page.context().newPage();
  await other.goto('/app/');
  await holdDraftLock(other);
  try{
    page.once('dialog',dialog=>dialog.accept());
    await page.locator('#guest-discard').click();
    await waitForDiscardQueued(page);
    // Another tab owns the real lock and writes a different revision before
    // releasing it. The discard has no authority to remove this new record.
    await other.evaluate(({key,before})=>{
      const next={...before,version:before.version+1,draft:{...before.draft,title:'Fictional changed draft in other tab'}};
      localStorage.setItem(key,JSON.stringify(next));
    },{key,before});
  }finally{await releaseDraftLock(other);}
  await expect(page.locator('#guest-error')).toContainText('The draft changed. Reload and check it before discarding.');
  await expect(page.locator('#guest-save-status')).toHaveText('Draft changed in another tab');
  await expect(page.locator('#guest-title')).toBeDisabled();
  const stored=await readDraft(page);
  expect(stored.version).toBe(before.version+1);
  expect(stored.draft.title).toBe('Fictional changed draft in other tab');
  await other.close();await page.reload();
  await expect(page.locator('#guest-title')).toHaveValue('Fictional changed draft in other tab');
  await expect(page.locator('#guest-title')).toBeEnabled();
  expect(mutations).toEqual([]);
});
