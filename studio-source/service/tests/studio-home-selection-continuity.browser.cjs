// Actual existing Studio home/client with fictional intercepted GET-only results.
const assert=require('node:assert/strict'),path=require('node:path'),fs=require('node:fs');
const {test}=require('node:test'),{chromium}=require('playwright');
const {pathToFileURL}=require('node:url');
const svc=path.resolve(__dirname,'..'),origin='http://127.0.0.1:19991';
const fixtureStudio=id=>({id:'studio-'+id,name:'Fictional Studio '+id.toUpperCase()});
async function withHome(exercise){
 const {signInPage}=await import(pathToFileURL(path.join(svc,'sign-in.mjs')).href);
 const {deskPage}=await import(pathToFileURL(path.join(svc,'desk.mjs')).href);
 const unexpected=[],errors=[],reads=[];
 let reply={subject:'fictional-owner',teamAdmin:false,studios:['a','b'].map(fixtureStudio)},status=200;
 let browser;
 try{
  browser=await chromium.launch({executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE||undefined,args:['--no-sandbox','--disable-dev-shm-usage','--renderer-process-limit=2','--mute-audio']});
  const ctx=await browser.newContext({viewport:{width:390,height:844}});
  await ctx.route('**/*',async route=>{
   const req=route.request(),url=new URL(req.url());
   if(req.method()!=='GET'||url.origin!==origin){unexpected.push(req.method()+' '+url.pathname);return route.abort();}
   let rendered=null;
   if(['/desk/home/','/desk/sign-in/client.js'].includes(url.pathname))rendered=signInPage(new Request(req.url()),url.pathname,true,{operations:true,directory:true,costing:true});
   if(url.pathname==='/desk/style.css')rendered=deskPage(new Request(req.url()),url.pathname,true,false,false,true,false,true,true);
   if(rendered)return route.fulfill({status:rendered.status,headers:Object.fromEntries(rendered.headers),body:await rendered.text()});
   const json=(data,code=200)=>route.fulfill({status:code,contentType:'application/json',body:JSON.stringify(data)});
   if(url.pathname==='/api/session')return json(reply,status);
   const match=url.pathname.match(/^\/api\/studios\/(studio-[abc])\/(clients|projects|galleries)$/);
   if(match){
    const [,id,kind]=match;reads.push({id,kind});
    if(kind==='clients')return json({clients:[{id:'client-'+id,name:'Fictional client '+id}]});
    if(kind==='projects')return json({projects:[{id:'project-'+id,clientId:'client-'+id,name:'Fictional project '+id}]});
    return url.search?json({allowance:null}):json({galleries:[]});
   }
   if(url.pathname==='/brand/brand-symbol.webp')return route.fulfill({status:200,contentType:'image/webp',body:fs.readFileSync(path.join(svc,'../../public/brand/brand-symbol.webp'))});
   if(url.pathname==='/favicon.ico')return route.fulfill({status:404,body:''});
   unexpected.push(req.method()+' '+url.pathname);return route.abort();
  });
  const p=await ctx.newPage();p.on('pageerror',err=>errors.push(err.message));
  const select=p.locator('#workspace-select'),retry=p.locator('#retry'),desk=p.locator('#workspace-open'),make=p.locator('#new-project'),details=p.locator('#workspace-details');
  const waitIdle=()=>p.waitForFunction(()=>!document.getElementById('retry').disabled);
  const selected=async(id)=>{
   assert.equal(await select.inputValue(),id);
   assert.equal(await desk.getAttribute('href'),'/desk/?studio='+id);
   assert.equal(await make.getAttribute('href'),'/desk/?studio='+id+'&start=project');
   assert.equal(await details.isVisible(),true);
   assert.equal(await p.getByRole('link',{name:'Open project Fictional project '+id,exact:true}).count(),1);
  };
  const blank=async()=>{
   assert.equal(await select.inputValue(),'');assert.equal(await desk.isVisible(),false);assert.equal(await make.isVisible(),false);
   assert.equal(await desk.getAttribute('href'),null);assert.equal(await make.getAttribute('href'),null);assert.equal(await details.isVisible(),false);
   assert.equal(await p.locator('#workspace-projects article').count(),0);
  };
  const refresh=async(subject,ids,code=200)=>{
   status=code;reply={subject,teamAdmin:false,studios:ids.map(fixtureStudio)};
   await retry.click();await waitIdle();
  };
  const choose=async(id)=>{await select.selectOption(id);await waitIdle();await selected(id);};
  const nReads=id=>reads.filter(row=>row.id===id&&row.kind==='projects').length;
  await p.goto(origin+'/desk/home/');await waitIdle();await blank();
  await exercise({p,refresh,choose,selected,blank,nReads,desk,details});
  assert.deepEqual(unexpected,[]);assert.deepEqual(errors,[]);
 }finally{await browser?.close();}
}
test('verified loss of a chosen workspace forgets its preference even if it later returns',{timeout:90000},()=>withHome(async({p,refresh,choose,selected,blank,nReads})=>{
 await choose('studio-a');assert.equal(nReads('studio-a'),1);
 await refresh('fictional-owner',['a','b']);await selected('studio-a');assert.equal(nReads('studio-a'),2);
 await refresh('fictional-owner',['b','c']);await blank();assert.equal(nReads('studio-a'),2);
 await refresh('fictional-owner',['a','b','c']);
 console.log('scope return without a new selection: value='+await p.locator('#workspace-select').inputValue()+', A reads='+nReads('studio-a'));
 await blank();assert.equal(nReads('studio-a'),2);
 await choose('studio-b');await refresh('fictional-owner',['a','b','c']);await selected('studio-b');
 // An empty verified scope also invalidates a formerly selected workspace.
 await refresh('fictional-owner',[]);await blank();
 await refresh('fictional-owner',['a','b','c']);await blank();assert.equal(nReads('studio-b'),2);
 // Existing one-workspace convenience remains.
 await refresh('fictional-owner',['c']);await selected('studio-c');
}));
test('verified account change forgets prior choice; transient failure preserves a still-valid choice',{timeout:90000},()=>withHome(async({p,refresh,choose,selected,blank,nReads,desk,details})=>{
 await choose('studio-a');assert.equal(nReads('studio-a'),1);
 await refresh('fictional-owner',['a','b'],503);assert.equal(await desk.isVisible(),false);assert.equal(await details.isVisible(),false);
 assert.match(await p.locator('#notice').innerText(),/Could not check access/);assert.equal(nReads('studio-a'),1);
 await refresh('fictional-owner',['a','b']);await selected('studio-a');assert.equal(nReads('studio-a'),2);
 await refresh('fictional-other',['a','b']);await blank();assert.equal(nReads('studio-a'),2);
 await refresh('fictional-owner',['a','b']);
 console.log('original account return without a new selection: value='+await p.locator('#workspace-select').inputValue()+', A reads='+nReads('studio-a'));
 await blank();assert.equal(nReads('studio-a'),2);
 await choose('studio-b');await selected('studio-b');
 await refresh('fictional-owner',['a','b'],401);await blank();
 await refresh('fictional-owner',['a','b']);await blank();assert.equal(nReads('studio-b'),1);
}));
