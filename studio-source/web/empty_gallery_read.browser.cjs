// The real local worktable must not materialize an empty non-demo gallery on read.
const assert=require('node:assert/strict');
const path=require('node:path');
const {test}=require('node:test');
const {chromium}=require('playwright');
const {png,serve,noOverflow}=require('../qa/lib.cjs');

for(const width of [320,390])test('empty project reads do not persist a gallery before the first real write at '+width+'px',{timeout:90000},async()=>{
 const {server,url}=await serve(path.resolve(__dirname,'..'));
 let browser;
 try{
  browser=await chromium.launch({executablePath:process.env.CHROMIUM||chromium.executablePath(),args:['--no-sandbox','--disable-dev-shm-usage']});
  const context=await browser.newContext({viewport:{width,height:820}});
  const errors=[],outgoing=[];
  await context.route('**/*',r=>{
   if(r.request().url().startsWith(url+'/'))return r.continue();
   outgoing.push(r.request().url());return r.abort();
  });
  const page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));
  await page.goto(url+'/web/#projects');
  await page.getByRole('button',{name:'New project',exact:true}).click();
  await page.getByRole('dialog').getByLabel('Project title',{exact:true}).fill('Fictional new studio project');
  await page.getByRole('button',{name:'Create project',exact:true}).click();
  await page.getByText('0 proofs · 0 approved',{exact:true}).waitFor();

  const projectId=await page.getByRole('combobox',{name:'Switch project'}).inputValue();
  assert.match(projectId,/^project-/);
  const stored=()=>page.evaluate(async id=>{
   const open=indexedDB.open('shubhavele.photo.desk.assets.v1',1);
   const db=await new Promise((ok,fail)=>{open.onsuccess=()=>ok(open.result);open.onerror=()=>fail(open.error)});
   try{
    const read=db.transaction('projects','readonly').objectStore('projects').get(id);
    const row=await new Promise((ok,fail)=>{read.onsuccess=()=>ok(read.result);read.onerror=()=>fail(read.error)});
    return row?{photos:row.photos.map(({id,name})=>({id,name})),approvedIds:row.approvedIds}:null;
   }finally{db.close()}
  },projectId);
  assert.deepEqual(await stored(),null,'opening the new project Overview only reads the Gallery and must leave no empty row');
  const go=name=>page.getByRole('link',{name,exact:true}).click();
  await go('Gallery');
  await page.getByText('Your contact sheet starts here.',{exact:true}).waitFor();
  assert.deepEqual(await stored(),null);

  await go('Album');
  await page.getByText('Gallery photos · not an approved selection',{exact:true}).waitFor();
  assert.equal(await page.locator('[data-input=photo] option').count(),1);
  const empty=await page.evaluate(async id=>{
   const {makeContext,projects}=await import('/web/store.js');
   const p=projects().find(p=>p.id===id),ctx=makeContext(p,()=>{});
   return Promise.all([ctx.listPhotos(),ctx.getApprovedPhotos(),ctx.getAlbumSource()]);
  },projectId);
  assert.deepEqual(empty,[[],[],{photos:[],approved:[],selection:null}]);
  assert.deepEqual(await stored(),null);

  await go('Gallery');
  await page.reload();
  await page.getByText('Your contact sheet starts here.',{exact:true}).waitFor();
  assert.deepEqual(await stored(),null,'reopening the empty Gallery did not create a row');
  await page.getByLabel('Import ceremony').fill('Fictional first ceremony');
  await page.getByLabel('Choose proof photos').setInputFiles({name:'first-proof.png',mimeType:'image/png',buffer:png(6)});
  await page.locator('.pg-card').getByText('first-proof.png',{exact:true}).waitFor();
  const first=await stored();
  assert.equal(first.photos.length,1);
  assert.equal(first.photos[0].name,'first-proof.png');
  assert.deepEqual(first.approvedIds,[]);

  await page.getByRole('button',{name:'Couple',exact:true}).click();
  await page.locator('[data-pick]').click();
  await page.getByRole('button',{name:'Review and approve',exact:true}).click();
  await page.getByRole('button',{name:'Approve 1 proof',exact:true}).click();
  await page.getByRole('button',{name:'Export v1 JSON',exact:true}).waitFor();
  const approved={photos:first.photos,approvedIds:[first.photos[0].id]};
  assert.deepEqual(await stored(),approved);
  await page.reload();
  await page.getByRole('button',{name:'Export v1 JSON',exact:true}).waitFor();
  assert.deepEqual(await stored(),approved);
  await noOverflow(page,'first real gallery import on a previously empty project');
  assert.deepEqual(errors,[]);assert.deepEqual(outgoing,[]);
 }finally{
  if(browser)await browser.close();
  await new Promise(ok=>{server.close(ok);server.closeAllConnections()});
 }
});
