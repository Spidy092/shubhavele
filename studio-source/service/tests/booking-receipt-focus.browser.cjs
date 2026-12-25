// Disposable native Workerd/D1. Synthetic verified actors, no external access.
const assert=require('node:assert/strict'),fs=require('node:fs/promises'),path=require('node:path');
const {test}=require('node:test'),{Miniflare,convertV4MiniflareOptions}=require('miniflare'),{chromium}=require('playwright');
const svc=path.resolve(__dirname,'..'),actor='fixture-owner';
test('Studio office: keyboard focus after confirmed booking receipts', {timeout:90000}, async()=>{
 let worker,browser;
 try{
  const names=['directory-entry.mjs','worker.mjs','directory-pilot.mjs','costing-pilot.mjs','commercial-review.mjs','review.mjs','images.mjs','recipient.mjs','desk.mjs','owner-activation.mjs'];
  const modules=await Promise.all(names.map(async p=>({type:'ESModule',path:p,contents:p==='directory-entry.mjs'?"import {createPhotoStudioWorker} from './worker.mjs';import {directoryPilot} from './directory-pilot.mjs';import {costingPilot} from './costing-pilot.mjs';export default createPhotoStudioWorker({directoryPilot,costingPilot});":await fs.readFile(path.join(svc,p),'utf8')})));
  const name='office-booking-focus-fixture';
  worker=new Miniflare(convertV4MiniflareOptions({host:'127.0.0.1',workers:[{name,compatibilityDate:'2026-12-01',modules,d1Databases:['DB'],r2Buckets:['PROOFS'],bindings:{STUDIO_REQUESTS:'enabled',STUDIO_DIRECTORY:'enabled',STUDIO_COSTING:'enabled',STUDIO_BOOKINGS:'enabled',STUDIO_OPERATIONS:'enabled',AUTH_ORIGIN:'https://identity.fixture.invalid'},outboundService:'offline',serviceBindings:{IDENTITY(req){const sub=req.headers.get('cookie')?.split('=')[1];return Response.json(sub?{user:{id:sub,emailVerified:true},session:{userId:sub,expiresAt:new Date(Date.now()+3600000).toISOString()}}:null)}}},{name:'offline',compatibilityDate:'2026-12-01',modules:true,script:'export default {fetch(){return new Response("offline",{status:503})}}'}]}));
  const db=await worker.getD1Database('DB',name);
  for(const file of ['0001_photo_studio.sql','0002_private_review.sql','0003_owner_activation.sql','../proposed/0004_studio_requests.sql','../proposed/0005_booking_history.sql','../proposed/0006_studio_operations.sql','../proposed/0010_directory.sql']){
   const sql=await fs.readFile(path.join(svc,'migrations',file),'utf8');await db.batch(sql.replace(/^\s*--.*$/gm,'').split(/;[ \t]*(?:\r?\n|$)/).map(s=>s.trim()).filter(Boolean).map(s=>db.prepare(s)));
  }
  const insert=(sql,...params)=>db.prepare(sql).bind(...params).run(),stamp='2026-12-24T00:00:00Z';
  for(const [studio,label] of [['primary','Primary fixture workspace'],['secondary','Secondary fixture workspace']]){
   await insert('INSERT INTO photo_verified_purchases VALUES(?,?,1)','purchase-'+studio,actor); // synthetic approved purchase fixture only
   await insert('INSERT INTO photo_studios VALUES(?,?,?,?,?,?)',studio,label,'purchase-'+studio,actor,'fixture-team',stamp);
   await insert("UPDATE photo_owner_activations SET generation=1,issued_by=?,issued_at=unixepoch()-2,expires_at=unixepoch()-2+86400 WHERE studio_id=?",'fixture-team',studio);
   await insert('UPDATE photo_owner_activations SET used_at=unixepoch()-1 WHERE studio_id=?',studio); // normal migration trigger grants synthetic membership
  }
  for(const [id,studio,label] of [['first','primary','First fictional family'],['second','primary','Second fictional family'],['other','secondary','Other fictional family']])await insert('INSERT INTO photo_clients VALUES(?,?,?,?)',id,studio,label,stamp);
  for(const [id,studio,client,label] of [['p1','primary','first','First fixture project'],['p2','primary','second','Second fixture project'],['p3','primary','second','Withdrawn fixture project'],['p4','secondary','other','Other fixture project']])await insert('INSERT INTO photo_projects VALUES(?,?,?,?,?)',id,studio,client,label,stamp);
  const origin=(await worker.ready).origin;
  browser=await chromium.launch({executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE||undefined,args:['--no-sandbox','--disable-dev-shm-usage','--renderer-process-limit=2']});
  const ctx=await browser.newContext({viewport:{width:390,height:844},timezoneId:'UTC'});await ctx.addCookies([{name:'synthetic',value:actor,url:origin}]);
  await ctx.route('**/brand/brand-symbol.webp',route=>route.fulfill({status:200,contentType:'image/webp',path:path.resolve(svc,'../../public/brand/brand-symbol.webp')}));
  const p=await ctx.newPage(),errors=[];p.on('pageerror',e=>errors.push(e.message));
  let fault='', pendingRead='', writes=0, held, resume;
  await ctx.route(/\/api\/studios\/primary\/bookings(?:\/[^?]+)?(?:\?.*)?$/,async route=>{
   const req=route.request(),url=new URL(req.url()),calendar=url.pathname.endsWith('/bookings');
   if(req.method()==='POST'){
    writes++;const action=fault;fault='';
    const response=await route.fetch();
    if(!response.ok()){await route.fulfill({response});return;}
    if(action==='lost-ack'){await route.abort('failed');return;}
    if(action)pendingRead=action;
    await route.fulfill({response});return;
   }
   if(calendar&&pendingRead==='calendar-503'){
    pendingRead='';await route.fulfill({status:503,contentType:'application/json',body:JSON.stringify({error:'Fixture calendar unavailable'})});return;
   }
   if(!calendar&&pendingRead==='history-403'){
    pendingRead='';await route.fulfill({status:403,contentType:'application/json',body:JSON.stringify({error:'Fixture authorization lost'})});return;
   }
   if(calendar&&pendingRead==='hold-calendar'){
    pendingRead='';held();await new Promise(resolve=>resume=resolve);
   }
   await route.continue();
  });
  await p.goto(origin+'/desk/operations/');
  const el=s=>p.locator(s),click=name=>p.getByRole('button',{name,exact:true}).click(),field=n=>el('#editor [name="'+n+'"]');
  const settled=()=>p.waitForFunction(()=>!document.getElementById('refresh').disabled);
  const frames=()=>p.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
  await el('#choose').waitFor();await settled();await el('#choose').selectOption('primary');await settled();
  await el('#client').selectOption('second');await el('#project').selectOption('p2');
  const notice=async text=>{await p.getByText(text,{exact:true}).waitFor();await settled();await frames();};
  const keyboardAction=async name=>{const b=p.getByRole('button',{name,exact:true});await b.focus();await p.keyboard.press('Enter');};
  async function newCeremony(label,ref){
   await click('New ceremony');
   assert.equal(await field('projectId').inputValue(),'p2');
   for(const [key,value] of [['ceremony',label],['timeZone','Asia/Kolkata'],['starts','2031-02-01T12:00'],['ends','2031-02-01T13:00'],['terms','Fixture terms'],['depositReference',ref]])await field(key).fill(value);
  }
  async function checkFocus(label){
   const found=await p.evaluate(()=>{
    const h=document.querySelector('#editor h2'),active=document.activeElement;
    const r=h?.getBoundingClientRect(),style=h?getComputedStyle(h):null;
    return {focusVisible:!!h?.matches(':focus-visible'),outlineStyle:style?.outlineStyle,outlineWidth:parseFloat(style?.outlineWidth||'0'),active:active?.tagName,activeText:active?.textContent?.trim().slice(0,90),heading:h?.textContent,focused:active===h,inView:!!r&&r.top>=0&&r.bottom<=innerHeight&&r.left>=0&&r.right<=innerWidth,temporaryTab:h?.getAttribute('tabindex')};
   });
   assert.equal(found.heading,label);
   assert.ok(found.focused,'confirmed booking receipt must take keyboard focus: '+JSON.stringify(found));
   assert.equal(found.temporaryTab,'-1');
   assert.ok(found.inView,'focused receipt heading must be in the viewport: '+JSON.stringify(found));
   assert.ok(found.focusVisible&&found.outlineStyle!=='none'&&found.outlineWidth>=2,'keyboard receipt focus must have a visible outline: '+JSON.stringify(found));
   assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'receipt must not overflow the viewport');
   const cap=process.env.STUDIO_BOOKING_FOCUS_CAPTURE_DIR;
   if(cap){await fs.mkdir(cap,{recursive:true});await p.screenshot({path:path.join(cap,'receipt-'+await p.evaluate(()=>innerWidth)+'-'+label.replace(/[^a-z]/gi,'_')+'.png')});}
  }
  async function openFebruary(){
   await click('Refresh access');await settled();await el('#month').fill('2031-02');await settled();
  }
  const openBooking=label=>p.getByRole('button',{name:new RegExp('^'+label+' · Second fixture project · ')}).click();

  const expected=[];
  function recorded(ref){expected.push(ref);assert.equal(writes,expected.length);}

  // Stable receipt with recovered response: a keyboard submit loses its original form.
  await newCeremony('Focus event','Fixture receipt A');
  fault='lost-ack';await keyboardAction('Save ceremony');
  await notice('Ceremony saved. Confirmed from history after connection loss.');
  await checkFocus('Focus event');
  recorded('Fixture receipt A');
  await p.keyboard.press('Tab');
  assert.equal(await p.evaluate(()=>document.activeElement?.getAttribute('name')),'ceremony');
  // Successful keyboard receipts at all five required widths; actual persistence is checked below.
  for(const width of [320,360,768,1440]){
   await p.setViewportSize({width,height:844});
   const ref='Fixture receipt width '+width;await field('depositReference').fill(ref);
   await keyboardAction('Save ceremony');await notice('Ceremony saved.');await checkFocus('Focus event');recorded(ref);
  }
  await p.setViewportSize({width:390,height:844});

  // On post-commit refresh failure the stale form is gone and its replacement is focusable.
  await field('depositReference').fill('Fixture receipt B');fault='calendar-503';await keyboardAction('Save ceremony');
  await notice('Ceremony saved. Calendar or history could not be refreshed. Refresh access before another change.');
  await checkFocus('Booking update confirmed');assert.equal(await el('#editor form').count(),0);
  recorded('Fixture receipt B');

  // User has moved to an available outer navigation link while the calendar read is held.
  await openFebruary();await openBooking('Focus event');await settled();
  await field('depositReference').fill('Fixture receipt C');
  fault='hold-calendar';const calendarStarted=new Promise(resolve=>held=resolve);
  await keyboardAction('Save ceremony');await calendarStarted;
  const account=el('a.studio-rail-account');await account.focus();
  assert.equal(await account.evaluate(e=>document.activeElement===e),true);
  resume();await notice('Ceremony saved.');
  assert.equal(await account.evaluate(e=>document.activeElement===e),true,'receipt focus must not steal an intentional outside focus');
  recorded('Fixture receipt C');

  // A later history authorization failure clears the original private root, not a stale heading.
  await openFebruary();await openBooking('Focus event');await settled();
  await field('depositReference').fill('Fixture receipt D');
  fault='history-403';await keyboardAction('Save ceremony');
  await notice('Ceremony saved. Calendar or history could not be refreshed. Refresh access before another change.');
  assert.equal(await el('#editor').count(),0);recorded('Fixture receipt D');
  assert.equal(await p.evaluate(()=>!!document.activeElement?.closest('#editor')),false);

  const rows=(await db.prepare("SELECT revision,details FROM photo_booking_history WHERE studio_id='primary' ORDER BY revision").all()).results;
  assert.deepEqual(rows.map(row=>[row.revision,JSON.parse(row.details).depositReference]),expected.map((ref,index)=>[index+1,ref]));
  assert.deepEqual(errors,[]);
 }finally{await browser?.close();await worker?.dispose();}
});
