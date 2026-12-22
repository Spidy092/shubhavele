// CHROMIUM=/path/to/chromium node --test studio-source/web/project_queue_refresh.browser.cjs
const assert=require('node:assert/strict'),path=require('node:path');
const {test}=require('node:test'),{chromium}=require('playwright'),{noOverflow,serve}=require('../qa/lib.cjs');

test('an open Studio production queue reflects local stage changes without losing work',{timeout:90000},async()=>{
 const {server,url}=await serve(path.resolve(__dirname,'..'));
 const errors=[],egress=[],outcomes=[];
 let browser;
 try{
  browser=await chromium.launch({executablePath:process.env.CHROMIUM||chromium.executablePath(),args:['--no-sandbox','--disable-dev-shm-usage']});
  for(const width of [320,390]){
   const ctx=await browser.newContext({viewport:{width,height:820}});ctx.setDefaultTimeout(12000);
   await ctx.route('**/*',r=>{const dest=r.request().url();if(dest.startsWith(url+'/'))return r.continue();egress.push(dest);return r.abort();});
   async function open(route){
    const p=await ctx.newPage();p.on('pageerror',e=>errors.push(e.message));await p.goto(url+'/web/#'+route);return p;
   }
   const title='Fictional Cedar production '+width,booked='Ready for delivery',delivered='Delivered';
   const left=await open('projects');
   await left.getByRole('button',{name:'New project',exact:true}).click();
   await left.getByRole('dialog').getByLabel('Project title',{exact:true}).fill(title);
   await left.getByRole('dialog').locator('select[name=stage]').selectOption('Album design');
   await left.getByRole('button',{name:'Create project',exact:true}).click();
   await left.getByRole('heading',{name:title,exact:true}).waitFor();
   const pid=await left.getByRole('combobox',{name:'Switch project'}).inputValue();
   await left.getByRole('link',{name:'Projects',exact:true}).click();
   const query=left.getByLabel('Search projects',{exact:true}),stage=left.getByLabel('Filter by stage',{exact:true});
   const card=left.locator('.sk-record').filter({has:left.getByRole('heading',{name:title,exact:true})});
   const empty=left.getByRole('heading',{name:'No matching projects',exact:true});
   const count=left.locator('[data-project-count]');
   await query.fill('fictional cedar');await stage.selectOption(booked);await empty.waitFor();
   const right=await open('overview');
   await right.getByRole('heading',{name:title,exact:true}).waitFor();
   async function setStage(stage){
    await right.getByRole('button',{name:'Edit project',exact:true}).click();
    const dlg=right.getByRole('dialog');
    await dlg.locator('select[name=stage]').selectOption(stage);
    await dlg.getByRole('button',{name:'Save project',exact:true}).click();
    await dlg.waitFor({state:'hidden'});
    await right.locator('.sk-hero .sk-tag').getByText(stage,{exact:true}).waitFor();
   }

   await query.focus();await query.evaluate(el=>el.setSelectionRange(4,9));
   await setStage(booked);
   // The unchanged version has no queue subscription. Capture that outcome at
   // both widths rather than treating the first wait timeout as the baseline.
   const refreshed=await card.waitFor({timeout:2600}).then(()=>true,e=>{
    if(e.name!=='TimeoutError')throw e;return false;
   });
   outcomes.push({width,refreshed});
   if(refreshed){
    assert.equal(await count.textContent(),'1 of 2 projects');
    assert.equal(await query.inputValue(),'fictional cedar');
    assert.equal(await stage.inputValue(),booked);
    assert.deepEqual(await query.evaluate(el=>[document.activeElement===el,el.selectionStart,el.selectionEnd]),[true,4,9]);
    assert.equal(await left.getByRole('combobox',{name:'Switch project'}).inputValue(),pid);

    // An edit that leaves this focused card in the filter keeps its keyboard
    // action focused. Moving the card out of the filter returns focus to Search.
    await card.getByRole('button',{name:'Open project',exact:true}).focus();
    await right.getByRole('button',{name:'Edit project',exact:true}).click();
    await right.getByRole('dialog').getByLabel('Venue',{exact:true}).fill('Fictional red pavilion');
    await right.getByRole('dialog').getByRole('button',{name:'Save project',exact:true}).click();
    await card.getByText(/Fictional red pavilion/).waitFor();
    assert.equal(await card.getByRole('button',{name:'Open project',exact:true}).evaluate(el=>el===document.activeElement),true);
    await setStage(delivered);await empty.waitFor();
    assert.equal(await count.textContent(),'0 of 2 projects');
    assert.equal(await query.evaluate(el=>el===document.activeElement),true);
    await setStage(booked);await card.waitFor();

    // Do not redraw or discard a current dialog; refresh the directory
    // after its ordinary close. Verify no synthetic edit was submitted.
    await card.getByRole('button',{name:'Edit',exact:true}).click();
    const local=left.getByRole('dialog');
    await local.getByLabel('Venue',{exact:true}).fill('Unsaved fictional edit');
    await setStage(delivered);
    assert.equal(await local.isVisible(),true);
    assert.equal(await local.getByLabel('Venue',{exact:true}).inputValue(),'Unsaved fictional edit');
    await local.getByRole('button',{name:'Cancel',exact:true}).click();
    await empty.waitFor();
    await stage.selectOption(delivered);await card.getByText(/Fictional red pavilion/).waitFor();
    assert.equal(await card.getByText(/Unsaved fictional edit/).count(),0);
    await noOverflow(left,'local queue refresh');
   }
   await ctx.close();
  }
  assert.deepEqual(outcomes,[320,390].map(width=>({width,refreshed:true})));
  assert.deepEqual(errors,[]);assert.deepEqual(egress,[]);
  console.log('320/390: live same-browser queue refresh under stage filter; keeps search caret and card focus, leaves an open edit intact, and reflects saved data after Cancel.');
 }finally{
  if(browser)await browser.close();
  await new Promise(ok=>{server.close(ok);server.closeAllConnections()});
 }
});
