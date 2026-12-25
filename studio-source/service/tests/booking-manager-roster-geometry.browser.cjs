// Actual ordinary Studio office route, native disposable D1 and synthetic verified identities.
// Explicit local booking-manager gate only. No live accounts, grants, data or provider traffic.
const assert=require('node:assert/strict'),fs=require('node:fs/promises'),path=require('node:path');
const {test}=require('node:test'),{Miniflare,convertV4MiniflareOptions}=require('miniflare'),{chromium}=require('playwright');
const svc=path.resolve(__dirname,'..'),owner='fixture-owner',manager='fixture-manager',staff='fixture-photographer-LongAccountIdentifier-ಕನ್ನಡ-LongAccountIdentifier-LongAccountIdentifier';

test('ordinary booking manager office: long roster checkbox geometry and keyboard target', {timeout:120000}, async()=>{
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
  await m.locator('#project').selectOption('project');
  await m.getByRole('button',{name:'New ceremony',exact:true}).click();
  const checkbox=m.locator('#editor fieldset input[name=crew][value="'+staff+'"]');
  assert.equal(await checkbox.count(),1);
  const issues=[],metrics=[];
  async function check(width,mode='normal'){
   await m.setViewportSize({width,height:844});
   await checkbox.scrollIntoViewIfNeeded();await checkbox.focus();await m.keyboard.press('Space');
   const data=await checkbox.evaluate(e=>{
    const r=e.getBoundingClientRect(),label=e.parentElement.getBoundingClientRect(),style=getComputedStyle(e);
    return {width:innerWidth,scroll:document.documentElement.scrollWidth,w:r.width,h:r.height,labelW:label.width,labelH:label.height,
     inView:r.left>=0&&r.right<=innerWidth&&r.top>=0&&r.bottom<=innerHeight,focus:e.matches(':focus-visible'),
     outline:style.outlineStyle,checked:e.checked,cards:[...document.querySelectorAll('.office-layout>article')].map(a=>[a.clientWidth,a.scrollWidth])};
   });
   assert.equal(data.checked,true,'keyboard toggles actual checkbox');
   assert.equal(data.width,width);assert.equal(data.scroll,width,'no horizontal document overflow');
   assert.ok(data.cards.every(([w,s])=>s<=w+1),'no booking card overflow');
   assert.ok(data.labelH>=44&&data.labelW>=44&&data.focus&&data.inView&&data.outline!=='none','label target and visible keyboard focus: '+JSON.stringify(data));
   if(Math.abs(data.w-20)>0.25||Math.abs(data.h-20)>0.25)issues.push({width,mode,w:data.w,h:data.h});
   metrics.push({mode,...data});console.log(JSON.stringify({mode,...data}));
   const cap=process.env.STUDIO_ROSTER_GEOMETRY_CAPTURE_DIR;
   if(cap){await fs.mkdir(cap,{recursive:true});await checkbox.locator('..').screenshot({path:path.join(cap,'roster-'+width+'-'+mode+'.png')});}
   await m.keyboard.press('Space');assert.equal(await checkbox.isChecked(),false);
   // Clicking the associated long wrapping label remains an equivalent target.
   await checkbox.locator('..').click({position:{x:Math.min(100,data.labelW-4),y:Math.floor(data.labelH/2)}});
   assert.equal(await checkbox.isChecked(),true);
   await checkbox.focus();await m.keyboard.press('Space');assert.equal(await checkbox.isChecked(),false);
  }
  for(const width of [320,360,390,768,1440])await check(width);
  // No mutation: only inspect the current booking editor and toggle local form controls.
  assert.deepEqual(errors,[]);assert.deepEqual(outbound,[]);
  assert.equal((await db.prepare('SELECT COUNT(*) AS n FROM photo_booking_history').first()).n,0);
  assert.deepEqual(issues,[],'crew checkbox must retain 20x20 geometry at all widths');
  await mc.close();
 }finally{await browser?.close();await worker?.dispose();}
});
