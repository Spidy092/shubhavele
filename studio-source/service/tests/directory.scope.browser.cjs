// Disposable native Workerd/D1. Synthetic verified actors, no external access.
const assert=require('node:assert/strict'),fs=require('node:fs/promises'),path=require('node:path');
const {test}=require('node:test'),{Miniflare,convertV4MiniflareOptions}=require('miniflare'),{chromium}=require('playwright');
const svc=path.resolve(__dirname,'..'),actor='fixture-owner';
test('ordinary Studio directory: refresh preserves only exact authorized context and never switches to surviving workspace', {timeout:90000}, async()=>{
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
  await p.goto(origin+'/desk/directory/');
  const field=name=>p.getByLabel(name),click=name=>p.getByRole('button',{name,exact:true}).click();
  const settled=()=>p.waitForFunction(()=>!document.querySelector('#directory').inert&&!document.querySelector('#directory-retry').disabled);
  await field('Workspace').waitFor();await settled();assert.equal(await field('Workspace').inputValue(),'');
  await field('Workspace').selectOption('primary');await settled();
  await field('Search names').fill('Second fixture');await click('Search directory');await settled();
  await field('Project status').selectOption('Planning');await settled();
  await click('Second fixture project');await field('Internal notes').waitFor();await settled();
  assert.equal(await p.locator('.directory-record-button[aria-current=true]').textContent(),'Second fixture project');
  // Delay the actual fresh session to prove old private DOM is removed first.
  let release;const delayed=new Promise(r=>release=r);
  await p.route('**/api/session',async r=>{await Promise.race([delayed,new Promise(r=>setTimeout(r,3000))]);return r.fallback()},{times:1});
  await click('Refresh access');
  await p.waitForFunction(()=>document.querySelector('#directory-retry').disabled);
  assert.equal(await p.getByText('Second fixture project',{exact:true}).count(),0);
  release();await settled();
  assert.equal(await field('Workspace').inputValue(),'primary');
  assert.equal(await field('Record type').inputValue(),'project');
  assert.equal(await field('Search names').inputValue(),'Second fixture');
  assert.equal(await field('Project status').inputValue(),'Planning');
  assert.equal(await p.locator('.directory-record-button[aria-current=true]').textContent(),'Second fixture project');
  await field('Internal notes').waitFor();assert.equal(await p.locator('.directory-editor h2').textContent(),'Second fixture project');
  const cap=process.env.STUDIO_DIRECTORY_CONTEXT_CAPTURE;for(const width of [320,360,390,768,1440]){
   await p.setViewportSize({width,height:844});assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
   await p.evaluate(()=>window.scrollTo(0,0));if(cap){await fs.mkdir(cap,{recursive:true});await p.screenshot({path:path.join(cap,'restored-'+width+'.png'),fullPage:true});}
  }
  // Change selected record from another authorized request; old filter no longer contains it.
  const changed=await p.evaluate(async({actor})=>{const r=await fetch('/api/directory/primary/project/p2',{method:'PUT',headers:{'content-type':'application/json','x-studio-context':encodeURIComponent(actor)},body:JSON.stringify({revision:0,details:{stage:'Delivered',deadline:'',notes:'Synthetic updated state only',deliverables:[],archived:false}})});return r.status},{actor});
  assert.equal(changed,200);
  await click('Refresh access');await settled();
  await p.getByText('The previously selected record is not in the current results.',{exact:false}).waitFor();
  assert.equal(await field('Search names').inputValue(),'Second fixture');assert.equal(await field('Project status').inputValue(),'Planning');
  assert.equal(await field('Internal notes').count(),0);assert.equal(await p.locator('.directory-record-button[aria-current=true]').count(),0);
  if(cap){await p.setViewportSize({width:390,height:844});await p.screenshot({path:path.join(cap,'missing-record-390.png'),fullPage:true});}
  // Client context retained across fresh access instead of resetting to Projects.
  await field('Record type').selectOption('client');await settled();await field('Search names').fill('Second fictional');await click('Search directory');await settled();
  await click('Second fictional family');await field('Private notes').waitFor();await settled();
  await click('Refresh access');await settled();
  assert.equal(await field('Record type').inputValue(),'client');assert.equal(await field('Search names').inputValue(),'Second fictional');
  assert.equal(await p.locator('.directory-editor h2').textContent(),'Second fictional family');
  // A revoked primary membership must never auto-select the sole surviving workspace.
  await db.prepare('UPDATE photo_studio_memberships SET active=0 WHERE studio_id=? AND subject=?').bind('primary',actor).run();
  await click('Refresh access');await settled();
  assert.equal(await field('Workspace').inputValue(),'');assert.equal(await field('Search names').inputValue(),'');assert.equal(await field('Private notes').count(),0);
  await p.getByText('The previous workspace is no longer available.',{exact:false}).waitFor();
  await click('Refresh access');await settled();assert.equal(await field('Workspace').inputValue(),'');
  if(cap)await p.screenshot({path:path.join(cap,'withdrawn-workspace-390.png'),fullPage:true});
  await field('Workspace').selectOption('secondary');await settled();assert.equal(await field('Search names').inputValue(),'');await p.getByRole('button',{name:'Other fixture project'}).waitFor();
  assert.equal(await p.getByText('Second fictional family',{exact:true}).count(),0);
  assert.equal(await p.getByRole('link',{name:'Event workspace'}).count(),0);
  assert.deepEqual(errors,[]);
 }finally{await browser?.close();await worker?.dispose();}
});
