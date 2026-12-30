import assert from 'node:assert/strict';
import {test} from 'node:test';
import {chromium,expect} from '@playwright/test';

const origin='http://127.0.0.1:4322',key='shubhavele:guest:naadu:v1';
const saved='Saved on this device',unsaved='Latest changes not saved';
const read=page=>page.evaluate(key=>JSON.parse(localStorage.getItem(key)||'null'),key);
const message=max=>'Use readable text up to '+max+' characters; remove unsupported control characters.';
async function open(t,width){
 const browser=await chromium.launch({headless:true,args:['--no-sandbox','--mute-audio','--blink-settings=defaultFontSize='+(width<500?32:16)]});t.after(()=>browser.close());
 const ctx=await browser.newContext({viewport:{width,height:844},serviceWorkers:'block'});t.after(()=>ctx.close());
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
 await page.goto(origin+'/app/?template=naadu');await expect(page.locator('#guest-workspace')).toBeVisible();
 await expect(page.locator('#guest-sign-in')).toBeVisible();
 const title=page.locator('#guest-title'),status=page.locator('#guest-save-status');
 await title.fill('Fictional initial title');await expect(status).toHaveText(saved);
 await page.locator('#guest-add-section').click();await expect(status).toHaveText(saved);
 await page.locator('#guest-add-ceremony').click();await expect(status).toHaveText(saved);
 const font=await page.evaluate(()=>{const probe=document.createElement('span');probe.style.fontSize='medium';document.body.append(probe);const size=parseFloat(getComputedStyle(probe).fontSize);probe.remove();return size});
 assert.equal(font,width<500?32:16);
 const before=await read(page);assert.equal(before.draft.sections.length,1);assert.equal(before.draft.ceremonies.length,1);
 return {page,status,preview:page.locator('#guest-open-preview'),signIn:page.locator('#guest-sign-in'),font,outside,writes,unknown,errors};
}
const fieldState=el=>el.evaluate(e=>({nativeBad:e.validity.badInput,invalid:e.getAttribute('aria-invalid'),descriptions:(e.getAttribute('aria-describedby')||'').split(/\s+/).filter(Boolean).map(id=>document.getElementById(id)?.textContent.trim()||''),focused:e===document.activeElement,inViewport:e.getBoundingClientRect().bottom>0&&e.getBoundingClientRect().top<innerHeight}));
const described=(state,max)=>state.invalid==='true'&&state.descriptions.includes(message(max));
function fields(page){return [
 ['title',page.locator('#guest-title'),160,d=>d.title],
 ['celebrants',page.locator('#guest-form').getByLabel('Names',{exact:true}),180,d=>d.celebrants],
 ['venue',page.locator('#guest-form').getByLabel('Venue',{exact:true}),260,d=>d.venue],
 ['description',page.locator('#guest-form').getByLabel('Welcome message',{exact:true}),1400,d=>d.description],
 ['section title',page.locator('#guest-form').getByLabel('Section 1 title',{exact:true}),160,d=>d.sections[0].title],
 ['section text',page.locator('#guest-form').getByLabel('Section 1 text',{exact:true}),1500,d=>d.sections[0].text],
 ['ceremony name',page.locator('#guest-form').getByLabel('Ceremony 1 name',{exact:true}),160,d=>d.ceremonies[0].title],
 ['ceremony venue',page.locator('#guest-form').getByLabel('Ceremony 1 venue',{exact:true}),260,d=>d.ceremonies[0].venue]
]}
const invalid='Fictional inserted\u0001invalid';
async function rejectText(ctx,before,field){
 const {page,status,preview,signIn}=ctx;
 await field.fill(invalid);
 // Native browser field receives the invalid pasted/text input (not a forged
 // storage record or synthetic canonical response). Canonical rejects it.
 assert.equal(await field.inputValue(),invalid);
 await expect(status).toHaveText(unsaved);assert.deepEqual(await read(page),before);
 await expect(signIn).toBeDisabled();const pre=await fieldState(field);
 await preview.click();await expect(page.locator('#guest-preview')).toBeHidden();assert.deepEqual(await read(page),before);
 const after=await fieldState(field);assert.equal(await field.inputValue(),invalid);
 return {pre,after,message:await page.locator('#guest-error').textContent()};
}
function traces(ctx){for(const k of ['outside','writes','unknown','errors'])assert.deepEqual(ctx[k],[],k)}
for(const width of [320,1440])test('canonical guest text errors retain current draft and associate focused correction '+width+'px',{timeout:120000},async t=>{
 const ctx=await open(t,width),{page,status,preview,signIn}=ctx,observed=[];
 for(const [name,field,max,valueOf] of fields(page)){
  const before=await read(page),result=await rejectText(ctx,before,field);
  assert.equal(result.pre.nativeBad,false);assert.equal(result.after.nativeBad,false);
  const valid='Fictional valid '+name+' ಕನ್ನಡ';
  await field.fill(valid);
  await expect.poll(async()=>valueOf((await read(page)).draft)).toBe(valid);await expect(status).toHaveText(saved);await expect(signIn).toBeEnabled();
  const after=await read(page),corrected=await fieldState(field);
  assert.equal(after.id,before.id);assert.equal(after.version,before.version+1);assert.equal(after.draft.sections[0].id,before.draft.sections[0].id);assert.equal(after.draft.ceremonies[0].id,before.draft.ceremonies[0].id);
  observed.push({name,max,...result,corrected});
 }
 await preview.click();await expect(page.locator('#guest-preview')).toBeVisible();
 const final=await read(page);await page.reload();await expect(page.locator('#guest-title')).toHaveValue(final.draft.title);
 for(const [,field,,valueOf] of fields(page))await expect(field).toHaveValue(valueOf(final.draft));
 assert.deepEqual(await read(page),final);traces(ctx);
 t.diagnostic(JSON.stringify({width,font:ctx.font,observed}));
 for(const x of observed)assert.ok(described(x.pre,x.max)&&described(x.after,x.max)&&x.after.focused&&x.after.inViewport&&x.message===message(x.max)&&x.corrected.invalid!=='true'&&!described(x.corrected,x.max),x.name+' canonical correction association and focus');
});
test('two invalid text fields and existing missing date timing stay independently actionable',{timeout:90000},async t=>{
 const ctx=await open(t,390),{page,status,preview}=ctx;
 const name=page.locator('#guest-form').getByLabel('Names',{exact:true}),section=page.locator('#guest-form').getByLabel('Section 1 text',{exact:true}),date=page.locator('#guest-form').getByLabel('Date',{exact:true}),time=page.locator('#guest-form').getByLabel('Time',{exact:true});
 const before=await read(page);
 await name.fill(invalid);await expect(status).toHaveText(unsaved);
 await section.fill(invalid);await expect(status).toHaveText(unsaved);
 await time.fill('10:30');await expect(status).toHaveText(unsaved);
 assert.deepEqual(await read(page),before);
 await preview.click();await expect(page.locator('#guest-preview')).toBeHidden();
 const start=await Promise.all([name,section,date].map(fieldState));
 await name.fill('Fictional corrected names');await expect(status).toHaveText(unsaved);
 assert.deepEqual(await read(page),before);
 await preview.click();const next=await Promise.all([name,section,date].map(fieldState));
 await date.fill('2028-02-29');await expect(status).toHaveText(unsaved);
 await preview.click();const last=await Promise.all([name,section,date].map(fieldState));
 await section.fill('Fictional corrected section');await expect(status).toHaveText(saved);
 const after=await read(page);assert.equal(after.version,before.version+1);assert.equal(after.draft.eventDate,'2028-02-29');assert.equal(after.draft.eventTime,'10:30');assert.equal(after.draft.celebrants,'Fictional corrected names');assert.equal(after.draft.sections[0].text,'Fictional corrected section');
 await preview.click();await expect(page.locator('#guest-preview')).toBeVisible();traces(ctx);
 t.diagnostic(JSON.stringify({start,next,last}));
 assert.ok(described(start[0],180)&&described(start[1],1500)&&start[2].descriptions.includes('Add an event date before entering a time.')&&start[0].focused,'first invalid field focused and all three independently described');
 assert.ok(next[0].invalid!=='true'&&described(next[1],1500)&&next[2].focused&&next[2].descriptions.includes('Add an event date before entering a time.'),'corrected first field clears while native timing remains first');
 assert.ok(last[2].invalid!=='true'&&described(last[1],1500)&&last[1].focused,'corrected date clears, remaining text receives focus');
});
