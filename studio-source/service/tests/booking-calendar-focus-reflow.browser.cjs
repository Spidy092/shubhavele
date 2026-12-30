// Disposable native Workerd/D1. Synthetic verified actors, no external access.
const assert=require('node:assert/strict'),fs=require('node:fs/promises'),path=require('node:path');
const {test}=require('node:test'),{Miniflare,convertV4MiniflareOptions}=require('miniflare'),{chromium}=require('playwright');
const svc=path.resolve(__dirname,'..'),actor='fixture-owner';
test('Studio office: calendar booking focus, long names and reflow', {timeout:90000}, async()=>{
 let worker,browser;
 try{
  const names=['directory-entry.mjs','worker.mjs','directory-pilot.mjs','costing-pilot.mjs','commercial-review.mjs','review.mjs','images.mjs','recipient.mjs','desk.mjs','owner-activation.mjs'];
  const modules=await Promise.all(names.map(async p=>({type:'ESModule',path:p,contents:p==='directory-entry.mjs'?"import {createPhotoStudioWorker} from './worker.mjs';import {directoryPilot} from './directory-pilot.mjs';import {costingPilot} from './costing-pilot.mjs';export default createPhotoStudioWorker({directoryPilot,costingPilot});":await fs.readFile(path.join(svc,p),'utf8')})));
  modules.push({type:'ESModule',path:'tools/rehearsal/studio-pilot-configuration-draft.mjs',contents:await fs.readFile(path.resolve(svc,'../../tools/rehearsal/studio-pilot-configuration-draft.mjs'),'utf8')});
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
  for(const [id,studio,label] of [['first','primary','First fictional family'],['second','primary','ಕನ್ನಡ English FamilyNameWithoutSpacesFamilyNameWithoutSpacesFamilyNameWithoutSpacesFamilyNameWithoutSpaces'],['other','secondary','Other fictional family']])await insert('INSERT INTO photo_clients VALUES(?,?,?,?)',id,studio,label,stamp);
  for(const [id,studio,client,label] of [['p1','primary','first','First fixture project'],['p2','primary','second','ಕನ್ನಡ English ProjectNameWithoutSpacesProjectNameWithoutSpacesProjectNameWithoutSpacesProjectNameWithoutSpaces'],['p3','primary','second','Withdrawn fixture project'],['p4','secondary','other','Other fixture project']])await insert('INSERT INTO photo_projects VALUES(?,?,?,?,?)',id,studio,client,label,stamp);
  const origin=(await worker.ready).origin;
  browser=await chromium.launch({executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE||undefined,args:['--no-sandbox','--disable-dev-shm-usage','--renderer-process-limit=2']});
  const ctx=await browser.newContext({viewport:{width:390,height:844},timezoneId:'UTC'});await ctx.addCookies([{name:'synthetic',value:actor,url:origin}]);
  await ctx.route('**/brand/brand-symbol.webp',route=>route.fulfill({status:200,contentType:'image/webp',path:path.resolve(svc,'../../public/brand/brand-symbol.webp')}));
  const p=await ctx.newPage(),errors=[];p.on('pageerror',e=>errors.push(e.message));

  let hold=false,started,resume,deny=false,unavailable=false,reads=0,writes=0;
  await ctx.route(/\/api\/studios\/primary\/bookings\/[^?]+(?:\?.*)?$/,async route=>{
   if(route.request().method()==='POST'){writes++;return route.continue();}
   reads++;
   if(deny){deny=false;return route.fulfill({status:403,contentType:'application/json',body:JSON.stringify({error:'Fixture access withdrawn'})});}
   if(unavailable){unavailable=false;return route.fulfill({status:503,contentType:"application/json",body:JSON.stringify({error:"Fixture history unavailable"})});}
   if(hold){hold=false;started();await new Promise(resolve=>resume=resolve);}
   await route.continue();
  });
  await p.goto(origin+'/desk/operations/');
  const el=s=>p.locator(s),field=n=>el('#editor [name="'+n+'"]');
  const settled=()=>p.waitForFunction(()=>!document.getElementById('refresh').disabled);
  const click=name=>p.getByRole('button',{name,exact:true}).click();
  await el('#choose').waitFor();await settled();await el('#choose').selectOption('primary');await settled();
  await el('#client').selectOption('second');await el('#project').selectOption('p2');
  await click('New ceremony');
  const label='ಕನ್ನಡ English '+ 'CeremonyNameWithoutSpaces'.repeat(4);
  for(const [key,value] of [['ceremony',label],['timeZone','Asia/Kolkata'],['starts','2031-02-01T12:00'],['ends','2031-02-01T13:00'],['terms','Fictional agreed terms '+ 'LongTerm'.repeat(15)],['depositReference','Fixture reference']])await field(key).fill(value);
  await click('Save ceremony');await p.getByText('Ceremony saved.',{exact:true}).waitFor();await settled();
  const opener=el('.office-booking-open').filter({hasText:label}); await opener.waitFor();

  const frames=()=>p.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
  const keyboardOpen=async()=>{await opener.focus();await p.keyboard.press('Enter');await settled();await frames();};
  const focus=()=>p.evaluate(()=>({tag:document.activeElement?.tagName,heading:document.activeElement===document.querySelector('#editor h2'),outline:getComputedStyle(document.activeElement).outlineStyle,visible:document.activeElement.matches(':focus-visible'),inView:(()=>{const r=document.activeElement.getBoundingClientRect();return r.top>=0&&r.bottom<=innerHeight&&r.left>=0&&r.right<=innerWidth;})()}));
  const geometry=()=>p.evaluate(()=>({width:innerWidth,scroll:document.documentElement.scrollWidth,cards:[...document.querySelectorAll('.office-calendar-layout>article')].map(a=>[a.clientWidth,a.scrollWidth])}));
  const checkGeometry=async()=>{const g=await geometry();assert.equal(g.scroll,g.width,JSON.stringify(g));assert.ok(g.cards.every(([w,sw])=>sw<=w+1),JSON.stringify(g));};
  const capture=async(name)=>{const dir=process.env.STUDIO_BOOKING_REFLOW_CAPTURE_DIR;if(dir){await fs.mkdir(dir,{recursive:true});await p.screenshot({path:path.join(dir,name+'.png'),fullPage:true});}};
  for(const width of [320,360,390,768,1440]){
    await p.setViewportSize({width,height:844});await keyboardOpen();
    const f=await focus();assert.ok(f.heading&&f.visible&&f.inView&&f.outline!=='none','opening a booking with Enter must focus its heading after inert release: '+JSON.stringify(f));
    await checkGeometry();
    assert.equal(await field('ceremony').inputValue(),label);
    assert.equal(await field('starts').inputValue(),'2031-02-01T12:00');
    assert.equal(await field('ends').inputValue(),'2031-02-01T13:00');
    assert.equal(await field('timeZone').inputValue(),'Asia/Kolkata');
    assert.match(await field('terms').inputValue(),/^Fictional agreed terms/);
    assert.equal(await field('crew').isChecked(),true);
    assert.match(await el('.office-booking-details').innerText(),/Asia\/Kolkata/);
    assert.match(await el('.office-history').innerText(),/Ceremony start: 2031-02-01 12:00 Asia\/Kolkata/);
    await capture('calendar-'+width);
    await p.keyboard.press('Tab');assert.equal(await p.evaluate(()=>document.activeElement?.getAttribute('name')),'ceremony');
  }
  // Explicit controlled text enlargement on existing rendered calendar subtree; not browser zoom or physical AT.
  await p.setViewportSize({width:320,height:844});
  await p.evaluate(()=>{const items=[...document.querySelectorAll('.office-calendar-layout *')].map(e=>[e,parseFloat(getComputedStyle(e).fontSize)]);for(const [e,size] of items)e.style.fontSize=size*2+'px';});
  await checkGeometry();await capture('calendar-320-text-200');
  // User declines discarding a dirty draft: restore opener, keep the exact draft, no history read.
  await field('terms').fill('Keep this unsubmitted draft');const before=reads;
  p.once('dialog',d=>d.dismiss());await keyboardOpen();
  assert.equal(reads,before);assert.equal(await field('terms').inputValue(),'Keep this unsubmitted draft');
  assert.equal(await opener.evaluate(e=>e===document.activeElement),true);
  // The user explicitly accepts discarding and then moves focus outside the office while history is pending.
  const waiting=new Promise(resolve=>started=resolve);hold=true;p.once('dialog',d=>d.accept());await opener.focus();await p.keyboard.press('Enter');await waiting;
  const account=el('a.studio-rail-account');await account.focus();resume();await settled();await frames();
  assert.equal(await account.evaluate(e=>document.activeElement===e),true,'do not steal outside focus');
  assert.match(await field('terms').inputValue(),/^Fictional agreed terms/);
  // A transient history read failure leaves the existing authorized editor and returns focus to the opener.
  unavailable=true;await keyboardOpen();
  assert.equal(await opener.evaluate(e=>e===document.activeElement),true);
  assert.equal(await el("#message").innerText(),"Fixture history unavailable");
  assert.match(await field("terms").inputValue(),/^Fictional agreed terms/);
  // Authorization failure clears the private editor and must not restore a hidden or detached focus target.
  deny=true;await keyboardOpen();assert.equal(await el('#editor').count(),0);assert.equal(await el('.office-booking-open').count(),0);
  assert.equal(await p.evaluate(()=>!!document.activeElement?.closest("#editor,#agenda")),false);
  assert.equal(writes,1);assert.equal((await db.prepare("SELECT COUNT(*) AS n FROM photo_booking_history WHERE studio_id='primary'").first()).n,1);
  assert.deepEqual(errors,[]);
 }finally{await browser?.close();await worker?.dispose();}
});
