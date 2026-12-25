// Actual ordinary Studio office route, native disposable D1 and synthetic verified identities.
// Explicit local booking-manager gate only. No live accounts, grants, data or provider traffic.
const assert=require('node:assert/strict'),fs=require('node:fs/promises'),path=require('node:path');
const {test}=require('node:test'),{Miniflare,convertV4MiniflareOptions}=require('miniflare'),{chromium}=require('playwright');
const svc=path.resolve(__dirname,'..'),owner='fixture-owner',manager='fixture-manager',staff='fixture-photographer-LongAccountIdentifier-ಕನ್ನಡ-LongAccountIdentifier-LongAccountIdentifier';

test('ordinary booking manager office: same-Studio cross-project crew conflict and released availability', {timeout:120000}, async()=>{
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
  await run('INSERT INTO photo_clients VALUES(?,?,?,?)','client-b','primary','Second fictional client',stamp);
  await run('INSERT INTO photo_projects VALUES(?,?,?,?,?)','project-b','primary','client-b','Second fictional booking project',stamp);
  // Fixture precondition from the existing approved designation data model, not a new role/API test.
  await run('INSERT INTO photo_booking_manager_events(studio_id,subject,revision,state,owner_actor) VALUES(?,?,?,?,?)','primary',manager,1,'approved',owner);
  const origin=(await worker.ready).origin;
  browser=await chromium.launch({executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE||undefined,args:['--no-sandbox','--disable-dev-shm-usage','--renderer-process-limit=2']});
  const make=async(actor,mode)=>{
   const ctx=await browser.newContext({viewport:{width:390,height:844},timezoneId:'UTC',...(mode?{extraHTTPHeaders:{'x-fixture-mode':mode}}:{})});
   await ctx.addCookies([{name:'synthetic',value:actor,url:origin}]);
   await ctx.route('**/brand/brand-symbol.webp',route=>route.fulfill({status:200,contentType:'image/webp',path:path.resolve(svc,'../../public/brand/brand-symbol.webp')}));
   const page=await ctx.newPage();return {ctx,page};
  };

  const errors=[];
  const {page:m,ctx:mc}=await make(manager);
  m.on('pageerror',e=>errors.push(e.message));
  await m.goto(origin+'/desk/operations/');
  await m.getByRole('heading',{name:'Booking workspace'}).waitFor();
  await m.waitForFunction(()=>!document.getElementById('refresh').disabled);

  const field=n=>m.locator('#editor [name="'+n+'"]');
  const click=name=>m.getByRole('button',{name,exact:true}).click();
  const settled=()=>m.waitForFunction(()=>!document.getElementById('refresh').disabled);
  const notice=async text=>{await m.getByText(text,{exact:true}).waitFor();await settled();};
  const rows=async()=>(await db.prepare("SELECT booking_id,project_id,revision,state,starts,ends,crew,details,reason FROM photo_booking_history ORDER BY project_id,revision").all()).results;
  const fill=async(project,label,reference)=>{
   await m.locator('#project').selectOption(project);await click('New ceremony');
   assert.equal(await field('projectId').inputValue(),project);
   for(const [key,value] of [['ceremony',label],['timeZone','Asia/Kolkata'],['starts','2031-02-01T12:00'],['ends','2031-02-01T13:00'],['terms','Fictional terms'],['depositReference',reference]])await field(key).fill(value);
   await field('state').selectOption('confirmed');await m.locator('#editor input[name=crew][value="'+staff+'"]').check();
  };
  await fill('project','Project A ceremony','External fixture A');await click('Save ceremony');await notice('Ceremony saved.');
  const original=(await rows())[0];assert.equal(original.project_id,'project');assert.equal(original.revision,1);
  await fill('project-b','Project B ceremony','External fixture B');await click('Save ceremony');await settled();
  const conflict=await m.locator('#message').innerText();assert.match(conflict,/Staff conflict with Project A ceremony/);assert.match(conflict,/Change the time or crew/);
  assert.deepEqual(await rows(),[original],'conflicting other-project booking creates no revision');
  assert.equal(await field('ceremony').inputValue(),'Project B ceremony');
  assert.equal(await field('projectId').inputValue(),'project-b');
  // Deliberately discard conflicting unsaved draft before opening the recorded A ceremony.
  const discard=m.waitForEvent('dialog').then(d=>d.accept());
  await m.getByRole('button',{name:/^Project A ceremony ·/}).click();await discard;await settled();
  await field('reason').fill('Fictional scheduling cancellation');
  const confirm=m.waitForEvent('dialog').then(d=>d.accept());await click('Cancel booking');await confirm;await notice('Booking cancelled.');
  const cancelled=(await rows())[1];assert.equal(cancelled.state,'cancelled');assert.equal(cancelled.reason,'Fictional scheduling cancellation');
  assert.equal(cancelled.starts,original.starts);assert.equal(cancelled.ends,original.ends);assert.equal(cancelled.crew,original.crew);
  assert.equal(JSON.parse(cancelled.details).depositReference,'External fixture A');
  await fill('project-b','Project B ceremony','External fixture B');await click('Save ceremony');await notice('Ceremony saved.');
  const final=await rows();assert.equal(final.length,3);assert.deepEqual(final[0],original);assert.deepEqual(final[1],cancelled);
  assert.equal(final[2].project_id,'project-b');assert.equal(final[2].revision,1);assert.equal(final[2].state,'confirmed');
  assert.equal(final[2].starts,original.starts);assert.equal(final[2].ends,original.ends);assert.equal(final[2].crew,original.crew);
  assert.equal(JSON.parse(final[2].details).depositReference,'External fixture B');
  console.log('Cross-project conflict and release:',JSON.stringify({conflict,history:final.map(r=>[r.project_id,r.revision,r.state,r.reason])}));
  assert.deepEqual(errors,[]);assert.deepEqual(outbound,[]);
  await mc.close();
 }finally{await browser?.close();await worker?.dispose();}
});
