// Actual existing Studio home markup/client and local stylesheet, following
// #247's intercepted ordinary fictional GET fixture. No actual account,
// identity/role change, protected operation, data mutation or link navigation.
const assert=require('node:assert/strict'),path=require('node:path');
const {readFile,mkdir}=require('node:fs/promises');
const {test}=require('node:test'),{chromium}=require('playwright');
const {pathToFileURL}=require('node:url');
const svc=path.resolve(__dirname,'..'),origin='http://127.0.0.1:19992';
const widths=[320,360,390,768,1440];

test('duplicate project link names include only the already visible client while unique project names and existing routes stay exact',{timeout:90000},async()=>{
 const {signInPage}=await import(pathToFileURL(path.join(svc,'sign-in.mjs')).href);
 const {deskPage}=await import(pathToFileURL(path.join(svc,'desk.mjs')).href);
 const logo=await readFile(path.resolve(svc,'../../public/brand/brand-symbol.webp'));
 const clients=[{id:'client-a',name:'Fictional client A'},{id:'client-b',name:'Fictional client B'}];
 const projects=[{id:'project-a',clientId:'client-a',name:'Shared wedding'},
  {id:'project-b',clientId:'client-b',name:'Shared wedding'},
  {id:'project-unique',clientId:'client-a',name:'Unique project'},
  {id:'project-missing',clientId:'client-missing',name:'Shared wedding'}];
 const hrefs=projects.map(p=>'/desk/?'+new URLSearchParams({studio:'studio-a',client:p.clientId,project:p.id}));
 const expected=['Open project Shared wedding for Fictional client A','Open project Shared wedding for Fictional client B','Open project Unique project','Open project Shared wedding for Client unavailable'];
 const unexpected=[],errors=[];let browser;
 try{
  browser=await chromium.launch({executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE||undefined,args:['--no-sandbox','--disable-dev-shm-usage','--renderer-process-limit=2','--mute-audio']});
  const ctx=await browser.newContext({viewport:{width:390,height:844},reducedMotion:'reduce'});
  await ctx.route('**/*',async route=>{
   const req=route.request(),url=new URL(req.url());
   if(req.method()!=='GET'||url.origin!==origin){unexpected.push(req.method()+' '+url.pathname);return route.abort();}
   if(url.pathname==='/desk/home/'||url.pathname==='/desk/sign-in/client.js'){
    const rendered=signInPage(new Request(req.url()),url.pathname,true,{operations:true,directory:true,costing:true});
    return route.fulfill({status:rendered.status,headers:Object.fromEntries(rendered.headers),body:await rendered.text()});
   }
   // Only the exact existing CSS response; no desk page/client or gallery route.
   if(url.pathname==='/desk/style.css'){
    const rendered=deskPage(new Request(req.url()),url.pathname,true,false,false,true,false,true,true);
    return route.fulfill({status:rendered.status,headers:Object.fromEntries(rendered.headers),body:await rendered.text()});
   }
   const json=(data,status=200)=>route.fulfill({status,contentType:'application/json',body:JSON.stringify(data)});
   if(url.pathname==='/api/session')return json({subject:'fictional-owner',teamAdmin:false,studios:[{id:'studio-a',name:'Fictional Studio A'},{id:'studio-b',name:'Fictional Studio B'}]});
   if(url.pathname==='/api/studios/studio-a/clients')return json({clients});
   if(url.pathname==='/api/studios/studio-a/projects')return json({projects});
   if(url.pathname==='/api/studios/studio-a/galleries')return url.search?json({allowance:null}):json({galleries:[]});
   if(url.pathname==='/brand/brand-symbol.webp')return route.fulfill({status:200,contentType:'image/webp',body:logo});
   if(url.pathname==='/favicon.ico')return route.fulfill({status:404,body:''});
   unexpected.push(req.method()+' '+url.pathname);return route.abort();
  });
  const p=await ctx.newPage();p.on('pageerror',err=>errors.push(err.message));await p.goto(origin+'/desk/home/');
  const choose=p.getByLabel('Switch workspace'),list=p.locator('#workspace-projects'),search=p.getByLabel('Find a project or client');
  await choose.waitFor();await p.waitForFunction(()=>!document.getElementById('workspace-select').disabled);await choose.selectOption('studio-a');
  await p.locator('#workspace-details').waitFor();await p.waitForFunction(()=>!document.getElementById('workspace-select').disabled);
  const rows=list.locator('.studio-project-row'),links=rows.getByRole('link');assert.equal(await rows.count(),4);
  const visible=await rows.evaluateAll(es=>es.map(e=>({title:e.querySelector('h3').textContent,client:e.querySelector('p').textContent})));
  assert.deepEqual(visible,[{title:'Shared wedding',client:'Fictional client A'},{title:'Shared wedding',client:'Fictional client B'},{title:'Unique project',client:'Fictional client A'},{title:'Shared wedding',client:'Client unavailable'}]);
  assert.deepEqual(await links.evaluateAll(nodes=>nodes.map(e=>e.getAttribute('href'))),hrefs);
  const observed=await links.evaluateAll(nodes=>nodes.map(e=>e.getAttribute('aria-label')));
  assert.equal(await list.getByRole('link',{name:'Open project Unique project',exact:true}).count(),1);
  const capture=process.env.STUDIO_LABEL_CAPTURE_DIR;if(capture)await mkdir(capture,{recursive:true});
  for(const width of widths){await p.setViewportSize({width,height:844});assert.ok(await rows.first().isVisible());assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));if(capture)await p.screenshot({path:path.resolve(capture,`studio-labels-${width}.png`),fullPage:true});}
  // Existing search filters by the same displayed client label and leaves route exact.
  await search.fill('Fictional client B');assert.equal(await p.locator('#project-search-status').textContent(),'1 matching project.');
  assert.equal(await rows.filter({visible:true}).count(),1);assert.equal(await rows.filter({visible:true}).getByRole('link').getAttribute('href'),hrefs[1]);
  await search.fill('');assert.equal(await rows.filter({visible:true}).count(),4);
  // Native sequential keyboard traversal from the existing search input.
  await search.focus();const focused=[];for(let i=0;i<4;i++){await p.keyboard.press('Tab');focused.push(await p.evaluate(()=>document.activeElement?.getAttribute('href')));}
  assert.deepEqual(focused,hrefs);assert.deepEqual(unexpected,[]);assert.deepEqual(errors,[]);
  // Causal red: existing duplicate visible names have indistinguishable
  // aria-labels although the clients shown beside them are different.
  assert.deepEqual(observed,expected);for(const name of expected)assert.equal(await list.getByRole('link',{name,exact:true}).count(),1);
 }finally{await browser?.close();}
});
