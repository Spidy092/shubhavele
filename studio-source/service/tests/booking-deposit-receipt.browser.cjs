// Disposable native Workerd/D1. Synthetic verified actors, no external access.
const assert=require('node:assert/strict'),fs=require('node:fs/promises'),path=require('node:path');
const {test}=require('node:test'),{Miniflare,convertV4MiniflareOptions}=require('miniflare'),{chromium}=require('playwright');
const svc=path.resolve(__dirname,'..'),actor='fixture-owner';
test('Studio office: external deposit reference, exact lost acknowledgement and confirmed write despite refresh failure', {timeout:90000}, async()=>{
 let worker,browser;
 try{
  const bundle=await require('esbuild').build({stdin:{contents:"import {createPhotoStudioWorker} from './worker.mjs';import {directoryPilot} from './directory-pilot.mjs';import {costingPilot} from './costing-pilot.mjs';export default createPhotoStudioWorker({directoryPilot,costingPilot});",resolveDir:svc},bundle:true,platform:'browser',format:'esm',write:false});
  const name='office-booking-receipt-fixture';
  worker=new Miniflare(convertV4MiniflareOptions({host:'127.0.0.1',workers:[{name,compatibilityDate:'2026-12-01',modules:true,script:bundle.outputFiles[0].text,d1Databases:['DB'],r2Buckets:['PROOFS'],bindings:{STUDIO_REQUESTS:'enabled',STUDIO_DIRECTORY:'enabled',STUDIO_COSTING:'enabled',STUDIO_BOOKINGS:'enabled',STUDIO_OPERATIONS:'enabled',AUTH_ORIGIN:'https://identity.fixture.invalid'},outboundService:'offline',serviceBindings:{IDENTITY(req){const sub=req.headers.get('cookie')?.split('=')[1];return Response.json(sub?{user:{id:sub,emailVerified:true},session:{userId:sub,expiresAt:new Date(Date.now()+3600000).toISOString()}}:null)}}},{name:'offline',compatibilityDate:'2026-12-01',modules:true,script:'export default {fetch(){return new Response("offline",{status:503})}}'}]}));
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
  let nextFault='', pendingReadFault='', mutations=0;
  const posted=[];
  await ctx.route(/\/api\/studios\/primary\/bookings(?:\/[^?]+)?(?:\?.*)?$/,async route=>{
   const request=route.request(),url=new URL(request.url());
   if(request.method()==='POST'){
    const fault=nextFault;nextFault='';mutations++;
    const body=request.postDataJSON();posted.push(body);
    const response=await route.fetch(fault==='different-reference'?{postData:JSON.stringify({...body,depositReference:'Fixture different reference'})}:{});
    if(!response.ok()){await route.fulfill({response});return;}
    if(fault==='lost-ack-calendar-503'){pendingReadFault='calendar-503';await route.abort('failed');return;}
    if(fault==='lost-ack'||fault==='different-reference'){await route.abort('failed');return;}
    if(fault==='calendar-503'||fault==='history-503')pendingReadFault=fault;
    await route.fulfill({response});return;
   }
   const calendar=url.pathname.endsWith('/bookings');
   if((calendar&&pendingReadFault==='calendar-503')||(!calendar&&pendingReadFault==='history-503')){
    pendingReadFault='';await route.fulfill({status:503,contentType:'application/json',body:JSON.stringify({error:'Fixture refresh unavailable'})});return;
   }
   await route.continue();
  });
  await p.goto(origin+'/desk/operations/');const el=s=>p.locator(s),click=name=>p.getByRole('button',{name,exact:true}).click();
  const settled=()=>p.waitForFunction(()=>!document.getElementById('refresh').disabled);
  await el('#choose').waitFor();await settled();assert.equal(await el('#choose').inputValue(),'');await el('#choose').selectOption('primary');await settled();
  assert.equal(await el('#client').inputValue(),'');assert.equal(await el('#project').inputValue(),'');assert.equal(await p.getByRole('button',{name:'Invite to project'}).isEnabled(),false);
  await el('#client').selectOption('second');assert.equal(await el('#project').inputValue(),'');await el('#project').selectOption('p2');
  const editor=()=>el('#editor'), field=name=>el('#editor [name="'+name+'"]');
  const notice=message=>p.getByText(message,{exact:true}).waitFor();
  const currentRows=async()=>{const result=await db.prepare("SELECT booking_id,revision,state,project_id,reason,details FROM photo_booking_history WHERE studio_id='primary' ORDER BY booking_id,revision").all();return result.results.map(row=>({...row,details:JSON.parse(row.details)}));};
  const openFebruary=async()=>{
   await click('Refresh access');await settled();
   await el('#month').fill('2031-02');await settled();
  };
  const newCeremony=async(label,ref,state='enquiry')=>{
   await click('New ceremony');
   assert.equal(await field('projectId').inputValue(),'p2');
   assert.equal(await field('depositReference').count(),1,'ordinary booking editor must expose the existing external reference field');
   for(const [key,value] of [['ceremony',label],['timeZone','Asia/Kolkata'],['starts','2031-02-01T12:00'],['ends','2031-02-01T13:00'],['terms','Fixture agreed terms'],['depositReference',ref]])await field(key).fill(value);
   await field('state').selectOption(state);
  };
  const openBooking=label=>p.getByRole('button',{name:new RegExp('^'+label+' · Second fixture project · ')}).click();

  await newCeremony('Venue event','Fixture deposit receipt A');
  assert.equal(await field('depositReference').getAttribute('aria-describedby'),'deposit-reference-hint');
  assert.match(await el('#deposit-reference-hint').innerText(),/No payment is collected or refunded/);
  nextFault='lost-ack';
  await click('Save ceremony');
  await notice('Ceremony saved. Confirmed from history after connection loss.');
  assert.equal(await field('depositReference').inputValue(),'Fixture deposit receipt A');
  let rows=await currentRows();
  assert.equal(rows.length,1);assert.equal(rows[0].details.depositReference,'Fixture deposit receipt A');
  assert.equal(mutations,1);

  for(const width of [320,360,390,768,1440]){
   await p.setViewportSize({width,height:844});
   assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  }
  await p.setViewportSize({width:390,height:844});
  await field('depositReference').fill('Fixture deposit receipt B');
  nextFault='calendar-503';
  await click('Save ceremony');
  await notice('Ceremony saved. Calendar or history could not be refreshed. Refresh access before another change.');
  assert.equal(await editor().locator('form').count(),0);
  rows=await currentRows();
  assert.equal(rows.length,2);assert.equal(rows[1].revision,2);
  assert.equal(rows[0].booking_id,rows[1].booking_id);
  assert.equal(rows[1].details.depositReference,'Fixture deposit receipt B');
  assert.equal(mutations,2);

  await openFebruary();await openBooking('Venue event');await settled();
  assert.equal(await field('depositReference').inputValue(),'Fixture deposit receipt B');
  await field('reason').fill('Fixture cancellation reason');
  nextFault='history-503';p.once('dialog',dialog=>dialog.accept());
  await click('Cancel booking');
  await notice('Booking cancelled. Calendar or history could not be refreshed. Refresh access before another change.');
  assert.equal(await editor().locator('form').count(),0);
  rows=await currentRows();
  assert.equal(rows.length,3);assert.equal(rows[2].state,'cancelled');
  assert.equal(rows[2].reason,'Fixture cancellation reason');
  assert.equal(rows[2].details.depositReference,'Fixture deposit receipt B');
  assert.equal(rows[2].details.terms,'Fixture agreed terms');
  assert.equal(mutations,3);

  await openFebruary();await openBooking('Venue event');await settled();
  // The terminal record has one direct summary; each saved history revision separately retains its recorded details.
  const currentSummary=editor().locator(':scope > p');
  assert.equal(await currentSummary.filter({hasText:/^Deposit reference \(external only\): Fixture deposit receipt B$/}).count(),1);
  assert.equal(await currentSummary.filter({hasText:/^Agreed terms: Fixture agreed terms$/}).count(),1);
  const historyDetails=editor().locator('.office-history details');
  assert.equal(await historyDetails.count(),3);
  for(const [revision,reference] of [[1,'A'],[2,'B'],[3,'B']]){
   const recorded=historyDetails.filter({has:p.getByText('Recorded details for revision #'+revision,{exact:true})});
   assert.equal(await recorded.count(),1);
   assert.equal(await recorded.getByText('Deposit reference (external only): Fixture deposit receipt '+reference,{exact:true}).count(),1);
   assert.equal(await recorded.getByText('Agreed terms: Fixture agreed terms',{exact:true}).count(),1);
  }
  assert.equal(await editor().locator('form').count(),0);

  await newCeremony('Delivery event','Fixture delivery deposit','confirmed');
  await click('Save ceremony');await notice('Ceremony saved.');
  p.once('dialog',dialog=>dialog.accept());nextFault='lost-ack-calendar-503';
  await click('Mark delivered');
  await notice('Delivery recorded. Calendar or history could not be refreshed. Refresh access before another change.');
  assert.equal(await editor().locator('form').count(),0);
  rows=await currentRows();
  assert.equal(rows.length,5);
  assert.equal(rows.find(row=>row.state==='delivered').details.depositReference,'Fixture delivery deposit');
  assert.equal(mutations,5);

  await openFebruary();
  await newCeremony('Mismatched event','Fixture intended reference');
  nextFault='different-reference';
  await click('Save ceremony');
  await notice('The booking could not be confirmed. Open its history before retrying.');
  rows=await currentRows();
  assert.equal(rows.length,6);
  assert.equal(rows.find(row=>row.details.ceremony==='Mismatched event').details.depositReference,'Fixture different reference');
  assert.equal(await field('depositReference').inputValue(),'Fixture intended reference');
  assert.equal(mutations,6);
  assert.equal(posted.at(-1).depositReference,'Fixture intended reference');
  assert.deepEqual(errors,[]);
 }finally{await browser?.close();await worker?.dispose();}
});
