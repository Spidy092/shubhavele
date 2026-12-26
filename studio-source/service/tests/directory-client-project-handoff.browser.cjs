// Ordinary local directory/navigation fixture; existing fictional historical
// records only, no provisioning, activation, role or media operation.
const assert=require('node:assert/strict'),fs=require('node:fs/promises'),path=require('node:path');
const {test}=require('node:test'),{Miniflare,convertV4MiniflareOptions}=require('miniflare'),{chromium}=require('playwright');
const svc=path.resolve(__dirname,'..'),actor='fixture-owner';
test('ordinary selected-client directory handoff keeps exact project scope and unsaved work', {timeout:90000}, async()=>{
 let worker,browser;
 try{
  const names=['directory-entry.mjs','worker.mjs','directory-pilot.mjs','review.mjs','images.mjs','recipient.mjs','desk.mjs','owner-activation.mjs','booking-manager-api.mjs','booking-manager-contract.mjs'];
  const modules=await Promise.all(names.map(async p=>({type:'ESModule',path:p,contents:p==='directory-entry.mjs'
    ?"import {createPhotoStudioWorker} from './worker.mjs';import {directoryPilot} from './directory-pilot.mjs';export default createPhotoStudioWorker({directoryPilot});":await fs.readFile(path.join(svc,p),'utf8')})));
  const name='directory-client-fixture',outbound=[];
  worker=new Miniflare(convertV4MiniflareOptions({host:'127.0.0.1',workers:[{name,compatibilityDate:'2026-12-01',modules,d1Databases:['DB'],
    bindings:{STUDIO_DIRECTORY:'enabled',AUTH_ORIGIN:'https://identity.fixture.invalid'},outboundService:'offline',
    serviceBindings:{IDENTITY(req){const sub=req.headers.get('cookie')?.split('=')[1];return Response.json(sub===actor?{user:{id:actor,emailVerified:true},session:{userId:actor,expiresAt:new Date(Date.now()+3600000).toISOString()}}:null)}}},
    {name:'offline',compatibilityDate:'2026-12-01',modules:true,script:'export default {fetch(request,env){return env.CAPTURE.fetch(request)}}',
      serviceBindings:{CAPTURE(request){outbound.push(new URL(request.url).host);return new Response(null,{status:503})}}}]}));
  const db=await worker.getD1Database('DB',name);
  const apply=async file=>{const sql=await fs.readFile(path.join(svc,file),'utf8');
    await db.batch(sql.replace(/^\s*--.*$/gm,'').split(/;[ \t]*(?:\r?\n|$)/).map(s=>s.trim()).filter(Boolean).map(s=>db.prepare(s)));};
  await apply('migrations/0001_photo_studio.sql');
  const insert=(sql,...params)=>db.prepare(sql).bind(...params).run(),stamp='2026-12-24T00:00:00Z';
  // A pre-existing fictional historical Studio record, before 0003 migration;
  // not a new paid purchase, grant, activation or service provisioning.
  await insert('INSERT INTO photo_studios VALUES(?,?,?,?,?,?)','primary','Fictional workspace','historic-reference',actor,'historical-fixture',stamp);
  await insert('INSERT INTO photo_studio_memberships VALUES(?,?,?,?,?)','primary',actor,1,'historical-fixture',stamp);
  for(const [id,label] of [['first','First fictional family'],['second','Second fictional family']])
    await insert('INSERT INTO photo_clients VALUES(?,?,?,?)',id,'primary',label,stamp);
  for(const [id,client,label] of [['p1','first','First project'],['p2','second','Second project'],['p3','second','Another second project']])
    await insert('INSERT INTO photo_projects VALUES(?,?,?,?,?)',id,'primary',client,label,stamp);
  await apply('migrations/0002_private_review.sql');await apply('migrations/0003_owner_activation.sql');await apply('proposed/0010_directory.sql');
  const origin=(await worker.ready).origin;
  browser=await chromium.launch({executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE||undefined,args:['--no-sandbox','--disable-dev-shm-usage','--renderer-process-limit=2']});
  const ctx=await browser.newContext({viewport:{width:390,height:844},timezoneId:'UTC'});await ctx.addCookies([{name:'synthetic',value:actor,url:origin}]);
  await ctx.route('**/brand/brand-symbol.webp',route=>route.fulfill({status:200,contentType:'image/webp',path:path.resolve(svc,'../../public/brand/brand-symbol.webp')}));
  const p=await ctx.newPage(),errors=[],requests=[];p.on('pageerror',e=>errors.push(e.message));p.on('request',r=>{if(new URL(r.url()).origin===origin&&new URL(r.url()).pathname.startsWith('/api/'))requests.push([r.method(),new URL(r.url()).pathname])});
  const settled=()=>p.waitForFunction(()=>!document.querySelector('#directory')?.inert&&!document.querySelector('#directory-retry')?.disabled);
  const directory=async()=>{await p.goto(origin+'/desk/directory/');await p.getByLabel('Record type').waitFor();await settled();await p.getByLabel('Record type').selectOption('client');await settled();};
  const choose=async name=>{await p.getByRole('button',{name,exact:true}).click();await settled();};
  const inspect=async(client,expected)=>{
    await p.locator('#studio-tools').waitFor();
    assert.equal(await p.locator('#studio').inputValue(),'primary');assert.equal(await p.locator('#client').inputValue(),client);
    assert.equal(await p.locator('#project').inputValue(),'');assert.equal(await p.locator('#gallery').inputValue(),'');
    assert.deepEqual(await p.locator('#project option').evaluateAll(xs=>xs.map(x=>x.value).filter(Boolean)),expected);
  };
  await directory();await choose('Second fictional family');
  const view=p.getByRole('link',{name:"View this client's projects",exact:true}),create=p.getByRole('link',{name:"Create a project for this client",exact:true});
  assert.equal(await view.count(),1,'chosen client needs explicit project link');
  assert.equal(await create.count(),1);
  assert.equal(await view.getAttribute('href'),'/desk/?studio=primary&client=second');
  assert.equal(await create.getAttribute('href'),'/desk/?studio=primary&client=second&start=project');
  await p.getByLabel('Private notes').fill('Fictional unsaved note');
  const declined=p.waitForEvent('dialog').then(d=>d.dismiss());await view.click();await declined;
  assert.equal(new URL(p.url()).pathname,'/desk/directory/');assert.equal(await p.getByLabel('Private notes').inputValue(),'Fictional unsaved note');
  const accepted=p.waitForEvent('dialog').then(d=>d.accept());await view.click();await accepted;await p.waitForURL('**/desk/?studio=primary&client=second');await inspect('second',['p2','p3']);
  await directory();await choose('First fictional family');
  assert.equal(await p.getByRole('link',{name:"Create a project for this client",exact:true}).getAttribute('href'),'/desk/?studio=primary&client=first&start=project');
  await p.getByRole('link',{name:"Create a project for this client",exact:true}).click();await inspect('first',['p1']);
  await p.waitForFunction(()=>document.activeElement?.id==='new-project');
  assert.equal((await db.prepare('SELECT COUNT(*) n FROM photo_projects').first()).n,3);
  assert.equal((await db.prepare('SELECT COUNT(*) n FROM photo_directory_cards').first()).n,0);
  assert.ok(requests.every(([method,url])=>method==='GET'&&!/\/(grants|review|couple-approval|media|revisions)(\/|$)/.test(url)),JSON.stringify(requests));
  assert.deepEqual(errors,[]);assert.deepEqual(outbound,[]);
 }finally{await browser?.close();await worker?.dispose();}
});
