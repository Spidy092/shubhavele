import {expect,test,type Page} from '@playwright/test';
const localDraftKey='shubhavele:guest:naadu:v1';

async function guest(page:Page){
  const outbound:string[]=[];
  const writes:string[]=[];
  await page.context().route('**/*',async route=>{
    const r=route.request(),u=new URL(r.url());
    if(!['127.0.0.1',''].includes(u.hostname)){
      outbound.push(u.origin);return route.abort();
    }
    if(u.pathname.startsWith('/api/')){
      if(!['GET','HEAD'].includes(r.method()))writes.push(r.method()+' '+u.pathname);
      const json=(data:unknown,status=200)=>route.fulfill({status,contentType:'application/json',body:JSON.stringify(data)});
      if(u.pathname==='/api/auth/capabilities')return json({password:true,google:false});
      if(u.pathname==='/api/auth/get-session')return json({user:null,session:null});
      if(u.pathname==='/api/templates')return json({templates:[{id:'naadu',name:'Naadu'}],checkoutEnabled:false,sharedPreviewsEnabled:false});
      return json({error:'not_found'},404);
    }
    return route.continue();
  });
  await page.goto('/app/?template=naadu');
  await expect(page.getByRole('heading',{name:'Create your invitation'})).toBeVisible();
  await expect(page.locator('#guest-sign-in')).toBeVisible();
  return {outbound,writes};
}

for(const capability of ['blocked-storage','missing-locks'] as const){
  test(capability+': preview works in memory, no implied save and no account write', async({page})=>{
    await page.addInitScript(mode=>{
      if(mode==='blocked-storage')Object.defineProperty(window,'localStorage',{get(){throw new DOMException('synthetic denied storage','SecurityError');}});
      else Object.defineProperty(navigator,'locks',{value:undefined});
    },capability);
    const trace=await guest(page);
    const title=page.locator('#guest-title');
    const button=page.locator('#guest-sign-in');
    await expect(page.locator('#guest-save-status')).toHaveText(/Preview only.*Refreshing or closing this tab will discard your edits/);
    await expect(button).toBeEnabled();
    await title.fill('Local-only Kannada ಕನ್ನಡ');
    await expect(page.locator('#guest-save-status')).toHaveText(/Preview only.*Not saved.*Refreshing or closing this tab will discard your edits/);
    await expect(button).toBeDisabled();
    await expect(page.locator('#guest-account-note')).toContainText('This browser can’t keep these edits for account saving.');
    await expect(page.locator('#guest-claim')).toBeHidden();
    await page.getByRole('button',{name:'Preview invitation',exact:true}).click();
    const preview=page.frameLocator('#guest-preview');
    await expect(preview.getByText('Local-only Kannada ಕನ್ನಡ',{exact:true})).toBeVisible();
    await page.reload();
    await expect(page.getByRole('heading',{name:'Create your invitation'})).toBeVisible();
    await expect(title).toHaveValue('');
    await expect(page.locator('#guest-save-status')).toHaveText(/Preview only.*Refreshing or closing this tab will discard your edits/);
    expect(trace.writes).toEqual([]);
    expect(trace.outbound).toEqual([]);
  });
}
test('normal browser: latest text survives reload locally and stays unsent until account action',async({page})=>{
  const trace=await guest(page);
  const title=page.locator('#guest-title');
  await title.fill('Last confirmed browser storage');
  await expect(page.locator('#guest-save-status')).toHaveText('Saved on this device');
  expect(await page.evaluate(key=>JSON.parse(localStorage.getItem(key)!).draft.title,localDraftKey)).toBe('Last confirmed browser storage');
  await page.reload();
  await expect(title).toHaveValue('Last confirmed browser storage');
  await expect(page.locator('#guest-sign-in')).toBeEnabled();
  expect(trace.writes).toEqual([]);
  expect(trace.outbound).toEqual([]);
});

async function refuseGuestDraftWrites(page:Page,hidePrevious=false){
  await page.evaluate(({key,hidePrevious})=>{
    const write=Storage.prototype.setItem,read=Storage.prototype.getItem;
    let faulted=false;
    Storage.prototype.setItem=function(name,value){
      if(name===key){faulted=true;throw new DOMException('Synthetic quota exhaustion','QuotaExceededError');}
      return write.call(this,name,value);
    };
    Storage.prototype.getItem=function(name){
      if(name===key&&faulted&&hidePrevious)throw new DOMException('Synthetic storage denial','SecurityError');
      return read.call(this,name);
    };
  },{key:localDraftKey,hidePrevious});
}

test('a late quota rejection explains that the known last saved version will return on refresh',async({page})=>{
  const trace=await guest(page);
  const title=page.locator('#guest-title');
  await title.fill('Previously saved guest draft');
  await expect(page.locator('#guest-save-status')).toHaveText('Saved on this device');
  const previous=await page.evaluate(key=>localStorage.getItem(key),localDraftKey);
  expect(previous).toContain('Previously saved guest draft');

  await refuseGuestDraftWrites(page);
  await title.fill('New preview text unsaved ಕನ್ನಡ');
  await expect(page.locator('#guest-save-status')).toHaveText('Latest changes not saved');
  await expect(page.locator('#guest-error')).toContainText('The last saved version is still on this device. If you refresh now, your latest edits won’t be included.');
  await expect(page.locator('#guest-sign-in')).toBeDisabled();
  await expect(page.locator('#guest-claim')).toBeHidden();
  await page.getByRole('button',{name:'Preview invitation',exact:true}).click();
  await expect(page.frameLocator('#guest-preview').getByText('New preview text unsaved ಕನ್ನಡ',{exact:true})).toBeVisible();
  expect(await page.evaluate(key=>localStorage.getItem(key),localDraftKey)).toBe(previous);
  await page.reload();
  await expect(title).toHaveValue('Previously saved guest draft');
  await expect(page.locator('#guest-sign-in')).toBeEnabled();
  expect(trace.writes).toEqual([]);
  expect(trace.outbound).toEqual([]);
});

for(const prior of ['no-saved-copy','cannot-recheck-copy'] as const){
  test(prior+': a quota rejection does not promise a previous snapshot',async({page})=>{
    const trace=await guest(page);
    const title=page.locator('#guest-title');
    if(prior==='cannot-recheck-copy'){
      await title.fill('A previous title');
      await expect(page.locator('#guest-save-status')).toHaveText('Saved on this device');
    }
    await refuseGuestDraftWrites(page,prior==='cannot-recheck-copy');
    await title.fill('Unconfirmed current edits');
    await expect(page.locator('#guest-save-status')).toHaveText('Latest changes not saved');
    await expect(page.locator('#guest-error')).toHaveText('Couldn’t save these details to the browser.');
    await expect(title).toHaveValue('Unconfirmed current edits');
    await expect(page.locator('#guest-sign-in')).toBeDisabled();
    expect(trace.writes).toEqual([]);
    expect(trace.outbound).toEqual([]);
  });
}
