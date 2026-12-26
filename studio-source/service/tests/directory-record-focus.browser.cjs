// Actual directory markup/scripts and CSS with fictional intercepted GET-only
// responses. No actual identity, private Worker, role, grant or PUT.
const assert=require('node:assert/strict'),path=require('node:path'),fs=require('node:fs/promises');
const {test}=require('node:test'),{chromium}=require('playwright');
const {pathToFileURL}=require('node:url');
const svc=path.resolve(__dirname,'..'),origin='http://127.0.0.1:19992';
const first='Wedding project ಕನ್ನಡ Mixed long name',second='Second fictional project';
async function setup(browser,width){
 const {directoryPilot}=await import(pathToFileURL(path.join(svc,'directory-pilot.mjs')).href);
 const {deskPage}=await import(pathToFileURL(path.join(svc,'desk.mjs')).href);
 const ctx=await browser.newContext({viewport:{width,height:844},timezoneId:'UTC'});
 const unexpected=[],errors=[];let next={};
 await ctx.route('**/*',async route=>{
  const req=route.request(),url=new URL(req.url());
  if(req.method()!=='GET'||url.origin!==origin){unexpected.push(req.method()+' '+url.pathname);return route.abort();}
  const rendered=directoryPilot.page(url.pathname,false)||deskPage(new Request(req.url()),url.pathname,true,false,false,true);
  if(rendered)return route.fulfill({status:rendered.status,headers:Object.fromEntries(rendered.headers),body:await rendered.text()});
  let data,status=200;
  if(url.pathname==='/api/session')data={subject:'fictional-owner',teamAdmin:false,studios:[{id:'studio',name:'Fictional Studio'}]};
  else if(url.pathname==='/api/directory')data=[{id:'studio',name:'Fictional Studio'}];
  else if(url.pathname==='/api/directory/studio/project')data={items:[{id:'p1',name:first,client:'Fictional family',stage:'Planning',deadline:'2031-02-04'},{id:'p2',name:second,client:'Fictional family',stage:'In progress'}],next:null};
  else if(url.pathname==='/api/directory/studio/project/p1'||url.pathname==='/api/directory/studio/project/p2'){
   const control=next;next={};if(control.hold)await control.hold;
   status=control.status||200;
   data=status===200?{name:url.pathname.endsWith('p1')?first:second,revision:0,details:{}}:{error:'unavailable'};
  }else if(url.pathname==='/brand/brand-symbol.webp'||url.pathname==='/favicon.ico')return route.fulfill({status:404,body:''});
  else{unexpected.push(req.method()+' '+url.pathname);return route.abort();}
  return route.fulfill({status,contentType:'application/json',body:JSON.stringify(data)});
 });
 const p=await ctx.newPage();p.on('pageerror',e=>errors.push(e.message));
 await p.goto(origin+'/desk/directory/');
 await p.getByRole('button',{name:first,exact:true}).waitFor();
 const settled=()=>p.waitForFunction(()=>!document.querySelector('#directory').inert&&!document.querySelector('#directory-retry').disabled);
 await settled();
 return {ctx,p,unexpected,errors,settled,control:x=>{next=x}};
}
const launch=()=>chromium.launch({executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE||undefined,args:['--no-sandbox','--disable-dev-shm-usage','--renderer-process-limit=2','--mute-audio']});
const heading=(p,name)=>p.locator('.directory-editor').getByRole('heading',{name,exact:true});
async function keyOpen(p,name){const button=p.getByRole('button',{name,exact:true});await button.focus();await p.keyboard.press('Enter');return button;}
test('opening a directory record by keyboard focuses its exact visible editor at all five widths',{timeout:90000},async()=>{
 const browser=await launch();
 try{
  for(const width of [320,360,390,768,1440]){
   const {ctx,p,unexpected,errors,settled}=await setup(browser,width);
   await keyOpen(p,first);await heading(p,first).waitFor();await settled();
   await p.waitForFunction(()=>document.activeElement===document.querySelector('.directory-editor h2'),undefined,{timeout:2500});
   const focus=await heading(p,first).evaluate(h=>({visible:h.matches(':focus-visible'),outline:getComputedStyle(h).outlineStyle,top:h.getBoundingClientRect().top,bottom:h.getBoundingClientRect().bottom,height:innerHeight,overflow:document.documentElement.scrollWidth>innerWidth}));
   assert.ok(focus.visible&&focus.outline!=='none');assert.ok(focus.top>=0&&focus.bottom<=focus.height);assert.equal(focus.overflow,false);
   const capture=process.env.DIRECTORY_RECORD_FOCUS_CAPTURE;
   if(capture){await fs.mkdir(capture,{recursive:true});await p.screenshot({path:path.join(capture,'focused-'+width+'.png'),fullPage:true});}
   await p.keyboard.press('Tab');
   assert.equal(await p.getByLabel('Project stage').evaluate(e=>document.activeElement===e),true);
   assert.deepEqual(unexpected,[]);assert.deepEqual(errors,[]);await ctx.close();
  }
 }finally{await browser.close();}
});
test('dirty refusal and failed GET restore opener; outside focus or detached editor never stolen',{timeout:90000},async()=>{
 const browser=await launch();
 try{
  const {ctx,p,unexpected,errors,settled,control}=await setup(browser,390);
  await keyOpen(p,first);await heading(p,first).waitFor();await settled();
  await p.getByLabel('Internal notes').fill('Fictional unsaved notes');
  const refusal=p.waitForEvent('dialog').then(async dialog=>{assert.match(dialog.message(),/unsaved/i);await dialog.dismiss();});
  const opener=await keyOpen(p,second);await refusal;await settled();
  await p.waitForFunction(()=>document.activeElement?.dataset.recordId==='p2',undefined,{timeout:2500});
  assert.equal(await p.getByLabel('Internal notes').inputValue(),'Fictional unsaved notes');
  assert.equal(await heading(p,first).count(),1);
  await p.getByLabel('Internal notes').fill('');
  control({status:503});await keyOpen(p,second);await settled();
  await p.waitForFunction(()=>document.activeElement?.dataset.recordId==='p2',undefined,{timeout:2500});
  assert.equal(await heading(p,first).count(),1);
  let release;const hold=new Promise(r=>release=r);control({hold});
  await keyOpen(p,second);await p.waitForFunction(()=>document.querySelector('#directory').inert);
  const outside=p.getByRole('link',{name:'My Shubhavele account',exact:true});await outside.focus();
  release();await heading(p,second).waitFor();await settled();await p.evaluate(()=>new Promise(r=>requestAnimationFrame(r)));
  assert.equal(await outside.evaluate(e=>document.activeElement===e),true);
  control({status:403});await keyOpen(p,first);await settled();await p.evaluate(()=>new Promise(r=>requestAnimationFrame(r)));
  assert.equal(await p.locator('.directory-editor').count(),0);assert.equal(await opener.count(),0);
  assert.equal(await p.evaluate(()=>document.activeElement===document.body||document.activeElement===document.documentElement),true);
  assert.deepEqual(unexpected,[]);assert.deepEqual(errors,[]);await ctx.close();
 }finally{await browser.close();}
});
