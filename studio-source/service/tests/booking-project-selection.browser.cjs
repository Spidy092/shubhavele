// Actual office UI with intercepted fictional GET-only manager and owner presentation
// data. No actual application Worker, identity, authority or booking mutation.
const assert=require('node:assert/strict'),path=require('node:path');
const {test}=require('node:test'),{chromium}=require('playwright');
const {pathToFileURL}=require('node:url');
const {readFile}=require('node:fs/promises');
const svc=path.resolve(__dirname,'..');
const origin='http://127.0.0.1:19989',start=Date.UTC(2031,1,3,6,30);
const clients=[{id:'client-a',name:'Fictional client A'},{id:'client-b',name:'Fictional client B'}];
const projects=[{id:'project-a',name:'Fictional project A',clientId:'client-a'},{id:'project-b',name:'Fictional project B',clientId:'client-b'}];
const record={id:'recorded-booking',projectId:'project-a',revision:1,state:'confirmed',starts:start,ends:start+3600000,
 crew:['Fictional photographer'],details:{ceremony:'Saved ceremony A',timeZone:'Asia/Kolkata'},reason:null,actor:'fixture-viewer',recorded:Math.floor(start/1000)};
async function scenario(manager,run){
 const {deskPage}=await import(pathToFileURL(path.join(svc,'desk.mjs')).href);
 const unexpected=[],errors=[];
 let browser;
 try{
  browser=await chromium.launch({executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE||undefined,args:['--no-sandbox','--disable-dev-shm-usage','--renderer-process-limit=2','--mute-audio']});
  const ctx=await browser.newContext({viewport:{width:390,height:844},timezoneId:'UTC'});
  await ctx.route('**/*',async route=>{
   const req=route.request(),url=new URL(req.url());
   if(req.method()!=='GET'||url.origin!==origin){unexpected.push(req.method()+' '+url.pathname);return route.abort();}
   const pathname=url.pathname;
   const rendered=deskPage(new Request(req.url()),pathname,true,false,false,false,false,false,false,false,false,false,manager);
   if(rendered)return route.fulfill({status:rendered.status,headers:Object.fromEntries(rendered.headers),body:await rendered.text()});
   let data;
   if(pathname==='/api/session')data={subject:'fixture-viewer',teamAdmin:false,studios:[{id:'studio',name:'Fictional Studio'}]};
   else if(pathname==='/api/studio-requests'||pathname==='/api/assignments')data=[];
   else if(pathname==='/api/studios/studio/booking-context'&&manager)data={role:'booking-manager',projects:projects.map(({id,name})=>({id,name})),members:[{subject:'Fictional photographer'}]};
   else if(pathname==='/api/studios/studio/clients'&&!manager)data={clients};
   else if(pathname==='/api/studios/studio/projects'&&!manager)data={projects};
   else if(pathname==='/api/assignments/studio'&&!manager)data={members:[{subject:'Fictional photographer'}],assignments:[]};
   else if(pathname==='/api/studios/studio/bookings'||pathname==='/api/studios/studio/bookings/recorded-booking')data=[record];
   else if(pathname==='/brand/brand-symbol.webp'||pathname==='/favicon.ico')return route.fulfill({status:404,body:''});
   else{unexpected.push(req.method()+' '+pathname);return route.abort();}
   return route.fulfill({status:200,contentType:'application/json',body:JSON.stringify(data)});
  });
  const page=await ctx.newPage();page.on('pageerror',err=>errors.push(err.message));
  await page.goto(origin+'/desk/operations/');
  await page.getByRole('heading',{name:'New ceremony'}).waitFor();
  await page.waitForFunction(()=>!document.getElementById('refresh').disabled);
  await run(page);
  assert.deepEqual(unexpected,[]);assert.deepEqual(errors,[]);
 }finally{await browser?.close();}
}
const field=(page,n)=>page.locator('#editor [name="'+n+'"]');
test('pristine new ceremony follows manager project choice; dirty and recorded forms keep exact project',{timeout:90000},async()=>scenario(true,async p=>{
 const selected=p.locator('#project'),target=field(p,'projectId');
 assert.equal(await selected.inputValue(),'');assert.equal(await target.inputValue(),'');
 await selected.selectOption('project-a');assert.equal(await target.inputValue(),'project-a');
 await selected.selectOption('project-b');assert.equal(await target.inputValue(),'project-b');
 await selected.selectOption('');assert.equal(await target.inputValue(),'');
 await selected.selectOption('project-a');assert.equal(await target.inputValue(),'project-a');
 assert.equal(await p.getByText('No unsaved changes.',{exact:true}).count(),1);
 await field(p,'ceremony').fill('Unsubmitted draft');
 await field(p,'terms').fill('Unsaved terms');
 await selected.selectOption('project-b');
 assert.equal(await target.inputValue(),'project-a');
 assert.equal(await field(p,'ceremony').inputValue(),'Unsubmitted draft');
 assert.equal(await field(p,'terms').inputValue(),'Unsaved terms');
 await p.getByText('Unsaved booking changes. Save to keep this ceremony.',{exact:true}).waitFor();
 const discard=p.waitForEvent('dialog').then(async dialog=>{assert.match(dialog.message(),/unsaved/i);await dialog.accept();});
 await p.getByRole('button',{name:'New ceremony',exact:true}).click();await discard;
 assert.equal(await target.inputValue(),'project-b');assert.equal(await field(p,'ceremony').inputValue(),'');
 await p.getByRole('button',{name:'Saved ceremony A · Fictional project A · confirmed',exact:true}).click();
 await p.locator('.office-history').getByRole('heading',{name:'Booking history'}).waitFor();
 assert.equal(await target.inputValue(),'project-a');assert.equal(await target.isDisabled(),true);
 await selected.selectOption('project-a');await selected.selectOption('project-b');
 assert.equal(await target.inputValue(),'project-a');assert.equal(await field(p,'ceremony').inputValue(),'Saved ceremony A');
 await p.getByRole('button',{name:'New ceremony',exact:true}).click();
 assert.equal(await target.inputValue(),'project-b');assert.equal(await target.isDisabled(),false);
}));
test('pristine new ceremony follows owner client project hierarchy; dirty draft never silently switches',{timeout:90000},async()=>scenario(false,async p=>{
 const client=p.locator('#client'),selected=p.locator('#project'),target=field(p,'projectId');
 assert.equal(await client.inputValue(),'');assert.equal(await target.inputValue(),'');
 await client.selectOption('client-a');assert.equal(await selected.inputValue(),'project-a');assert.equal(await target.inputValue(),'project-a');
 await client.selectOption('client-b');assert.equal(await selected.inputValue(),'project-b');assert.equal(await target.inputValue(),'project-b');
 await client.selectOption('');assert.equal(await target.inputValue(),'');
 await client.selectOption('client-a');assert.equal(await target.inputValue(),'project-a');
 await field(p,'ceremony').fill('Owner unsubmitted draft');
 await client.selectOption('client-b');
 assert.equal(await selected.inputValue(),'project-b');assert.equal(await target.inputValue(),'project-a');
 assert.equal(await field(p,'ceremony').inputValue(),'Owner unsubmitted draft');
}));

// Source-only regression: never exercise a save request, even under interception.
test('attempted-save latch is scoped to editor key before existing request and blocks rebinding',async()=>{
 const source=await readFile(path.join(svc,'desk.mjs'),'utf8');
 const start=source.indexOf('    function edit(row) {'),end=source.indexOf('    $("new").onclick',start);
 assert.ok(start>=0&&end>start);
 const editor=source.slice(start,end);
 assert.match(editor,/syncPristineProject=\(\)=>\{\};[\s\S]*?const key = row\?\.id \|\| crypto\.randomUUID\(\),[\s\S]*?let attemptedSave=false;[\s\S]*?async function saveBooking\(body\)/);
 assert.match(editor,/attemptedSave=true;\s*const current=await api\(path, body\);/);
 assert.equal((editor.match(/attemptedSave=false/g)||[]).length,1);
 assert.match(editor,/if\(!row\)syncPristineProject=\(\)=>\{\s*if\(attemptedSave\|\|!editor\.isConnected\|\|!f\.isConnected\|\|editor\.querySelector\("form"\)!==f\|\|fields\.projectId\.disabled\|\|bookingDirty\(\)\)return;/);
 assert.match(editor,/fields\.projectId\.value=projects\.some\(p=>p\.id===project\.value\)\?project\.value:"";\s*initial=signature\(\);/);
});
