import assert from 'node:assert/strict';
import {test} from 'node:test';
import {chromium, expect} from '@playwright/test';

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
const DATE='Add an event date before entering a time.';
const CDATE='Add a date for this ceremony time.';
const CZONE='Add a named time zone for this ceremony time.';
const ZONE='Choose a supported named time zone, such as Asia/Kolkata or UTC.';
for(const width of [320,390,1440]){
 test('event complete time without date: '+width+'px',{timeout:90000},async t=>{
  const ctx=await open(t,width),{page,title,status,preview,signIn}=ctx;
  const date=page.locator('#guest-form [name=eventDate]'),time=page.locator('#guest-form [name=eventTime]');
  const before=await read(page);await time.fill('10:30');
  const observed=await invalidState(ctx,before,[date,time]);
  assert.equal(observed.pre[1].value,'10:30');assert.equal(observed.pre[1].nativeBad,false);
  await date.fill('2028-02-29');
  await expect.poll(async()=> (await read(page)).draft.eventDate).toBe('2028-02-29');
  await expect(status).toHaveText(saved);await expect(signIn).toBeEnabled();
  const corrected=await fieldState(date),after=await read(page);
  assert.equal(after.id,before.id);assert.equal(after.version,before.version+1);assert.equal(after.draft.eventTime,'10:30');
  await preview.click();await expect(page.locator('#guest-preview')).toBeVisible();
  await page.reload();await expect(title).toHaveValue(before.draft.title);await expect(date).toHaveValue('2028-02-29');await expect(time).toHaveValue('10:30');assert.deepEqual(await read(page),after);
  traces(ctx);
  t.diagnostic(JSON.stringify({width,font:ctx.font,observed,corrected,versionBefore:before.version,versionAfter:after.version,trace:{outside:ctx.outside,writes:ctx.writes,unknown:ctx.unknown,errors:ctx.errors}}));
  assert.ok(described(observed.pre[0],DATE)&&described(observed.after[0],DATE)&&observed.after[0].focused&&observed.after[0].inViewport&&corrected.invalid!=='true'&&!described(corrected,DATE),'event date must carry associated correction and focus; valid correction clears it');
 });
 test('ceremony complete time without date or named zone; correction and reload: '+width+'px',{timeout:90000},async t=>{
  const ctx=await open(t,width),{page,title,status,preview,signIn}=ctx;
  await page.locator('#guest-add-ceremony').click();
  const name=page.getByLabel('Ceremony 1 name',{exact:true}),date=page.getByLabel('Ceremony 1 date',{exact:true}),time=page.getByLabel('Ceremony 1 time',{exact:true}),zone=page.getByLabel('Ceremony 1 time zone',{exact:true});
  await name.fill('Fictional local ceremony');await expect.poll(async()=> (await read(page)).draft.ceremonies[0]?.title).toBe('Fictional local ceremony');await expect(status).toHaveText(saved);
  const before=await read(page);await time.fill('18:15');
  const missingBoth=await invalidState(ctx,before,[date,zone,time]);
  assert.equal(missingBoth.pre[2].value,'18:15');assert.equal(missingBoth.pre[2].nativeBad,false);
  await date.fill('2028-03-01');
  const missingZone=await invalidState(ctx,before,[date,zone,time]);
  await zone.fill('Invalid/Zone');
  const invalidZone=await invalidState(ctx,before,[date,zone,time]);
  await zone.fill('Asia/Kolkata');
  await expect.poll(async()=> (await read(page)).draft.ceremonies[0].timeZone).toBe('Asia/Kolkata');await expect(status).toHaveText(saved);await expect(signIn).toBeEnabled();
  const corrected=await Promise.all([date,zone].map(fieldState)),after=await read(page);
  assert.equal(after.id,before.id);assert.equal(after.version,before.version+1);assert.equal(after.draft.ceremonies[0].id,before.draft.ceremonies[0].id);assert.equal(after.draft.ceremonies[0].date,'2028-03-01');assert.equal(after.draft.ceremonies[0].time,'18:15');
  await preview.click();await expect(page.locator('#guest-preview')).toBeVisible();
  await page.reload();await expect(title).toHaveValue(before.draft.title);await expect(date).toHaveValue('2028-03-01');await expect(time).toHaveValue('18:15');await expect(zone).toHaveValue('Asia/Kolkata');assert.deepEqual(await read(page),after);
  traces(ctx);
  t.diagnostic(JSON.stringify({width,font:ctx.font,missingBoth,missingZone,invalidZone,corrected,versionBefore:before.version,versionAfter:after.version,trace:{outside:ctx.outside,writes:ctx.writes,unknown:ctx.unknown,errors:ctx.errors}}));
  assert.ok(described(missingBoth.pre[0],CDATE)&&described(missingBoth.pre[1],CZONE)&&described(missingBoth.after[0],CDATE)&&described(missingBoth.after[1],CZONE)&&missingBoth.after[0].focused&&missingBoth.after[0].inViewport&&missingZone.pre[0].invalid!=='true'&&described(missingZone.pre[1],CZONE)&&missingZone.after[1].focused&&described(invalidZone.pre[1],ZONE)&&described(invalidZone.after[1],ZONE)&&invalidZone.after[1].focused&&invalidZone.after[1].inViewport&&corrected.every(s=>s.invalid!=='true'),'ceremony date and named zone must carry distinct associated correction and focus; valid correction clears both');
 });
}
