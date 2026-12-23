// CHROMIUM=/path/to/chromium node --test studio-source/gallery/album-handoff-recovery.browser.cjs
const {test}=require('node:test'),{chromium}=require('playwright');
const assert=require('node:assert/strict'),fs=require('node:fs/promises'),path=require('node:path'),os=require('node:os');
const {dl,digest,noOverflow,png,serve}=require('../qa/lib.cjs');

test('Gallery reports an interrupted local Album handoff and retries the same immutable approval',{timeout:90000},async()=>{
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'studio-album-handoff-'));
 const {server,url}=await serve(path.resolve(__dirname,'..'));
 const errors=[],outgoing=[],failures=[];
 let browser;
 try{
  browser=await chromium.launch({executablePath:process.env.CHROMIUM||chromium.executablePath(),args:['--no-sandbox','--disable-dev-shm-usage']});
  for(const width of [320,390]){
   const ctx=await browser.newContext({viewport:{width,height:820},acceptDownloads:true});
   ctx.setDefaultTimeout(11000);
   await ctx.route('**/*',r=>{const req=r.request().url();if(req.startsWith(url+'/'))return r.continue();outgoing.push(req);return r.abort()});
   const page=await ctx.newPage();page.on('pageerror',e=>errors.push(e.message));
   const nav=name=>page.getByRole('link',{name,exact:true}).click();
   const exact=(name)=>page.getByRole('button',{name,exact:true});
   const picker=name=>page.getByRole('button',{name:new RegExp('^Select '+name)});
   const notice=()=>page.locator('[data-gallery-status]').textContent();
   const albumState=()=>page.locator('[data-gallery-handoff-status]').textContent({timeout:250}).catch(()=>null);
   const showAlbum=()=>page.locator('.al-inspect').getByText(/Couple-approved selection · Gallery v[12]/).waitFor();
   const proofReady=()=>page.waitForFunction(()=>document.querySelector('[data-act=print]')?.disabled===false);
   const field=k=>page.locator('.al-host [data-input="'+k+'"]');
   const act=k=>page.locator('.al-host [data-act="'+k+'"]').first();
   async function approve(count){
    await exact('Review and approve').click();
    await exact('Approve '+count+' '+(count===1?'proof':'proofs')).click();
   }
   async function exportJSON(version,tag){
    return await dl(page,()=>exact('Export v'+version+' JSON').click(),path.join(dir,String(width),tag));
   }
   function assess(stage,value,want){if(!want.test(value||''))failures.push({width,stage,value})}

   await page.goto(url+'/web/#projects');await exact('New project').click();
   await page.getByRole('dialog').getByLabel('Project title',{exact:true}).fill('Fictional Album handoff '+width);
   await exact('Create project').click();
   await nav('Gallery');await page.getByLabel('Import ceremony').fill('Fictional garden');
   const files=[{name:'fern.png',buffer:png(2)},{name:'orchid.png',buffer:png(8)}].map(x=>({...x,mimeType:'image/png'}));
   await page.getByLabel('Choose proof photos').setInputFiles(files);
   await page.locator('[data-gallery-status]').filter({hasText:'Imported 2 proofs'}).waitFor();
   await exact('Couple').click();
   const photo=await picker('fern').getAttribute('data-pick');
   const next=await picker('orchid').getAttribute('data-pick');
   await picker('fern').click();await approve(1);
   await page.locator('[data-gallery-status]').filter({hasText:'Approved revision 1'}).waitFor();
   const a=await exportJSON(1,'before');
   assert.equal(JSON.parse(a.buffer).rows[0].source_sha256,digest(files[0].buffer));
   await nav('Album');await showAlbum();
   await field('photo').selectOption(photo);await field('side').selectOption('right');await field('photo').selectOption(photo);
   await act('freeze').click();await proofReady();
   await page.getByText(/approved source selection · Gallery v1/).waitFor();

   // Normal local storage failure: let the approval history save, but fail
   // this specific IndexedDB put for the new Album handoff.
   await nav('Gallery');await exact('Couple').click();await picker('orchid').click();
   await page.evaluate(()=>{
    const put=IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put=function(value,...keys){
     if(this.name==='projects'&&value?.albumHandoff?.revision===2)
      throw new DOMException('Synthetic media storage quota limit','QuotaExceededError');
     return put.call(this,value,...keys);
    };
   });
   await approve(2);
   await page.locator('[data-gallery-status]').filter({hasText:/could not finish/i}).waitFor();
   assess('explicit write outcome',await notice(),/revision 2 was saved.*album handoff could not finish/i);
   assess('persistent handoff readback after failed commit',await albumState(),/album is still using gallery v1.*gallery v2 has not reached it/i);
   const v2=await exportJSON(2,'interrupted');
   assert.deepEqual(JSON.parse(v2.buffer).rows.map(r=>r.source_sha256).sort(),files.map(f=>digest(f.buffer)).sort());

   await nav('Album');await showAlbum();
   const options=async()=>field('photo').locator('option').evaluateAll(xs=>xs.map(x=>x.value).filter(Boolean).sort());
   assert.deepEqual(await options(),[photo]);
   await act('proofs').click();await proofReady();
   await page.getByText(/approved source selection · Gallery v1/).waitFor();
   await nav('Gallery');await page.reload();
   await exact('Couple').click();await exact('Export v2 JSON').waitFor();
   assess('reload still says that Album has not received the v2 decision',await albumState(),/album is still using gallery v1.*gallery v2 has not reached it/i);
   await noOverflow(page,'local interrupted handoff state');

   await approve(2);await page.locator('[data-gallery-status]').filter({hasText:'Approved revision 2'}).waitFor();
   assess('readback after successful retry',await albumState(),/album is using gallery v2/i);
   assert.equal(await exact('Export v3 JSON').count(),0);
   assert.equal((await exportJSON(1,'after')).sha256,a.sha256);
   assert.equal((await exportJSON(2,'after')).sha256,v2.sha256,'retry must not alter the frozen decision or source digests');
   await nav('Album');await showAlbum();assert.deepEqual(await options(),[photo,next].sort());
   await field('photo').selectOption(next);
   await act('freeze').click();await proofReady();
   await page.getByText(/approved source selection · Gallery v2/).waitFor();
   const old=await field('revision').locator('option').first().getAttribute('value');
   await field('revision').selectOption(old);await proofReady();await page.getByText(/approved source selection · Gallery v1/).waitFor();

   // Distinguish a rejected approval history write: this time no v3 was recorded
   // and the Album source must remain at v2, not appear to be awaiting v3.
   await nav('Gallery');await exact('Couple').click();await picker('orchid').click();
   await page.evaluate(()=>{
    const save=Storage.prototype.setItem;
    Storage.prototype.setItem=function(key,value){
     if(key.endsWith(':gallery.proofs.v1')&&JSON.parse(value).approvals?.at(-1)?.revision===3)
      throw new DOMException('Synthetic saved-decision quota limit','QuotaExceededError');
     return save.call(this,key,value);
    };
   });
   await approve(1);await page.locator('[data-gallery-status]').filter({hasText:'No new approval was saved'}).waitFor();
   assert.equal(await exact('Export v3 JSON').count(),0);
   assess('failure before the decision was saved keeps Album at its v2 selection',await albumState(),/album is using gallery v2/i);
   await ctx.close();
  }
  assert.deepEqual(failures,[]);
  assert.deepEqual(errors,[]);assert.deepEqual(outgoing,[]);
  console.log('320/390: failed v2 IDB handoff leaves Album/v1 unchanged and reports the saved v2; re-open and retry reuses v2, restores exact source and keeps both frozen exports and Album v1. A separate rejected v3 decision does not advance either side.');
 }finally{
  if(browser)await browser.close();
  await new Promise(ok=>{server.close(ok);server.closeAllConnections()});
  await fs.rm(dir,{recursive:true,force:true});
 }
});
