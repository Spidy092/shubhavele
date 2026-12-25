// Actual ordinary Studio office route, native disposable D1 and synthetic verified identities.
// Explicit local booking-manager gate only. No live accounts, grants, data or provider traffic.
const assert=require('node:assert/strict'),fs=require('node:fs/promises'),path=require('node:path');
const {test}=require('node:test'),{Miniflare,convertV4MiniflareOptions}=require('miniflare'),{chromium}=require('playwright');
const svc=path.resolve(__dirname,'..'),owner='fixture-owner',manager='fixture-manager',staff='fixture-staff';

test('ordinary booking manager office: explicit owner designation, restricted booking journey and revocation', {timeout:120000}, async()=>{
 let worker,browser;
 try{
  const names=['fixture.mjs','worker.mjs','review.mjs','images.mjs','recipient.mjs','desk.mjs','owner-activation.mjs','booking-manager-contract.mjs','booking-manager-api.mjs'];
  const entry=`import {createPhotoStudioWorker} from './worker.mjs';const worker=createPhotoStudioWorker();
  export default {fetch(request,env){const mode=request.headers.get('x-fixture-mode');return worker.fetch(request,mode==='off'?{...env,STUDIO_BOOKING_MANAGERS:undefined}:mode==='evaluation'?{...env,STUDIO_EVALUATION_BOOKINGS_SCOPE:'enabled'}:env);}};`;
  const modules=await Promise.all(names.map(async p=>({type:'ESModule',path:p,contents:p==='fixture.mjs'?entry:await fs.readFile(path.join(svc,p),'utf8')})));
  const name='manager-office-fixture',outbound=[];
  worker=new Miniflare(convertV4MiniflareOptions({host:'127.0.0.1',workers:[{name,compatibilityDate:'2026-12-01',modules,d1Databases:['DB'],bindings:{
   STUDIO_REQUESTS:'enabled',STUDIO_OPERATIONS:'enabled',STUDIO_BOOKINGS:'enabled',STUDIO_BOOKING_MANAGERS:'enabled',AUTH_ORIGIN:'https://identity.fixture.invalid'},outboundService:'offline',
   serviceBindings:{IDENTITY(req){const sub=req.headers.get('cookie')?.split('=')[1];return Response.json([owner,manager,staff].includes(sub)?{user:{id:sub,emailVerified:true},session:{userId:sub,expiresAt:new Date(Date.now()+3600000).toISOString()}}:null)}}},
   {name:'offline',compatibilityDate:'2026-12-01',modules:true,script:'export default {fetch(request,env){return env.CAPTURE.fetch(request)}}',
   serviceBindings:{CAPTURE(request){outbound.push(new URL(request.url).host);return new Response('offline',{status:503});}}}]}));
  const db=await worker.getD1Database('DB',name);
  for(const file of ['0001_photo_studio.sql','0002_private_review.sql','0003_owner_activation.sql','../proposed/0004_studio_requests.sql','../proposed/0005_booking_history.sql','../proposed/0006_studio_operations.sql','../proposed/0012_booking_manager_events.sql']){
   const sql=await fs.readFile(path.join(svc,'migrations',file),'utf8');await db.batch(sql.replace(/^\s*--.*$/gm,'').split(/;[ \t]*(?:\r?\n|$)/).map(s=>s.trim()).filter(Boolean).map(s=>db.prepare(s)));
  }
  const run=(sql,...params)=>db.prepare(sql).bind(...params).run(),stamp='2026-12-24T00:00:00Z';
  await run('INSERT INTO photo_verified_purchases VALUES(?,?,1)','purchase-fixture',owner);
  await run('INSERT INTO photo_studios VALUES(?,?,?,?,?,?)','primary','Primary fictional workspace','purchase-fixture',owner,'fixture-team',stamp);
  await run("UPDATE photo_owner_activations SET generation=1,issued_by=?,issued_at=unixepoch()-2,expires_at=unixepoch()-2+86400 WHERE studio_id=?",'fixture-team','primary');
  await run('UPDATE photo_owner_activations SET used_at=unixepoch()-1 WHERE studio_id=?','primary');
  for(const id of [manager,staff])await run('INSERT INTO photo_studio_memberships VALUES(?,?,?,?,?)','primary',id,1,'fixture-team',stamp);
  await run('INSERT INTO photo_clients VALUES(?,?,?,?)','client','primary','Private fictional client name',stamp);
  await run('INSERT INTO photo_projects VALUES(?,?,?,?,?)','project','primary','client','Fictional booking project',stamp);
  const origin=(await worker.ready).origin;
  browser=await chromium.launch({executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE||undefined,args:['--no-sandbox','--disable-dev-shm-usage','--renderer-process-limit=2']});
  const make=async(actor,mode)=>{
   const ctx=await browser.newContext({viewport:{width:390,height:844},timezoneId:'UTC',...(mode?{extraHTTPHeaders:{'x-fixture-mode':mode}}:{})});
   await ctx.addCookies([{name:'synthetic',value:actor,url:origin}]);
   await ctx.route('**/brand/brand-symbol.webp',route=>route.fulfill({status:200,contentType:'image/webp',path:path.resolve(svc,'../../public/brand/brand-symbol.webp')}));
   const page=await ctx.newPage();return {ctx,page};
  };
  const errors=[];
  const {page:o,ctx:oc}=await make(owner),{page:m,ctx:mc}=await make(manager),{page:t,ctx:tc}=await make(staff);
  for(const page of [o,m,t])page.on('pageerror',e=>errors.push(e.message));
  const go=page=>page.goto(origin+'/desk/operations/');
  const settled=page=>page.waitForFunction(()=>!document.getElementById('refresh').disabled);
  const click=(page,name)=>page.getByRole('button',{name,exact:true}).click();
  const notice=async(page,text)=>{await page.getByText(text,{exact:true}).waitFor();await settled(page);};
  const refresh=async page=>{await click(page,'Refresh access');await settled(page);};
  const answer=async(page,name,accept=true)=>{const dialog=page.waitForEvent('dialog').then(d=>accept?d.accept():d.dismiss());await click(page,name);await dialog;await settled(page);};
  const field=n=>m.locator('#editor [name="'+n+'"]');
  const listDesignations=async()=>(await db.prepare('SELECT revision,state,subject FROM photo_booking_manager_events ORDER BY revision').all()).results;
  const history=async()=>(await db.prepare('SELECT booking_id,revision,state,crew,details,reason,actor FROM photo_booking_history ORDER BY booking_id,revision').all()).results;
  const staffOnly=async page=>{await page.getByText('Open Gallery delivery for your Studio work.',{exact:true}).waitFor();assert.equal(await page.locator('#editor,#booking-manager-designations').count(),0);};

  await go(o);await settled(o);await o.locator('#booking-manager-designations').waitFor();
  assert.equal(await o.locator('#client,#newclient,#newproject,#invite').count(),4);
  await go(m);await staffOnly(m);
  await go(t);await staffOnly(t);
  // Owner explicit designation only, cancelled prompt emits no row.
  await answer(o,'Approve booking manager · '+manager,false);await notice(o,'Booking manager designation unchanged.');
  assert.deepEqual(await listDesignations(),[]);
  await answer(o,'Approve booking manager · '+manager);await notice(o,'Booking manager access approved.');
  assert.deepEqual(await listDesignations(),[{revision:1,state:'approved',subject:manager}]);

  const managerReads=[];
  m.on('request',req=>{const url=new URL(req.url());if(url.pathname.startsWith('/api/'))managerReads.push(url.pathname)});
  await refresh(m);await m.getByRole('heading',{name:'Booking workspace'}).waitFor();
  assert.equal(await m.locator('#client,#newclient,#newproject,#rename,#invite,#crew,#booking-manager-designations,#office-open-gallery').count(),0);
  assert.equal(await m.locator('.studio-top h1').innerText(),'Bookings & calendar');
  assert.equal(await m.locator('.studio-top p').innerText(),'Schedule ceremonies, assign photographers and manage bookings.');
  assert.equal(await m.locator('#calendar-search label').first().innerText(),'Search ceremonies or projects');
  assert.ok(!managerReads.some(p=>['/api/studios/primary/clients','/api/studios/primary/projects','/api/assignments/primary'].includes(p)));
  // Role refresh deliberately preserves the existing explicit project choice requirement.
  assert.equal(await m.locator('#project').inputValue(),'');
  await m.locator('#project').selectOption('project');
  assert.equal(await m.locator('#project option:checked').innerText(),'Fictional booking project');
  await click(m,'New ceremony');
  assert.match(await field('projectId').locator('option:checked').innerText(),/^Fictional booking project$/);
  assert.doesNotMatch(await m.locator('#office').innerText(),/Private fictional client name/);
  await refresh(t);await staffOnly(t);

  let fault='',writes=[];
  await mc.route(/\/api\/studios\/primary\/bookings\/[^?]+(?:\?.*)?$/,async route=>{
   const req=route.request();if(req.method()!=='POST')return route.continue();
   writes.push({url:new URL(req.url()).pathname,body:req.postDataJSON()});
   const action=fault;fault='';
   if(action==='before')return route.abort('failed');
   if(action==='lost'){const res=await route.fetch();assert.equal(res.status(),201);return route.abort('failed');}
   return route.continue();
  });
  const fill=async(label,ref,starts='2031-02-01T12:00',ends='2031-02-01T13:00')=>{
   await click(m,'New ceremony');
   for(const [key,value] of [['ceremony',label],['timeZone','Asia/Kolkata'],['starts',starts],['ends',ends],['terms','Fictional terms'],['depositReference',ref]])await field(key).fill(value);
   await field('state').selectOption('confirmed');await m.locator('#editor input[name=crew][value="'+staff+'"]').check();
  };
  await fill('Manager ceremony','External manager fixture');
  fault='lost';await click(m,'Save ceremony');await notice(m,'Ceremony saved. Confirmed from history after connection loss.');
  assert.equal(writes.length,1);assert.equal((await history()).length,1);
  assert.equal(await m.getByRole('button',{name:'Mark delivered',exact:true}).count(),0);
  await field('starts').fill('2031-02-01T14:00');await field('ends').fill('2031-02-01T15:00');
  await click(m,'Save ceremony');await notice(m,'Ceremony saved.');
  await field('reason').fill('Fictional cancellation reason');
  await answer(m,'Cancel booking');await notice(m,'Booking cancelled.');
  const firstRows=await history();assert.deepEqual(firstRows.map(x=>x.state),['confirmed','confirmed','cancelled']);
  assert.equal(firstRows[2].reason,'Fictional cancellation reason');
  assert.equal(JSON.parse(firstRows[2].details).depositReference,'External manager fixture');
  assert.equal(firstRows[2].actor,manager);

  // Fresh ambiguous write keeps only current manager-authorized draft and requires explicit same-key retry.
  await fill('Retry fixture','External retry fixture','2031-02-02T12:00','2031-02-02T13:00');
  fault='before';await click(m,'Save ceremony');
  await notice(m,'The booking could not be confirmed. Your entered details are kept. Retry this same booking when ready.');
  assert.equal(await field('ceremony').inputValue(),'Retry fixture');const lost=writes.at(-1);
  assert.equal((await history()).length,3);
  await click(m,'Save ceremony');await notice(m,'Ceremony saved.');
  assert.equal(writes.at(-1).url,lost.url);assert.equal(writes.at(-1).body.expectedRevision,0);
  assert.equal((await history()).length,4);

  // Explicit owner revocation while manager editor is open. A stale write is denied, private root cleared.
  await answer(o,'Revoke booking manager · '+manager);await notice(o,'Booking manager access revoked.');
  await field('terms').fill('Stale unauthorized change');await click(m,'Save ceremony');await settled(m);
  assert.equal(await m.locator('#editor').count(),0);assert.equal((await history()).length,4);
  await refresh(m);await staffOnly(m);
  await answer(o,'Approve booking manager · '+manager);await notice(o,'Booking manager access approved.');
  // Fixture-only membership access loss must not restore designation automatically.
  await run("UPDATE photo_studio_memberships SET active=0 WHERE studio_id='primary' AND subject=?",manager);
  await run("UPDATE photo_studio_memberships SET active=1 WHERE studio_id='primary' AND subject=?",manager);
  await refresh(o);await o.getByText(manager+' · Access lost — fresh approval required',{exact:true}).waitFor();
  await refresh(m);await staffOnly(m);
  await answer(o,'Approve booking manager · '+manager);await notice(o,'Booking manager access approved.');
  await refresh(m);await m.getByRole('heading',{name:'Booking workspace'}).waitFor();
  assert.equal((await history()).length,4);

  // The same actual route stays ordinary-owner-only when disabled, and evaluation never gets the manager marker.
  const off=await make(owner,'off');await go(off.page);await settled(off.page);
  assert.equal(await off.page.locator('#booking-manager-designations').count(),0);
  assert.equal(await off.page.locator('body').getAttribute('data-booking-managers'),null);
  assert.equal(await off.page.locator('#newclient,#invite,#editor').count(),3);
  await off.ctx.close();
  const evalResponse=await oc.request.get(origin+'/desk/operations/',{headers:{'x-fixture-mode':'evaluation'}});
  const evalHtml=await evalResponse.text();assert.match(evalHtml,/data-mode="evaluation-bookings"/);assert.doesNotMatch(evalHtml,/data-booking-managers/);
  assert.deepEqual(errors,[]);assert.deepEqual(outbound,[]);
  await oc.close();await mc.close();await tc.close();
 }finally{await browser?.close();await worker?.dispose();}
});
