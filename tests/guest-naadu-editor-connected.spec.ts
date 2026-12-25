import {test,expect,type Page} from '@playwright/test';
import {readFile,mkdir} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import path from 'node:path';

const repo=fileURLToPath(new URL('../',import.meta.url)),origin='https://fixture.invalid',key='shubhavele:guest:naadu:v1';
// Exact guest workspace source, imported real modules and actual text preview
// renderer. Auth/session is a fictional signed-out state; no external request,
// complete Astro rendering, account claim or publication is simulated.
async function open(page:Page){
 const astro=await readFile(path.join(repo,'src/pages/app/index.astro'),'utf8');
 const start=astro.indexOf('<section id="guest-workspace"'),end=astro.indexOf('<section id="auth"',start);
 expect(start).toBeGreaterThanOrEqual(0);expect(end).toBeGreaterThan(start);
 const markup=astro.slice(start,end).replace('id="guest-workspace"','id="guest-workspace" data-session-state="signed-out"');
 const html='<!doctype html><html lang="en"><head><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/src/styles/base.css"><link rel="stylesheet" href="/public/app/studio.css"></head><body><main class="studio-main">'+markup+'<section id="auth" hidden></section></main><script type="module" src="/src/studio/guest-naadu.js"></script></body></html>';
 const errors:string[]=[],writes:string[]=[];
 page.on('pageerror',e=>errors.push(e.message));await page.route('**/*',async route=>{
  const req=route.request(),u=new URL(req.url());
  if(u.origin!==origin)return route.abort();
  if(req.method()!=='GET')writes.push(u.pathname);
  if(u.pathname==='/app/')return route.fulfill({contentType:'text/html',body:html});
  if(/^\/(?:src|workers|public)\/[A-Za-z0-9_./-]+\.(?:js|mjs|css)$/.test(u.pathname)){
   try{return route.fulfill({contentType:u.pathname.endsWith('.css')?'text/css':'application/javascript',body:await readFile(path.join(repo,u.pathname.slice(1)),'utf8')});}catch{}
  }
  return route.fulfill({status:404,body:''});
 });
 await page.goto(origin+'/app/?template=naadu');await expect(page.locator('#guest-workspace')).toBeVisible();
 return {errors,writes};
}
async function hold(page:Page,name:string){
 await page.evaluate(({key,name})=>{
  const w=window as unknown as Record<string,unknown>;w[name+'Held']=false;
  void navigator.locks.request(key,{mode:'exclusive'},async()=>{w[name+'Held']=true;await new Promise<void>(resolve=>w[name+'Release']=resolve)});
 },{key,name});
}
const held=(page:Page,name:string)=>page.waitForFunction(name=>(window as unknown as Record<string,unknown>)[name+'Held']===true,name);
const release=(page:Page,name:string)=>page.evaluate(name=>{const run=(window as unknown as Record<string,unknown>)[name+'Release'];if(typeof run==='function')run();},name);
const stored=(page:Page)=>page.evaluate(key=>JSON.parse(localStorage.getItem(key)||'null'),key);
const saved=async(page:Page,title:string)=>{await expect.poll(async()=> (await stored(page))?.draft?.title).toBe(title);await expect(page.locator('#guest-save-status')).toHaveText('Saved on this device')};

test('newest local edit stays unsaved across older queued acknowledgements and confirmed discard remains stable',async({page})=>{
 const {errors,writes}=await open(page),title=page.locator('#guest-title'),status=page.locator('#guest-save-status'),signin=page.locator('#guest-sign-in');
 await title.fill('Fictional original');await saved(page,'Fictional original');
 await hold(page,'one');await held(page,'one');
 try{
  await title.fill('Fictional first queued');
  await page.waitForFunction(async key=>(await navigator.locks.query()).pending?.some(x=>x.name===key) ?? false,key);
  await expect(status).toHaveText('Saving on this device…');await expect(signin).toBeDisabled();
  await hold(page,'two');await title.fill('Fictional newest queued');await expect(status).toHaveText('Saving on this device…');
 }finally{await release(page,'one');}
 await held(page,'two');
 try{
  await expect.poll(async()=> (await stored(page))?.draft?.title).toBe('Fictional first queued');
  await expect(title).toHaveValue('Fictional newest queued');await expect(status).toHaveText('Saving on this device…');await expect(signin).toBeDisabled();
 }finally{await release(page,'two');}
 await saved(page,'Fictional newest queued');await expect(signin).toBeEnabled();
 const prior=await stored(page);
 await hold(page,'discard');await held(page,'discard');
 try{
  page.once('dialog',d=>d.accept());await page.locator('#guest-discard').click();
  await expect(page.locator('#guest-title')).toBeDisabled();await expect(status).toHaveText('Discarding local draft…');
  expect(await stored(page)).toEqual(prior);
 }finally{await release(page,'discard');}
 await expect.poll(()=>stored(page)).toBeNull();await expect(title).toHaveValue('');
 await page.reload();await expect(title).toHaveValue('');
 await title.fill('Fictional new draft');await saved(page,'Fictional new draft');expect((await stored(page)).id).not.toBe(prior.id);
 expect(writes).toEqual([]);expect(errors).toEqual([]);
});

test('Naadu date and ceremony errors, hidden independent sections, preview and reload preserve valid content',async({page})=>{
 test.setTimeout(90000);
 await page.setViewportSize({width:320,height:780});
 const {errors,writes}=await open(page),status=page.locator('#guest-save-status'),preview=page.locator('#guest-open-preview');
 const title=page.locator('#guest-title'),date=page.getByLabel('Date',{exact:true}),time=page.getByLabel('Time',{exact:true});
 await title.fill('ಕನ್ನಡ · Fictional family invitation');await page.getByLabel('Names',{exact:true}).fill('ಮೀರಾ ಮತ್ತು Arun Fictional Long Name');
 await time.fill('10:30');await expect(status).toHaveText('Latest changes not saved');
 await expect(date).toHaveAttribute('aria-invalid','true');await expect(date).toHaveAccessibleDescription('Add an event date before entering a time.');
 await preview.click();await expect(date).toBeFocused();await expect(page.locator('#guest-preview')).toBeHidden();
 await date.fill('2028-02-29');await saved(page,'ಕನ್ನಡ · Fictional family invitation');
 await expect(date).not.toHaveAttribute('aria-invalid','true');
 await page.locator('#guest-add-ceremony').click();
 const cName=page.getByLabel('Ceremony 1 name',{exact:true}),cDate=page.getByLabel('Ceremony 1 date',{exact:true}),cTime=page.getByLabel('Ceremony 1 time',{exact:true}),cZone=page.getByLabel('Ceremony 1 time zone',{exact:true});
 await cName.fill('Fictional ceremony');await cTime.fill('18:15');
 await expect(status).toHaveText('Latest changes not saved');
 await expect(cDate).toHaveAccessibleDescription('Add a date for this ceremony time.');
 await expect(cZone).toHaveAccessibleDescription('Add a named time zone for this ceremony time.');
 await preview.click();await expect(cDate).toBeFocused();
 await cDate.fill('2028-03-01');
 await expect(cDate).not.toHaveAttribute('aria-invalid','true');await expect(cZone).toHaveAttribute('aria-invalid','true');
 await cZone.fill('Invalid/Zone');await expect(cZone).toHaveAccessibleDescription('Choose a supported named time zone, such as Asia/Kolkata or UTC.');
 for(const width of [320,360,390,768,1440]){
  await page.setViewportSize({width,height:780});await preview.click();await expect(cZone).toBeFocused();await expect(cZone).toBeInViewport();
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
  if([320,1440].includes(width)&&process.env.NAADU_EDITOR_CAPTURE_DIR){await mkdir(process.env.NAADU_EDITOR_CAPTURE_DIR,{recursive:true});await page.locator('#guest-ceremony-fields').screenshot({path:path.join(process.env.NAADU_EDITOR_CAPTURE_DIR,'invalid-ceremony-'+width+'.png')});}
 }
 await cZone.fill('Asia/Kolkata');await saved(page,'ಕನ್ನಡ · Fictional family invitation');
 await page.getByLabel('Ceremony 1 venue',{exact:true}).fill('Fictional local venue');await saved(page,'ಕನ್ನಡ · Fictional family invitation');
 await page.locator('#guest-add-section').click();
 await page.getByLabel('Section 1 title',{exact:true}).fill('Original section');
 await page.getByLabel('Section 1 text',{exact:true}).fill('Original section text');
 await page.getByRole('button',{name:'Duplicate section 1',exact:true}).click();
 await expect(page.getByRole('checkbox',{name:'Show section 2',exact:true})).not.toBeChecked();
 await page.getByLabel('Section 2 text',{exact:true}).fill('Private copy text');
 await saved(page,'ಕನ್ನಡ · Fictional family invitation');
 const before=await stored(page);expect(before.draft.sections[0].id).not.toBe(before.draft.sections[1].id);
 expect(before.draft.sections[0].text).toBe('Original section text');expect(before.draft.sections[1].enabled).toBe(false);
 await page.getByRole('button',{name:'Remove section 2',exact:true}).click();
 await page.locator('#guest-undo-section').click();await saved(page,'ಕನ್ನಡ · Fictional family invitation');
 expect((await stored(page)).draft.sections[1].id).toBe(before.draft.sections[1].id);
 await preview.click();await expect(page.locator('#guest-preview-heading')).toBeFocused();
 const frame=page.frameLocator('#guest-preview');
 await expect(frame.getByText('Original section text',{exact:true})).toBeVisible();await expect(frame.getByText('Private copy text',{exact:true})).toHaveCount(0);
 await page.locator('#guest-back-to-edit').click();await expect(title).toBeFocused();
 await page.reload();await expect(title).toHaveValue('ಕನ್ನಡ · Fictional family invitation');await expect(cZone).toHaveValue('Asia/Kolkata');
 await expect(page.getByLabel('Section 2 text',{exact:true})).toHaveValue('Private copy text');
 await expect(page.getByRole('checkbox',{name:'Show section 2',exact:true})).not.toBeChecked();
 expect((await stored(page)).draft.ceremonies[0].date).toBe('2028-03-01');
 expect(writes).toEqual([]);expect(errors).toEqual([]);
});
