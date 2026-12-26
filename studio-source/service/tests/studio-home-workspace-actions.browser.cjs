// Actual Studio home markup/client/CSS with intercepted fictional GET results.
// No live account, application Worker, authorization, mutation or navigation.
const assert=require('node:assert/strict'),path=require('node:path');
const {test}=require('node:test'),{chromium}=require('playwright');
const {pathToFileURL}=require('node:url');
const svc=path.resolve(__dirname,'..'),origin='http://127.0.0.1:19991';
test('verified selected Studio exposes scoped actions before delayed summaries and clears stale/denied links',{timeout:90000},async()=>{
 const {signInPage}=await import(pathToFileURL(path.join(svc,'sign-in.mjs')).href);
 const {deskPage}=await import(pathToFileURL(path.join(svc,'desk.mjs')).href);
 let releaseA,holdA=new Promise(r=>releaseA=r),releaseB,holdB=new Promise(r=>releaseB=r);
 let projectsA=0,projectsB=0;
 const unexpected=[],errors=[];
 let browser;
 try{
  browser=await chromium.launch({executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE||undefined,args:['--no-sandbox','--disable-dev-shm-usage','--renderer-process-limit=2','--mute-audio']});
  const ctx=await browser.newContext({viewport:{width:390,height:844}});
  await ctx.route('**/*',async route=>{
   const req=route.request(),url=new URL(req.url());
   if(req.method()!=='GET'||url.origin!==origin){unexpected.push(req.method()+' '+url.pathname);return route.abort();}
   const rendered=signInPage(new Request(req.url()),url.pathname,true,{operations:true,directory:true,costing:true})||
     deskPage(new Request(req.url()),url.pathname,true,false,false,true,false,true,true);
   if(rendered)return route.fulfill({status:rendered.status,headers:Object.fromEntries(rendered.headers),body:await rendered.text()});
   const json=(data,status=200)=>route.fulfill({status,contentType:'application/json',body:JSON.stringify(data)});
   if(url.pathname==='/api/session')return json({subject:'fictional-owner',teamAdmin:false,studios:[{id:'studio-a',name:'Fictional Studio A'},{id:'studio-b',name:'Fictional Studio B'}]});
   if(url.pathname==='/api/studios/studio-a/clients')return json({clients:[{id:'client-a',name:'Fictional client A'}]});
   if(url.pathname==='/api/studios/studio-a/projects'){projectsA++;await holdA;return json({projects:[{id:'project-a',clientId:'client-a',name:'Fictional project A'}]});}
   if(url.pathname==='/api/studios/studio-a/galleries')return url.search?json({allowance:null}):json({galleries:[]});
   if(url.pathname==='/api/studios/studio-b/clients')return json({clients:[{id:'client-b',name:'Fictional client B'}]});
   if(url.pathname==='/api/studios/studio-b/projects'){projectsB++;await holdB;return json({error:'not_available'},403);}
   if(url.pathname==='/api/studios/studio-b/galleries')return url.search?json({allowance:null}):json({galleries:[]});
   if(url.pathname==='/brand/brand-symbol.webp'||url.pathname==='/favicon.ico')return route.fulfill({status:404,body:''});
   unexpected.push(req.method()+' '+url.pathname);return route.abort();
  });
  const p=await ctx.newPage();p.on('pageerror',err=>errors.push(err.message));
  await p.goto(origin+'/desk/home/');
  const choose=p.getByLabel('Switch workspace'),make=p.locator('#new-project'),desk=p.locator('#workspace-open'),details=p.locator('#workspace-details');
  await choose.waitFor();
  await p.waitForFunction(()=>!document.getElementById('workspace-select').disabled);
  assert.equal(await choose.inputValue(),'');assert.equal(await make.isVisible(),false);assert.equal(await desk.isVisible(),false);
  await choose.selectOption('studio-a');
  await p.waitForFunction(()=>document.getElementById('workspace-select').disabled);
  await make.waitFor({timeout:2500});
  assert.equal(await make.getAttribute('href'),'/desk/?studio=studio-a&start=project');
  assert.equal(await desk.getAttribute('href'),'/desk/?studio=studio-a');
  assert.equal(await details.isVisible(),false);
  assert.equal(await p.locator('#count-projects').innerText(),'');
  assert.equal(projectsA,1);
  await make.focus();assert.equal(await make.evaluate(a=>document.activeElement===a),true);
  await p.keyboard.press('Tab');assert.equal(await desk.evaluate(a=>document.activeElement===a),true);
  for(const width of [320,360,390,768,1440]){
   await p.setViewportSize({width,height:844});
   assert.ok(await make.isVisible());assert.ok(await desk.isVisible());
   assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  }
  releaseA();await p.getByRole('link',{name:'Open project Fictional project A',exact:true}).waitFor();
  assert.equal(await p.locator('#count-projects').innerText(),'1');
  await p.waitForFunction(()=>!document.getElementById('workspace-select').disabled);
  await choose.selectOption('studio-b');
  await make.waitFor();
  assert.equal(await make.getAttribute('href'),'/desk/?studio=studio-b&start=project');
  assert.equal(await desk.getAttribute('href'),'/desk/?studio=studio-b');
  assert.equal(await details.isVisible(),false);assert.equal(await p.getByRole('link',{name:'Open project Fictional project A',exact:true}).count(),0);
  assert.equal(projectsB,1);
  releaseB();await p.getByText('Could not load projects. Check Studio access and retry.',{exact:true}).waitFor();
  assert.equal(await make.isVisible(),false);assert.equal(await desk.isVisible(),false);
  assert.equal(await make.getAttribute('href'),null);assert.equal(await desk.getAttribute('href'),null);
  assert.equal(await details.isVisible(),false);
  await p.waitForFunction(()=>!document.getElementById('workspace-select').disabled);
  await choose.selectOption('studio-a');await p.getByRole('link',{name:'Open project Fictional project A',exact:true}).waitFor();
  assert.equal(await make.getAttribute('href'),'/desk/?studio=studio-a&start=project');
  await p.waitForFunction(()=>!document.getElementById('workspace-select').disabled);
  await choose.selectOption('');
  await p.waitForFunction(()=>!document.getElementById('workspace-select').disabled);
  assert.equal(await make.isVisible(),false);assert.equal(await desk.isVisible(),false);
  assert.equal(await make.getAttribute('href'),null);assert.equal(await desk.getAttribute('href'),null);
  assert.equal(await details.isVisible(),false);
  assert.deepEqual(unexpected,[]);assert.deepEqual(errors,[]);
 }finally{releaseA();releaseB();await browser?.close();}
});
