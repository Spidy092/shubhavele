import {expect,test,type Page} from '@playwright/test';

const key='shubhavele:guest:naadu:v1';
const readDraft=(page:Page)=>page.evaluate(key=>JSON.parse(localStorage.getItem(key)||'null'),key);
const timing=(page:Page,kind:string)=>kind==='event-date'?page.locator('#guest-form [name=eventDate]'):
 kind==='event-time'?page.locator('#guest-form [name=eventTime]'):
 page.getByLabel('Ceremony 1 '+(kind==='ceremony-date'?'date':'time'),{exact:true});
const value=(row:any,kind:string)=>kind==='event-date'?row.draft.eventDate:kind==='event-time'?row.draft.eventTime:row.draft.ceremonies[0][kind==='ceremony-date'?'date':'time'];
const native=(input:any)=>input.evaluate((el:HTMLInputElement)=>({value:el.value,badInput:el.validity.badInput}));

async function openGuest(page:Page){
 const mutations:string[]=[],outside:string[]=[];
 await page.setViewportSize({width:390,height:844});
 await page.context().route('**/*',async route=>{
  const req=route.request(),u=new URL(req.url());
  if(u.hostname!=='127.0.0.1'){outside.push(u.origin);return route.abort();}
  if(['image','media'].includes(req.resourceType())||/\.(?:mp3|wav|ogg|m4a)$/i.test(u.pathname))return route.abort();
  if(!u.pathname.startsWith('/api/'))return route.continue();
  if(req.method()!=='GET')mutations.push(req.method()+' '+u.pathname);
  const data=u.pathname==='/api/auth/capabilities'?{google:false,password:true}:
   u.pathname==='/api/auth/get-session'?null:
   u.pathname==='/api/templates'?{templates:[{id:'naadu',name:'Naadu'}],invitationCreateIntentVersion:1}:{error:'not_found'};
  return route.fulfill({status:data&&'error' in data?404:200,contentType:'application/json',body:JSON.stringify(data)});
 });
 await page.goto('/app/?template=naadu');await expect(page.locator('#guest-workspace')).toBeVisible();await expect(page.locator('#guest-sign-in')).toBeVisible();
 await page.locator('#guest-title').fill('Fictional local timing draft');await expect.poll(async()=> (await readDraft(page))?.draft?.title).toBe('Fictional local timing draft');
 await expect(page.locator('#guest-save-status')).toHaveText('Saved on this device');
 return {mutations,outside};
}
async function seed(page:Page,kind:string){
 const date='2027-02-03',time='09:30';
 if(kind.startsWith('event')){
  await page.locator('#guest-form [name=eventDate]').fill(date);
  await expect.poll(async()=> (await readDraft(page)).draft.eventDate).toBe(date);
  if(kind==='event-time'){
   await page.locator('#guest-form [name=eventTime]').fill(time);await expect.poll(async()=> (await readDraft(page)).draft.eventTime).toBe(time);
  }
 }else{
  await page.locator('#guest-add-ceremony').click();
  await page.getByLabel('Ceremony 1 name',{exact:true}).fill('Fictional first ceremony');
  await page.getByLabel('Ceremony 1 date',{exact:true}).fill(date);
  await expect.poll(async()=> (await readDraft(page)).draft.ceremonies[0].date).toBe(date);
  if(kind==='ceremony-time'){
   await page.getByLabel('Ceremony 1 time zone',{exact:true}).fill('Asia/Kolkata');
   await page.getByLabel('Ceremony 1 time',{exact:true}).fill(time);
   await expect.poll(async()=> (await readDraft(page)).draft.ceremonies[0].time).toBe(time);
  }
  await page.locator('#guest-add-ceremony').click();await page.getByLabel('Ceremony 2 name',{exact:true}).fill('Fictional second ceremony');
  await expect.poll(async()=> (await readDraft(page)).draft.ceremonies[1].title).toBe('Fictional second ceremony');
 }
 await expect(page.locator('#guest-save-status')).toHaveText('Saved on this device');const before=await readDraft(page);
 await expect(timing(page,kind)).toHaveValue(value(before,kind));return before;
}

for(const kind of ['event-date','event-time','ceremony-date','ceremony-time'])test('ordinary local Naadu '+kind+' incomplete native segment cannot erase saved draft',async({page})=>{
 test.setTimeout(60000);const {mutations,outside}=await openGuest(page),before=await seed(page,kind),input=timing(page,kind);
 await input.focus();await input.press('Delete');expect(await native(input)).toEqual({value:'',badInput:true});
 await page.waitForTimeout(600);const afterPartial=await readDraft(page);
 console.log(kind+' partial: version '+afterPartial.version+' value '+JSON.stringify(value(afterPartial,kind)));
 expect(afterPartial).toEqual(before);
 await expect(input).toHaveAttribute('aria-invalid','true');await expect(page.locator('#guest-save-status')).toHaveText('Latest changes not saved');await expect(page.locator('#guest-sign-in')).toBeDisabled();
 await page.getByRole('button',{name:'Preview invitation'}).click();await expect(page.locator('#guest-preview')).toBeHidden();await expect(input).toBeFocused();
 if(kind.startsWith('ceremony')){
  await page.locator('#guest-add-ceremony').click();await page.waitForTimeout(400);await expect(page.locator('#guest-ceremonies li')).toHaveCount(2);expect(await readDraft(page)).toEqual(before);await expect(input).toBeFocused();
  await page.getByRole('button',{name:'Move up ceremony 2',exact:true}).click();await page.waitForTimeout(400);expect(await readDraft(page)).toEqual(before);await expect(input).toBeFocused();
  await page.getByRole('button',{name:'Remove ceremony 2',exact:true}).click();await page.waitForTimeout(400);await expect(page.locator('#guest-ceremonies li')).toHaveCount(2);expect(await readDraft(page)).toEqual(before);await expect(input).toBeFocused();
 }
 const corrected=kind.endsWith('date')?'2028-02-29':'10:45';await input.fill(corrected);await expect(input).not.toHaveAttribute('aria-invalid','true');
 await expect.poll(async()=>value(await readDraft(page),kind)).toBe(corrected);await expect(page.locator('#guest-save-status')).toHaveText('Saved on this device');const good=await readDraft(page);
 expect(good.id).toBe(before.id);expect(good.version).toBe(before.version+1);await page.reload();await expect(timing(page,kind)).toHaveValue(corrected);
 await timing(page,kind).fill('');await expect.poll(async()=>value(await readDraft(page),kind)).toBe('');const cleared=await readDraft(page);
 expect(cleared.id).toBe(before.id);expect(cleared.version).toBe(good.version+1);expect(await native(timing(page,kind))).toEqual({value:'',badInput:false});
 await expect(page.locator('#guest-sign-in')).toBeEnabled();expect(mutations).toEqual([]);expect(outside).toEqual([]);
});

test('older local Web Lock save completion does not acknowledge later incomplete native time',async({page})=>{
 test.setTimeout(60000);const {mutations,outside}=await openGuest(page),before=await seed(page,'event-time'),input=timing(page,'event-time'),status=page.locator('#guest-save-status');
 await page.evaluate(key=>new Promise<void>(resolve=>{void navigator.locks.request(key,{mode:'exclusive'},async()=>{await new Promise<void>(release=>{(window as any).releaseFixtureLock=release;resolve();});});}),key);
 try{
  await page.locator('#guest-title').fill('Fictional earlier queued title');
  await page.waitForFunction(async key=>((await navigator.locks.query()).pending??[]).some(x=>x.name===key),key);
  await input.focus();await input.press('Delete');expect(await native(input)).toEqual({value:'',badInput:true});
  await status.evaluate(el=>{(window as any).fixtureReceipts=[];new MutationObserver(()=> (window as any).fixtureReceipts.push(el.textContent)).observe(el,{childList:true,subtree:true,characterData:true});});
 }finally{await page.evaluate(()=> (window as any).releaseFixtureLock?.());}
 await expect.poll(async()=> (await readDraft(page)).draft.title).toBe('Fictional earlier queued title');
 await page.waitForTimeout(600);const stored=await readDraft(page),receipts=await page.evaluate(()=> (window as any).fixtureReceipts);
 console.log('held local ACK value='+JSON.stringify(stored.draft.eventTime)+' version='+stored.version+' receipts='+JSON.stringify(receipts));
 expect(stored.draft.eventTime).toBe('09:30');expect(stored.version).toBe(before.version+1);expect(receipts).not.toContain('Saved on this device');await expect(status).toHaveText('Latest changes not saved');await expect(page.locator('#guest-sign-in')).toBeDisabled();
 await input.fill('10:45');await expect.poll(async()=> (await readDraft(page)).draft.eventTime).toBe('10:45');await expect(status).toHaveText('Saved on this device');expect((await readDraft(page)).version).toBe(stored.version+1);
 expect(mutations).toEqual([]);expect(outside).toEqual([]);
});
