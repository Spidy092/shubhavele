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
  await expect(page.getByRole('heading',{name:'Start your invitation'})).toBeVisible();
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
    await expect(page.getByRole('heading',{name:'Start your invitation'})).toBeVisible();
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
