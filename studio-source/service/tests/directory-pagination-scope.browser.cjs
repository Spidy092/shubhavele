// Actual Directory page and Studio CSS with fictional intercepted GET-only
// responses. No real session, identity, role, Worker requests or write.
const assert=require('node:assert/strict'),path=require('node:path'),fs=require('node:fs/promises');
const {test}=require('node:test'),{chromium}=require('playwright');
const {pathToFileURL}=require('node:url');
const svc=path.resolve(__dirname,'..'),origin='http://127.0.0.1:19992';
const rows=Array.from({length:22},(_,index)=>({id:'p'+String(index+1).padStart(2,'0'),
 name:(index===20?'Reception ':'Wedding ')+(index+1),client:'Fictional family ಕನ್ನಡ',stage:'Planning'}));
const launch=()=>chromium.launch({executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE||undefined,args:['--no-sandbox','--disable-dev-shm-usage','--renderer-process-limit=2','--mute-audio']});
async function setup(browser,width){
 const {directoryPilot}=await import(pathToFileURL(path.join(svc,'directory-pilot.mjs')).href);
 const {deskPage}=await import(pathToFileURL(path.join(svc,'desk.mjs')).href);
 const ctx=await browser.newContext({viewport:{width,height:844},timezoneId:'UTC'});
 const observed=[],unexpected=[],errors=[];
 await ctx.route('**/*',async route=>{
  const req=route.request(),url=new URL(req.url());
  if(req.method()!=='GET'||url.origin!==origin){unexpected.push(req.method()+' '+url.pathname);return route.abort();}
  const page=directoryPilot.page(url.pathname,false)||deskPage(new Request(req.url()),url.pathname,true,false,false,true);
  if(page)return route.fulfill({status:page.status,headers:Object.fromEntries(page.headers),body:await page.text()});
  let data;
  if(url.pathname==='/api/session')data={subject:'fictional-owner',teamAdmin:false,studios:[{id:'studio',name:'Fictional Studio'}]};
  else if(url.pathname==='/api/directory')data=[{id:'studio',name:'Fictional Studio'}];
  else if(url.pathname==='/api/directory/studio/project'){
   const q=url.searchParams.get('q'),after=url.searchParams.get('after'),filter=url.searchParams.get('filter');
   observed.push({q,after,filter});
   const matching=rows.filter(row=>row.id>(after||'')&&row.name.toLowerCase().includes((q||'').toLowerCase())&&(!filter||row.stage===filter));
   data={items:matching.slice(0,20),next:matching.length>20?matching[19].id:null};
  }else if(url.pathname==='/api/directory/studio/project/p01')data={name:'Wedding 1',revision:0,details:{}};
  else if(['/brand/brand-symbol.webp','/favicon.ico'].includes(url.pathname))return route.fulfill({status:404,body:''});
  else{unexpected.push(req.method()+' '+url.pathname);return route.abort();}
  return route.fulfill({status:200,contentType:'application/json',body:JSON.stringify(data)});
 });
 const p=await ctx.newPage();p.on('pageerror',e=>errors.push(e.message));
 await p.goto(origin+'/desk/directory/');
 const settled=()=>p.waitForFunction(()=>!document.querySelector('#directory').inert&&!document.querySelector('#directory-retry').disabled);
 await p.getByRole('button',{name:'Wedding 1',exact:true}).waitFor();await settled();
 return {ctx,p,observed,unexpected,errors,settled};
}
for(const width of [320,360,390,768,1440])test('pagination retains the applied search and unsaved record at '+width+'px',{timeout:90000},async()=>{
 const browser=await launch();
 try{
  const {ctx,p,observed,unexpected,errors,settled}=await setup(browser,width);
  const list=p.locator('[data-record-id]'),search=p.getByRole('searchbox',{name:'Search names'}),
   more=p.getByRole('button',{name:'More records'}),submit=p.getByRole('button',{name:'Search directory'}),
   status=p.locator('#directory-status'),notes=p.getByLabel('Internal notes');
  assert.equal(await list.count(),20);
  await p.getByRole('button',{name:'Wedding 1',exact:true}).click();await notes.waitFor();await settled();
  await notes.fill('Unsaved fictional notes');
  await search.fill('Reception');
  await more.focus();await p.keyboard.press('Enter');await settled();
  const capture=process.env.DIRECTORY_PAGINATION_CAPTURE;
  if(capture){await fs.mkdir(capture,{recursive:true});await p.screenshot({path:path.join(capture,'pagination-'+width+'.png'),fullPage:true});}
  assert.deepEqual(observed,[{q:'',after:null,filter:''}],'More must not send a new query with the old page cursor');
  assert.match(await status.textContent(),/Select Search directory/);
  const hint=p.locator('#pagination-scope-hint');
  assert.equal(await hint.textContent(),'Apply your search first.');
  const visible=await hint.evaluate(h=>{const a=h.getBoundingClientRect(),b=h.nextElementSibling.getBoundingClientRect();return a.top>=0&&a.bottom<=innerHeight&&b.top>=0&&b.bottom<=innerHeight;});
  assert.equal(visible,true,'Inline recovery and More control visible together in the current viewport');
  if(capture)await p.screenshot({path:path.join(capture,'pagination-viewport-'+width+'.png')});
  assert.equal(await list.count(),20);
  assert.equal(await notes.inputValue(),'Unsaved fictional notes');
  assert.equal(await p.locator('.directory-editor h2').textContent(),'Wedding 1');
  assert.equal(await p.locator('[data-record-id="p01"]').getAttribute('aria-current'),'true');
  assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
  assert.equal(await p.locator('[data-record-id="p21"]').count(),0);
  await more.click();await settled();assert.equal(await hint.count(),1);assert.equal(observed.length,1);
  await search.fill('');assert.equal(await hint.count(),0);
  await search.fill('Reception');await more.click();await settled();
  assert.equal(await hint.count(),1);assert.equal(observed.length,1);
  const refuse=p.waitForEvent('dialog').then(d=>{assert.match(d.message(),/unsaved/i);return d.dismiss();});
  await submit.click();await refuse;await settled();
  assert.equal(await search.inputValue(),'');
  assert.match(await status.textContent(),/Unsaved edits kept/);
  assert.equal(await notes.inputValue(),'Unsaved fictional notes');
  assert.equal(await hint.count(),0);
  assert.equal(observed.length,1);
  await more.click();await settled();
  assert.deepEqual(observed[1],{q:'',after:'p20',filter:''});
  assert.equal(await list.count(),22);
  assert.equal(await notes.inputValue(),'Unsaved fictional notes');
  assert.equal(await p.locator('[data-record-id="p01"]').getAttribute('aria-current'),'true');
  await search.fill('Reception');
  const accept=p.waitForEvent('dialog').then(d=>{assert.match(d.message(),/unsaved/i);return d.accept();});
  await submit.click();await accept;await settled();
  assert.deepEqual(observed[2],{q:'Reception',after:null,filter:''});
  assert.deepEqual(await list.allTextContents(),['Reception 21']);
  assert.equal(await notes.count(),0);
  assert.equal(await more.count(),0);
  assert.deepEqual(errors,[]);assert.deepEqual(unexpected,[]);
  await ctx.close();
 }finally{await browser.close();}
});

// Source-only invariant for the existing readback call. Exercise only the
// exact extracted list loader with an inert GET observer, never the save
// handler, successful receipt, role or mutation route.
test('list readback and subsequent pagination use the same applied query even with unapplied search text',async()=>{
 const source=await fs.readFile(path.join(svc,'directory-pilot.mjs'),'utf8');
 assert.match(source,/if\(kind\.value!=="studio"\)await load\(false\);\s*await edit\(id,true\);/);
 const start=source.indexOf('      async function load(more) {'),end=source.indexOf('      async function refresh(force=false)',start);
 assert.ok(start>=0&&end>start);
 const observed=[],scope={studio:'studio',kind:'project',search:'Wedding',filter:'Planning'},
  studio={value:'studio'},kind={value:'project'},search={value:'Reception'},filter={value:'Planning'},
  results={querySelector(){return null;},querySelectorAll(){return [];},replaceChildren(){}},count={},
  request=async url=>{
   const u=new URL(url,origin);observed.push([u.pathname,u.searchParams.get('q'),u.searchParams.get('filter'),u.searchParams.get('after')]);
   return {items:[],next:observed.length===1?'p20':null};
  };
 const load=Function('scope','studio','kind','search','filter','results','count','request',
  `const base=()=>"/api/directory/"+encodeURIComponent(studio.value)+"/"+kind.value;
  const appliedScope=()=>scope.studio===studio.value&&scope.kind===kind.value&&scope.search===search.value&&scope.filter===filter.value;
  const clearPaginationHint=()=>{},element=()=>({}),button=()=>({}),document={createDocumentFragment:()=>({})};
  let cursor=null;const ticket=0,epoch=0;
  `+source.slice(start,end)+'\nreturn load;')(scope,studio,kind,search,filter,results,count,request);
 // Same list-only call already used for readback: current text must not change
 // the applied query or cursor's provenance.
 await load(false);
 search.value='Wedding';
 await load(true);
 assert.deepEqual(observed,[
  ['/api/directory/studio/project','Wedding','Planning',null],
  ['/api/directory/studio/project','Wedding','Planning','p20']
 ]);
});
