// Actual ordinary office markup/script in Chromium with read-only fictional GET
// responses. No application Worker, identity service, permissions or mutations.
const assert=require('node:assert/strict'),path=require('node:path');
const {test}=require('node:test'),{chromium}=require('playwright');
const {pathToFileURL}=require('node:url');
const svc=path.resolve(__dirname,'..');
test('booking history exposes each recorded revision without writing or changing current context',{timeout:90000},async()=>{
 const {deskPage}=await import(pathToFileURL(path.join(svc,'desk.mjs')).href);
 const start=Date.UTC(2031,1,3,6,30), origin='http://127.0.0.1:19987';
 const history=Array.from({length:101},(_,i)=>{
  const revision=101-i,latest=revision===101,first=revision===1,empty=revision===2;
  return {id:'recorded-booking',projectId:'project',revision,state:latest?'cancelled':'confirmed',
   starts:start+(first?0:3600000),ends:start+(first?3600000:10800000),
   crew:empty?[]:first?['Former fictional photographer <one>']:['Current fictional photographer'],
   details:{ceremony:'Recorded ceremony',timeZone:'Asia/Kolkata',...(empty?{}:{terms:first?'Original terms <recorded>':'Revised terms',
     depositReference:first?'External REF <old>':'External REF current'})},
   reason:latest?'Fictional recorded cancellation':null,actor:'fixture-operator',recorded:Math.floor(start/1000)+revision};
 });
 const requests=[],unexpected=[],errors=[];
 let browser;
 try{
  browser=await chromium.launch({executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE||undefined,args:['--no-sandbox','--disable-dev-shm-usage','--renderer-process-limit=2','--mute-audio']});
  const ctx=await browser.newContext({viewport:{width:390,height:844},timezoneId:'UTC'});
  await ctx.route('**/*',async route=>{
   const req=route.request(),url=new URL(req.url());
   if(req.method()!=='GET'||url.origin!==origin){unexpected.push(req.method()+' '+url.pathname);return route.abort();}
   const pathname=url.pathname;requests.push(pathname+url.search);
   const rendered=deskPage(new Request(req.url()),pathname,true,false,false,false,false,false,false,false,false,false,true);
   if(rendered)return route.fulfill({status:rendered.status,headers:Object.fromEntries(rendered.headers),body:await rendered.text()});
   let data;
   if(pathname==='/api/session')data={subject:'fixture-viewer',teamAdmin:false,studios:[{id:'studio',name:'Fictional Studio'}]};
   else if(pathname==='/api/studio-requests'||pathname==='/api/assignments')data=[];
   else if(pathname==='/api/studios/studio/booking-context')data={role:'booking-manager',projects:[{id:'project',name:'Fictional project'}],members:[{subject:'Current fictional photographer'}]};
   else if(pathname==='/api/studios/studio/bookings')data=[history[0]];
   else if(pathname==='/api/studios/studio/bookings/recorded-booking')data=history.filter(r=>r.revision<Number(url.searchParams.get('before')||Number.MAX_SAFE_INTEGER)).slice(0,100);
   else if(pathname==='/brand/brand-symbol.webp'||pathname==='/favicon.ico')return route.fulfill({status:404,body:''});
   else{unexpected.push(req.method()+' '+pathname);return route.abort();}
   return route.fulfill({status:200,contentType:'application/json',body:JSON.stringify(data)});
  });
  const page=await ctx.newPage();page.on('pageerror',err=>errors.push(err.message));
  await page.goto(origin+'/desk/operations/');
  await page.getByRole('heading',{name:'Booking workspace'}).waitFor();
  await page.getByRole('button',{name:'Recorded ceremony · Fictional project · cancelled',exact:true}).click();
  const historyPanel=page.locator('.office-history');
  await historyPanel.getByRole('heading',{name:'Booking history'}).waitFor();
  assert.match(await historyPanel.innerText(),/Fictional recorded cancellation/);
  const current=historyPanel.locator('details').filter({has:page.locator('summary',{hasText:'Recorded details for revision #101'})});
  await current.waitFor({timeout:2500});
  assert.equal(await current.evaluate(d=>d.open),false);
  const summary=current.locator('summary');await summary.focus();await page.keyboard.press('Enter');
  assert.equal(await current.evaluate(d=>d.open),true);
  assert.match(await current.innerText(),/Ceremony end: 2031-02-03 15:00 Asia\/Kolkata/);
  assert.match(await current.innerText(),/Photographers: Current fictional photographer/);
  assert.match(await current.innerText(),/Deposit reference \(external only\): External REF current/);
  assert.match(await current.innerText(),/Agreed terms: Revised terms/);
  assert.equal(await historyPanel.locator('summary').count(),100);
  const empty=historyPanel.locator('details').filter({has:page.locator('summary',{hasText:/^Recorded details for revision #2$/})});
  await empty.locator('summary').click();assert.match(await empty.innerText(),/Photographers: None recorded/);
  assert.doesNotMatch(await empty.innerText(),/Deposit reference|Agreed terms/);
  await historyPanel.getByRole('button',{name:'Earlier changes'}).click();
  const old=historyPanel.locator('details').filter({has:page.locator('summary',{hasText:/^Recorded details for revision #1$/})});
  await old.waitFor();await old.locator('summary').focus();await page.keyboard.press('Space');
  assert.equal(await old.evaluate(d=>d.open),true);
  assert.match(await old.innerText(),/Ceremony end: 2031-02-03 13:00 Asia\/Kolkata/);
  assert.match(await old.innerText(),/Photographers: Former fictional photographer <one>/);
  assert.match(await old.innerText(),/Deposit reference \(external only\): External REF <old>/);
  assert.match(await old.innerText(),/Agreed terms: Original terms <recorded>/);
  assert.equal(await old.locator('one,old,recorded').count(),0);
  assert.equal(await historyPanel.locator('summary').count(),101);
  assert.ok(requests.includes('/api/studios/studio/bookings/recorded-booking?before=2'));
  for(const width of [320,360,390,768,1440]){
   await page.setViewportSize({width,height:844});
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'no horizontal page overflow at '+width);
  }
  await old.locator('summary').focus();await page.keyboard.press('Enter');
  assert.equal(await old.evaluate(d=>d.open),false);
  assert.deepEqual(unexpected,[]);assert.deepEqual(errors,[]);
  assert.equal(history[0].revision,101);assert.equal(history.at(-1).revision,1);
 }finally{await browser?.close();}
});
