import {expect,test,type Page} from '@playwright/test';

const key='shubhavele:guest:naadu:v1',saving='Saving on this device…',saved='Saved on this device';
const readDraft=(page:Page)=>page.evaluate(key=>JSON.parse(localStorage.getItem(key)||'null'),key);
const waitPending=(page:Page,n:number)=>page.waitForFunction(({key,n})=>((navigator.locks.query()).then(q=>(q.pending??[]).filter(x=>x.name===key).length>=n)),{key,n});
async function queueLock(page:Page,name:string){
 await page.evaluate(({key,name})=>{
  const w=window as any;w.fixtureLockReleases??={};
  void navigator.locks.request(key,{mode:'exclusive'},async()=>{await new Promise<void>(release=>{w.fixtureLockReleases[name]=release;});});
 },{key,name});
}
const waitHeld=(page:Page,name:string)=>page.waitForFunction(name=>typeof (window as any).fixtureLockReleases?.[name]==='function',name);
const release=(page:Page,name:string)=>page.evaluate(name=>{const lock=(window as any).fixtureLockReleases?.[name];if(lock){delete (window as any).fixtureLockReleases[name];lock();}},name);

async function openGuest(page:Page){
 const writes:string[]=[],outside:string[]=[];
 await page.setViewportSize({width:390,height:844});
 await page.context().route('**/*',async route=>{
  const req=route.request(),u=new URL(req.url());
  if(u.hostname!=='127.0.0.1'){outside.push(u.origin);return route.abort();}
  if(['image','media'].includes(req.resourceType())||/\.(?:mp3|wav|ogg|m4a)$/i.test(u.pathname))return route.abort();
  if(!u.pathname.startsWith('/api/'))return route.continue();
  if(req.method()!=='GET')writes.push(req.method()+' '+u.pathname);
  const data=u.pathname==='/api/auth/capabilities'?{google:false,password:true}:
   u.pathname==='/api/auth/get-session'?null:
   u.pathname==='/api/templates'?{templates:[{id:'naadu',name:'Naadu'}],invitationCreateIntentVersion:1}:{error:'not_found'};
  return route.fulfill({status:data&&'error' in data?404:200,contentType:'application/json',body:JSON.stringify(data)});
 });
 await page.goto('/app/?template=naadu');await expect(page.locator('#guest-workspace')).toBeVisible();await expect(page.locator('#guest-sign-in')).toBeVisible();
 await page.locator('#guest-title').fill('Fictional first confirmed title');
 await expect.poll(async()=> (await readDraft(page))?.draft?.title).toBe('Fictional first confirmed title');
 await page.locator('#guest-celebrants').fill('Fictional first confirmed names');
 await expect.poll(async()=> (await readDraft(page))?.draft?.celebrants).toBe('Fictional first confirmed names');
 await expect(page.locator('#guest-save-status')).toHaveText(saved);return {writes,outside,before:await readDraft(page)};
}

test('valid local edit waiting on real Web Lock never claims new text already saved',async({page})=>{
 test.setTimeout(60000);const {writes,outside,before}=await openGuest(page),status=page.locator('#guest-save-status'),title=page.locator('#guest-title');
 await queueLock(page,'first');await waitHeld(page,'first');
 try{
  await title.fill('Fictional later title awaiting local storage');await waitPending(page,1);
  const observed=await readDraft(page);console.log('single pending status='+JSON.stringify(await status.textContent())+' persisted version='+observed.version+' title='+JSON.stringify(observed.draft.title));
  expect(observed).toEqual(before);await expect(status).toHaveText(saving);await expect(title).toBeEnabled();await expect(page.locator('#guest-sign-in')).toBeDisabled();
 }finally{await release(page,'first');}
 await expect.poll(async()=> (await readDraft(page)).draft.title).toBe('Fictional later title awaiting local storage');
 await expect(status).toHaveText(saved);const after=await readDraft(page);expect(after.version).toBe(before.version+1);expect(after.id).toBe(before.id);expect(after.draft.celebrants).toBe(before.draft.celebrants);
 await expect(page.locator('#guest-sign-in')).toBeEnabled();await page.reload();await expect(title).toHaveValue(after.draft.title);expect(await readDraft(page)).toEqual(after);expect(writes).toEqual([]);expect(outside).toEqual([]);
});

test('earlier valid local ACK cannot show Saved while newer snapshot waits on second real Web Lock',async({page})=>{
 test.setTimeout(60000);const {writes,outside,before}=await openGuest(page),status=page.locator('#guest-save-status'),title=page.locator('#guest-title'),names=page.locator('#guest-celebrants');
 let secondQueued=false;
 await queueLock(page,'first');await waitHeld(page,'first');
 try{
  await title.fill('Fictional earlier queued title');await waitPending(page,1);
  // The second fixture holder queues after first save, before later sequential
  // save can ask for the lock. This yields a real old ACK/new pending boundary.
  await queueLock(page,'second');secondQueued=true;await waitPending(page,2);
  await names.fill('Fictional newer queued names');
  expect(await readDraft(page)).toEqual(before);
  await status.evaluate(el=>{(window as any).localReceiptTransitions=[];new MutationObserver(()=> (window as any).localReceiptTransitions.push(el.textContent)).observe(el,{childList:true,subtree:true,characterData:true});});
  await release(page,'first');await waitHeld(page,'second');
  await expect.poll(async()=> (await readDraft(page)).draft.title).toBe('Fictional earlier queued title');
  await waitPending(page,1);
  const current=await readDraft(page),observedStatus=await status.textContent(),receipts=await page.evaluate(()=> (window as any).localReceiptTransitions);
  console.log('intermediate older ACK status='+JSON.stringify(observedStatus)+' version='+current.version+' title='+JSON.stringify(current.draft.title)+' names='+JSON.stringify(current.draft.celebrants)+' receipt transitions='+JSON.stringify(receipts));
  expect(current.version).toBe(before.version+1);expect(current.draft).toEqual({...before.draft,title:'Fictional earlier queued title'});
  expect(receipts).not.toContain(saved);await expect(status).toHaveText(saving);await expect(names).toHaveValue('Fictional newer queued names');await expect(names).toBeEnabled();await expect(page.locator('#guest-sign-in')).toBeDisabled();
 }finally{
  await release(page,'first');if(secondQueued){await waitHeld(page,'second');await release(page,'second');}
 }
 await expect.poll(async()=> (await readDraft(page)).draft.celebrants).toBe('Fictional newer queued names');
 await expect(status).toHaveText(saved);const after=await readDraft(page);expect(after.id).toBe(before.id);expect(after.version).toBe(before.version+2);
 expect(after.draft).toEqual({...before.draft,title:'Fictional earlier queued title',celebrants:'Fictional newer queued names'});
 await expect(page.locator('#guest-sign-in')).toBeEnabled();await page.reload();await expect(title).toHaveValue(after.draft.title);await expect(names).toHaveValue(after.draft.celebrants);expect(await readDraft(page)).toEqual(after);expect(writes).toEqual([]);expect(outside).toEqual([]);
});

test('newest invalid text awaiting earlier real Web Lock is actionable; correcting it cannot receive obsolete failure or Saved ACK',async({page})=>{
 test.setTimeout(60000);const {writes,outside,before}=await openGuest(page),status=page.locator('#guest-save-status'),title=page.locator('#guest-title'),names=page.locator('#guest-celebrants'),error=page.locator('#guest-error'),signIn=page.locator('#guest-sign-in');
 const invalid='Fictional invalid\u0001name',valid='Fictional corrected latest names';
 const message='Use readable text up to 180 characters; remove unsupported control characters.';
 const feedback=()=>names.evaluate(el=>({invalid:el.getAttribute('aria-invalid'),descriptions:(el.getAttribute('aria-describedby')||'').split(/\s+/).filter(Boolean).map(id=>document.getElementById(id)?.textContent.trim()||'')}));
 let secondQueued=false,firstObservation;
 await queueLock(page,'first');await waitHeld(page,'first');
 try{
  await title.fill('Fictional earlier valid title');await waitPending(page,1);
  await names.fill(invalid);expect(await names.inputValue()).toBe(invalid);
  await page.evaluate(()=>new Promise<void>(resolve=>requestAnimationFrame(()=>resolve())));
  // The older valid write must remain blocked; the newer invalid text must
  // already be correctable without waiting for unrelated storage I/O.
  expect(await readDraft(page)).toEqual(before);await expect(signIn).toBeDisabled();
  firstObservation={status:await status.textContent(),feedback:await feedback(),error:await error.textContent()};
  await queueLock(page,'second');secondQueued=true;await waitPending(page,2);
  await names.fill(valid);await expect(status).toHaveText(saving);
  await expect(names).not.toHaveAttribute('aria-invalid','true');
  await expect(error).not.toContainText('unsupported control characters');
  await status.evaluate(el=>{const w=window as any;w.localValidationTransitions=[];const err=document.getElementById('guest-error')!;
   const observe=()=>w.localValidationTransitions.push({status:el.textContent,error:err.textContent});
   const observer=new MutationObserver(observe);observer.observe(el,{childList:true,subtree:true,characterData:true});observer.observe(err,{childList:true,subtree:true,characterData:true});});
  await release(page,'first');await waitHeld(page,'second');
  await expect.poll(async()=> (await readDraft(page)).draft.title).toBe('Fictional earlier valid title');await waitPending(page,1);
  const intermediate=await readDraft(page),transitions=await page.evaluate(()=> (window as any).localValidationTransitions);
  console.log('invalid newest while prior held='+JSON.stringify(firstObservation)+' corrected later pending transitions='+JSON.stringify(transitions));
  expect(intermediate.version).toBe(before.version+1);expect(intermediate.draft).toEqual({...before.draft,title:'Fictional earlier valid title'});
  expect(transitions.every((x:any)=>x.status!==saved&&!x.error?.includes('unsupported control characters'))).toBe(true);
  await expect(status).toHaveText(saving);await expect(names).toHaveValue(valid);await expect(names).not.toHaveAttribute('aria-invalid','true');await expect(signIn).toBeDisabled();
 }finally{
  await release(page,'first');if(secondQueued){await waitHeld(page,'second');await release(page,'second');}
 }
 await expect.poll(async()=> (await readDraft(page)).draft.celebrants).toBe(valid);await expect(status).toHaveText(saved);
 const after=await readDraft(page);expect(after.id).toBe(before.id);expect(after.version).toBe(before.version+2);expect(after.draft).toEqual({...before.draft,title:'Fictional earlier valid title',celebrants:valid});
 await expect(signIn).toBeEnabled();await page.reload();await expect(names).toHaveValue(valid);expect(await readDraft(page)).toEqual(after);expect(writes).toEqual([]);expect(outside).toEqual([]);
 expect(firstObservation).toEqual({status:'Latest changes not saved',feedback:{invalid:'true',descriptions:[message]},error:message});
});

test('older real Web Lock ACK leaves latest invalid field actionable until valid correction',async({page})=>{
 test.setTimeout(60000);const {writes,outside,before}=await openGuest(page),status=page.locator('#guest-save-status'),title=page.locator('#guest-title'),names=page.locator('#guest-celebrants'),error=page.locator('#guest-error'),signIn=page.locator('#guest-sign-in');
 const invalid='Fictional invalid\u0001current',valid='Fictional corrected current names';
 const message='Use readable text up to 180 characters; remove unsupported control characters.';
 const expected=async()=>{
  await expect(status).toHaveText('Latest changes not saved');
  await expect(names).toHaveAttribute('aria-invalid','true');await expect(names).toHaveAccessibleDescription(message);
  await expect(error).toHaveText(message);await expect(signIn).toBeDisabled();
 };
 await queueLock(page,'first');await waitHeld(page,'first');
 try{
  await title.fill('Fictional previous valid title');await waitPending(page,1);
  await names.fill(invalid);await expect(names).toHaveValue(invalid);await expected();expect(await readDraft(page)).toEqual(before);
  await status.evaluate(el=>{const w=window as any;w.invalidReceiptTransitions=[];const observer=new MutationObserver(()=>w.invalidReceiptTransitions.push(el.textContent));observer.observe(el,{childList:true,subtree:true,characterData:true});});
 }finally{await release(page,'first');}
 await expect.poll(async()=> (await readDraft(page)).draft.title).toBe('Fictional previous valid title');
 const middle=await readDraft(page),transitions=await page.evaluate(()=> (window as any).invalidReceiptTransitions);
 expect(middle.version).toBe(before.version+1);expect(middle.draft).toEqual({...before.draft,title:'Fictional previous valid title'});
 expect(transitions).not.toContain(saved);expect(transitions).not.toContain(saving);await expected();
 await page.locator('#guest-open-preview').click();await expect(page.locator('#guest-preview')).toBeHidden();await expect(names).toBeFocused();expect(await readDraft(page)).toEqual(middle);
 await names.fill(valid);await expect.poll(async()=> (await readDraft(page)).draft.celebrants).toBe(valid);await expect(status).toHaveText(saved);
 const after=await readDraft(page);expect(after.id).toBe(before.id);expect(after.version).toBe(before.version+2);expect(after.draft).toEqual({...before.draft,title:'Fictional previous valid title',celebrants:valid});
 await expect(names).not.toHaveAttribute('aria-invalid','true');await expect(signIn).toBeEnabled();await page.reload();await expect(names).toHaveValue(valid);expect(await readDraft(page)).toEqual(after);expect(writes).toEqual([]);expect(outside).toEqual([]);
});

test('older local quota rejection cannot report newest valid pending edit as failed',async({page})=>{
 test.setTimeout(60000);const {writes,outside,before}=await openGuest(page),status=page.locator('#guest-save-status'),title=page.locator('#guest-title'),names=page.locator('#guest-celebrants'),error=page.locator('#guest-error'),signIn=page.locator('#guest-sign-in');
 const latestTitle='Fictional title across previous quota rejection', latestNames='Fictional newer names awaiting local write';
 const inject=()=>page.evaluate(key=>{
  const w=window as any;
  if(!w.fixtureQuotaOriginal){
   w.fixtureQuotaOriginal=Storage.prototype.setItem;
   Storage.prototype.setItem=function(k:string,v:string){
    if(this===localStorage&&k===key&&w.fixtureQuotaNext){w.fixtureQuotaNext=false;w.fixtureQuotaCount=(w.fixtureQuotaCount||0)+1;throw new DOMException('Fictional one-write quota failure','QuotaExceededError');}
    return w.fixtureQuotaOriginal.call(this,k,v);
   };
  }
  w.fixtureQuotaNext=true;
 },key);
 await queueLock(page,'first');await waitHeld(page,'first');let second=false,observed:any;
 try{
  await inject();await title.fill(latestTitle);await waitPending(page,1);
  await queueLock(page,'second');second=true;await waitPending(page,2);await names.fill(latestNames);
  expect(await readDraft(page)).toEqual(before);
  await release(page,'first');await waitHeld(page,'second');await waitPending(page,1);
  expect(await page.evaluate(()=> (window as any).fixtureQuotaCount)).toBe(1);
  expect(await readDraft(page)).toEqual(before);
  observed={status:await status.textContent(),errorVisible:await error.isVisible(),error:await error.textContent()};
  console.log('older quota/new pending actual '+JSON.stringify(observed));await expect(names).toHaveValue(latestNames);await expect(signIn).toBeDisabled();
 }finally{
  await release(page,'first');if(second){await waitHeld(page,'second');await release(page,'second');}
 }
 await expect.poll(async()=> (await readDraft(page)).draft.celebrants).toBe(latestNames);await expect(status).toHaveText(saved);
 const recovered=await readDraft(page);expect(recovered.version).toBe(before.version+1);expect(recovered.id).toBe(before.id);expect(recovered.draft).toEqual({...before.draft,title:latestTitle,celebrants:latestNames});
 await expect(error).toBeHidden();await expect(signIn).toBeEnabled();
 // A rejection of the actual newest edit still requires a truthful warning.
 await inject();await names.fill('Fictional genuinely failed newest names');
 await expect(status).toHaveText('Latest changes not saved');await expect(error).toContainText('Browser storage is full. The last saved version is still on this device.');await expect(signIn).toBeDisabled();expect(await readDraft(page)).toEqual(recovered);
 expect(await page.evaluate(()=> (window as any).fixtureQuotaCount)).toBe(2);
 await names.fill('Fictional exact recovery after current failure');await expect(status).toHaveText(saved);await expect(error).toBeHidden();
 const after=await readDraft(page);expect(after.id).toBe(before.id);expect(after.version).toBe(before.version+2);expect(after.draft).toEqual({...recovered.draft,celebrants:'Fictional exact recovery after current failure'});
 await page.reload();await expect(names).toHaveValue(after.draft.celebrants);expect(await readDraft(page)).toEqual(after);expect(writes).toEqual([]);expect(outside).toEqual([]);
 expect(observed).toEqual({status:saving,errorVisible:false,error:''});
});
