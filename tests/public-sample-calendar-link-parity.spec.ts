import {readFile} from 'node:fs/promises';
import {expect,test,type Page,type Locator} from '@playwright/test';

test.use({reducedMotion:'reduce',acceptDownloads:true,serviceWorkers:'block'});
const origin='http://127.0.0.1:4322';
const editedDate='2028-02-29T00:10';
const expectedStart='DTSTART:20280228T184000Z';
const expectedTitle='SUMMARY:Fictional Demo Calendar wedding';

function fields(text:string){
 const lines=text.replace(/\r\n[ \t]/g,'').split(/\r\n/);
 return {start:lines.find(v=>v.startsWith('DTSTART:')),title:lines.find(v=>v.startsWith('SUMMARY:')),
  venue:lines.find(v=>v.startsWith('LOCATION:')),description:lines.find(v=>v.startsWith('DESCRIPTION:'))};
}
async function download(page:Page,link:Locator,label:string){
 await expect(link).toBeVisible();
 const href=await link.getAttribute('href');console.log(label+' '+(href?.startsWith('blob:')?'edited blob':'static calendar'));
 const [file]=await Promise.all([page.waitForEvent('download',{timeout:10000}),link.press('Enter')]);
 const path=await file.path();expect(path).not.toBeNull();
 return fields(await readFile(path!,'utf8'));
}
async function allDownloads(page:Page,links:Locator,stage:string){
 const records=[];
 for(const [index,link] of (await links.all()).entries())records.push(await download(page,link,stage+' '+(index+1)));
 return records;
}
const hrefs=(links:Locator)=>links.evaluateAll(nodes=>nodes.map(n=>n.getAttribute('href')));
async function allContents(links:Locator){
 const texts=await links.evaluateAll(nodes=>Promise.all(nodes.map(async node=>{
  const url=new URL((node as HTMLAnchorElement).href);
  if(url.origin!==location.origin)throw new Error('fixture calendar origin changed');
  const response=await fetch(url);if(!response.ok)throw new Error('actual calendar read failed '+response.status);
  return response.text();
 })));
 return texts.map(fields);
}

for(const {id,width,minCopies} of [{id:'naadu',width:390,minCopies:3},{id:'petal-post',width:1440,minCopies:2}]){
 for(const phase of ['edit','reset'])test(id+' '+phase+' actual sample calendar actions keep identical valid edit, invalid retention and reset',async({page,context})=>{
  test.setTimeout(90000);
  await page.setViewportSize({width,height:844});
  const external:string[]=[],writes:string[]=[];
  await context.route('**/*',async route=>{
   const req=route.request(),u=new URL(req.url());
   if(u.protocol==='blob:')return route.continue();
   if(u.origin!==origin){external.push(u.origin);return route.abort();}
   if(req.method()!=='GET'){writes.push(req.method()+' '+u.pathname);return route.abort();}
   if(['image','media'].includes(req.resourceType())||/\.(?:mp3|wav|ogg|m4a)$/i.test(u.pathname))return route.abort();
   return route.continue();
  });
  await page.goto('/invitations/'+id+'/');
  if(id==='naadu')await page.getByRole('button',{name:'Punch the ticket'}).press('Enter');
  await expect(page.locator('[data-scene]')).toHaveClass(/opened/,{timeout:20000});
  const root=page.locator('[data-invitation]');
  const links=root.locator('a[data-calendar="'+id+'"]');
  const count=await links.count();expect(count).toBeGreaterThanOrEqual(minCopies);
  // Distinct-ID canary belongs only to this local DOM test; no external request.
  await root.evaluate(r=>{const a=document.createElement('a');a.dataset.calendar='fixture-distinct-function';
   a.setAttribute('href','/fixture-distinct-calendar.ics');a.hidden=true;r.append(a);});
  const distinct=root.locator('a[data-calendar="fixture-distinct-function"]');
  const originals=await allContents(links);
  expect(originals.every(row=>JSON.stringify(row)===JSON.stringify(originals[0]))).toBe(true);
  expect(await download(page,links.first(),id+' original')).toEqual(originals[0]);
  const details=root.locator('[data-edit-panel]');
  await details.locator('summary').click();await expect(details).toHaveAttribute('open','');
  const form=details.locator('[data-edit]');
  const date=form.locator('[name=date]');
  const initial=await date.inputValue();
  await form.locator('[name=title]').fill('Fictional Demo Calendar');
  await form.locator('[name=venue]').fill('Fictional Demo Hall');
  await form.locator('[name=description]').fill('Fictional local sample message');
  await date.fill(editedDate);
  await form.getByRole('button',{name:'Update preview'}).click();
  await expect(root.locator('[data-preview-date]')).toContainText(/29 February 2028/);
  await expect(root.locator('[data-preview-date]')).toContainText(/12:10\s*am IST/i);
  const appliedHrefs=await hrefs(links);
  // Clean per-phase test contexts avoid a burst of duplicate browser
  // downloads across the entire scenario. Every edit and reset action is
  // still keyboard-activated once in its designated independent context.
  const edited=phase==='edit'?await allDownloads(page,links,id+' edited'):await allContents(links);
  await expect(distinct).toHaveAttribute('href','/fixture-distinct-calendar.ics');
  await date.fill('');
  expect(await hrefs(links)).toEqual(appliedHrefs);
  const invalid=await allContents(links);
  expect(invalid).toEqual(edited);
  await form.getByRole('button',{name:'Restore demo values'}).click();
  await expect(date).toHaveValue(initial);
  await expect(form.locator('[name=title]')).not.toHaveValue('Fictional Demo Calendar');
  await expect(form.locator('[data-edit-status]')).toHaveText('Demo values restored.');
  const resetHrefs=await hrefs(links);
  const reset=phase==='reset'?await allDownloads(page,links,id+' reset'):await allContents(links);
  await expect(distinct).toHaveAttribute('href','/fixture-distinct-calendar.ics');
  expect(external).toEqual([]);expect(writes).toEqual([]);
  console.log(JSON.stringify({id,phase,count,originals,edited,invalid,reset,appliedSameHref:new Set(appliedHrefs).size===1,
   resetSameHref:new Set(resetHrefs).size===1,distinct:await distinct.getAttribute('href')}));
  expect(edited).toEqual(Array.from({length:count},()=>({start:expectedStart,title:expectedTitle,
   venue:'LOCATION:Fictional Demo Hall',description:'DESCRIPTION:Fictional local sample message'})));
  expect(new Set(appliedHrefs).size).toBe(1);expect(appliedHrefs[0]).toMatch(/^blob:/);
  expect(reset.map(r=>[r.start,r.title])).toEqual(originals.map(r=>[r.start,r.title]));
  expect(new Set(resetHrefs).size).toBe(1);expect(resetHrefs[0]).toMatch(/^blob:/);
 });
}
