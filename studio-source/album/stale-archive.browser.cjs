// Exercise the real browser-local Studio, with disposable synthetic photos and no services.
const assert=require('node:assert/strict');
const path=require('node:path');
const {test}=require('node:test');
const {chromium}=require('playwright');
const {png,serve,noOverflow}=require('../qa/lib.cjs');
const root=path.resolve(__dirname,'..');
const input=(p,k)=>p.locator('[data-input="'+k+'"]');
const act=(p,k)=>p.locator('[data-act="'+k+'"]').first();
const saved=p=>p.evaluate(()=>Object.entries(localStorage).find(([key])=>key.endsWith(':album.v1'))?.[1]);

for(const [width,withLocks] of [[320,true],[390,false]])test(
 'Two Album tabs preserve saved records and stale drafts at '+width+'px ('+(withLocks?'Web Locks':'compare-only')+')',
 {timeout:90000}, async()=>{
 const {server,url}=await serve(root);
 let browser;
 try{
  browser=await chromium.launch({executablePath:process.env.CHROMIUM||chromium.executablePath(),args:['--no-sandbox','--disable-dev-shm-usage']});
  const context=await browser.newContext({viewport:{width,height:820}});
  if(!withLocks)await context.addInitScript(()=>Object.defineProperty(Navigator.prototype,'locks',{configurable:true,get:()=>undefined}));
  const errors=[],egress=[];
  await context.route('**/*',r=>{
   if(r.request().url().startsWith(url+'/'))return r.continue();
   egress.push(r.request().url());return r.abort();
  });
  async function open(dest){
   const p=await context.newPage();p.on('pageerror',e=>errors.push(e.message));
   await p.goto(url+'/web/#'+dest);return p;
  }
  const first=await open('projects');
  assert.equal(await first.evaluate(()=>Boolean(navigator.locks)),withLocks);
  await first.getByRole('button',{name:'New project',exact:true}).click();
  await first.getByLabel('Project title',{exact:true}).fill('Two tab fictional project');
  await first.getByRole('button',{name:'Create project',exact:true}).click();
  await first.getByRole('heading',{name:'Two tab fictional project',exact:true}).waitFor();
  await first.getByRole('link',{name:'Gallery',exact:true}).click();
  await first.getByLabel('Import ceremony').fill('Fictional portraits');
  await first.getByLabel('Choose proof photos').setInputFiles({name:'test-fixture.png',mimeType:'image/png',buffer:png(1)});
  await first.locator('[data-gallery-status]').filter({hasText:'Imported 1 proof'}).waitFor();
  await first.getByRole('button',{name:'Couple',exact:true}).click();
  await first.locator('[data-pick]').click();
  await first.getByRole('button',{name:'Review and approve',exact:true}).click();
  await first.getByRole('button',{name:'Approve 1 proof',exact:true}).click();
  await first.locator('[data-gallery-status]').filter({hasText:'Approved revision 1'}).waitFor();
  await first.getByRole('link',{name:'Album',exact:true}).click();
  await first.getByText(/Couple-approved selection · Gallery v1/).waitFor();
  const photo=await input(first,'photo').locator('option').nth(1).getAttribute('value');
  await input(first,'photo').selectOption(photo);
  await input(first,'side').selectOption('right');
  await input(first,'photo').selectOption(photo);
  await act(first,'freeze').click();
  await first.waitForFunction(()=>document.querySelector('[data-act=approve]')?.disabled===false);

  const second=await open('album');
  await act(second,'proofs').click();
  await second.waitForFunction(()=>document.querySelector('[data-act=changes]')?.disabled===false);
  await input(second,'comment').fill('Keep more margin in the fictional portrait.');
  await act(second,'changes').click();
  await second.locator('.al-feed').getByText('Keep more margin in the fictional portrait.').waitFor();
  const newer=await saved(second);
  await input(first,'comment').fill('A stale view must not replace the returned review.');
  await act(first,'approve').click();
  await first.waitForFunction(()=>/saved for spread/i.test(document.querySelector('.al-status').textContent)||
    document.querySelector('[data-album-conflict]:not([hidden])'));
  assert.equal((await saved(first))===newer,true,'the older Album tab must not replace the already-saved Changes requested history');
  const reopen=first.getByRole('button',{name:'Reopen saved album',exact:true});
  await reopen.waitFor();
  assert.equal(await input(first,'comment').inputValue(),'A stale view must not replace the returned review.');
  first.once('dialog',d=>d.dismiss());
  await reopen.click();
  assert.equal(await input(first,'comment').inputValue(),'A stale view must not replace the returned review.');
  assert.equal(await saved(first),newer);
  first.once('dialog',d=>d.accept());
  await reopen.click();
  await first.locator('.al-feed').getByText('Keep more margin in the fictional portrait.').waitFor();
  await first.waitForFunction(()=>document.querySelector('[data-act=approve]')?.disabled===false);
  await noOverflow(first,'stale album recovery');

  // A stale working-copy autosave can also replace the full archive unless it has the same guard.
  await act(first,'edit').click();
  await input(second,'comment').fill('A second reviewer note remains in the exact proof.');
  await act(second,'note').click();
  await second.locator('.al-feed').getByText('A second reviewer note remains in the exact proof.').waitFor();
  const latest=await saved(second);
  await input(first,'title').fill('Unsaved stale layout title');
  await input(first,'title').dispatchEvent('change');
  await reopen.waitFor();
  assert.equal(await input(first,'title').inputValue(),'Unsaved stale layout title');
  assert.equal(await saved(first),latest,'stale layout autosave cannot remove the newer review');
  first.once('dialog',d=>d.dismiss());
  await reopen.click();
  const pendingTitle=await input(first,'title').inputValue();
  assert.equal(pendingTitle,'Unsaved stale layout title');
  first.once('dialog',d=>d.accept());
  await reopen.click();
  assert.equal(await input(first,'title').inputValue(),'Two tab fictional project');

  // Interrupt the IndexedDB head transaction after its local mirror write.
  await first.evaluate(()=>{
   const put=IDBObjectStore.prototype.put;
   IDBObjectStore.prototype.put=function(...args){
    const result=put.apply(this,args);
    if(this.name==='heads'){
     IDBObjectStore.prototype.put=put;
     this.transaction.abort();
    }
    return result;
   };
  });
  await input(first,'title').fill('Aborted archive draft');
  await input(first,'title').press('Tab');
  await first.locator('.al-status').getByText(/Could not save this album/).waitFor();
  assert.equal(await saved(first),latest);
  // Copy/re-enter the choosing editor's own pending title against the latest
  // saved archive. First inject a normal quota error; the visible draft survives.
  await first.evaluate(()=>{
   const set=Storage.prototype.setItem;window.rejectAlbumSave=true;
   Storage.prototype.setItem=function(key,...args){
    if(window.rejectAlbumSave&&key.endsWith(':album.v1'))throw new DOMException('Synthetic quota limit','QuotaExceededError');
    return set.call(this,key,...args);
   };
  });
  await input(first,'title').fill(pendingTitle);
  await input(first,'title').dispatchEvent('change');
  await first.locator('.al-status').getByText(/Could not save this album/).waitFor();
  assert.equal(await input(first,'title').inputValue(),pendingTitle);
  assert.equal(await saved(first),latest);
  await first.evaluate(()=>window.rejectAlbumSave=false);
  await input(first,'title').dispatchEvent('change');
  await first.waitForFunction(title=>Object.entries(localStorage).some(([k,v])=>k.endsWith(':album.v1')&&JSON.parse(v).title===title),pendingTitle);
  await act(first,'proofs').click();
  await first.locator('.al-feed').getByText('A second reviewer note remains in the exact proof.').waitFor();
  if(withLocks){
   // Hold the real origin-scoped lock until both tabs have submitted their
   // independent saves. Only the first write may commit from this base.
   const third=await open('album');
   await act(third,'proofs').click();
   for(const tab of [first,third])await tab.waitForFunction(()=>document.querySelector('[data-act=note]')?.disabled===false);
   const project=await first.locator('#sk-project-select').inputValue(),name='shubhavele-album-v1:'+project;
   await first.evaluate(key=>new Promise(resolve=>{
    navigator.locks.request(key,()=>new Promise(release=>{window.releaseFixtureAlbumLock=release;resolve();}));
   }),name);
   try{
    await input(first,'comment').fill('First queued fictional note.');
    await input(third,'comment').fill('Second queued fictional note.');
    await act(first,'note').click();
    await act(third,'note').click();
    await first.waitForFunction(async key=>(await navigator.locks.query()).pending.filter(l=>l.name===key).length===2,name);
   }finally{await first.evaluate(()=>window.releaseFixtureAlbumLock?.());}
   await first.locator('.al-feed').getByText('First queued fictional note.').waitFor();
   await third.waitForFunction(()=>/saved for spread/i.test(document.querySelector(".al-status").textContent)||document.querySelector("[data-album-conflict]:not([hidden])"));
   assert.equal((await saved(third)).includes("Second queued fictional note."),false,"second queued write overwrote the first");
   await third.getByRole('button',{name:'Reopen saved album',exact:true}).waitFor();
   assert.equal(await input(third,'comment').inputValue(),'Second queued fictional note.');
   const archive=JSON.parse(await saved(first));
   const history=Object.values(archive.proofs[0].reviews).flat();
   assert.equal(history.filter(row=>row.note==='First queued fictional note.').length,1);
   assert.equal(history.filter(row=>row.note==='Second queued fictional note.').length,0);
   assert.equal(history.filter(row=>row.decision==='changes').length,1);
  }
  assert.deepEqual(errors,[]);assert.deepEqual(egress,[]);
 }finally{
  if(browser)await browser.close();
  await new Promise(ok=>{server.close(ok);server.closeAllConnections()});
 }
});
