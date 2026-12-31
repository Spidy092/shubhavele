import assert from 'node:assert/strict';
import {test} from 'node:test';
import {chromium, expect} from '@playwright/test';
import {normalizeInvitation} from '../workers/shared/invitations.mjs';

const origin='http://127.0.0.1:4322', key='shubhavele:guest:naadu:v1';
const saved='Saved on this device', unsaved='Latest changes not saved';
const read=page=>page.evaluate(key=>JSON.parse(localStorage.getItem(key)||'null'),key);
async function open(t,width) {
 const browser=await chromium.launch({headless:true,args:['--mute-audio','--blink-settings=defaultFontSize='+(width<500?32:16)]});
 t.after(()=>browser.close());
 const ctx=await browser.newContext({viewport:{width,height:844},serviceWorkers:'block'});
 const page=await ctx.newPage(),outside=[],writes=[],unknown=[],errors=[];
 page.on('pageerror',e=>errors.push(e.message));
 await ctx.route('**/*',async route=>{
  const req=route.request(),u=new URL(req.url());
  if(u.origin!==origin){outside.push(u.origin);return route.abort();}
  if(req.method()!=='GET'){writes.push(req.method()+' '+u.pathname);return route.abort();}
  if(['image','media'].includes(req.resourceType())||/\.(?:mp3|wav|ogg|m4a)$/i.test(u.pathname))return route.abort();
  if(!u.pathname.startsWith('/api/'))return route.continue();
  const data=u.pathname==='/api/auth/capabilities'?{google:false,password:true}:
   u.pathname==='/api/auth/get-session'?null:
   u.pathname==='/api/templates'?{templates:[{id:'naadu',name:'Naadu'}],invitationCreateIntentVersion:1}:undefined;
  if(data===undefined){unknown.push(u.pathname);return route.abort();}
  return route.fulfill({status:200,contentType:'application/json',body:JSON.stringify(data)});
 });
 await page.goto(origin+'/app/?template=naadu');
 await expect(page.locator('#guest-workspace')).toBeVisible();
 await expect(page.locator('#guest-sign-in')).toBeVisible();
 const font=await page.evaluate(()=>{const probe=document.createElement('span');probe.style.fontSize='medium';document.body.append(probe);const size=parseFloat(getComputedStyle(probe).fontSize);probe.remove();return size;});
 assert.equal(font,width<500?32:16);
 const title=page.locator('#guest-title'), status=page.locator('#guest-save-status');
 await title.fill('Fictional local pairing draft');
 await expect.poll(async()=> (await read(page))?.draft?.title).toBe('Fictional local pairing draft');
 await expect(status).toHaveText(saved);
 return {page,title,status,preview:page.locator('#guest-open-preview'),signIn:page.locator('#guest-sign-in'),font,outside,writes,unknown,errors};
}
const fieldState=el=>el.evaluate(e=>({value:e.value,nativeBad:e.validity.badInput,invalid:e.getAttribute('aria-invalid'),descriptions:(e.getAttribute('aria-describedby')||'').split(/\s+/).filter(Boolean).map(id=>document.getElementById(id)?.textContent.trim()||''),focused:e===document.activeElement,inViewport:e.getBoundingClientRect().bottom>0&&e.getBoundingClientRect().top<innerHeight}));
const described=(state,text)=>state.invalid==='true'&&state.descriptions.includes(text);
async function invalidState(ctx,before,fields){
 const {page,status,preview,signIn}=ctx;
 await expect(status).toHaveText(unsaved);
 assert.deepEqual(await read(page),before,'semantic invalidity must retain exact storage');
 await expect(signIn).toBeDisabled();
 const pre=await Promise.all(fields.map(fieldState));
 await preview.click();await expect(page.locator('#guest-preview')).toBeHidden();
 const after=await Promise.all(fields.map(fieldState));
 assert.deepEqual(await read(page),before,'preview invalidity must retain exact storage');
 return {pre,after,message:await page.locator('#guest-error').textContent()};
}
function traces(ctx){for(const key of ['outside','writes','unknown','errors'])assert.deepEqual(ctx[key],[],key);}
const COMPLETE_DATE='Enter a valid date with a four-digit year (0001–9999), or leave it blank.';
const bad='10000-01-01', leap='2028-02-29';
for(const width of [390,1440]){
 test('complete invalid event date retains local draft and focuses canonical correction: '+width+'px',{timeout:90000},async t=>{
  const ctx=await open(t,width),{page,title,status,preview,signIn}=ctx;
  const date=page.locator('#guest-form [name=eventDate]');
  await date.fill('2027-12-31');await expect.poll(async()=> (await read(page)).draft.eventDate).toBe('2027-12-31');await expect(status).toHaveText(saved);
  const before=await read(page);
  assert.throws(()=>normalizeInvitation({...before.draft,eventDate:bad},{templateId:'naadu'}),'canonical date must reject five-digit year');
  await date.fill(bad);
  const observed=await invalidState(ctx,before,[date]);
  assert.equal(observed.pre[0].value,bad);assert.equal(observed.pre[0].nativeBad,false,'complete native value, not a segmented partial');
  await date.fill(leap);await expect.poll(async()=> (await read(page)).draft.eventDate).toBe(leap);await expect(status).toHaveText(saved);await expect(signIn).toBeEnabled();
  const corrected=await fieldState(date),after=await read(page);assert.equal(after.id,before.id);assert.equal(after.version,before.version+1);assert.equal(after.draft.title,before.draft.title);
  await preview.click();await expect(page.locator('#guest-preview')).toBeVisible();
  await page.reload();await expect(title).toHaveValue(before.draft.title);await expect(date).toHaveValue(leap);assert.deepEqual(await read(page),after);
  await date.fill('');await expect.poll(async()=> (await read(page)).draft.eventDate).toBe('');await expect(status).toHaveText(saved);
  const cleared=await read(page);assert.equal(cleared.id,before.id);assert.equal(cleared.version,after.version+1);
  await page.reload();await expect(date).toHaveValue('');await expect(title).toHaveValue(before.draft.title);assert.deepEqual(await read(page),cleared);
  traces(ctx);t.diagnostic(JSON.stringify({width,font:ctx.font,observed,corrected,versionBefore:before.version,versionAfter:after.version,versionCleared:cleared.version}));
  assert.ok(described(observed.pre[0],COMPLETE_DATE)&&described(observed.after[0],COMPLETE_DATE)&&observed.after[0].focused&&observed.after[0].inViewport&&corrected.invalid!=='true','complete event date must carry canonical correction and focus; corrected field clears guidance');
 });
 test('complete invalid ceremony date retains local ceremony identity and focuses canonical correction: '+width+'px',{timeout:90000},async t=>{
  const ctx=await open(t,width),{page,title,status,preview,signIn}=ctx;
  await page.locator('#guest-add-ceremony').click();
  const name=page.getByLabel('Ceremony 1 name',{exact:true}),date=page.getByLabel('Ceremony 1 date',{exact:true});
  await name.fill('Fictional local ceremony');await date.fill('2027-12-31');
  await expect.poll(async()=> (await read(page)).draft.ceremonies[0]?.date).toBe('2027-12-31');await expect(status).toHaveText(saved);
  const before=await read(page);assert.throws(()=>normalizeInvitation({...before.draft,ceremonies:[{...before.draft.ceremonies[0],date:bad}]},{templateId:'naadu'}),'canonical ceremony date must reject five-digit year');
  await date.fill(bad);
  const observed=await invalidState(ctx,before,[date]);assert.equal(observed.pre[0].value,bad);assert.equal(observed.pre[0].nativeBad,false,'complete native value, not a segmented partial');
  await date.fill(leap);await expect.poll(async()=> (await read(page)).draft.ceremonies[0]?.date).toBe(leap);await expect(status).toHaveText(saved);await expect(signIn).toBeEnabled();
  const corrected=await fieldState(date),after=await read(page);assert.equal(after.id,before.id);assert.equal(after.version,before.version+1);assert.equal(after.draft.ceremonies[0].id,before.draft.ceremonies[0].id);assert.equal(after.draft.ceremonies[0].title,'Fictional local ceremony');
  await preview.click();await expect(page.locator('#guest-preview')).toBeVisible();
  await page.reload();await expect(title).toHaveValue(before.draft.title);await expect(date).toHaveValue(leap);assert.deepEqual(await read(page),after);
  await date.fill('');await expect.poll(async()=> (await read(page)).draft.ceremonies[0]?.date).toBe('');await expect(status).toHaveText(saved);
  const cleared=await read(page);assert.equal(cleared.id,before.id);assert.equal(cleared.version,after.version+1);assert.equal(cleared.draft.ceremonies[0].id,before.draft.ceremonies[0].id);
  await page.reload();await expect(date).toHaveValue('');await expect(name).toHaveValue('Fictional local ceremony');assert.deepEqual(await read(page),cleared);
  traces(ctx);t.diagnostic(JSON.stringify({width,font:ctx.font,observed,corrected,versionBefore:before.version,versionAfter:after.version,versionCleared:cleared.version}));
  assert.ok(described(observed.pre[0],COMPLETE_DATE)&&described(observed.after[0],COMPLETE_DATE)&&observed.after[0].focused&&observed.after[0].inViewport&&corrected.invalid!=='true','complete ceremony date must carry canonical correction and focus; corrected field clears guidance');
 });
}
