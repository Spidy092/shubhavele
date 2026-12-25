// Actual ordinary Studio office route, native disposable D1 and synthetic verified identities.
// Explicit local booking-manager gate only. No live accounts, grants, data or provider traffic.
const assert=require('node:assert/strict'),fs=require('node:fs/promises'),path=require('node:path');
const {test}=require('node:test'),{Miniflare,convertV4MiniflareOptions}=require('miniflare'),{chromium}=require('playwright');
const svc=path.resolve(__dirname,'..'),owner='fixture-owner',manager='fixture-manager',staff='fixture-photographer-LongAccountIdentifier-ಕನ್ನಡ-LongAccountIdentifier-LongAccountIdentifier';

test('ordinary booking manager office: responsive keyboard booking and roster recovery', {timeout:120000}, async()=>{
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
  const frames=page=>page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
  const active=page=>page.evaluate(()=>{const e=document.activeElement,r=e.getBoundingClientRect(),style=getComputedStyle(e);return {tag:e.tagName,id:e.id,name:e.getAttribute("name"),text:e.innerText?.trim().slice(0,160),visible:e.matches(":focus-visible"),outline:style.outlineStyle,rect:r.toJSON(),inView:r.top>=0&&r.bottom<=innerHeight&&r.left>=0&&r.right<=innerWidth}});
  const geom=page=>page.evaluate(()=>({width:innerWidth,scroll:document.documentElement.scrollWidth,cards:[...document.querySelectorAll(".office-layout>article")].map(e=>[e.clientWidth,e.scrollWidth])}));
  const geometry=async(page,label)=>{const g=await geom(page);assert.equal(g.scroll,g.width,label+" horizontal document overflow "+JSON.stringify(g));assert.ok(g.cards.every(([w,s])=>s<=w+1),label+" card overflow "+JSON.stringify(g));};
  const capture=async(page,label)=>{const dir=process.env.STUDIO_MANAGER_RESPONSIVE_CAPTURE_DIR;if(dir){await fs.mkdir(dir,{recursive:true});await page.screenshot({path:path.join(dir,label+".jpg"),type:"jpeg",quality:65,fullPage:true});}};
  const key=async(page,name)=>{await page.getByRole('button',{name,exact:true}).focus();await page.keyboard.press('Enter');await settled(page);await frames(page);};
  await o.setViewportSize({width:320,height:844});await go(o);await settled(o);await o.locator('#booking-manager-designations').waitFor();
  await geometry(o,'owner320 before approval');
  let ownerFault='',ownerRead='',entered,release;
  await oc.route(/\/api\/studios\/primary\/booking-manager-designations$/,async route=>{
   if(route.request().method()==='POST'){
    const fault=ownerFault;ownerFault='';
    if(fault==='pre503')return route.fulfill({status:503,contentType:'application/json',body:JSON.stringify({error:'Fixture designation unavailable'})});
    if(fault)ownerRead=fault;
   }else if(ownerRead==='hold'){
    ownerRead='';entered();await new Promise(resolve=>release=resolve);
   }else if(ownerRead==='read503'||ownerRead==='read403'){
    const status=ownerRead==='read503'?503:403;ownerRead='';
    return route.fulfill({status,contentType:'application/json',body:JSON.stringify({error:'Fixture designation read unavailable'})});
   }
   await route.continue();
  });
  const assertOwnerFocus=async(name)=>{
   const f=await active(o);assert.equal(f.text,name);assert.ok(f.visible&&f.inView&&f.outline!=='none',JSON.stringify(f));
  };
  const ownerKey=async(name,accept=true)=>{
   const dialog=o.waitForEvent('dialog').then(d=>accept?d.accept():d.dismiss());await key(o,name);await dialog;await frames(o);
  };
  await ownerKey('Approve booking manager · '+manager,false);
  await notice(o,'Booking manager designation unchanged.');await assertOwnerFocus('Approve booking manager · '+manager);
  ownerFault='pre503';await ownerKey('Approve booking manager · '+manager);
  await notice(o,'Fixture designation unavailable');await assertOwnerFocus('Approve booking manager · '+manager);
  assert.equal((await db.prepare("SELECT COUNT(*) AS n FROM photo_booking_manager_events").first()).n,0);
  const approvalDialog=o.waitForEvent('dialog').then(d=>d.accept());
  await key(o,'Approve booking manager · '+manager);await approvalDialog;await notice(o,'Booking manager access approved.');await frames(o);
  const ownerFocus=await active(o);console.log('owner320 after keyboard approval',JSON.stringify(ownerFocus));
  await capture(o,'owner-320-approved');
  await go(m);await settled(m);await m.getByRole('heading',{name:'Booking workspace'}).waitFor();
  await m.locator('#project').selectOption('project');
  assert.equal(await m.locator('#client,#newclient,#newproject,#rename,#invite,#crew,#booking-manager-designations').count(),0);
  let fault='',writes=[];
  await mc.route(/\/api\/studios\/primary\/bookings\/[^?]+(?:\?.*)?$/,async route=>{
   const req=route.request();if(req.method()!=='POST')return route.continue();
   writes.push({url:new URL(req.url()).pathname,body:req.postDataJSON()});
   const action=fault;fault='';
   if(action==='before')return route.abort('failed');
   if(action==='lost'){const response=await route.fetch();assert.equal(response.status(),201);return route.abort('failed');}
   return route.continue();
  });
  const fill=async(label,ref,start,end)=>{
   await key(m,'New ceremony');
   assert.equal((await active(m)).name,'ceremony','new booking keyboard focus starts in ceremony field');
   for(const [k,v] of [['ceremony',label],['timeZone','Asia/Kolkata'],['starts',start],['ends',end],['terms','Responsive fixture terms'],['depositReference',ref]])await field(k).fill(v);
   await field('state').selectOption('confirmed');
   const crew=m.locator('#editor input[name=crew][value="'+staff+'"]');
   await crew.focus();await m.keyboard.press('Space');assert.equal(await crew.isChecked(),true);
   assert.equal((await active(m)).visible,true,'keyboard roster checkbox focus visible');
   const dimensions=await crew.evaluate(e=>({w:e.getBoundingClientRect().width,h:e.getBoundingClientRect().height,labelW:e.parentElement.getBoundingClientRect().width,labelH:e.parentElement.getBoundingClientRect().height}));
   console.log('roster checkbox geometry',await m.evaluate(()=>innerWidth),JSON.stringify(dimensions));
  };
  const receiptFocus=async(width,label)=>{
   const f=await active(m);console.log('manager receipt',width,JSON.stringify(f));
   assert.equal(f.tag,'H2');assert.equal(f.text,label);assert.ok(f.visible&&f.outline!=='none'&&f.inView,JSON.stringify(f));
  };
  const label='Fictional ಕನ್ನಡ English Responsive Booking';
  await m.setViewportSize({width:320,height:844});
  await fill(label,'External fixture 320','2031-02-01T12:00','2031-02-01T13:00');await geometry(m,'manager320 editor');await capture(m,'manager-320-roster');
  fault='lost';await key(m,'Save ceremony');await notice(m,'Ceremony saved. Confirmed from history after connection loss.');await frames(m);await receiptFocus(320,label);
  await geometry(m,'manager320 receipt');
  for(const width of [360,768,1440]){
   await m.setViewportSize({width,height:844});await field('depositReference').fill('External fixture '+width);await geometry(m,'manager'+width+' editor');
   await capture(m,'manager-'+width+'-roster');
   await key(m,'Save ceremony');await notice(m,'Ceremony saved.');await frames(m);await receiptFocus(width,label);
   await geometry(m,'manager'+width+' receipt');
  }
  // Fresh ambiguous no-write retains authorized manager-entered details; retry via keyboard uses the same key.
  await m.setViewportSize({width:360,height:844});
  await fill('Responsive retry fixture','External retry','2031-02-02T12:00','2031-02-02T13:00');
  fault='before';await key(m,'Save ceremony');
  await notice(m,'The booking could not be confirmed. Your entered details are kept. Retry this same booking when ready.');await frames(m);
  const recovery=await active(m);console.log('manager retry focus',JSON.stringify(recovery));
  assert.equal(recovery.tag,'BUTTON');assert.equal(recovery.text,'Save ceremony');assert.ok(recovery.visible&&recovery.inView);
  assert.equal(await field('ceremony').inputValue(),'Responsive retry fixture');
  const previous=writes.at(-1);await m.keyboard.press('Enter');await notice(m,'Ceremony saved.');await frames(m);
  assert.deepEqual(writes.at(-1),previous);await receiptFocus(360,'Responsive retry fixture');await geometry(m,'retry360 receipt');
  const rows=(await db.prepare("SELECT booking_id,revision,state,crew,details FROM photo_booking_history ORDER BY booking_id,revision").all()).results;
  assert.equal(rows.length,5);assert.equal(writes.length,6);
  assert.ok(rows.every(row=>JSON.parse(row.crew).includes(staff)));
  assert.deepEqual(errors,[]);assert.deepEqual(outbound,[]);
  // This specific newly mounted owner designation action replaces its control; the result must retain usable focus.
  assert.equal(ownerFocus.text,'Revoke booking manager · '+manager);
  assert.ok(ownerFocus.inView&&ownerFocus.visible&&ownerFocus.tag!=='BODY','Owner approval result loses keyboard focus: '+JSON.stringify(ownerFocus));
  // On a held successful read, a user can deliberately move to an available control outside the office.
  const held=new Promise(resolve=>entered=resolve);ownerFault='hold';
  const revokeDialog=o.waitForEvent('dialog').then(d=>d.accept());
  await o.getByRole('button',{name:'Revoke booking manager · '+manager,exact:true}).focus();
  await o.keyboard.press('Enter');await revokeDialog;await held;
  const account=o.locator('a.studio-rail-account');await account.focus();release();
  await notice(o,'Booking manager access revoked.');await frames(o);assert.equal(await account.evaluate(e=>e===document.activeElement),true,'do not steal outside focus');
  // Confirmed designation but unavailable re-read: focus current fallback heading, never a stale action.
  ownerFault='read503';await ownerKey('Approve booking manager · '+manager);
  await notice(o,'Booking manager access approved. Refresh access before another designation change.');
  await assertOwnerFocus('Booking manager designation confirmed');
  assert.equal(await o.locator('#booking-manager-designations button').count(),0);
  await refresh(o);await o.getByRole('button',{name:'Revoke booking manager · '+manager,exact:true}).waitFor();
  // A later denied re-read clears private root; never restore a detached designation target.
  ownerFault='read403';await ownerKey('Revoke booking manager · '+manager);
  await notice(o,'Booking manager access revoked. Refresh access before another designation change.');
  assert.equal(await o.locator('#booking-manager-designations').count(),0);
  assert.equal(await o.evaluate(()=>!!document.activeElement.closest('#booking-manager-designations')),false);
  assert.deepEqual((await db.prepare("SELECT state FROM photo_booking_manager_events ORDER BY revision").all()).results.map(r=>r.state),['approved','revoked','approved','revoked']);
 }finally{await browser?.close();await worker?.dispose();}
});
