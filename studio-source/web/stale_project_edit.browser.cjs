// Exercise the real local project and client forms using only fictional records.
const assert=require('node:assert/strict');
const path=require('node:path');
const {test}=require('node:test');
const {chromium}=require('playwright');
const {serve,noOverflow}=require('../qa/lib.cjs');

for(const width of [320,390])test('a stale Edit Project cannot recreate a deleted project at '+width+'px',{timeout:90000},async()=>{
 const {server,url}=await serve(path.resolve(__dirname,'..'));
 let browser;
 try{
  browser=await chromium.launch({executablePath:process.env.CHROMIUM||chromium.executablePath(),args:['--no-sandbox','--disable-dev-shm-usage']});
  const ctx=await browser.newContext({viewport:{width,height:820}});
  const errors=[],outgoing=[];
  await ctx.route('**/*',route=>{
   if(route.request().url().startsWith(url+'/'))return route.continue();
   outgoing.push(route.request().url());return route.abort();
  });
  async function open(){
   const page=await ctx.newPage();page.on('pageerror',err=>errors.push(err.message));
   await page.goto(url+'/web/#projects');return page;
  }
  const nav=(p,s)=>p.getByRole('link',{name:s,exact:true});
  const card=(p,title)=>p.getByRole('article').filter({has:p.getByRole('heading',{name:title,exact:true})});
  const title=p=>p.getByRole('dialog').getByLabel('Project title',{exact:true});
  const select=p=>p.getByRole('combobox',{name:'Switch project'});
  const projects=p=>p.evaluate(()=>JSON.parse(localStorage.getItem('shubhavele.photo.desk.v1:projects')||'[]'));
  async function create(p,name){
   await nav(p,'Projects').click();
   await p.getByRole('button',{name:'New project',exact:true}).click();
   await title(p).fill(name);
   await p.getByRole('button',{name:'Create project',exact:true}).click();
   await p.getByRole('heading',{name,exact:true}).waitFor();
   return select(p).inputValue();
  }
  async function remove(p,name){
   await nav(p,'Projects').click();
   await card(p,name).getByRole('button',{name:'Delete',exact:true}).click();
   await p.getByRole('dialog').getByRole('button',{name:'Delete project',exact:true}).click();
   await card(p,name).waitFor({state:'detached'});
  }

  const editing=await open();
  const beta=await create(editing,'Second Fictional Project');
  const alpha=await create(editing,'First Fictional Project');
  await nav(editing,'Projects').click();
  await card(editing,'First Fictional Project').getByRole('button',{name:'Edit',exact:true}).click();
  await title(editing).fill('Unsaved edit from another tab');
  const admin=await open();
  await remove(admin,'First Fictional Project');
  assert.equal((await projects(admin)).some(item=>item.id===alpha),false);
  await editing.getByRole('dialog').getByRole('button',{name:'Save project',exact:true}).click();
  await editing.waitForFunction(()=>document.querySelector('.sk-dialog .sk-error')?.textContent||
    location.hash==='#overview');
  assert.equal((await projects(editing)).some(item=>item.id===alpha),false,'Save in the stale form must not recreate the deleted project');
  await editing.getByRole('dialog').getByRole('alert').getByText(/no longer available/).waitFor();
  assert.equal(await title(editing).inputValue(),'Unsaved edit from another tab');
  await noOverflow(editing,'stale Edit Project alert');
  await editing.getByRole('dialog').getByRole('button',{name:'Cancel',exact:true}).click();

  // Editing an extant project is still an update with the same identity.
  await card(editing,'Second Fictional Project').getByRole('button',{name:'Edit',exact:true}).click();
  await title(editing).fill('Second Fictional Project updated');
  await editing.getByRole('dialog').getByRole('button',{name:'Save project',exact:true}).click();
  await editing.getByRole('heading',{name:'Second Fictional Project updated',exact:true}).waitFor();
  assert.equal(await select(editing).inputValue(),beta);

  // A deliberate new project is allowed even with a reused title; client
  // forms remain open even when this tab's selected project is removed.
  const replacement=await create(editing,'First Fictional Project');
  assert.notEqual(replacement,alpha);
  await nav(editing,'Clients').click();
  await editing.getByRole('button',{name:'New client',exact:true}).click();
  await editing.getByRole('dialog').getByLabel('Client name',{exact:true}).fill('Unrelated Fictional Client');
  await remove(admin,'First Fictional Project');
  await editing.getByRole('dialog').getByRole('button',{name:'Create client',exact:true}).click();
  await editing.getByRole('heading',{name:'Unrelated Fictional Client',exact:true}).waitFor();
  assert.deepEqual((await projects(editing)).filter(p=>[alpha,beta,replacement].includes(p.id)).map(p=>p.id),[beta]);
  assert.deepEqual(errors,[]);assert.deepEqual(outgoing,[]);
 }finally{
  if(browser)await browser.close();
  await new Promise(ok=>{server.close(ok);server.closeAllConnections()});
 }
});
