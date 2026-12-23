// Verify local project saves against the actual client directory in two Chromium tabs.
const assert=require('node:assert/strict');
const path=require('node:path');
const {test}=require('node:test');
const {chromium}=require('playwright');
const {serve,noOverflow}=require('../qa/lib.cjs');

for(const width of [320,390])test('project saves reject a deleted client without erasing other fields at '+width+'px',{timeout:90000},async()=>{
 const {server,url}=await serve(path.resolve(__dirname,'..'));
 let browser;
 try{
  browser=await chromium.launch({executablePath:process.env.CHROMIUM||chromium.executablePath(),args:['--no-sandbox','--disable-dev-shm-usage']});
  const context=await browser.newContext({viewport:{width,height:820}});
  const errors=[],egress=[];
  await context.route('**/*',r=>{
   if(r.request().url().startsWith(url+'/'))return r.continue();
   egress.push(r.request().url());return r.abort();
  });
  async function open(){
   const p=await context.newPage();p.on('pageerror',e=>errors.push(e.message));
   await p.goto(url+'/web/#clients');return p;
  }
  const nav=(p,name)=>p.getByRole('link',{name,exact:true});
  const dialog=p=>p.getByRole('dialog');
  const card=(p,name)=>p.getByRole('article').filter({has:p.getByRole('heading',{name,exact:true})});
  const linked=p=>dialog(p).locator('select[name=clientId]');
  const projectTitle=p=>dialog(p).getByLabel('Project title',{exact:true});
  const venue=p=>dialog(p).getByLabel('Venue',{exact:true});
  const projects=p=>p.evaluate(()=>JSON.parse(localStorage.getItem('shubhavele.photo.desk.v1:projects')||'[]'));
  async function addClient(p,name){
   await p.getByRole('button',{name:'New client',exact:true}).click();
   await dialog(p).getByLabel('Client name',{exact:true}).fill(name);
   await dialog(p).getByRole('button',{name:'Create client',exact:true}).click();
   await card(p,name).waitFor();
  }
  async function removeClient(p,name){
   await nav(p,'Clients').click();await card(p,name).getByRole('button',{name:'Delete',exact:true}).click();
   await dialog(p).getByRole('button',{name:'Delete client',exact:true}).click();
   await card(p,name).waitFor({state:'detached'});
  }
  const editor=await open();
  await addClient(editor,'Fictional client to remove before create');
  await addClient(editor,'Fictional client to remove before edit');
  await addClient(editor,'Fictional retained client');
  const admin=await open();

  await nav(editor,'Projects').click();
  await editor.getByRole('button',{name:'New project',exact:true}).click();
  await projectTitle(editor).fill('Typed new project');
  await venue(editor).fill('Fictional new venue');
  await linked(editor).selectOption({label:'Fictional client to remove before create'});
  const staleCreateId=await linked(editor).inputValue();
  await removeClient(admin,'Fictional client to remove before create');
  await dialog(editor).getByRole('button',{name:'Create project',exact:true}).click();
  await editor.waitForFunction(()=>document.querySelector('.sk-dialog .sk-error')?.textContent||location.hash==='#overview');
  assert.equal((await projects(editor)).some(p=>p.clientId===staleCreateId),false,'create must not persist a link to a client deleted before Save');
  await dialog(editor).getByRole('alert').getByText(/client is no longer available/).waitFor();
  assert.equal(await projectTitle(editor).inputValue(),'Typed new project');
  assert.equal(await venue(editor).inputValue(),'Fictional new venue');
  await linked(editor).selectOption('');
  await dialog(editor).getByRole('button',{name:'Create project',exact:true}).click();
  await editor.getByRole('heading',{name:'Typed new project',exact:true}).waitFor();
  const created=(await projects(editor)).find(p=>p.title==='Typed new project');
  assert.ok(created?.id);assert.equal(created.clientId,'');

  await editor.getByRole('button',{name:'Edit project',exact:true}).click();
  await projectTitle(editor).fill('Typed edit project');
  await venue(editor).fill('Fictional edited venue');
  await linked(editor).selectOption({label:'Fictional client to remove before edit'});
  const staleEditId=await linked(editor).inputValue();
  await removeClient(admin,'Fictional client to remove before edit');
  await dialog(editor).getByRole('button',{name:'Save project',exact:true}).click();
  await dialog(editor).getByRole('alert').getByText(/client is no longer available/).waitFor();
  assert.equal((await projects(editor)).some(p=>p.clientId===staleEditId),false);
  assert.deepEqual((await projects(editor)).find(p=>p.id===created.id),created);
  assert.equal(await projectTitle(editor).inputValue(),'Typed edit project');
  assert.equal(await venue(editor).inputValue(),'Fictional edited venue');
  await linked(editor).selectOption({label:'Fictional retained client'});
  const retained=await linked(editor).inputValue();
  await dialog(editor).getByRole('button',{name:'Save project',exact:true}).click();
  await editor.getByRole('heading',{name:'Typed edit project',exact:true}).waitFor();
  assert.equal((await projects(editor)).find(p=>p.id===created.id)?.clientId,retained);

  await nav(admin,'Clients').click();
  await card(admin,'Fictional retained client').getByRole('button',{name:'Delete',exact:true}).click();
  await dialog(admin).getByRole('button',{name:'Delete client',exact:true}).click();
  await dialog(admin).getByRole('alert').getByText(/Unlink this client/).waitFor();
  await dialog(admin).getByRole('button',{name:'Cancel',exact:true}).click();
  await card(admin,'Fictional retained client').waitFor();
  await noOverflow(editor,'recovered linked-client Project Overview');
  assert.deepEqual(errors,[]);assert.deepEqual(egress,[]);
 }finally{
  if(browser)await browser.close();
  await new Promise(ok=>{server.close(ok);server.closeAllConnections()});
 }
});
