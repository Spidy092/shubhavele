// Actual office markup/script in Chromium with intercepted fictional GETs only.
// No application Worker, identities, permission mutation or cancellation submitted.
const assert=require('node:assert/strict'),path=require('node:path');
const {test}=require('node:test'),{chromium}=require('playwright');
const {pathToFileURL}=require('node:url');
const svc=path.resolve(__dirname,'..');
test('cancel confirmation explains saved revision and dismiss preserves unsaved ceremony',{timeout:90000},async()=>{
 const {deskPage}=await import(pathToFileURL(path.join(svc,'desk.mjs')).href);
 const origin='http://127.0.0.1:19988',start=Date.UTC(2031,1,3,6,30);
 const record={id:'recorded-booking',projectId:'project',revision:2,state:'confirmed',starts:start,ends:start+3600000,
  crew:['Saved photographer'],details:{ceremony:'Recorded ceremony',timeZone:'Asia/Kolkata',terms:'Saved terms',depositReference:'Saved external reference'},
  reason:null,actor:'fictional operator',recorded:Math.floor(start/1000)};
 const original=JSON.stringify(record),unexpected=[],errors=[];
 let browser;
 try{
  browser=await chromium.launch({executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE||undefined,args:['--no-sandbox','--disable-dev-shm-usage','--renderer-process-limit=2','--mute-audio']});
  const ctx=await browser.newContext({viewport:{width:390,height:844},timezoneId:'UTC'});
  await ctx.route('**/*',async route=>{
   const req=route.request(),url=new URL(req.url());
   if(req.method()!=='GET'||url.origin!==origin){unexpected.push(req.method()+' '+url.pathname);return route.abort();}
   const pathname=url.pathname;
   const rendered=deskPage(new Request(req.url()),pathname,true,false,false,false,false,false,false,false,false,false,true);
   if(rendered)return route.fulfill({status:rendered.status,headers:Object.fromEntries(rendered.headers),body:await rendered.text()});
   let data;
   if(pathname==='/api/session')data={subject:'fixture-viewer',teamAdmin:false,studios:[{id:'studio',name:'Fictional Studio'}]};
   else if(pathname==='/api/studio-requests'||pathname==='/api/assignments')data=[];
   else if(pathname==='/api/studios/studio/booking-context')data={role:'booking-manager',projects:[{id:'project',name:'Fictional project'}],members:[{subject:'Saved photographer'},{subject:'Draft photographer'}]};
   else if(pathname==='/api/studios/studio/bookings'||pathname==='/api/studios/studio/bookings/recorded-booking')data=[record];
   else if(pathname==='/brand/brand-symbol.webp'||pathname==='/favicon.ico')return route.fulfill({status:404,body:''});
   else{unexpected.push(req.method()+' '+pathname);return route.abort();}
   return route.fulfill({status:200,contentType:'application/json',body:JSON.stringify(data)});
  });
  const page=await ctx.newPage();page.on('pageerror',err=>errors.push(err.message));
  await page.goto(origin+'/desk/operations/');
  await page.getByRole('heading',{name:'Booking workspace'}).waitFor();
  await page.getByRole('button',{name:'Recorded ceremony · Fictional project · confirmed',exact:true}).click();
  await page.locator('.office-history').getByRole('heading',{name:'Booking history'}).waitFor();
  const field=name=>page.locator('#editor [name="'+name+'"]');
  await field('ends').fill('2031-02-03T14:30');
  await field('terms').fill('Unsaved changed terms');
  await field('depositReference').fill('Unsaved changed external reference');
  await page.locator('#editor input[name=crew][value="Saved photographer"]').uncheck();
  await page.locator('#editor input[name=crew][value="Draft photographer"]').check();
  await field('reason').fill('Fictional reason, not submitted');
  await page.getByText('Unsaved booking changes. Save to keep this ceremony.',{exact:true}).waitFor();
  const cancel=page.getByRole('button',{name:'Cancel booking',exact:true});
  await cancel.focus();
  const prompt=page.waitForEvent('dialog').then(async dialog=>{
   const message=dialog.message();assert.equal(dialog.type(),'confirm');await dialog.dismiss();return message;
  });
  await page.keyboard.press('Enter');
  const message=await prompt;
  await page.waitForFunction(()=>!document.getElementById('refresh').disabled);
  assert.match(message,/last saved booking/i);
  assert.match(message,/unsaved ceremony edits will not be saved/i);
  assert.match(message,/recorded availability/i);
  assert.match(message,/external deposit reference/i);
  assert.match(message,/no payment is collected or refunded/i);
  const hint=page.getByText('Cancellation uses the last saved booking. Unsaved ceremony edits will not be saved. Recorded availability is released; saved time, crew, terms and external deposit reference remain in history. No payment is collected or refunded.',{exact:true});
  await hint.waitFor();
  assert.equal(await field('ends').inputValue(),'2031-02-03T14:30');
  assert.equal(await field('terms').inputValue(),'Unsaved changed terms');
  assert.equal(await field('depositReference').inputValue(),'Unsaved changed external reference');
  assert.equal(await field('reason').inputValue(),'Fictional reason, not submitted');
  assert.equal(await page.locator('#editor input[name=crew][value="Draft photographer"]').isChecked(),true);
  assert.equal(await page.locator('#editor input[name=crew][value="Saved photographer"]').isChecked(),false);
  assert.match(await page.locator('.office-history').innerText(),/#2 · confirmed/);
  for(const width of [320,360,390,768,1440]){
   await page.setViewportSize({width,height:844});
   assert.ok(await hint.isVisible());
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'no horizontal page overflow at '+width);
  }
  assert.deepEqual(unexpected,[]);assert.deepEqual(errors,[]);
  assert.equal(JSON.stringify(record),original);
 }finally{await browser?.close();}
});
