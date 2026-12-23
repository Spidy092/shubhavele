const {test}=require('node:test'),path=require('node:path'),os=require('node:os');
const {chromium}=require('playwright');
const {assert,fs,serve,noOverflow,png,dl}=require('../qa/lib.cjs');
test('actual approved-project layout and immutable proof support read-only keyboard magnification at phone and desktop sizes',{timeout:70000},async()=>{
 const {server,url}=await serve(path.join(__dirname,'..')),dir=await fs.promises.mkdtemp(path.join(os.tmpdir(),'album-inspection-'));
 let browser;const errors=[],egress=[];
 try{
  browser=await chromium.launch({executablePath:process.env.CHROMIUM||chromium.executablePath(),args:['--no-sandbox','--disable-dev-shm-usage']});
  const ctx=await browser.newContext({viewport:{width:320,height:760},acceptDownloads:true,reducedMotion:'reduce'});const page=await ctx.newPage();page.setDefaultTimeout(10000);
  page.on('pageerror',e=>errors.push(e.message));await page.route('**/*',r=>{if(r.request().url().startsWith(url+'/'))return r.continue();egress.push(r.request().url());return r.abort()});
  await page.goto(url+'/web/#projects');const go=tab=>page.locator('nav [data-nav='+tab+']').click();
  await page.locator('[data-new]').click();await page.getByLabel('Project title').fill('Fictional spread magnification');
  await page.getByRole('button',{name:'Create project',exact:true}).click();await page.getByRole('heading',{name:'Fictional spread magnification',exact:true}).waitFor();
  await go('gallery');await page.getByLabel('Import ceremony').fill('Fictional ceremony');
  const names=['sample-red.png','sample-amber.png','family-only.png'];await page.getByLabel('Choose proof photos').setInputFiles(names.map((name,i)=>({name,mimeType:'image/png',buffer:png(i)})));
  await page.getByText(/Imported 3 proofs/).first().waitFor();
  await page.getByRole('button',{name:'Family',exact:true}).click();await page.getByRole('button',{name:'Suggest family-only.png'}).click();
  await page.getByRole('button',{name:'Couple',exact:true}).click();const selected=[];
  for(const name of names.slice(0,2)){const btn=page.getByRole('button',{name:'Select '+name});selected.push(await btn.getAttribute('data-pick'));await btn.click()}
  await page.getByRole('button',{name:'Review and approve',exact:true}).click();await page.getByRole('button',{name:'Approve 2 proofs',exact:true}).click();
  await page.getByText(/Approved revision 1/).first().waitFor();await go('album');await page.getByText(/Couple-approved selection/).first().waitFor();
  const field=k=>page.locator('[data-input='+k+']'),action=k=>page.locator('[data-act='+k+']').first();
  const raw=()=>page.evaluate(()=>localStorage.getItem('shubhavele.photo.desk.v1:p:'+JSON.parse(localStorage.getItem('shubhavele.photo.desk.v1:active'))+':album.v1'));
  const source=locator=>locator.locator('img').evaluateAll(xs=>xs.map(i=>({src:i.getAttribute('src'),crop:i.style.objectPosition})));
  await field('photo').selectOption(selected[0]);await field('side').selectOption('right');await field('photo').selectOption(selected[1]);await field('x').fill('17');await field('x').dispatchEvent('change');
  await page.waitForFunction(()=>JSON.parse(localStorage.getItem('shubhavele.photo.desk.v1:p:'+JSON.parse(localStorage.getItem('shubhavele.photo.desk.v1:active'))+':album.v1')).spreads[0].right.boxes[0].x===17);
  const before=await raw(),working=await source(page.locator('.al-stage'));assert.equal(working.length,2);assert.equal(working[1].crop,'17% 50%');
  const dialog=page.getByRole('dialog',{name:'Inspect spread'}),canvas=dialog.getByRole('region',{name:/Spread canvas/});
  for(const width of [320,390,1440]){
   await page.setViewportSize({width,height:820});await action('inspect').focus();await action('inspect').press('Enter');await dialog.waitFor();
   assert.equal(await dialog.getByRole('button',{name:'Close'}).evaluate(e=>e===document.activeElement),true);
   for(let i=0;i<7;i++){await page.keyboard.press('Tab');assert(await dialog.evaluate(e=>e.contains(document.activeElement)));}

   assert.deepEqual(await source(dialog),working);assert.equal(await dialog.locator('img').count(),2);
   assert.equal(await dialog.locator('[data-act=frame]').count(),0);
   assert.equal(await dialog.getByRole('button',{name:'Fit width'}).getAttribute('aria-pressed'),'true');
   const zoom=dialog.getByRole('button',{name:'200%',exact:true});await zoom.focus();await zoom.press('Enter');
   assert.equal(await zoom.getAttribute('aria-pressed'),'true');
   const geometry=await canvas.evaluate(e=>({w:e.clientWidth,scroll:e.scrollWidth,art:e.firstElementChild.getBoundingClientRect().width}));
   assert(geometry.scroll>geometry.w*1.7,JSON.stringify(geometry));await canvas.focus();
   await canvas.evaluate(e=>e.scrollLeft=0);await canvas.press('ArrowRight');
   await page.waitForFunction(()=>document.querySelector('.al-inspection-scroll').scrollLeft>0);
   await noOverflow(page,'Inspect spread at '+width);
   const metrics=await dialog.evaluate(el=>{const b=el.getBoundingClientRect();return {x:b.x,y:b.y,r:b.right,t:b.bottom,sw:el.scrollWidth,cw:el.clientWidth}});
   assert(metrics.x>=0&&metrics.r<=width&&metrics.y>=0&&metrics.t<=820&&metrics.sw<=metrics.cw+1,JSON.stringify(metrics));
   if(process.env.ALBUM_INSPECTION_OUT){await fs.promises.mkdir(process.env.ALBUM_INSPECTION_OUT,{recursive:true});await page.screenshot({path:path.join(process.env.ALBUM_INSPECTION_OUT,'zoom-'+width+'.png')});}
   await dialog.getByRole('button',{name:'Fit width'}).click();assert.equal(await canvas.evaluate(e=>e.scrollWidth<=e.clientWidth+1),true);
   await page.keyboard.press('Escape');await dialog.waitFor({state:'hidden'});assert.equal(await action('inspect').evaluate(e=>e===document.activeElement),true);assert.equal(await raw(),before);
  }
  await page.setViewportSize({width:390,height:820});await action('freeze').click();await page.waitForFunction(()=>!document.querySelector('[data-act=approve]')?.disabled&&document.querySelector('.al-stage img'));
  const pdf=await dl(page,()=>action('print').click(),dir);const oldPdf=pdf.sha256;
  const proofBefore=await raw();const frozen=await source(page.locator('.al-stage'));assert.equal(frozen[1].crop,'17% 50%');assert(frozen.every(x=>x.src.startsWith('blob:')));
  await field('reviewer').fill('Fictional reviewer');await field('comment').fill('Unsaved crop note');
  await action('inspect').click();await dialog.waitFor();assert.match(await dialog.textContent(),/Proof 1/);assert.deepEqual(await source(dialog),frozen);
  await dialog.getByRole('button',{name:'150%'}).click();await dialog.getByRole('button',{name:'Close'}).click();
  assert.equal(await field('reviewer').inputValue(),'Fictional reviewer');assert.equal(await field('comment').inputValue(),'Unsaved crop note');assert.equal(await raw(),proofBefore);
  // Background photo scope refresh closes the modal safely; no unsaved comment or proof change.
  await action('inspect').click();await dialog.waitFor();await page.evaluate(()=>document.dispatchEvent(new Event('studio:photos')));
  await dialog.waitFor({state:'hidden'});assert.equal(await field('comment').inputValue(),'Unsaved crop note');assert.equal(await action('inspect').evaluate(e=>e===document.activeElement),true);
  await field('comment').fill('');await field('reviewer').fill('');await action('edit').click();await field('side').selectOption('right');await field('x').fill('80');await field('x').dispatchEvent('change');
  await action('proofs').click();await page.waitForFunction(()=>document.querySelector('.al-stage img')&&!document.querySelector('[data-act=approve]').disabled);
  assert.equal((await source(page.locator('.al-stage')))[1].crop,'17% 50%');await action('inspect').click();await dialog.waitFor();assert.equal((await source(dialog))[1].crop,'17% 50%');
  await dialog.getByRole('button',{name:'Close'}).click();assert.equal((await dl(page,()=>action('print').click(),dir)).sha256,oldPdf);
  const final=JSON.parse(await raw());assert.equal(final.spreads[0].right.boxes[0].x,80);assert.equal(final.proofs[0].snapshot.spreads[0].right.boxes[0].x,17);
  assert.deepEqual(errors,[]);assert.deepEqual(egress,[]);
 } finally {await browser?.close();await new Promise(ok=>server.close(ok));await fs.promises.rm(dir,{recursive:true,force:true});}
});
