const {test}=require('node:test'),path=require('node:path'),os=require('node:os');
const {chromium}=require('playwright');
const {assert,fs,serve,noOverflow,dl}=require('../qa/lib.cjs');
test('source desk downloads geometry; another project adds an empty spread, never a copy of the source', {timeout:65000},async()=>{
 const {server,url}=await serve(path.join(__dirname,'..')),dir=await fs.promises.mkdtemp(path.join(os.tmpdir(),'album-layout-qa-'));
 let browser;const errors=[],egress=[];
 try{
  browser=await chromium.launch({executablePath:process.env.CHROMIUM||chromium.executablePath(),args:['--no-sandbox','--disable-dev-shm-usage']});
  const ctx=await browser.newContext({viewport:{width:320,height:760},acceptDownloads:true});const page=await ctx.newPage();page.setDefaultTimeout(8000);
  page.on('pageerror',e=>errors.push(e.message));await page.route('**/*',r=>{if(r.request().url().startsWith(url+'/'))return r.continue();egress.push(r.request().url());return r.abort()});
  await page.goto(url+'/web/#projects');
  const make=async name=>{await page.locator('nav [data-nav=projects]').click();await page.locator('[data-new]').click();await page.getByLabel('Project title').fill(name);await page.getByRole('button',{name:'Create project',exact:true}).click();await page.getByRole('heading',{name,exact:true}).waitFor();await page.locator('nav [data-nav=album]').click();await page.getByRole('heading',{name:'Album atelier'}).waitFor()};
  const state=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('shubhavele.photo.desk.v1:p:'+JSON.parse(localStorage.getItem('shubhavele.photo.desk.v1:active'))+':album.v1')));
  const waitCaption=async title=>page.waitForFunction(t=>JSON.parse(localStorage.getItem('shubhavele.photo.desk.v1:p:'+JSON.parse(localStorage.getItem('shubhavele.photo.desk.v1:active'))+':album.v1'))?.spreads[0].title===t,title);
  const input=k=>page.locator('[data-input='+k+']');
  await make('Fictional SOURCE');await input('mode').selectOption('panorama');await input('layout').selectOption('trio');
  await input('spreadtitle').fill('Private ceremony');await input('spreadtitle').press('Tab');
  const layout=await dl(page,()=>page.getByRole('button',{name:'Download layout only'}).click(),dir);
  assert.equal(layout.name,'shubhavele-spread-layout.json');assert.deepEqual(JSON.parse(layout.buffer),{kind:'shubhavele.album.layout.1',mode:'panorama',panorama:'trio'});
  await waitCaption('Private ceremony');const source=await state();assert.equal(source.spreads[0].title,'Private ceremony');
  await make('Fictional DESTINATION');await input('spreadtitle').fill('Keep this page');await input('spreadtitle').press('Tab');
  await waitCaption('Keep this page');const before=await state();const choose=async file=>{const wait=page.waitForEvent('filechooser');await page.getByRole('button',{name:'Add spread from layout…'}).click();await (await wait).setFiles(file)};
  const fake=(content)=>({name:'layout.json',mimeType:'application/json',buffer:Buffer.from(content)});
  await choose(fake(JSON.stringify({...JSON.parse(layout.buffer),photo:'hidden'})));await page.getByText(/No spread was added/).first().waitFor();assert.deepEqual(await state(),before);
  await choose(fake(' '.repeat(1025)));await page.getByText(/1 KiB or smaller/).first().waitFor();assert.deepEqual(await state(),before);
  await choose(layout.path);await page.getByText(/Added an empty spread/).first().waitFor();
  const after=await state();assert.deepEqual(after.spreads[0],before.spreads[0]);assert.deepEqual(after.proofs,before.proofs);
  const added=after.spreads[1];assert.notEqual(added.id,source.spreads[0].id);assert.equal(added.panorama.layout,'trio');assert.equal(added.title,'');assert.ok(added.panorama.boxes.every(b=>!b.id));
  assert.equal(await input('layout').evaluate(el=>el===document.activeElement),true);
  for(const width of [320,360,390,768,1440]){await page.setViewportSize({width,height:800});await noOverflow(page,'Album layout card width '+width);if(process.env.ALBUM_LAYOUT_QA_OUT){await fs.promises.mkdir(process.env.ALBUM_LAYOUT_QA_OUT,{recursive:true});await page.getByRole('heading',{name:'Reuse a spread layout'}).locator('xpath=../..').screenshot({path:path.join(process.env.ALBUM_LAYOUT_QA_OUT,'layout-'+width+'.png')})}}
  await page.reload();await page.getByRole('button',{name:'Open spread 2'}).click();assert.equal(await input('layout').inputValue(),'trio');
  assert.equal((await state()).spreads[1].id,added.id);// A second tab may change this same project after the destination chooser was opened.
  const other=await page.context().newPage();await other.goto(url+'/web/#album');
  await other.locator('[data-input=spreadtitle]').fill('Other tab has priority');await other.locator('[data-input=spreadtitle]').press('Tab');
  await waitCaption('Other tab has priority');await choose(layout.path);await page.getByText(/changed in another tab/).first().waitFor();
  const latest=await state();assert.equal(latest.spreads.length,2);assert.equal(latest.spreads[0].title,'Other tab has priority');assert.equal(latest.spreads[1].id,added.id);
  assert.deepEqual(errors,[]);assert.deepEqual(egress,[]);
 }finally{await browser?.close();await new Promise(ok=>server.close(ok));await fs.promises.rm(dir,{recursive:true,force:true})}
});
