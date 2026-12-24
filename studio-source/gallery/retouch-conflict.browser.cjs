// CHROMIUM=/path/to/chromium node --test studio-source/gallery/retouch-conflict.browser.cjs
const {test}=require('node:test'),assert=require('node:assert/strict');
const {chromium}=require('playwright'),path=require('node:path');
const {serve,png,noOverflow}=require('../qa/lib.cjs');
for(const width of [320,360,390,768,1440])test(width+'px stale retouch note never overwrites the current saved text without confirmation',{timeout:90000},async()=>{
 const {server,url}=await serve(path.resolve(__dirname,'..'));let browser;
 const errors=[],outgoing=[];
 try{
  browser=await chromium.launch({executablePath:process.env.CHROMIUM||chromium.executablePath(),args:['--no-sandbox','--disable-dev-shm-usage']});
  const ctx=await browser.newContext({viewport:{width,height:820}});
  try{
   ctx.setDefaultTimeout(5000);ctx.on('page',p=>p.on('pageerror',e=>errors.push(e.message)));
   await ctx.route('**/*',r=>r.request().url().startsWith(url+'/')?r.continue():(outgoing.push(r.request().url()),r.abort()));
   const button=(p,n)=>p.getByRole('button',{name:n,exact:true});
   const a=await ctx.newPage();await a.goto(url+'/web/#projects');
   await button(a,'New project').click();await a.getByRole('dialog').getByLabel('Project title',{exact:true}).fill('Fictional stale notes');await button(a,'Create project').click();
   await a.getByRole('link',{name:'Gallery',exact:true}).click();await a.getByLabel('Import ceremony').fill('Fictional ceremony');
   await a.getByLabel('Choose proof photos').setInputFiles({name:'fern.png',mimeType:'image/png',buffer:png(6)});
   await a.locator('[data-gallery-status]').filter({hasText:/Imported 1 proof/}).waitFor();await button(a,'Couple').click();
   const inspect=async p=>{await p.getByRole('button',{name:/^Inspect fern\.png/}).click();return p.getByRole('dialog')};
   const area=d=>d.getByLabel('Couple’s note for fern.png');const save=async d=>{await button(d,'Save note').click();await d.locator('button:not([disabled])').filter({hasText:'Save note'}).waitFor()};
   const first=await inspect(a);await area(first).fill('Original');await save(first);await first.getByText(/Note saved/).waitFor();await button(first,'Close').click();
   const stale=await inspect(a);
   const b=await ctx.newPage();await b.goto(url+'/web/#gallery');await button(b,'Couple').click();let fresh=await inspect(b);
   await area(stale).fill('My unsaved crop instruction');await area(fresh).fill('Newer saved note');await save(fresh);await fresh.getByText(/Note saved/).waitFor();
   await save(stale);
   await stale.getByText('This note changed in another tab.',{exact:true}).waitFor();
   assert.equal(await area(stale).inputValue(),'My unsaved crop instruction');
   assert.ok((await stale.getByText('Newer saved note',{exact:true}).count())===1);
   assert.ok((await stale.getByText('My unsaved crop instruction',{exact:true}).count())===1);
   await noOverflow(a,'conflict '+width);assert.equal(await stale.evaluate(el=>el.scrollWidth<=el.clientWidth+1),true);
   // Another tab changes it a third time while the replacement decision is open.
   await area(fresh).fill('Third saved note');await save(fresh);await fresh.getByText(/Note saved/).waitFor();
   await button(stale,'Replace saved note').click();
   await stale.getByText('Third saved note',{exact:true}).waitFor();assert.equal(await area(stale).inputValue(),'My unsaved crop instruction');
   await button(stale,'Keep saved note').click();await stale.getByText('Current saved note kept.',{exact:true}).waitFor();assert.equal(await area(stale).inputValue(),'Third saved note');
   // New conflict, explicit overwrite, then reload another tab to verify exact saved text.
   await area(stale).fill('Explicit replacement');await area(fresh).fill('Fourth saved note');await save(fresh);await fresh.getByText(/Note saved/).waitFor();
   await save(stale);await stale.getByText('Fourth saved note',{exact:true}).waitFor();await button(stale,'Replace saved note').click();
   await stale.getByText(/Note saved/).waitFor();await button(fresh,'Close').click();fresh=await inspect(b);
   assert.equal(await area(fresh).inputValue(),'Explicit replacement');
   // Typing during a delayed Web Lock must not overwrite newer local text.
   if(width===320){
     await b.evaluate(async()=>{const id=JSON.parse(localStorage.getItem('shubhavele.photo.desk.v1:active'));await new Promise(start=>{navigator.locks.request('shubhavele:gallery:'+id,()=>new Promise(done=>{window.releaseGalleryTestLock=done;start()}))})});
     await area(stale).fill('Queued text');await button(stale,'Save note').click();
     assert.equal(await button(stale,'Save note').isDisabled(),true);await area(stale).fill('More typing while waiting');
     await b.evaluate(()=>window.releaseGalleryTestLock());
     await stale.getByText('Note saved. Newer text is not saved yet.',{exact:true}).waitFor();
     assert.equal(await area(stale).inputValue(),'More typing while waiting');
     await button(fresh,'Close').click();fresh=await inspect(b);assert.equal(await area(fresh).inputValue(),'Queued text');
   }
  }finally{await ctx.close()}
  assert.deepEqual(errors,[]);assert.deepEqual(outgoing,[]);
 }finally{await browser?.close();await new Promise(resolve=>server.close(resolve))}
});
