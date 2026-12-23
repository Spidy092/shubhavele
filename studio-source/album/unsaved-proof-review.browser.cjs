// CHROMIUM=/path/to/chromium node --test studio-source/album/unsaved-proof-review.browser.cjs
const assert=require('node:assert/strict'),fs=require('node:fs/promises'),path=require('node:path'),os=require('node:os');
const {test}=require('node:test'),{chromium}=require('playwright'),{dl,noOverflow,png,serve}=require('../qa/lib.cjs');

test('Worktable keeps unsaved review text with the exact frozen spread',{timeout:90000},async()=>{
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'shubhavele-album-unsaved-review-'));
 const {server,url}=await serve(path.resolve(__dirname,'..'));
 const errors=[],egress=[],observed=[];
 let browser;
 try{
  browser=await chromium.launch({executablePath:process.env.CHROMIUM||chromium.executablePath(),args:['--no-sandbox','--disable-dev-shm-usage']});
  for(const width of [320,390]){
   const ctx=await browser.newContext({viewport:{width,height:820},acceptDownloads:true});
   await ctx.route('**/*',r=>{const req=r.request().url();if(req.startsWith(url+'/'))return r.continue();egress.push(req);return r.abort()});
   ctx.setDefaultTimeout(9000);
   const p=await ctx.newPage();p.on('pageerror',e=>errors.push(e.message));
   let accept=false,prompts=[];
   p.on('dialog',d=>{prompts.push(d.message());return accept?d.accept():d.dismiss()});
   const act=k=>p.locator('.al-host [data-act="'+k+'"]').first(),field=k=>p.locator('.al-host [data-input="'+k+'"]');
   const ready=()=>p.waitForFunction(()=>document.querySelector('.al-host [data-act=print]')?.disabled===false);
   const nav=name=>p.getByRole('link',{name,exact:true}).click();
   await p.goto(url+'/web/#projects');
   await p.getByRole('button',{name:'New project',exact:true}).click();
   const editor=p.getByRole('dialog');
   await editor.getByLabel('Project title',{exact:true}).fill('Fictional review album '+width);
   await editor.getByRole('button',{name:'Create project',exact:true}).click();
   // Creation changes the route asynchronously. Reading the switcher before
   // Project overview renders can bind these assertions to the old demo ID.
   await p.getByRole('heading',{name:'Fictional review album '+width,exact:true}).waitFor();
   const pid=await p.getByRole('combobox',{name:'Switch project'}).inputValue();
   const archive=()=>p.evaluate(id=>localStorage.getItem('shubhavele.photo.desk.v1:p:'+id+':album.v1'),pid);
   await nav('Gallery');await p.getByLabel('Import ceremony').fill('Fictional garden');
   await p.getByLabel('Choose proof photos').setInputFiles({name:'garden.png',mimeType:'image/png',buffer:png(5)});
   await p.locator('.pg-card').waitFor();
   await p.getByRole('button',{name:'Couple',exact:true}).click();
   const pick=p.getByRole('button',{name:/^Select garden\.png/}),id=await pick.getAttribute('data-pick');
   await pick.click();await p.getByRole('button',{name:'Review and approve',exact:true}).click();
   await p.getByRole('button',{name:'Approve 1 proof',exact:true}).click();
   await p.locator('[data-gallery-status]').filter({hasText:'Approved revision 1'}).waitFor();

   await nav('Album');await field('photo').selectOption(id);await field('side').selectOption('right');await field('photo').selectOption(id);
   await act('copy').click();await act('freeze').click();await ready();
   await act('edit').click();await field('spreadtitle').fill('Paths through the garden');await field('spreadtitle').press('Tab');
   await act('freeze').click();await ready();
   await p.getByText('Proof 2',{exact:true}).waitFor();
   const [first,second]=await field('revision').locator('option').evaluateAll(xs=>xs.map(x=>x.value));
   const before=await archive();
   const review={comment:'Shift the fictional portrait toward the gutter.',reviewer:'Fictional reviewer'};
   const text=async()=>({comment:await field('comment').count()?await field('comment').inputValue():'',reviewer:await field('reviewer').count()?await field('reviewer').inputValue():''});
   const fill=async(v=review)=>{for(const [k,s] of Object.entries(v))await field(k).fill(s)};
   const clear=()=>fill({comment:'',reviewer:''});
   const exactScope=async()=>({revision:await field('revision').count()?await field('revision').inputValue():null,spread:await field('reviewspread').count()?await field('reviewspread').inputValue():null});
   async function reset(target){
    if(!await field('revision').count()){await act('proofs').click();await ready()}
    await clear();
    if((await exactScope()).revision!==second){await field('revision').selectOption(second);await ready()}
    if((await exactScope()).spread!==target)await field('reviewspread').selectOption(target);
    await fill();prompts=[];
   }
   const failures=[];
   for(const [what,start,select] of [
    ['Next spread','0',()=>act('rnext').press('Enter')],
    ['Previous spread','1',()=>act('rprev').press('Enter')],
    ['Jump to spread','0',()=>field('reviewspread').selectOption('1')],
    ['Other revision','0',()=>field('revision').selectOption(first)],
    ['Layout desk','0',()=>act('edit').press('Enter')]
   ]){
    await reset(start);await select();
    const pending=await text(),scope=await exactScope();
    if(prompts.length!==1||scope.revision!==second||scope.spread!==start||pending.comment!==review.comment||pending.reviewer!==review.reviewer)
     failures.push({what,prompts:prompts.length,retained:pending.comment===review.comment&&pending.reviewer===review.reviewer,sameScope:scope.revision===second&&scope.spread===start});
    assert.equal(await archive(),before,'leaving or cancelling is not a saved review');
   }
   await reset('0');
   await fill({reviewer:'Name only',comment:''});
   await act('rnext').press('Enter');
   if(prompts.length!==1||(await text()).reviewer!=='Name only')failures.push({what:'Reviewer name only',prompts:prompts.length});
   await reset('0');
   const result=await dl(p,()=>act('print').click(),path.join(dir,String(width)));
   assert.equal(result.name,'album-proof-r2.pdf');
   if((await text()).comment!==review.comment||(await text()).reviewer!==review.reviewer)
    failures.push({what:'Same-revision PDF redraw retained review text',retained:false});
   const offline=await dl(p,()=>act('portable').click(),path.join(dir,String(width)));
   const html=offline.buffer.toString('utf8');
   assert.equal(offline.name,'album-review-r2.html');
   assert.ok(!html.includes(review.comment)&&!html.includes(review.reviewer),'pending staff input is not included in the downloaded offline client review');
   if((await text()).comment!==review.comment||(await text()).reviewer!==review.reviewer)
    failures.push({what:'Same-revision offline download retained review text',retained:false});
   await act('proofs').click();await ready();
   if((await text()).comment!==review.comment||(await text()).reviewer!==review.reviewer)
    failures.push({what:'Reloading the displayed proof retained review text',retained:false});
   assert.equal(await archive(),before,'export and reload are not a saved review');
   observed.push({width,failures});
   if(!failures.length){
    await noOverflow(p,'unsaved Album review');
    await act('changes').click();
    await p.locator('.al-feed li').filter({hasText:review.comment}).waitFor();
    assert.deepEqual(await text(),{comment:'',reviewer:''});
    assert.deepEqual(await exactScope(),{revision:second,spread:'0'});
    const versions=JSON.parse(await archive()).proofs;
    assert.deepEqual(versions[0].reviews,{},'the older frozen proof did not receive the draft');
    assert.equal(Object.keys(versions[1].reviews).length,1);
    await fill();prompts=[];accept=true;await act('rnext').press('Enter');
    assert.equal(prompts.length,1);
    assert.deepEqual(await exactScope(),{revision:second,spread:'1'});
    assert.deepEqual(await text(),{comment:'',reviewer:''});
    assert.equal(await field('reviewspread').evaluate(el=>el===document.activeElement),true,'the disabled Next button moves focus to the spread index');
    assert.equal(Object.keys(JSON.parse(await archive()).proofs[1].reviews).length,1,'discard did not create any review');
    await fill();prompts=[];await field('revision').selectOption(first);await ready();
    assert.equal(prompts.length,1);
    assert.deepEqual(await exactScope(),{revision:first,spread:'0'});
    assert.deepEqual(await text(),{comment:'',reviewer:''});
    assert.equal(await p.locator('.al-feed li').count(),0);
   }
   await ctx.close();
  }
  assert.deepEqual(observed,[{width:320,failures:[]},{width:390,failures:[]}]);
  assert.deepEqual(errors,[]);assert.deepEqual(egress,[]);
  console.log('320/390: existing Gallery v1 feeds two frozen proofs; all five cancellation routes preserve comment, name and exact scope; PDF/offline export retains pending text without exporting it; explicit save/discard stay scoped.');
 }finally{
  if(browser)await browser.close();
  await new Promise(ok=>{server.close(ok);server.closeAllConnections()});
  await fs.rm(dir,{recursive:true,force:true});
 }
});
