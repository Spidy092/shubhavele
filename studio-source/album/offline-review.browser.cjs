/* Run: CHROMIUM=/usr/bin/chromium node --test studio-source/album/offline-review.browser.cjs */
const assert=require('node:assert/strict'),http=require('node:http'),fs=require('node:fs/promises');
const path=require('node:path'),os=require('node:os'),{pathToFileURL}=require('node:url'),{test}=require('node:test'),{chromium}=require('playwright');

const privateNames=['client-private-rose@example.invalid.jpg','client-private-pine@example.invalid.jpg','client-private-gold@example.invalid.jpg','client-private-silver@example.invalid.jpg'];
const fixture=`
import {album,spread,setFrame,freezeProof} from '/album/model.mjs';
import {saveProofPixels} from '/album/media.mjs';
import {mountAlbum} from '/album/index.js';
import {makeContext,createProject,projects} from '/web/store.js';
const project={id:'fixture-proof-reopen',title:'Original album'};
if(!projects().some(p=>p.id===project.id))await createProject(project);
const ctx=makeContext(project,()=>{});
if(!ctx.load('album.v1',null)){
 const colors=['#b43648','#126442','#b88712','#535b80'],names=${JSON.stringify(privateNames)};
 const photos=names.map((name,i)=>{
   const c=document.createElement('canvas');c.width=72;c.height=64;
   const g=c.getContext('2d');g.fillStyle=colors[i];g.fillRect(0,0,72,64);
   return {id:'photo-'+i,name,ceremony:'Private photographer folder',src:c.toDataURL('image/png')};
 });
 await ctx.setPhotos(photos);await ctx.setApprovedIds(['photo-0','photo-1']);
 const draft=album(project.title), lead=draft.spreads[0];
 async function capture(i,list,source){
   setFrame(lead.left,0,photos[i].id);
   setFrame(lead.right,0,photos[i+1].id);
   const proof=freezeProof(draft,list,{source});await saveProofPixels(project.id,proof,list);
 }
 if(location.hash==='#long-review'){
  draft.spreads.push(...Array.from({length:89},()=>spread()));
  for(const bookSpread of draft.spreads){
   setFrame(bookSpread.left,0,photos[0].id);
   setFrame(bookSpread.right,0,photos[1].id);
  }
  await capture(0,await ctx.getApprovedPhotos(),'approved');
 }else{
  await capture(0,await ctx.getApprovedPhotos(),'approved');
  draft.title='Newer working layout';
  await capture(2,await ctx.listPhotos(),'gallery');
 }
 ctx.save('album.v1',draft);
}
window.revisions=ctx.load('album.v1',null).proofs.map(p=>[p.id,p.snapshot.spreads[0].id]);
mountAlbum(document.querySelector('main'),ctx);
`;
const files=new Set(['/album/index.js','/album/style.css','/album/model.mjs','/album/media.mjs','/album/portable.mjs','/album/pdf.mjs','/web/store.js']);

async function setup(t,width=393,route=''){
 const server=http.createServer(async(req,res)=>{
   if(req.url==='/'){res.setHeader('Content-Type','text/html');return res.end('<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><main></main><script type="module" src="/fixture.js"></script>');}
   if(req.url==='/fixture.js'){res.setHeader('Content-Type','text/javascript');return res.end(fixture);}
   if(!files.has(req.url))return res.writeHead(404).end();
   try{res.setHeader('Content-Type',req.url.endsWith('.css')?'text/css':'text/javascript');
     res.end(await fs.readFile(path.resolve(__dirname,'..','.'+req.url)));}
   catch{res.writeHead(404).end();}
 });
 await new Promise(ok=>server.listen(0,'127.0.0.1',ok));t.after(()=>new Promise(ok=>{server.close(ok);server.closeAllConnections()}));
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM||chromium.executablePath(),
   args:['--no-sandbox','--disable-dev-shm-usage']});t.after(()=>browser.close());
 const context=await browser.newContext({viewport:{width,height:740}}), page=await context.newPage();
 page.setDefaultTimeout(4500);
 const errors=[],outgoing=[],origin='http://127.0.0.1:'+server.address().port;
 page.on('pageerror',err=>errors.push(err.message));
 await context.route('**/*',r=>{
    if(r.request().url().startsWith(origin+'/')||r.request().url().startsWith('file:'))return r.continue();
    outgoing.push(r.request().url());return r.abort();
 });
 await page.goto(origin+'/'+route);
 const ids=await page.waitForFunction(()=>window.revisions).then(h=>h.jsonValue());
 const action=x=>page.locator('[data-act="'+x+'"]');
 await action('proofs').click();
 const show=async(i,alt)=>{
  await page.locator('[data-input=revision]').selectOption(ids[i][0]);
  await page.locator('.al-stage img[alt="'+alt+'"]').waitFor();
 };
 const status=()=>page.locator('.al-status').textContent();
 return {browser,page,action,show,ids,errors,outgoing,status};
}

test('storage failure neither approves nor consumes the exact offline response; retry survives reopen',async t=>{
 const {page,ids,action,show,status,errors,outgoing}=await setup(t);
 await show(0,privateNames[0]);
 await page.evaluate(()=>{
   const save=Storage.prototype.setItem;window.fixtureStorageBlocked=true;
   Storage.prototype.setItem=function(key,...args){
     if(key.endsWith(':album.v1')&&window.fixtureStorageBlocked)throw new DOMException('Fixture storage quota reached','QuotaExceededError');
     return save.call(this,key,...args);
   };
 });
 await action('approve').click();
 await page.getByText(/Could not save this review/).waitFor();
 await show(1,privateNames[2]);await show(0,privateNames[0]);
 await page.getByText(/0\/1 spreads approved/).waitFor();
 const [revision,spread]=ids[0],response={kind:'shubhavele.album.review.1',revision,id:'fixture-review-once',
   reviewer:'Synthetic reviewer',spreads:[{id:spread,decision:'approved',note:'Looks right.'}]};
 const load=()=>page.locator('[data-import]').setInputFiles({name:'fixture-review.json',mimeType:'application/json',
   buffer:Buffer.from(JSON.stringify(response))});
 await load();
 await page.waitForFunction(()=>/quota reached|Could not save this review/.test(document.querySelector('.al-status').textContent));
 assert.match(await status(),/quota reached|Could not save this review/);
 assert.equal(await page.locator('[data-import]').inputValue(),'','choosing the same file again can trigger change');
 await show(1,privateNames[2]);await show(0,privateNames[0]);
 assert.match(await page.locator('.al-bar').first().textContent(),/0\/1 spreads approved/,
    'failed storage did not record approval in the in-memory proof');
 await page.evaluate(()=>{window.fixtureStorageBlocked=false});
 await load();
 await page.getByText(/Imported offline decisions/).waitFor();
 await page.getByText(/1\/1 spreads approved/).waitFor();
 await load();
 await page.getByText(/already imported/).waitFor();
 await page.reload();
 await page.locator('[data-input=title]').waitFor();
 assert.equal(await page.locator('[data-input=title]').inputValue(),'Newer working layout');
 await action('proofs').click();await show(1,privateNames[2]);await page.getByText(/0\/1 spreads approved/).waitFor();
 await show(0,privateNames[0]);await page.getByText(/1\/1 spreads approved/).waitFor();
 assert.deepEqual(errors,[]);assert.deepEqual(outgoing,[]);
});

test('switching proof revisions during image encoding exports the original complete couple-facing file',async t=>{
 const {browser,page,action,show,errors,outgoing}=await setup(t,320);
 await show(0,privateNames[0]);
 await page.evaluate(()=>{
   const read=FileReader.prototype.readAsDataURL;
   FileReader.prototype.readAsDataURL=function(...args){
     if(!window.resumeOfflineExport){window.resumeOfflineExport=()=>read.apply(this,args);return;}
     return read.apply(this,args);
   };
 });
 const download=page.waitForEvent('download');
 await action('portable').click();
 await page.waitForFunction(()=>window.resumeOfflineExport);
 await show(1,privateNames[2]);
 await page.evaluate(()=>window.resumeOfflineExport());
 const file=await download;
 assert.equal(file.suggestedFilename(),'album-review-r1.html');
 const offline=await browser.newContext({offline:true,viewport:{width:320,height:640}});
 const asCouple=await offline.newPage();asCouple.setDefaultTimeout(4500);
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'album-offline-fixture-'));
 t.after(()=>fs.rm(dir,{recursive:true,force:true}));
 const local=path.join(dir,file.suggestedFilename());await file.saveAs(local);
 if(process.env.STUDIO_OFFLINE_HTML==='memory') await asCouple.setContent(await fs.readFile(local,'utf8'));
 else await asCouple.goto(pathToFileURL(local).href);
 await asCouple.locator('h1').waitFor();
 assert.equal(await asCouple.locator('h1').textContent(),'Original album');
 const html=await fs.readFile(local,'utf8');
 for(const name of privateNames)assert.ok(!html.includes(name),'offline file must not expose gallery filenames');
 assert.ok(!html.includes('Private photographer folder'));
 assert.deepEqual(await asCouple.locator('img').evaluateAll(imgs=>imgs.map(img=>img.alt)),
   ['Photo 1 on the left page','Photo 1 on the right page']);
 const pixelColors=await asCouple.locator('img').evaluateAll(imgs=>Promise.all(imgs.map(async img=>{
  await img.decode();
  const c=document.createElement('canvas');c.width=c.height=1;
  const g=c.getContext('2d');g.drawImage(img,0,0,1,1);
  return [...g.getImageData(0,0,1,1).data].slice(0,3);
 })));
 for(const [i,want] of [[0,[180,54,72]],[1,[18,100,66]]])
  assert.ok(want.every((v,j)=>Math.abs(v-pixelColors[i][j])<=5),'export retains the exact frozen revision pixels');
 assert.ok(await asCouple.locator('img').evaluateAll(imgs=>imgs.every(img=>img.complete&&img.naturalWidth>0)));
 assert.match(await asCouple.locator('main').textContent(),/not an approval record/i);
 assert.match(await asCouple.locator('main').textContent(),/approved photo selection/i);
 assert.ok(await asCouple.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
 assert.deepEqual(errors,[]);assert.deepEqual(outgoing,[]);
});

test('a missing archived image does not block making a new proof from available source photos',async t=>{
 const {page,ids,action,show,status,errors,outgoing}=await setup(t);
 await show(1,privateNames[2]);
 await action('approve').click();
 await page.getByText(/1\/1 spreads approved/).waitFor();
 // Lose a single frozen derivative but keep album metadata and the source gallery.
 await page.evaluate(async revision=>{
   const {makeContext}=await import('/web/store.js');
   const project={id:'fixture-proof-reopen'};
   // The final fixture was frozen from unapproved gallery photos.
   await makeContext(project,()=>{}).setApprovedIds([]);
   const db=await new Promise((resolve,reject)=>{
    const req=indexedDB.open('shubhavele.album.proof.media.1');
    req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error);
   });
   try{
    await new Promise((resolve,reject)=>{
     const tx=db.transaction('proof','readwrite');
     tx.objectStore('proof').delete([project.id,revision,'photo-2']);
     tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error);
    });
   }finally{db.close()}
 },ids[1][0]);
 await show(0,privateNames[0]);
 await page.locator('[data-input=revision]').selectOption(ids[1][0]);
 await page.getByText(/Some frozen proof images are unavailable/).waitFor();
 assert.equal(await action('print').isDisabled(),true);
 assert.equal(await action('portable').isDisabled(),true);
 assert.equal(await action('approve').isDisabled(),true);
 await page.getByRole('button',{name:'Open working copy'}).click();
 await page.getByText(/Gallery photos · not an approved selection/).waitFor();
 await action('freeze').click();
 await page.waitForFunction(()=>/already has a proof|Revision 3 frozen/.test(document.querySelector('.al-status').textContent));
 assert.match(await status(),/Revision 3 frozen/);
 await page.getByText('Proof 3',{exact:true}).waitFor();
 await page.getByText(/0\/1 spreads approved/).waitFor();
 await page.waitForFunction(()=>!document.querySelector('[data-act=print]').disabled);
 assert.deepEqual(await page.locator('.al-stage img').evaluateAll(imgs=>imgs.map(img=>img.alt)),privateNames.slice(2));
 // The earlier local review history exists, but is not a new approval and the old image is never replaced.
 await page.locator('[data-input=revision]').selectOption(ids[1][0]);
 await page.getByText(/Some frozen proof images are unavailable/).waitFor();
 await page.getByText(/1\/1 spreads approved/).waitFor();
 assert.equal(await action('print').isDisabled(),true);
 // A healthy latest proof still prevents duplicate freezes of the same layout.
 await page.getByRole('button',{name:'Open working copy'}).click();
 await action('freeze').click();
 await page.getByText(/This layout already has a proof/).waitFor();
 assert.equal(await action('proofs').textContent(),'Proofs (3)');
 assert.deepEqual(errors,[]);assert.deepEqual(outgoing,[]);
});

test('a large multilingual offline review can be shortened and returned without exporting an unusable file',async t=>{
 const {browser,page,action,errors,outgoing}=await setup(t,1280,'#long-review');
 await page.waitForFunction(()=>!document.querySelector('[data-act=portable]')?.disabled);
 const download=page.waitForEvent('download');
 await action('portable').click();
 const html=await download,dir=await fs.mkdtemp(path.join(os.tmpdir(),'album-review-size-'));
 t.after(()=>fs.rm(dir,{recursive:true,force:true}));
 const local=path.join(dir,html.suggestedFilename());await html.saveAs(local);
 const context=await browser.newContext({offline:true,viewport:{width:320,height:740},acceptDownloads:true});
 const offline=await context.newPage(),files=[];
 offline.on('download',f=>files.push(f));
 if(process.env.STUDIO_OFFLINE_HTML==='memory') await offline.setContent(await fs.readFile(local,'utf8'));
 else await offline.goto(pathToFileURL(local).href);
 assert.equal(await offline.locator('article').count(),90);
 await offline.locator('form').evaluate(form=>{
  for(const row of form.querySelectorAll('[data-page]')){
   row.querySelector('select').value='changes';
   row.querySelector('textarea').value='ನ'.repeat(1000);
  }
  form.querySelector('#reviewer').value='Fictional reviewer';
 });
 const submit=offline.getByRole('button',{name:'Download my review'});
 await submit.click();
 const feedback=offline.locator('output');
 await offline.waitForFunction(()=>/too large|Review saved/.test(document.querySelector('output').textContent));
 const result=await feedback.textContent();
 if(result.startsWith('Review saved')){
  // On the unfixed app show that the produced file cannot actually be used.
  if(!files.length)await offline.waitForEvent('download');
  const oversized=await files[0].path(),bytes=await fs.readFile(oversized);
  assert.ok(bytes.length>256*1024);
  await page.locator('[data-import]').setInputFiles({name:'album-review-r1.json',mimeType:'application/json',buffer:bytes});
  await page.getByText(/This response exceeds the 256 KiB limit/).waitFor();
 }
 assert.match(result,/too large.+Shorten some.+Your notes are still here/);
 assert.equal(files.length,0);
 assert.equal(await offline.locator('textarea').first().inputValue(),'ನ'.repeat(1000));
 await offline.locator('form').evaluate(form=>{
  Array.from(form.querySelectorAll('textarea')).slice(0,10).forEach(el=>{el.value='Shorter retained note.'});
 });
 const returned=offline.waitForEvent('download');
 await submit.click();
 const bytes=await fs.readFile(await (await returned).path()),review=JSON.parse(bytes);
 assert.ok(bytes.length<=256*1024);
 assert.equal(review.spreads.length,90);
 assert.equal(review.spreads[0].note,'Shorter retained note.');
 assert.equal(review.spreads.at(-1).note,'ನ'.repeat(1000));
 await page.locator('[data-import]').setInputFiles({name:'album-review-r1.json',mimeType:'application/json',buffer:bytes});
 await page.getByText(/Imported offline decisions/).waitFor();
 assert.match(await page.locator('.al-feed li').first().textContent(),/Shorter retained note/);
 assert.deepEqual(errors,[]);assert.deepEqual(outgoing,[]);
});

test('crop sliders keep native keyboard focus across repeated edits and restore the crop after reopening',async t=>{
 const {page,action,errors,outgoing}=await setup(t,320);
 await action('edit').click();
 await page.locator('[data-input=photo] option[value=photo-0]').waitFor({state:'attached'});
 await page.locator('[data-input=photo]').selectOption('photo-0');
 const horizontal=page.getByRole('slider',{name:'Crop focus · horizontal'});
 const vertical=page.getByRole('slider',{name:'Crop focus · vertical'});
 await horizontal.focus();
 await page.keyboard.press('ArrowRight');
 assert.equal(await horizontal.inputValue(),'51');
 assert.equal(await horizontal.evaluate(el=>el===document.activeElement),true,'the same slider keeps keyboard focus');
 await page.keyboard.press('ArrowRight');await page.keyboard.press('ArrowRight');
 assert.equal(await horizontal.inputValue(),'53');
 await vertical.focus();
 await page.keyboard.press('ArrowDown');await page.keyboard.press('ArrowDown');
 assert.equal(await vertical.inputValue(),'48');
 const image=page.locator('.al-stage [data-selected=yes] img');
 const thumbnail=page.locator('.al-swatch[aria-current=true] .al-page').first().locator('img');
 assert.equal(await image.evaluate(el=>el.style.objectPosition),'53% 48%');
 assert.equal(await thumbnail.evaluate(el=>el.style.objectPosition),'53% 48%');
 await page.keyboard.press('Tab');
 assert.equal(await vertical.evaluate(el=>el===document.activeElement),false,'the next Tab leaves rather than trapping focus');
 await page.reload();
 await page.locator('.al-stage [data-selected=yes] img').waitFor();
 assert.equal(await horizontal.inputValue(),'53');assert.equal(await vertical.inputValue(),'48');
 assert.deepEqual(errors,[]);assert.deepEqual(outgoing,[]);
});

test('failed archive save discards only the unrecorded proof pixels; a confirmed save is not deleted',async t=>{
 const {page,action,errors,outgoing}=await setup(t);
 await action('edit').click();
 const photo=page.locator('[data-input=photo]'),side=page.locator('[data-input=side]'),title=page.locator('[data-input=title]');
 await photo.locator('option[value=photo-0]').waitFor({state:'attached'});
 await photo.selectOption('photo-0');await side.selectOption('right');await photo.selectOption('photo-1');
 const savedLayoutTitle=next=>page.waitForFunction(title=>
  Object.entries(localStorage).some(([key,value])=>key.endsWith(':album.v1')&&JSON.parse(value).title===title),next);
 await title.fill('New proof after failed save');await title.press('Tab');
 await savedLayoutTitle('New proof after failed save');
 const keys=()=>page.evaluate(async()=>{
  const db=await new Promise((resolve,reject)=>{
   const req=indexedDB.open('shubhavele.album.proof.media.1');req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error);
  });
  try{
   return await new Promise((resolve,reject)=>{
    const req=db.transaction('proof','readonly').objectStore('proof').getAllKeys();
    req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error);
   });
  }finally{db.close()}
 });
 const original=await keys();assert.equal(original.length,4);
 await page.evaluate(()=>{
  const save=Storage.prototype.setItem;window.albumFixtureSave='reject';
  Storage.prototype.setItem=function(key,...args){
   if(!key.endsWith(':album.v1')||window.albumFixtureSave==='normal')return save.call(this,key,...args);
   if(window.albumFixtureSave==='commit-then-throw')save.call(this,key,...args);
   throw new DOMException('Fixture archive quota reached','QuotaExceededError');
  };
 });
 await action('freeze').click();
 await page.getByText(/Could not save this proof|Fixture archive quota reached/).waitFor();
 assert.equal(await action('proofs').textContent(),'Proofs (2)');
 assert.deepEqual(await keys(),original,'no unrecorded proof bytes should survive a confirmed archive write failure');
 await page.evaluate(()=>{window.albumFixtureSave='normal'});
 await action('freeze').click();await page.getByText('Proof 3',{exact:true}).waitFor();
 await page.waitForFunction(()=>document.querySelectorAll('.al-stage img').length===2);
 const prior=await keys();assert.equal(prior.length,6);
 for(const key of original)assert.ok(prior.some(x=>JSON.stringify(x)===JSON.stringify(key)));
 await action('edit').click();await title.fill('Commit acknowledged late');await title.press('Tab');
 // Fail the archive write, not an earlier layout autosave still queued under
 // the local Album lock.
 await savedLayoutTitle('Commit acknowledged late');
 await page.evaluate(()=>{window.albumFixtureSave='commit-then-throw'});
 await action('freeze').click();
 await page.getByText(/Proof save could not be confirmed/).waitFor();
 await page.reload();
 await action('proofs').click();
 await page.getByText('Proof 4',{exact:true}).waitFor();
 await page.waitForFunction(()=>document.querySelectorAll('.al-stage img').length===2&&!document.querySelector('[data-act=print]').disabled);
 assert.equal((await keys()).length,8);
 assert.deepEqual(errors,[]);assert.deepEqual(outgoing,[]);
});
