// Run with a local Chromium: CHROMIUM=/path/to/browser node --test studio-source/album/worktable-journey.browser.cjs
const assert=require('node:assert/strict'),http=require('node:http'),fs=require('node:fs/promises');
const path=require('node:path'),os=require('node:os'),{test}=require('node:test');
const {deflateSync}=require('node:zlib'),{createHash}=require('node:crypto'),{pathToFileURL}=require('node:url');
const {chromium}=require('playwright');
const root=path.resolve(__dirname,'..');
const names=['internal-red@example.invalid.png','internal-green@example.invalid.png','family-only-blue@example.invalid.png'];
const rgb=[[184,41,52],[20,121,67],[31,67,185]];
function chunk(type,data){
 const body=Buffer.concat([Buffer.from(type),data]),size=Buffer.alloc(4),crc=Buffer.alloc(4);
 let c=0xffffffff;for(const b of body){c^=b;for(let i=0;i<8;i++)c=(c&1)?(c>>>1)^0xedb88320:c>>>1}
 size.writeUInt32BE(data.length);crc.writeUInt32BE((c^0xffffffff)>>>0);return Buffer.concat([size,body,crc]);
}
function photo(rgbColor){
 const w=48,h=48,ihdr=Buffer.alloc(13),stride=w*3+1,raw=Buffer.alloc(stride*h);
 ihdr.writeUInt32BE(w);ihdr.writeUInt32BE(h,4);ihdr[8]=8;ihdr[9]=2;
 for(let y=0;y<h;y++)for(let x=0;x<w;x++)raw.set(rgbColor,y*stride+1+x*3);
 return Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),chunk('IHDR',ihdr),chunk('IDAT',deflateSync(raw)),chunk('IEND',Buffer.alloc(0))]);
}
const sha=b=>createHash('sha256').update(b).digest('hex');
const fixtures=names.map((name,i)=>({name,mimeType:'image/png',buffer:photo(rgb[i])}));
function studioServer(){return http.createServer(async(q,r)=>{
 const pathname=new URL(q.url,'http://127.0.0.1').pathname;
 const file=path.resolve(root,'.'+(pathname==='/web/'?'/web/index.html':pathname));
 if(!file.startsWith(root+path.sep))return r.writeHead(404).end();
 try{
  const ext=path.extname(file),type={'.html':'text/html','.js':'text/javascript','.mjs':'text/javascript','.css':'text/css','.jpg':'image/jpeg'}[ext];
  if(!type)return r.writeHead(404).end();
  r.setHeader('Content-Type',type);r.end(await fs.readFile(file));
 }catch{r.writeHead(404).end();}
})}
const browserOpts={executablePath:process.env.CHROMIUM||chromium.executablePath(),args:['--no-sandbox','--disable-dev-shm-usage']};
const wait=(page,text)=>page.getByText(text).first().waitFor();
const go=(page,nav)=>page.locator('nav [data-nav="'+nav+'"]').click();
const act=(page,key)=>page.locator('[data-act="'+key+'"]').first();
const input=(page,key)=>page.locator('[data-input="'+key+'"]');
async function download(dir,page,click,filename){
 const promise=page.waitForEvent('download');await click();const file=await promise;
 const target=path.join(dir,filename);await file.saveAs(target);return [target,file.suggestedFilename()];
}
test('studio worktable preserves the exact two-spread review and export across a failed save and browser restart',{timeout:90000},async()=>{
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'shubhavele-album-journey-'));
 const profile=path.join(dir,'profile'),out=process.env.ALBUM_QA_OUT?path.resolve(process.env.ALBUM_QA_OUT):path.join(dir,'downloads');
 const server=studioServer(),errors=[],egress=[];
 let context,browser;
 try{
  await fs.mkdir(out,{recursive:true});
  await new Promise((ok,bad)=>{server.once('error',bad);server.listen(0,'127.0.0.1',ok);});
  const origin='http://127.0.0.1:'+server.address().port;
  function watch(ctx){
   ctx.setDefaultTimeout(12000);
   return ctx.route('**/*',r=>{
    const url=r.request().url();
    if(url.startsWith(origin+'/')||url.startsWith('file:'))return r.continue();
    egress.push(url);return r.abort();
   });
  }
  async function launch(route){
   context=await chromium.launchPersistentContext(profile,{...browserOpts,viewport:{width:393,height:820},acceptDownloads:true});await watch(context);
   const page=context.pages()[0]||await context.newPage();page.on('pageerror',e=>errors.push(e.message));
   await page.goto(origin+'/web/#'+route);return page;
  }
  // 1. Upload actual synthetic files, then separate the family suggestion from the couple's choices.
  let page=await launch('projects');
  await page.locator('[data-new]').click();await page.getByLabel('Project title').fill('Synthetic album integration');
  await page.getByRole('button',{name:'Create project',exact:true}).click();await page.getByRole('heading',{name:'Synthetic album integration',exact:true}).waitFor();
  await go(page,'gallery');await page.getByLabel('Import ceremony').fill('Fictional ceremony');
  await page.getByLabel('Choose proof photos').setInputFiles(fixtures);
  await wait(page,/Imported 3 proofs into Fictional ceremony/);
  await page.getByRole('button',{name:'Family',exact:true}).click();
  await page.getByRole('button',{name:new RegExp('^Suggest '+names[2])}).click();
  await wait(page,/1 family suggestion/);
  await page.getByRole('button',{name:'Couple',exact:true}).click();
  const selected=[];
  for(const name of names.slice(0,2)){const pick=page.getByRole('button',{name:new RegExp('^Select '+name)});
   selected.push(await pick.getAttribute('data-pick'));await pick.click()}
  await wait(page,/2 couple picks/);
  await page.getByRole('button',{name:'Review and approve',exact:true}).click();
  await page.getByRole('button',{name:'Approve 2 proofs',exact:true}).click();
  await wait(page,/Approved revision 1/);
  const [csv]=await download(out,page,()=>page.getByRole('button',{name:'Export v1 CSV'}).click(),'approved.csv');
  const csvBytes=await fs.readFile(csv,'utf8');
  for(const f of fixtures.slice(0,2)){assert.ok(csvBytes.includes(f.name));assert.ok(csvBytes.includes(sha(f.buffer)))}
  assert.ok(!csvBytes.includes(names[2]));console.log('1. Three physical synthetic PNG inputs; only the two chosen proofs and source digests reached approval.');
  // 2. Freeze the album from the couple's choices, before making any client-facing files.
  await go(page,'album');await wait(page,/Couple-approved selection/);
  assert.match(await page.locator('.al-inspect').textContent(),/Couple-approved selection · Gallery v1/);
  const choices=await input(page,'photo').locator('option').evaluateAll(els=>els.map(e=>e.value).filter(Boolean));
  assert.deepEqual(choices.slice().sort(),selected.slice().sort());
  await input(page,'photo').selectOption(selected[0]);await input(page,'side').selectOption('right');
  await input(page,'photo').selectOption(selected[1]);
  await input(page,'x').fill('25');await input(page,'x').dispatchEvent('change');
  await act(page,'copy').click();await input(page,'photo').selectOption(selected[1]);
  await input(page,'side').selectOption('right');await input(page,'photo').selectOption(selected[0]);
  await act(page,'freeze').click();await act(page,'approve').waitFor();
  await page.waitForFunction(()=>!document.querySelector('[data-act=print]').disabled);
  assert.deepEqual(await input(page,'reviewspread').locator('option').allTextContents(),[
    'Spread 01 · Not reviewed','Spread 02 · Not reviewed'
  ],'a frozen proof must expose a direct index of its own spreads');
  const [pdf,pdfName]=await download(out,page,()=>act(page,'print').click(),'before.pdf');
  assert.equal(pdfName,'album-proof-r1.pdf');
  const pdfBytes=await fs.readFile(pdf);assert.match(pdfBytes.toString('latin1'),/\/Type \/Pages \/Count 2/);
  assert.match(pdfBytes.toString('latin1'),/\/MediaBox \[0 0 841\.89 595\.28\]/);
  const [html,htmlName]=await download(out,page,()=>act(page,'portable').click(),'for-couple.html');
  assert.equal(htmlName,'album-review-r1.html');
  const htmlText=await fs.readFile(html,'utf8');for(const name of names)assert.ok(!htmlText.includes(name));
  assert.match(htmlText,/approved photo selection · Gallery v1/);assert.match(htmlText,/not an approval record/);
  console.log('2. Frozen 2-spread A4 PDF and self-contained HTML download from the same approved-photo revision.');
  // 3. Open the downloaded file on a separate, fully offline browser context.
  browser=await chromium.launch(browserOpts);
  const offline=await browser.newContext({offline:true,viewport:{width:320,height:740},acceptDownloads:true});
  await watch(offline);const couple=await offline.newPage();couple.on('pageerror',e=>errors.push(e.message));
  if(process.env.STUDIO_OFFLINE_HTML==='memory') await couple.setContent(await fs.readFile(html,'utf8'));
  else await couple.goto(pathToFileURL(html).href);
  assert.ok(await couple.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  assert.equal(await couple.locator('article[data-page]').count(),2);
  const pixels=await couple.locator('article img').evaluateAll(async imgs=>Promise.all(imgs.map(async img=>{
   await img.decode();const c=document.createElement('canvas');c.width=c.height=1;
   const g=c.getContext('2d');g.drawImage(img,0,0,1,1);return [...g.getImageData(0,0,1,1).data].slice(0,3);
  })));
  assert.equal(pixels.length,4);
  for(let i=0;i<4;i++){const want=rgb[[0,1,1,0][i]];assert.ok(want.every((v,c)=>Math.abs(v-pixels[i][c])<=5))}
  const rows=couple.locator('[data-page]');await rows.nth(0).locator('select').selectOption('approved');
  await rows.nth(1).locator('select').selectOption('changes');
  await rows.nth(1).locator('textarea').fill('Move portrait toward the margin.');
  await couple.locator('#reviewer').fill('Fictional reviewer');
  const [response,responseName]=await download(out,couple,()=>couple.getByRole('button',{name:'Download my review'}).click(),'returned.json');
  assert.equal(responseName,'album-review-r1.json');await browser.close();browser=null;
  console.log('3. A second offline browser opened exact frozen pixels at 320px and returned approved/changes decisions.');
  // 4. Reject the first local save, then retry the same response after an actual browser restart.
  await page.evaluate(()=>{
   const save=Storage.prototype.setItem;
   Storage.prototype.setItem=function(key,...args){
    if(key.endsWith(':album.v1'))throw new DOMException('Synthetic storage quota limit','QuotaExceededError');
    return save.call(this,key,...args);
   };
  });
  await page.locator('[data-import]').setInputFiles(response);await wait(page,/Could not save this review/);
  await wait(page,/0\/2 spreads approved/);
  await act(page,'edit').click();await act(page,'proofs').click();await wait(page,/0\/2 spreads approved/);
  await context.close();context=null;
  page=await launch('album');await act(page,'proofs').click();await wait(page,/0\/2 spreads approved/);
  await page.waitForFunction(()=>!document.querySelector('[data-act=print]').disabled);
  await page.locator('[data-import]').setInputFiles(response);await wait(page,/Imported offline decisions/);
  await wait(page,/1\/2 spreads approved/);
  await page.setViewportSize({width:320,height:820});
  const jump=input(page,'reviewspread');
  assert.deepEqual(await jump.locator('option').allTextContents(),[
    'Spread 01 · Approved locally','Spread 02 · Changes requested'
  ]);
  const archive=()=>page.evaluate(()=>Object.entries(localStorage).find(([k])=>k.endsWith(':album.v1'))?.[1]);
  const beforeJump=await archive();
  await jump.focus();await jump.press('ArrowDown');
  assert.equal(await jump.inputValue(),'1');
  assert.equal(await jump.evaluate(el=>el===document.activeElement),true);
  await wait(page,/Move portrait toward the margin/);
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  await input(page,'comment').fill('Unsaved fictional feedback');
  page.once('dialog',d=>d.dismiss());
  await jump.selectOption('0');
  assert.equal(await jump.inputValue(),'1','cancel restores the current spread');
  assert.equal(await input(page,'comment').inputValue(),'Unsaved fictional feedback');
  await input(page,'comment').fill('');
  await jump.selectOption('0');await jump.selectOption('1');
  assert.equal(await archive(),beforeJump,'navigating cannot change the archive');
  await page.locator('[data-import]').setInputFiles(response);await wait(page,/already imported/);
  await context.close();context=null;
  page=await launch('album');await input(page,'side').selectOption('right');
  assert.equal(await input(page,'x').inputValue(),'25');
  await act(page,'proofs').click();await wait(page,/1\/2 spreads approved/);
  await page.waitForFunction(()=>!document.querySelector('[data-act=print]').disabled);
  assert.deepEqual(await input(page,'reviewspread').locator('option').allTextContents(),[
    'Spread 01 · Approved locally','Spread 02 · Changes requested'
  ]);
  await input(page,'reviewspread').selectOption('1');await wait(page,/Move portrait toward the margin/);
  const [after]=await download(out,page,()=>act(page,'print').click(),'after-restart.pdf');
  assert.equal(sha(await fs.readFile(after)),sha(pdfBytes),'persisted frozen proof PDF bytes unchanged');
  // 5. The same layout may be frozen against a newer approved gallery handoff.
  // The old archive stays pinned to v1 and never borrows the new proof's approvals.
  await act(page,'edit').click();await wait(page,/Couple-approved selection · Gallery v1/);
  const galleryTab=await context.newPage();galleryTab.on('pageerror',e=>errors.push(e.message));
  await galleryTab.goto(origin+'/web/#gallery');
  await galleryTab.getByRole('button',{name:'Couple',exact:true}).click();
  await galleryTab.getByRole('button',{name:new RegExp('^Select '+names[2])}).click();
  await galleryTab.getByRole('button',{name:'Review and approve',exact:true}).click();
  await galleryTab.getByRole('button',{name:'Approve 3 proofs',exact:true}).click();
  await wait(galleryTab,/Approved revision 2/);
  await galleryTab.close();
  await act(page,'freeze').click();
  await wait(page,/The gallery selection changed. Check the photos/);
  await wait(page,/Couple-approved selection · Gallery v2/);
  assert.equal(await act(page,'proofs').textContent(),'Proofs (1)');
  await act(page,'freeze').click();await page.getByText('Proof 2',{exact:true}).waitFor();
  await wait(page,/Gallery v2 · 0\/2 spreads approved/);
  assert.deepEqual(await input(page,'reviewspread').locator('option').allTextContents(),[
    'Spread 01 · Not reviewed','Spread 02 · Not reviewed'
  ]);
  const first=input(page,'revision').locator('option').first();
  await input(page,'revision').selectOption(await first.getAttribute('value'));
  await wait(page,/Gallery v1 · 1\/2 spreads approved/);
  assert.deepEqual(await input(page,'reviewspread').locator('option').allTextContents(),[
    'Spread 01 · Approved locally','Spread 02 · Changes requested'
  ]);
  // 6. Same-project draft drag is an alternative to the existing picker,
  // not a path to import another file or change an already frozen proof.
  await page.setViewportSize({width:1280,height:1100});
  await act(page,'edit').click();await wait(page,/Couple-approved selection · Gallery v2/);
  const tray=page.locator('[data-al-photo-tray]');
  assert.equal(await tray.count(),1,'the current local Photo for frame pool should have an optional pointer tray');
  await tray.locator('summary').click();
  const chips=tray.locator('[data-al-drag-photo]');
  await chips.first().waitFor();
  const chip=id=>tray.locator('[data-al-drag-photo="'+id+'"]');
  const listed=await chips.evaluateAll(els=>els.map(x=>x.dataset.alDragPhoto));
  const photoOptions=()=>input(page,'photo').locator('option').evaluateAll(els=>els.map(e=>e.value).filter(Boolean));
  assert.equal(listed.length,3,['the tray is the current v2 approved pool',listed]);
  assert.deepEqual(listed,await photoOptions());
  const frame=page.locator('.al-stage [data-act=frame][data-side=left][data-i="0"]');
  const beforeDrag=JSON.parse(await archive());
  const external=await page.evaluateHandle(()=>{const d=new DataTransfer();d.setData('text/plain','not a project photo');return d});
  await frame.dispatchEvent('dragover',{dataTransfer:external});await frame.dispatchEvent('drop',{dataTransfer:external});
  await external.dispose();assert.deepEqual(JSON.parse(await archive()),beforeDrag);
  await page.evaluate(()=>document.addEventListener('dragstart',e=>{window.dragPublic={text:e.dataTransfer.getData('text/plain'),types:[...e.dataTransfer.types]};},{once:true}));
  async function dragIntoFrame(source){
   await source.scrollIntoViewIfNeeded();await frame.scrollIntoViewIfNeeded();
   const from=await source.boundingBox(),to=await frame.boundingBox();
   assert.ok(from&&to);
   const x=from.x+from.width/2,y=from.y+from.height/2,tx=to.x+to.width/2,ty=to.y+to.height/2;
   await page.mouse.move(x,y);await page.mouse.down();
   await page.mouse.move(x+12,y+1,{steps:4});
   await page.mouse.move(tx,ty,{steps:20});
   await page.mouse.move(tx+2,ty+2);await page.mouse.up();
  }
  await dragIntoFrame(chip(selected[1]));
  await page.waitForFunction(id=>Object.entries(localStorage).some(([k,v])=>k.endsWith(':album.v1')&&JSON.parse(v).spreads[0].left.boxes[0].id===id),selected[1]);
  assert.equal(await input(page,'photo').inputValue(),selected[1]);
  assert.deepEqual(await page.evaluate(()=>window.dragPublic),{text:'Album photo',types:['text/plain']});
  assert.deepEqual(JSON.parse(await archive()).proofs,beforeDrag.proofs,'draft drag cannot change frozen images or decisions');

  // A formerly permitted source becomes unavailable through an ordinary
  // local Gallery v3 approval made in another tab, not a forged app call.
  // Keep a second, genuine Album picker open while a different tab updates
  // the couple-approved Gallery revision. The previous selection must not
  // change the saved draft from a keyboard/touch picker either.
  const stalePickerTab=await context.newPage();
  await stalePickerTab.setViewportSize({width:390,height:820});
  await stalePickerTab.goto(origin+'/web/#album');
  await wait(stalePickerTab,/Couple-approved selection · Gallery v2/);
  const nextGallery=await context.newPage();nextGallery.on('pageerror',e=>errors.push(e.message));
  await nextGallery.goto(origin+'/web/#gallery');
  await nextGallery.getByRole('button',{name:'Couple',exact:true}).click();
  await nextGallery.getByRole('button',{name:new RegExp('^Select '+names[0])}).click();
  await nextGallery.getByRole('button',{name:'Review and approve',exact:true}).click();
  await nextGallery.getByRole('button',{name:'Approve 2 proofs',exact:true}).click();
  await wait(nextGallery,/Approved revision 3/);await nextGallery.close();
  const beforeStale=await archive();
  const staleField=input(stalePickerTab,'photo');
  await staleField.focus();
  await staleField.selectOption(selected[0]);
  await stalePickerTab.waitForFunction(previous=>
    document.querySelector('.al-status')?.textContent.includes('gallery selection changed')||
    Object.entries(localStorage).find(([key])=>key.endsWith(':album.v1'))?.[1]!==previous,beforeStale);
  assert.equal((await archive())===beforeStale,true,'stale picker must not write any album state');
  await wait(stalePickerTab,/Couple-approved selection · Gallery v3/);
  assert.equal(await staleField.locator('option').evaluateAll((els,id)=>els.some(e=>e.value===id),selected[0]),false);
  assert.equal(await staleField.evaluate(el=>el===document.activeElement),true);
  await stalePickerTab.close();
  await dragIntoFrame(chip(selected[0]));
  await wait(page,/The gallery selection changed. Choose a current photo/);
  await wait(page,/Couple-approved selection · Gallery v3/);
  assert.equal(await chip(selected[0]).count(),0);
  assert.deepEqual(await photoOptions(),await chips.evaluateAll(els=>els.map(x=>x.dataset.alDragPhoto)));
  assert.equal(await archive(),beforeStale,'a stale drag may refresh the source but must not write the draft');
  for(const width of [390,320]){
   await page.setViewportSize({width,height:820});
   assert.equal(await input(page,'photo').isVisible(),true);
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  }
  const keyboardChoice=(await photoOptions()).find(id=>id!==selected[1]);
  const pickByKeyboard=input(page,'photo');
  await pickByKeyboard.focus();
  const choiceIndex=(await photoOptions()).indexOf(keyboardChoice);
  await pickByKeyboard.press(choiceIndex===0?'ArrowUp':'ArrowDown');
  await page.waitForFunction(id=>Object.entries(localStorage).some(([k,v])=>k.endsWith(':album.v1')&&JSON.parse(v).spreads[0].left.boxes[0].id===id),keyboardChoice);
  assert.deepEqual(JSON.parse(await archive()).proofs,beforeDrag.proofs);
  await act(page,'proofs').click();
  await wait(page,/Gallery v1 · 1\/2 spreads approved/);
  await page.waitForFunction(()=>!document.querySelector('[data-act=print]').disabled);
  assert.equal(await tray.count(),0);
  const [afterDragPdf]=await download(out,page,()=>act(page,'print').click(),'after-drag.pdf');
  const [afterDragHtml]=await download(out,page,()=>act(page,'portable').click(),'after-drag.html');
  assert.equal(sha(await fs.readFile(afterDragPdf)),sha(pdfBytes),'draft dragging must not change actual earlier PDF bytes');
  assert.equal(sha(await fs.readFile(afterDragHtml)),sha(await fs.readFile(html)),'draft dragging must not change actual earlier portable proof bytes');
  console.log('6. Native draft drag uses the same approved photo IDs, carries no filename, rejects external and stale choices, and leaves the mobile keyboard picker and frozen proof files intact.');
  assert.deepEqual(errors,[]);assert.deepEqual(egress,[]);
  console.log('4. Failed import left no approval; retry after true Chromium restart worked, replay was rejected, second restart kept review and the byte-identical PDF.');
  console.log('5. Stale editor caught a newer selection made in another tab; the new proof is unapproved and the old proof remains bound to Gallery v1.');
  console.log('PASS: 6 end-to-end stages; zero uncaught browser errors and zero external network requests; PDF SHA-256 '+sha(pdfBytes));
 }finally{
  try{if(context)await context.close();if(browser)await browser.close();}
  finally{
   if(server.listening)await new Promise(ok=>{server.close(ok);server.closeAllConnections()});
   await fs.rm(dir,{recursive:true,force:true});
  }
 }
});
