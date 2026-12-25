// Disposable native Workerd/D1. Synthetic verified actors, no external access.
const assert=require('node:assert/strict'),fs=require('node:fs/promises'),path=require('node:path');
const {test}=require('node:test'),{Miniflare,convertV4MiniflareOptions}=require('miniflare'),{chromium}=require('playwright');
const svc=path.resolve(__dirname,'..'),actor='fixture-owner';
test('Studio office: authorized fresh-booking draft recovery after an ambiguous missing receipt', {timeout:150000}, async()=>{
 let worker,browser;
 try{
  const names=['directory-entry.mjs','worker.mjs','directory-pilot.mjs','costing-pilot.mjs','commercial-review.mjs','review.mjs','images.mjs','recipient.mjs','desk.mjs','owner-activation.mjs'];
  const modules=await Promise.all(names.map(async p=>({type:'ESModule',path:p,contents:p==='directory-entry.mjs'?"import {createPhotoStudioWorker} from './worker.mjs';import {directoryPilot} from './directory-pilot.mjs';import {costingPilot} from './costing-pilot.mjs';export default createPhotoStudioWorker({directoryPilot,costingPilot});":await fs.readFile(path.join(svc,p),'utf8')})));
  const name='office-booking-draft-recovery-fixture';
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
  let nextFault='', activeFault='', attempts=[], objectReads=[], proofReads=[], dialogs=[], heldProject, resumeProject;
  p.on('dialog',async dialog=>{dialogs.push(dialog.message());await dialog.dismiss();});
  await ctx.route(/\/api\/studios\/primary\/bookings(?:\/[^?]+)?(?:\?.*)?$/,async route=>{
   const req=route.request(),url=new URL(req.url()),calendar=url.pathname.endsWith('/bookings');
   if(req.method()==='POST'){
    attempts.push({path:url.pathname,body:req.postDataJSON()});
    const action=nextFault;nextFault='';
    if(!action){await route.continue();return;}
    activeFault=action;
    if(action==='project-deleted')await db.prepare("DELETE FROM photo_projects WHERE studio_id='primary' AND id=?").bind(req.postDataJSON().projectId).run();
    if(action==='membership-revoked')await db.prepare("UPDATE photo_studio_memberships SET active=0 WHERE studio_id='primary' AND subject=?").bind(actor).run();
    if(action==='signed-out')await ctx.clearCookies();
    if(action==='account-changed')await ctx.addCookies([{name:'synthetic',value:'fixture-outsider',url:origin}]);
    // Deliberately drop transport before forwarding the mutation to Workerd.
    await route.abort('failed');return;
   }
   if(!calendar&&activeFault){
    if(activeFault==='existing-404'){
     objectReads.push({path:url.pathname,status:404,simulated:true});activeFault='';
     await route.fulfill({status:404,contentType:'application/json',body:JSON.stringify({error:'Not found'})});return;
    }
    const response=await route.fetch();
    objectReads.push({path:url.pathname,status:response.status()});
    await route.fulfill({response});return;
   }
   if(calendar&&activeFault){
    if(activeFault==='owner-proof-malformed'){
     proofReads.push({kind:'owner-booking',status:'malformed 200'});activeFault='';
     await route.fulfill({status:200,contentType:'application/json',body:'{}'});return;
    }
    if(activeFault==='authority-503'){
     proofReads.push({kind:'owner-booking',status:503});activeFault='';
     await route.fulfill({status:503,contentType:'application/json',body:JSON.stringify({error:'Fixture authorization verification unavailable'})});return;
    }
    const response=await route.fetch();proofReads.push({kind:'owner-booking',status:response.status()});await route.fulfill({response});return;
   }
   await route.continue();
  });
  await ctx.route('**/api/studios/primary/projects',async route=>{
   if(route.request().method()!=='GET'||!activeFault){await route.continue();return;}
   if(activeFault==='project-proof-malformed'){proofReads.push({kind:'exact-project',status:'malformed 200'});activeFault='';await route.fulfill({status:200,contentType:'application/json',body:'{"projects":null}'});return;}
   if(activeFault==='project-proof-transport'){proofReads.push({kind:'exact-project',status:'transport failed'});await route.abort('failed');return;}
   const response=await route.fetch();proofReads.push({kind:'exact-project',status:response.status()});
   if(activeFault==='hold-project-proof'){heldProject();await new Promise(resolve=>resumeProject=resolve);}
   await route.fulfill({response});
  });
  await p.goto(origin+'/desk/operations/');
  const el=s=>p.locator(s),click=name=>p.getByRole('button',{name,exact:true}).click(),field=n=>el('#editor [name="'+n+'"]');
  const settled=()=>p.waitForFunction(()=>!document.getElementById('refresh').disabled);
  const status=()=>el('#message').innerText();
  const frames=()=>p.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
  await el('#choose').waitFor();await settled();
  async function selectProject(id='p2'){
   if(await el('#choose').inputValue()!=='primary'){await el('#choose').selectOption('primary');await settled();}
   await el('#client').selectOption('second');await el('#project').selectOption(id);
  }
  async function startFresh(ref,id='p2'){
   activeFault='';const beforeDialogs=dialogs.length;await click('Refresh access');await settled();
   assert.equal(dialogs.length,beforeDialogs,'refresh must not prompt to discard a draft whose editor was already cleared: '+JSON.stringify(dialogs));await selectProject(id);
   await click('New ceremony');assert.equal(await field('projectId').inputValue(),id);
   for(const [key,value] of [['ceremony','Fixture draft'],['timeZone','Asia/Kolkata'],['starts','2031-02-01T12:00'],['ends','2031-02-01T13:00'],['terms','Fixture terms'],['depositReference',ref]])await field(key).fill(value);
  }
  async function submit(fault=''){
   nextFault=fault;
   const b=p.getByRole('button',{name:'Save ceremony',exact:true});await b.focus();await p.keyboard.press('Enter');await settled();
  }
  const count=async()=>Number((await db.prepare("SELECT count(*) n FROM photo_booking_history WHERE studio_id='primary'").first()).n);
  async function assertCleared(ref){
   assert.equal(await el('#editor').count(),0,'ambiguous or denied booking authority must not keep an old private draft');
   assert.equal(await p.getByText(ref,{exact:true}).count(),0);
   assert.equal(await count(),1);
  }

  // Real missing-key read after pre-request transport failure. Baseline removes the still-authorized new form.
  await startFresh('Fixture authorized reference');
  await submit('unforwarded');
  assert.equal(objectReads.at(-1).status,404,'actual Workerd/D1 missing-key receipt');
  assert.equal(await count(),0,'test fixture dropped rather than forwarded the first request');
  assert.equal(await field('depositReference').count(),1,'draft must be kept only after fresh owner and exact project checks');
  assert.equal(await field('depositReference').inputValue(),'Fixture authorized reference');
  assert.match(await status(),/could not be confirmed.*entered details are kept/i);
  assert.deepEqual(proofReads.slice(-2),[{kind:'owner-booking',status:200},{kind:'exact-project',status:200}]);
  assert.equal(attempts.length,1,'recovery must not automatically replay a write');
  await frames();
  const retry=p.getByRole('button',{name:'Save ceremony',exact:true});
  assert.equal(await retry.evaluate(e=>document.activeElement===e),true,'authorized retained draft returns keyboard focus to its explicit retry');
  // Hold fresh exact-project proof so an intentional outside focus can be demonstrated.
  activeFault='';nextFault='hold-project-proof';
  const projectStarted=new Promise(resolve=>heldProject=resolve);
  await retry.focus();await p.keyboard.press('Enter');await projectStarted;
  const account=el('a.studio-rail-account');await account.focus();
  resumeProject();await settled();await frames();
  assert.equal(await account.evaluate(e=>document.activeElement===e),true,'retained draft must not steal intentional outside focus');
  assert.equal(await field('depositReference').inputValue(),'Fixture authorized reference');
  assert.equal(await count(),0);assert.equal(attempts.length,2);
  activeFault='';await submit();
  assert.equal(await count(),1);assert.equal(attempts.length,3);
  assert.ok(attempts.slice(0,3).every(x=>x.path===attempts[0].path&&x.body.expectedRevision===0),'explicit retries must keep the stable booking key and revision zero');
  assert.equal(await field('depositReference').inputValue(),'Fixture authorized reference');

  // Even a fresh local key is not permission to keep an existing editor when the requested project has vanished.
  proofReads=[];await startFresh('Fixture removed project', 'p3');
  await submit('project-deleted');await assertCleared('Fixture removed project');
  assert.deepEqual(proofReads.slice(-2),[{kind:'owner-booking',status:200},{kind:'exact-project',status:200}]);
  assert.match(await status(),/access could not be reverified/i);

  // Failure of either authority read must fail closed, not leave a stale form.
  await startFresh('Fixture unavailable authority');
  proofReads=[];await submit('authority-503');await assertCleared('Fixture unavailable authority');
  assert.deepEqual(proofReads,[{kind:'owner-booking',status:503}]);

  await startFresh('Fixture unavailable project proof');
  proofReads=[];await submit('project-proof-transport');await assertCleared('Fixture unavailable project proof');
  assert.deepEqual(proofReads,[{kind:'owner-booking',status:200},{kind:'exact-project',status:'transport failed'}]);

  await startFresh('Fixture malformed owner proof');
  proofReads=[];await submit('owner-proof-malformed');await assertCleared('Fixture malformed owner proof');
  assert.deepEqual(proofReads,[{kind:'owner-booking',status:'malformed 200'}]);

  await startFresh('Fixture malformed project proof');
  proofReads=[];await submit('project-proof-malformed');await assertCleared('Fixture malformed project proof');
  assert.deepEqual(proofReads,[{kind:'owner-booking',status:200},{kind:'exact-project',status:'malformed 200'}]);

  // Existing-row 404 remains ordinary denial handling; special recovery is only for a fresh local id.
  activeFault='';await click('Refresh access');await settled();await selectProject();
  await el('#month').fill('2031-02');await settled();
  await p.getByRole('button',{name:/^Fixture draft · Second fixture project · /}).click();await settled();
  await field('depositReference').fill('Fixture existing-row edit');
  proofReads=[];await submit('existing-404');await assertCleared('Fixture existing-row edit');
  assert.equal(attempts.at(-1).body.expectedRevision,1);assert.equal(proofReads.length,0);

  // A real actor switch gets the existing Workerd context mismatch 403 and clears private controls.
  activeFault='';await startFresh('Fixture switched actor');
  proofReads=[];await submit('account-changed');await assertCleared('Fixture switched actor');
  assert.equal(objectReads.at(-1).status,403);assert.equal(proofReads.length,0);
  await ctx.addCookies([{name:'synthetic',value:actor,url:origin}]);

  activeFault='';await startFresh('Fixture signed out');
  proofReads=[];await submit('signed-out');await assertCleared('Fixture signed out');
  assert.equal(objectReads.at(-1).status,401);assert.equal(proofReads.length,0);assert.equal(await el('#office-sign-in').isVisible(),true);
  await ctx.addCookies([{name:'synthetic',value:actor,url:origin}]);

  // Actual membership withdrawal returns missing/denied on the exact receipt and fresh booking owner check.
  activeFault='';await startFresh('Fixture revoked membership');
  proofReads=[];await submit('membership-revoked');await assertCleared('Fixture revoked membership');
  assert.equal(objectReads.at(-1).status,404);assert.deepEqual(proofReads,[{kind:'owner-booking',status:404}]);
  activeFault='';await click('Refresh access');await settled();
  assert.equal(await el('#choose').inputValue(),'','do not silently switch into the remaining secondary workspace');
  assert.equal(await el('#editor').count(),0);
  assert.equal(attempts.length,12);
  assert.deepEqual(errors,[]);
 }finally{await browser?.close();await worker?.dispose();}
});
