// Disposable native Workerd/D1. Synthetic verified actors, no external access.
const assert=require('node:assert/strict'),fs=require('node:fs/promises'),path=require('node:path');
const {test}=require('node:test'),{Miniflare,convertV4MiniflareOptions}=require('miniflare'),{chromium}=require('playwright');
const svc=path.resolve(__dirname,'..'),actor='fixture-owner';
test('ordinary Studio office: authorized context survives refresh, withdrawn context requires a choice, history labels stored event and recorded times', {timeout:90000}, async()=>{
 let worker,browser;
 try{
  const names=['directory-entry.mjs','worker.mjs','directory-pilot.mjs','costing-pilot.mjs','commercial-review.mjs','review.mjs','images.mjs','recipient.mjs','desk.mjs','owner-activation.mjs'];
  const modules=await Promise.all(names.map(async p=>({type:'ESModule',path:p,contents:p==='directory-entry.mjs'?"import {createPhotoStudioWorker} from './worker.mjs';import {directoryPilot} from './directory-pilot.mjs';import {costingPilot} from './costing-pilot.mjs';export default createPhotoStudioWorker({directoryPilot,costingPilot});":await fs.readFile(path.join(svc,p),'utf8')})));
  const name='office-context-fixture';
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
  await p.goto(origin+'/desk/operations/');const el=s=>p.locator(s),click=name=>p.getByRole('button',{name,exact:true}).click();
  const settled=()=>p.waitForFunction(()=>!document.getElementById('refresh').disabled);
  await el('#choose').waitFor();await settled();assert.equal(await el('#choose').inputValue(),'');await el('#choose').selectOption('primary');await settled();
  assert.equal(await el('#client').inputValue(),'');assert.equal(await el('#project').inputValue(),'');assert.equal(await p.getByRole('button',{name:'Invite to project'}).isEnabled(),false);
  await el('#client').selectOption('second');assert.equal(await el('#project').inputValue(),'');await el('#project').selectOption('p2');
  const refresh=async()=>{await Promise.all([p.waitForResponse(r=>r.url().endsWith('/api/session')),click('Refresh access')]);await settled();};
  await refresh();assert.equal(await el('#choose').inputValue(),'primary');assert.equal(await el('#client').inputValue(),'second');assert.equal(await el('#project').inputValue(),'p2');
  const galleryLink=new URL(await el('#office-open-gallery').getAttribute('href'),origin);assert.equal(galleryLink.searchParams.get('project'),'p2');
  await click('New ceremony');assert.equal(await el('#editor [name=projectId]').inputValue(),'p2');
  for(const [key,value] of [['ceremony','Venue event'],['timeZone','Asia/Kolkata'],['starts','2031-02-01T12:00'],['ends','2031-02-01T13:00']])await el('#editor [name='+key+']').fill(value);
  await click('Save ceremony');await p.getByText('Ceremony saved.',{exact:true}).waitFor();
  const row=await db.prepare("SELECT starts,recorded,details,project_id FROM photo_booking_history WHERE json_extract(details,'$.ceremony')='Venue event'").first();assert.equal(row.starts,Date.parse('2031-02-01T06:30:00Z'));assert.equal(row.project_id,'p2');assert.equal(JSON.parse(row.details).timeZone,'Asia/Kolkata');
  const history=await el('.office-history').innerText();assert.match(await el('.office-booking-details').first().innerText(),/2031-02-01 12:00.*Asia\/Kolkata/);assert.match(history,/Ceremony start: 2031-02-01 12:00 Asia\/Kolkata/);assert.ok(history.includes('Recorded: '+new Date(row.recorded*1000).toISOString().replace('T',' ').slice(0,19)+' UTC'));
  const cap=process.env.STUDIO_OFFICE_CAPTURE_DIR;for(const width of [320,360,390,768,1440]){await p.setViewportSize({width,height:844});assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));await p.evaluate(()=>window.scrollTo(0,0));if(cap){await fs.mkdir(cap,{recursive:true});await p.screenshot({path:path.join(cap,'office-history-'+width+'.png'),fullPage:true});}}
  await el('#project').selectOption('p3');await db.prepare('DELETE FROM photo_projects WHERE id=?').bind('p3').run();await refresh();assert.equal(await el('#client').inputValue(),'second');assert.equal(await el('#project').inputValue(),'');assert.equal(await el('#editor [name=projectId]').inputValue(),'');assert.equal(await p.getByRole('button',{name:'Invite to project'}).isEnabled(),false);await p.getByText('The previous client or project is no longer available. Choose where to work.',{exact:true}).waitFor();await p.setViewportSize({width:390,height:844});if(cap)await p.screenshot({path:path.join(cap,'withdrawn-project-390.png'),fullPage:true});
  await db.prepare('UPDATE photo_studio_memberships SET active=0 WHERE studio_id=? AND subject=?').bind('primary',actor).run();await refresh();assert.equal(await el('#choose').inputValue(),'');assert.equal(await el('#project').count(),0);assert.equal(await el('#editor').count(),0);await p.getByText('Choose a workspace to see its bookings.',{exact:true}).waitFor();if(cap)await p.screenshot({path:path.join(cap,'withdrawn-workspace-390.png'),fullPage:true});
  await el('#choose').selectOption('secondary');await settled();assert.equal(await el('#client').inputValue(),'other');assert.equal(await el('#project').inputValue(),'p4');assert.equal(await el('.office-history').count(),0);
  assert.deepEqual(errors,[]);
 }finally{await browser?.close();await worker?.dispose();}
});
