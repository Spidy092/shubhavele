// Disposable native Workerd/D1. Synthetic verified actors, no external access.
const assert=require('node:assert/strict'),fs=require('node:fs/promises'),path=require('node:path');
const {test}=require('node:test'),{Miniflare,convertV4MiniflareOptions}=require('miniflare'),{chromium}=require('playwright');
const svc=path.resolve(__dirname,'..'),actor='fixture-owner';
test('Studio office: recorded crew confirmation after roster membership changes', {timeout:90000}, async()=>{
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
  await insert('INSERT INTO photo_studio_memberships VALUES(?,?,?,?,?)','primary','fictional-crew-2',1,'fixture-team',stamp);
  const origin=(await worker.ready).origin;
  browser=await chromium.launch({executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE||undefined,args:['--no-sandbox','--disable-dev-shm-usage','--renderer-process-limit=2']});
  const ctx=await browser.newContext({viewport:{width:390,height:844},timezoneId:'UTC'});await ctx.addCookies([{name:'synthetic',value:actor,url:origin}]);
  await ctx.route('**/brand/brand-symbol.webp',route=>route.fulfill({status:200,contentType:'image/webp',path:path.resolve(svc,'../../public/brand/brand-symbol.webp')}));
  const p=await ctx.newPage(),errors=[];p.on('pageerror',e=>errors.push(e.message));

  await p.goto(origin+'/desk/operations/');
  const el=s=>p.locator(s),click=name=>p.getByRole('button',{name,exact:true}).click(),field=n=>el('#editor [name="'+n+'"]');
  const settled=()=>p.waitForFunction(()=>!document.getElementById('refresh').disabled);
  const notice=async text=>{await p.getByText(text,{exact:true}).waitFor();await settled();};
  await el('#choose').waitFor();await settled();await el('#choose').selectOption('primary');await settled();
  await el('#client').selectOption('second');await el('#project').selectOption('p2');await click('New ceremony');
  for(const [key,value] of [['ceremony','Crew change fixture'],['timeZone','Asia/Kolkata'],['starts','2031-02-01T12:00'],['ends','2031-02-01T13:00'],['terms','Original fictional terms']])await field(key).fill(value);
  await field('state').selectOption('confirmed');await el('#editor input[name=crew][value="fictional-crew-2"]').check();
  await click('Save ceremony');await notice('Ceremony saved.');
  const versions=async()=>(await db.prepare("SELECT revision,crew,details FROM photo_booking_history WHERE studio_id='primary' ORDER BY revision").all()).results;
  let rows=await versions();assert.deepEqual(JSON.parse(rows[0].crew).sort(),[actor,'fictional-crew-2'].sort());
  // Ordinary active staff remains a distinct view-only role; owner booking history is not exposed.
  const staffCtx=await browser.newContext({viewport:{width:390,height:844},timezoneId:'UTC'});
  await staffCtx.addCookies([{name:'synthetic',value:'fictional-crew-2',url:origin}]);
  const staffPage=await staffCtx.newPage();await staffPage.goto(origin+'/desk/operations/');
  await staffPage.getByText('Open Gallery delivery for your Studio work.',{exact:true}).waitFor();
  assert.equal(await staffPage.locator('#editor').count(),0);
  const bookingId=(await db.prepare("SELECT booking_id FROM photo_booking_history WHERE studio_id='primary'").first()).booking_id;
  const denied=await staffCtx.request.get(origin+'/api/studios/primary/bookings/'+bookingId);
  assert.equal(denied.status(),404);await staffCtx.close();
  // Synthetic existing operator-managed membership change; no real account or permission change.
  await db.prepare("UPDATE photo_studio_memberships SET active=0 WHERE studio_id='primary' AND subject='fictional-crew-2'").run();
  await click('Refresh access');await settled();await el('#month').fill('2031-02');await settled();
  await p.getByRole('button',{name:/^Crew change fixture ·/}).click();await settled();
  const warning=el('#booking-unavailable-crew');
  assert.match(await warning.innerText(),/fictional-crew-2/);
  assert.match(await warning.innerText(),/Saving the selected crew removes these assignments/);
  assert.equal(await el('#editor fieldset').getAttribute('aria-describedby'),'booking-unavailable-crew');
  assert.equal(await el('#editor input[name=crew][value="fictional-crew-2"]').count(),0);
  await field('terms').fill('Only the fictional terms changed');
  const declined=p.waitForEvent('dialog').then(async d=>{assert.match(d.message(),/fictional-crew-2/);await d.dismiss();});
  await click('Save ceremony');await declined;
  await notice('Unsaved booking kept. Photographer assignments were not changed.');
  rows=await versions();assert.equal(rows.length,1);
  assert.equal(await field('terms').inputValue(),'Only the fictional terms changed');
  assert.deepEqual(JSON.parse(rows[0].crew).sort(),[actor,'fictional-crew-2'].sort());
  const accepted=p.waitForEvent('dialog').then(async d=>{assert.match(d.message(),/fictional-crew-2/);await d.accept();});
  await click('Save ceremony');await accepted;await notice('Ceremony saved.');
  rows=await versions();assert.equal(rows.length,2);
  assert.deepEqual(JSON.parse(rows[0].crew).sort(),[actor,'fictional-crew-2'].sort());
  assert.deepEqual(JSON.parse(rows[1].crew),[actor]);
  assert.equal(JSON.parse(rows[1].details).terms,'Only the fictional terms changed');
  assert.equal(await warning.count(),0);
  assert.deepEqual(errors,[]);
 }finally{await browser?.close();await worker?.dispose();}
});
