// Local Studio project reopening with two fictional projects/proof sets and no services.
const assert=require('node:assert/strict');
const path=require('node:path');
const {test}=require('node:test');
const {chromium}=require('playwright');
const {png,serve,noOverflow}=require('../qa/lib.cjs');
const root=path.resolve(__dirname,'..');

for(const width of [320,390])test('the Worktable reloads the exact project in each tab at '+width+'px',{timeout:90000},async()=>{
 const {server,url}=await serve(root);
 let browser;
 try{
  browser=await chromium.launch({executablePath:process.env.CHROMIUM||chromium.executablePath(),args:['--no-sandbox','--disable-dev-shm-usage']});
  const ctx=await browser.newContext({viewport:{width,height:820}});
  if(width===390)await ctx.addInitScript(()=>Object.defineProperty(Navigator.prototype,'locks',{configurable:true,get:()=>undefined}));
  const egress=[],errors=[];
  await ctx.route('**/*',r=>{
   if(r.request().url().startsWith(url+'/'))return r.continue();
   egress.push(r.request().url());return r.abort();
  });
  async function open(route){
   const p=await ctx.newPage();p.on('pageerror',e=>errors.push(e.message));
   await p.goto(url+'/web/#'+route);return p;
  }
  function nav(p,name){return p.getByRole('link',{name,exact:true});}
  function project(p,title){return p.getByRole('article').filter({has:p.getByRole('heading',{name:title,exact:true})});}
  const picker=p=>p.getByRole('combobox',{name:'Switch project'});
  const proof=(p,name)=>p.locator('.pg-card').getByText(name,{exact:true});
  async function createProof(p,title,file,id){
   await nav(p,'Projects').click();
   await p.getByRole('button',{name:'New project',exact:true}).click();
   await p.getByLabel('Project title',{exact:true}).fill(title);
   await p.getByRole('button',{name:'Create project',exact:true}).click();
   await p.getByRole('heading',{name:title,exact:true}).waitFor();
   const projectId=await picker(p).inputValue();
   await nav(p,'Gallery').click();
   await p.getByLabel('Import ceremony').fill('Synthetic ceremony');
   await p.getByLabel('Choose proof photos').setInputFiles({name:file,mimeType:'image/png',buffer:png(id)});
   await proof(p,file).waitFor();
   return projectId;
  }

  const left=await open('projects');
  const alpha=await createProof(left,'Fictional First Project','fictional-first.png',1);
  const right=await open('projects');
  const beta=await createProof(right,'Fictional Second Project','fictional-second.png',2);
  assert.notEqual(alpha,beta);
  assert.equal(await picker(left).inputValue(),alpha);
  assert.equal(await picker(right).inputValue(),beta);

  // A second tab changed the last project used in this browser. Reloading the
  // first Gallery must keep its original project and not show the other proof.
  await left.reload();
  await left.getByRole('button',{name:'Photographer',exact:true}).waitFor();
  assert.equal((await picker(left).inputValue())===alpha,true,'reloading the first tab must not reopen the other client’s project');
  await proof(left,'fictional-first.png').waitFor();
  assert.equal(await proof(left,'fictional-second.png').count(),0);
  await nav(left,'Album').click();
  const firstAlbumPhoto=left.locator('[data-input=photo] option').getByText(/fictional-first\.png/);
  await firstAlbumPhoto.waitFor({state:'attached'});
  await left.reload();
  await firstAlbumPhoto.waitFor({state:'attached'});
  assert.equal(await picker(left).inputValue(),alpha);
  assert.equal(await left.locator('[data-input=photo] option').getByText(/fictional-second\.png/).count(),0);
  await nav(left,'Gallery').click();
  await proof(left,'fictional-first.png').waitFor();
  await right.reload();
  await proof(right,'fictional-second.png').waitFor();
  assert.equal(await picker(right).inputValue(),beta);
  const newTab=await open('overview');
  await newTab.getByRole('heading',{name:'Fictional Second Project',exact:true}).waitFor();
  await newTab.close();

  // Pause thumbnail decode for an actual file selected just before the
  // other tab removes the project. It must not complete an orphaned import.
  assert.equal(await left.evaluate(()=>Boolean(navigator.locks)),width===320);
  await left.evaluate(()=>{
   const decode=Image.prototype.decode;
   Image.prototype.decode=function(){
    return new Promise((resolve,reject)=>{
     window.finishSyntheticImport=()=>decode.call(this).then(
      ()=>{window.syntheticDecodeDone=true;resolve()},
      error=>{window.syntheticDecodeDone=true;reject(error)}
     );
    });
   };
  });
  const lateFile='ordinary-photo-during-delete.png';
  await left.getByLabel('Import ceremony').fill('Fictional late edit');
  await left.getByLabel('Choose proof photos').setInputFiles({name:lateFile,mimeType:'image/png',buffer:png(9)});
  await left.waitForFunction(()=>typeof window.finishSyntheticImport==='function');
  await nav(right,'Projects').click();
  await project(right,'Fictional First Project').getByRole('button',{name:'Delete',exact:true}).click();
  const confirm=right.getByRole('dialog').getByRole('button',{name:'Delete project',exact:true});
  if(width===320){
   // Keep the real per-project lock occupied so the delete and the newly
   // decoded Gallery write demonstrably queue in that order.
   const lock='shubhavele.photo.desk.v1:media:'+alpha;
   await right.evaluate(name=>new Promise(acquired=>{
    navigator.locks.request(name,()=>new Promise(release=>{window.releaseFixtureProjectLock=release;acquired()}));
   }),lock);
   try{
    await confirm.click();
    await right.waitForFunction(async key=>(await navigator.locks.query()).pending.filter(x=>x.name===key).length===1,lock);
    await left.evaluate(()=>window.finishSyntheticImport());
    await right.waitForFunction(async key=>(await navigator.locks.query()).pending.filter(x=>x.name===key).length===2,lock);
   }finally{await right.evaluate(()=>window.releaseFixtureProjectLock());}
  }else{
   // Compare-only fallback: a file already decoding is released only after
   // the ordinary delete completes. Do not claim cross-tab atomicity here.
   await confirm.click();
   await project(right,'Fictional First Project').waitFor({state:'detached'});
   await left.getByRole('heading',{name:'This project is no longer available',exact:true}).waitFor();
   await left.evaluate(()=>window.finishSyntheticImport());
  }
  await project(right,'Fictional First Project').waitFor({state:'detached'});
  await left.getByRole('heading',{name:'This project is no longer available',exact:true}).waitFor();
  assert.equal(await left.getByLabel('Choose proof photos').count(),0,'the stale picker is withdrawn without reload');
  await left.waitForFunction(()=>window.syntheticDecodeDone);
  const candidate={id:'synthetic-late-row',name:lateFile,ceremony:'Fictional ceremony',src:'data:image/png;base64,'+png(9).toString('base64')};
  const rejected=await left.evaluate(async({id,row})=>{
   const {makeContext}=await import('/web/store.js');
   const stale=makeContext({id,title:'Removed fictional project'},()=>{});
   const reject=async fn=>{try{await fn();return false}catch(err){return /no longer available/.test(err.message)}};
   const denied=[];
   denied.push(await reject(()=>stale.setPhotos([row])));
   denied.push(await reject(()=>stale.save('gallery.proofs.v1',{fictional:'must not be saved'})));
   denied.push(await reject(()=>stale.listPhotos()));
   const opening=indexedDB.open('shubhavele.photo.desk.assets.v1',1);
   const db=await new Promise((ok,bad)=>{opening.onsuccess=()=>ok(opening.result);opening.onerror=bad});
   try{
    const reading=db.transaction('projects','readonly').objectStore('projects').get(id);
    const record=await new Promise((ok,bad)=>{reading.onsuccess=()=>ok(reading.result);reading.onerror=bad});
    return {denied,proofRecord:!!record,metadata:Object.keys(localStorage).filter(k=>k.startsWith('shubhavele.photo.desk.v1:p:'+id+':'))};
   }finally{db.close()}
  },{id:alpha,row:candidate});
  assert.deepEqual(rejected,{denied:[true,true,true],proofRecord:false,metadata:[]});
  await left.reload();
  await left.getByRole('heading',{name:'This project is no longer available',exact:true}).waitFor();
  assert.equal(await picker(left).inputValue(),'');
  assert.equal(await proof(left,'fictional-second.png').count(),0);
  await noOverflow(left,'removed project recovery');
  await picker(left).selectOption(beta);
  await proof(left,'fictional-second.png').waitFor();
  assert.equal(await picker(left).inputValue(),beta);
  await left.reload();
  await proof(left,'fictional-second.png').waitFor();
  assert.deepEqual(errors,[]);assert.deepEqual(egress,[]);
 }finally{
  if(browser)await browser.close();
  await new Promise(ok=>{server.close(ok);server.closeAllConnections()});
 }
});
