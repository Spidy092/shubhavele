// Actual Studio home/sign-in HTML and client JS with intercepted public/fictitious
// GET-only responses. No application Worker, identity service or real sign-in.
const assert=require('node:assert/strict'),path=require('node:path');
const {test}=require('node:test'),{chromium}=require('playwright');
const {pathToFileURL}=require('node:url');
const svc=path.resolve(__dirname,'..'),origin='http://127.0.0.1:19990';
async function createFixture(browser,{js=true,script=true,api}={}){
 const {signInPage}=await import(pathToFileURL(path.join(svc,'sign-in.mjs')).href);
 const {deskPage}=await import(pathToFileURL(path.join(svc,'desk.mjs')).href);
 const ctx=await browser.newContext({javaScriptEnabled:js,viewport:{width:390,height:844}});
 const unexpected=[],errors=[];
 await ctx.route('**/*',async route=>{
  const req=route.request(),url=new URL(req.url());
  if(req.method()!=='GET'||url.origin!==origin){unexpected.push(req.method()+' '+url.pathname);return route.abort();}
  if(url.pathname==='/desk/sign-in/client.js'&&!script)return route.abort();
  const rendered=signInPage(new Request(req.url()),url.pathname,true,{operations:true,directory:true,costing:true})||
    deskPage(new Request(req.url()),url.pathname,true,false,false,true,false,true,true);
  if(rendered)return route.fulfill({status:rendered.status,headers:Object.fromEntries(rendered.headers),body:await rendered.text()});
  if(url.pathname==='/brand/brand-symbol.webp'||url.pathname==='/favicon.ico')return route.fulfill({status:404,body:''});
  if(api&&url.pathname.startsWith('/api/'))return api(route,url);
  unexpected.push(req.method()+' '+url.pathname);return route.abort();
 });
 const page=await ctx.newPage();page.on('pageerror',err=>errors.push(err.message));
 return {ctx,page,unexpected,errors};
}
const launch=()=>chromium.launch({executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE||undefined,args:['--no-sandbox','--disable-dev-shm-usage','--renderer-process-limit=2','--mute-audio']});
test('Studio home has an honest usable sign-in fallback with script disabled or lost',{timeout:60000},async()=>{
 const browser=await launch();
 try{
  for(const fixture of [{js:false},{script:false}]){
   const {ctx,page,unexpected,errors}=await createFixture(browser,fixture);
   await page.goto(origin+'/desk/home/');
   const link=page.getByRole('link',{name:'Open shared account sign-in',exact:true});
   await link.waitFor({timeout:2500});
   assert.equal(await link.getAttribute('href'),'/app/?entry=studio');
   assert.match(await page.locator('#notice').innerText(),/access has not been checked/i);
   assert.equal(await page.locator('#studio-nav').isVisible(),false);
   assert.equal(await page.locator('#workspace-details').isVisible(),false);
   await link.focus();assert.equal(await link.evaluate(a=>document.activeElement===a),true);
   for(const width of [320,360,390,768,1440]){
    await page.setViewportSize({width,height:844});
    assert.ok(await link.isVisible());assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
   }
   assert.deepEqual(unexpected,[]);assert.deepEqual(errors,[]);
   await ctx.close();
  }
 }finally{await browser.close();}
});
test('hung read recovers retry, signed-out CTA and later fictional verified workspace only',{timeout:60000},async()=>{
 const browser=await launch();
 let release,hold=new Promise(r=>release=r),releaseUsage,usageHold=new Promise(r=>releaseUsage=r),sessionReads=0,usageReads=0;
 const api=async(route,url)=>{
  const json=(data,status=200)=>route.fulfill({status,contentType:'application/json',body:JSON.stringify(data)});
  if(url.pathname==='/api/session'){
   sessionReads++;
   if(sessionReads===1){await hold;return route.abort().catch(()=>{});}
   if(sessionReads===2)return json({error:'sign_in_required'},401);
   return json({subject:'fictional-account',teamAdmin:false,studios:[{id:'studio',name:'Fictional Studio'}]});
  }
  if(url.pathname==='/api/studios/studio/clients')return json({clients:[{id:'client',name:'Fictional client'}]});
  if(url.pathname==='/api/studios/studio/projects')return json({projects:[{id:'project',clientId:'client',name:'Fictional project'}]});
  if(url.pathname==='/api/studios/studio/galleries'){
   if(url.search){usageReads++;await usageHold;return route.abort().catch(()=>{});}
   return json({galleries:[]});
  }
  throw new Error('Unexpected fixture path '+url.pathname);
 };
 try{
  const {ctx,page,unexpected,errors}=await createFixture(browser,{api});
  await page.goto(origin+'/desk/home/');
  const retry=page.getByRole('button',{name:'Check Studio access'});
  await page.waitForFunction(()=>document.getElementById('retry').disabled);
  assert.equal(await page.locator('#studio-nav').isVisible(),false);
  assert.equal(await page.locator('#workspace-details').isVisible(),false);
  await page.getByText('Could not check access. Check your connection and try again.',{exact:true}).waitFor({timeout:12500});
  assert.equal(await retry.isEnabled(),true);
  assert.ok(await page.getByRole('link',{name:'Open shared account sign-in',exact:true}).isVisible());
  assert.equal(await page.locator('#studio-nav').isVisible(),false);
  release();
  await retry.click();
  await page.getByText('Sign in to check your Studio workspace access.',{exact:false}).waitFor();
  assert.ok(await page.getByRole('link',{name:'Sign in and return to Studio',exact:true}).isVisible());
  assert.equal(await page.locator('#studio-nav').isVisible(),false);
  assert.equal(await page.locator('#workspace-details').isVisible(),false);
  await retry.click();
  await page.getByText('Your verified account is ready.',{exact:true}).waitFor();
  assert.ok(await page.locator('#studio-nav').isVisible());
  assert.ok(await page.locator('#workspace-details').isVisible());
  assert.ok(await page.getByRole('link',{name:'Open project Fictional project',exact:true}).isVisible());
  assert.equal(await page.getByRole('link',{name:'Open shared account sign-in',exact:true}).isVisible(),false);
  assert.equal(sessionReads,3);assert.equal(usageReads,1);
  assert.equal(await retry.isEnabled(),true);
  assert.equal(await page.locator('#workspace-usage').isVisible(),false);
  releaseUsage();
  assert.deepEqual(unexpected,[]);assert.deepEqual(errors,[]);
  await ctx.close();
 }finally{release();releaseUsage();await browser.close();}
});
