const {test}=require('node:test'),path=require('node:path');
const {chromium}=require('playwright');
const {assert,serve,noOverflow,png}=require('../qa/lib.cjs');
test('dismissing a navigation guard preserves pending proof review and exact client context on phone widths',{timeout:60000},async()=>{
 const {server,url}=await serve(path.join(__dirname,'..'));let browser;const errors=[],egress=[];
 try{
  browser=await chromium.launch({executablePath:process.env.CHROMIUM||chromium.executablePath(),args:['--no-sandbox','--disable-dev-shm-usage']});
  for(const width of [320,390]){
   const ctx=await browser.newContext({viewport:{width,height:800}}),page=await ctx.newPage();page.setDefaultTimeout(10000);
   page.on('pageerror',e=>errors.push(e.message));await page.route('**/*',r=>{if(r.request().url().startsWith(url+'/'))return r.continue();egress.push(r.request().url());return r.abort()});
   let accept=false,prompts=[];page.on('dialog',d=>{prompts.push(d.message());return accept?d.accept():d.dismiss()});
   await page.goto(url+'/web/#projects');const field=k=>page.locator('[data-input='+k+']'),act=k=>page.locator('[data-act='+k+']').first(),nav=name=>page.locator('nav [data-nav='+name+']').click();
   const switcher=page.getByRole('combobox',{name:'Switch project'});
   const make=async title=>{await nav('projects');await page.getByRole('button',{name:'New project',exact:true}).click();await page.getByLabel('Project title').fill(title);await page.getByRole('button',{name:'Create project',exact:true}).click();await page.getByRole('heading',{name:title,exact:true}).waitFor();return switcher.inputValue()};
   const other=await make('Fictional separate project'),pid=await make('Fictional review project');
   await nav('gallery');await page.getByLabel('Import ceremony').fill('Fictional test');await page.getByLabel('Choose proof photos').setInputFiles({name:'sample-recovery.png',mimeType:'image/png',buffer:png(2)});await page.getByText(/Imported 1 proof/).first().waitFor();
   await page.getByRole('button',{name:'Couple',exact:true}).click();const choose=page.getByRole('button',{name:'Select sample-recovery.png'}),photo=await choose.getAttribute('data-pick');await choose.click();
   await page.getByRole('button',{name:'Review and approve',exact:true}).click();await page.getByRole('button',{name:'Approve 1 proof',exact:true}).click();await page.getByText(/Approved revision 1/).first().waitFor();
   await nav('album');await field('photo').selectOption(photo);await field('side').selectOption('right');await field('photo').selectOption(photo);await act('freeze').click();await page.waitForFunction(()=>document.querySelector('[data-act=approve]')?.disabled===false);
   const proof=await field('revision').inputValue(),archive=()=>page.evaluate(id=>localStorage.getItem('shubhavele.photo.desk.v1:p:'+id+':album.v1'),pid);
   const before=await archive(),fill=async()=>{await field('reviewer').fill('Fictional reviewer');await field('comment').fill('Unsaved exact proof correction')};
   const unchanged=async()=>{await page.waitForFunction(()=>location.hash==='#album');assert.equal(await switcher.inputValue(),pid);assert.equal(await field('revision').inputValue(),proof);assert.equal(await field('reviewer').inputValue(),'Fictional reviewer');assert.equal(await field('comment').inputValue(),'Unsaved exact proof correction');assert.equal(await archive(),before)};
   await fill();await nav('gallery');
   // This is the original defect: clicking another Worktable area used to tear
   // down the album without warning, losing both fields.
   await page.waitForTimeout(150);
   assert.equal(prompts.length,1,'leaving the Album with pending text needs one explicit confirmation');await unchanged();
   prompts=[];await switcher.selectOption(other);assert.equal(prompts.length,1);await unchanged();
   prompts=[];await page.evaluate(()=>history.back());await page.waitForTimeout(150);assert.equal(prompts.length,1);await unchanged();
   prompts=[];await page.evaluate(()=>location.hash='#projects');await page.waitForTimeout(150);assert.equal(prompts.length,1);await unchanged();
   await noOverflow(page,'pending review worktable on '+width);
   // A confirmed discard is not a saved comment, and no data moves to another project.
   accept=true;prompts=[];await switcher.selectOption(other);await page.waitForFunction(id=>document.querySelector('#sk-project-select')?.value===id,other);await page.getByRole('heading',{name:'Album atelier'}).waitFor();
   assert.equal(prompts.length,1);assert.equal(await archive(),before);assert.equal(await field('comment').count(),0);
   await switcher.selectOption(pid);await page.getByRole('heading',{name:'Album atelier'}).waitFor();await act('proofs').click();await page.waitForFunction(()=>document.querySelector('[data-act=approve]')?.disabled===false);assert.equal(await field('comment').inputValue(),'');
   assert.equal(await archive(),before);await ctx.close();
  }
  assert.deepEqual(errors,[]);assert.deepEqual(egress,[]);
 }finally{await browser?.close();await new Promise(ok=>server.close(ok));}
});
