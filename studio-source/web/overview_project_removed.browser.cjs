// Live browser test of preserving unsaved local Overview fields after another tab removes the project.
const assert=require('node:assert/strict');
const path=require('node:path');
const {test}=require('node:test');
const {chromium}=require('playwright');
const {serve,noOverflow}=require('../qa/lib.cjs');

for(const width of [320,390])test('Overview keeps unsaved details visible when its project disappears at '+width+'px',{timeout:90000},async()=>{
 const {server,url}=await serve(path.resolve(__dirname,'..'));
 let browser;
 try{
  browser=await chromium.launch({executablePath:process.env.CHROMIUM||chromium.executablePath(),args:['--no-sandbox','--disable-dev-shm-usage']});
  const ctx=await browser.newContext({viewport:{width,height:820}});
  const errors=[],egress=[];
  await ctx.route('**/*',r=>{
   if(r.request().url().startsWith(url+'/'))return r.continue();
   egress.push(r.request().url());return r.abort();
  });
  async function open(){
   const p=await ctx.newPage();p.on('pageerror',err=>errors.push(err.message));
   await p.goto(url+'/web/#projects');return p;
  }
  const nav=p=>p.getByRole('link',{name:'Projects',exact:true});
  const project=(p,name)=>p.getByRole('article').filter({has:p.getByRole('heading',{name,exact:true})});
  const picker=p=>p.getByRole('combobox',{name:'Switch project'});
  const dlg=p=>p.getByRole('dialog');
  const title=p=>dlg(p).getByLabel('Project title',{exact:true});
  async function create(p,name){
   await nav(p).click();
   await p.getByRole('button',{name:'New project',exact:true}).click();
   await title(p).fill(name);
   await dlg(p).getByRole('button',{name:'Create project',exact:true}).click();
   await p.getByRole('heading',{name,exact:true}).waitFor();
   return picker(p).inputValue();
  }
  const editor=await open();
  const beta=await create(editor,'Untouched Fictional Project');
  const alpha=await create(editor,'Removed Fictional Project');
  await editor.getByRole('button',{name:'Edit project',exact:true}).click();
  await dlg(editor).getByLabel('Venue',{exact:true}).fill('Fictional unsaved venue');
  await title(editor).fill('Typed overview notes to keep');

  const other=await open();
  await project(other,'Removed Fictional Project').getByRole('button',{name:'Delete',exact:true}).click();
  await dlg(other).getByRole('button',{name:'Delete project',exact:true}).click();
  await project(other,'Removed Fictional Project').waitFor({state:'detached'});

  const missing=editor.locator('#studio-main h1').filter({hasText:'This project is no longer available'});
  await missing.waitFor({state:'attached'});
  assert.equal(await dlg(editor).isVisible(),true,'do not close the Overview modal and destroy typed local details during project deletion');
  assert.equal(await title(editor).inputValue(),'Typed overview notes to keep');
  assert.equal(await dlg(editor).getByLabel('Venue',{exact:true}).inputValue(),'Fictional unsaved venue');
  await dlg(editor).getByRole('alert').getByText(/not saved/i).waitFor();
  await editor.bringToFront();
  assert.equal(await title(editor).evaluate(el=>el===document.activeElement),true,'removal notice must not take keyboard focus from the field');
  await dlg(editor).getByRole('button',{name:'Save project',exact:true}).click();
  await dlg(editor).getByRole('alert').getByText(/no longer available/).waitFor();
  assert.equal(await title(editor).inputValue(),'Typed overview notes to keep');
  const projects=await editor.evaluate(()=>JSON.parse(localStorage.getItem('shubhavele.photo.desk.v1:projects')||'[]'));
  assert.equal(projects.some(p=>p.id===alpha),false);
  assert.equal(projects.find(p=>p.id===beta)?.title,'Untouched Fictional Project');

  await dlg(editor).getByRole('button',{name:'Cancel',exact:true}).click();
  await missing.waitFor();
  await noOverflow(editor,'Overview removed project recovery');
  assert.equal(await picker(editor).inputValue(),'');
  await picker(editor).selectOption(beta);
  await editor.getByRole('heading',{name:'Untouched Fictional Project',exact:true}).waitFor();
  assert.deepEqual(errors,[]);assert.deepEqual(egress,[]);
 }finally{
  if(browser)await browser.close();
  await new Promise(ok=>{server.close(ok);server.closeAllConnections()});
 }
});
