// CHROMIUM=/path/to/chromium node --test studio-source/web/project-reschedule-conflict.browser.cjs
const assert=require('node:assert/strict'),path=require('node:path');
const {test}=require('node:test'),{chromium}=require('playwright'),{serve,noOverflow}=require('../qa/lib.cjs');

test('a stale local reschedule cannot overwrite a newer project stage',{timeout:90000},async()=>{
 const {server,url}=await serve(path.resolve(__dirname,'..'));
 const errors=[],outgoing=[],cases=[];
 let browser;
 try{
  browser=await chromium.launch({executablePath:process.env.CHROMIUM||chromium.executablePath(),args:['--no-sandbox','--disable-dev-shm-usage']});
  for(const [width,withLocks] of [[320,true],[390,false]]){
   const ctx=await browser.newContext({viewport:{width,height:820}});ctx.setDefaultTimeout(12000);
   if(!withLocks)await ctx.addInitScript(()=>Object.defineProperty(Navigator.prototype,'locks',{configurable:true,get:()=>undefined}));
   await ctx.route('**/*',r=>{const req=r.request().url();if(req.startsWith(url+'/'))return r.continue();outgoing.push(req);return r.abort()});
   const projectName='Fictional garden booking '+width,clientName='Fictional Cedar client '+width;
   const initialDate='2028-02-05',proposedDate='2028-02-12',savedVenue='Fictional courtyard for delivery';
   const originalStage='Album design',savedStage='Ready for delivery';
   async function open(route){
    const p=await ctx.newPage();p.on('pageerror',e=>errors.push(e.message));await p.goto(url+'/web/#'+route);return p;
   }
   const nav=(p,name)=>p.getByRole('link',{name,exact:true}).click();
   const button=(p,name)=>p.getByRole('button',{name,exact:true});
   const dialog=p=>p.getByRole('dialog');
   const field=(p,name)=>name==='Project stage'?dialog(p).locator('select[name=stage]'):
    name==='Linked client'?dialog(p).locator('select[name=clientId]'):dialog(p).getByLabel(name,{exact:true});
   const record=p=>p.locator('.sk-record').filter({has:p.getByRole('heading',{name:projectName,exact:true})});
   const saved=(p,id)=>p.evaluate(projectId=>JSON.parse(localStorage.getItem('shubhavele.photo.desk.v1:projects')).find(r=>r.id===projectId),id);

   const first=await open('clients');
   assert.equal(await first.evaluate(()=>Boolean(navigator.locks)),withLocks);
   await button(first,'New client').click();await field(first,'Client name').fill(clientName);
   await button(dialog(first),'Create client').click();
   await first.getByRole('heading',{name:clientName,exact:true}).waitFor();
   await nav(first,'Projects');await button(first,'New project').click();
   await field(first,'Project title').fill(projectName);
   await field(first,'Event date').fill(initialDate);await field(first,'Project stage').selectOption(originalStage);
   await field(first,'Linked client').selectOption({label:clientName});
   const clientId=await field(first,'Linked client').inputValue();
   await button(dialog(first),'Create project').click();
   await first.getByRole('heading',{name:projectName,exact:true}).waitFor();
   const id=await first.getByRole('combobox',{name:'Switch project'}).inputValue();
   const openFirstEdit=()=>width===320?button(record(first),'Edit').click():button(first,'Edit project').click();
   if(width===320)await nav(first,'Projects');
   const second=await open('overview');
   await openFirstEdit();await field(first,'Event date').fill(proposedDate);
   await second.getByRole('heading',{name:projectName,exact:true}).waitFor();
   await button(second,'Edit project').click();
   await field(second,'Project stage').selectOption(savedStage);await field(second,'Venue').fill(savedVenue);
   await button(dialog(second),'Save project').click();await dialog(second).waitFor({state:'hidden'});
   const newer=await saved(second,id);
   assert.equal(newer.date,initialDate);assert.equal(newer.stage,savedStage);assert.equal(newer.venue,savedVenue);assert.equal(newer.clientId,clientId);

   await button(dialog(first),'Save project').click();
   await first.waitForFunction(()=>!document.querySelector('#sk-dialog')?.open||Boolean(document.querySelector('#sk-dialog .sk-error')?.textContent));
   const after=await saved(first,id),opened=await dialog(first).isVisible();
   cases.push({width,staleRejected:opened,newerStageKept:after.stage===savedStage,originalDateKept:after.date===initialDate,newerVenueKept:after.venue===savedVenue});
   if(opened){
    await dialog(first).getByRole('alert').filter({hasText:/project changed in another tab/i}).waitFor();
    assert.deepEqual(after,newer,'rejecting an unsaved date leaves the entire current saved record untouched');
    assert.equal(await field(first,'Event date').inputValue(),proposedDate);
    assert.equal(await field(first,'Linked client').inputValue(),clientId);
    await noOverflow(first,'local project save conflict');
    await button(dialog(first),'Cancel').click();await openFirstEdit();
    assert.equal(await field(first,'Event date').inputValue(),initialDate);
    assert.equal(await field(first,'Project stage').inputValue(),savedStage,'reopening a still-stale rendered page fetches the current saved project');
    assert.equal(await field(first,'Venue').inputValue(),savedVenue);
    await field(first,'Event date').fill(proposedDate);
    await button(dialog(first),'Save project').click();await dialog(first).waitFor({state:'hidden'});
    assert.deepEqual(await saved(first,id),{...newer,date:proposedDate});
    await nav(first,'Projects');
    await first.getByLabel('Filter by stage',{exact:true}).selectOption(savedStage);
    await record(first).getByText(savedStage,{exact:true}).waitFor();
    assert.equal(await record(first).getByText(clientName,{exact:true}).count(),1);
    await noOverflow(first,'rescheduled project directory');
   }
   await ctx.close();
  }
  assert.deepEqual(cases,[320,390].map(width=>({width,staleRejected:true,newerStageKept:true,originalDateKept:true,newerVenueKept:true})));
  assert.deepEqual(errors,[]);assert.deepEqual(outgoing,[]);
  console.log('320/390: stale reschedule does not rewind stage or venue; draft remains, reopen reads current state, and reapplying changes only the date.');
 }finally{
  if(browser)await browser.close();
  await new Promise(ok=>{server.close(ok);server.closeAllConnections()});
 }
});
