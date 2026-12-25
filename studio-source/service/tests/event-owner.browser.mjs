import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {readFileSync} from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {execFileSync} from 'node:child_process';
import {crc32,deflateSync} from 'node:zlib';
import {randomUUID} from 'node:crypto';
import {build} from 'esbuild';
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
import {createRequire} from 'node:module';
const {chromium}=createRequire(import.meta.url)('playwright');
const svc=fileURLToPath(new URL('..',import.meta.url)),root=path.resolve(svc,'../..');
const owner='fixture-event-owner',other='fixture-event-other-owner',guest='fixture-guest-one',guest2='fixture-guest-two',staff='fixture-staff',emptyOwner='fixture-empty-owner';
const sid='fixture-event-studio',otherSid='fixture-other-studio',name='events-fixture';
const title='ಕನ್ನಡ ವಿವಾಹ · Fictional wedding weekend and family reception';
const proofIds=['fixture-proof-1','fixture-proof-2','fixture-proof-3','fixture-pending-4'];
function png(i){
 const chunk=(kind,data)=>{const content=Buffer.concat([Buffer.from(kind),data]),n=Buffer.alloc(4),crc=Buffer.alloc(4);n.writeUInt32BE(data.length);crc.writeUInt32BE(crc32(content));return Buffer.concat([n,content,crc]);};
 const hdr=Buffer.alloc(13);hdr.writeUInt32BE(120,0);hdr.writeUInt32BE(90,4);hdr[8]=8;hdr[9]=2;
 const raw=Buffer.concat(Array.from({length:90},(_,y)=>Buffer.from([0,...Array.from({length:120},(_,x)=>[40+i*40+(x%25),70+(y%45),100+i*20]).flat()])));
 return Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),chunk('IHDR',hdr),chunk('IDAT',deflateSync(raw)),chunk('IEND',Buffer.alloc(0))]);
}
const statements=p=>JSON.parse(execFileSync('python3',['-c','import sqlite3,sys,json\nout=[];s=""\nfor l in sys.stdin:\n s+=l\n if sqlite3.complete_statement(s):out.append(s.strip());s=""\nassert not s.strip();print(json.dumps(out))'],{input:readFileSync(path.join(svc,p)),encoding:'utf8'}));
async function migrate(db,files){for(const f of files)for(const q of statements(f))await db.prepare(q).run();}
async function fixture(t){
 const bundle=await build({stdin:{contents:"import {createPhotoStudioWorker} from './worker.mjs';import {guestPilot} from './guest-pilot.mjs';export default createPhotoStudioWorker({guestPilot});",resolveDir:svc},bundle:true,platform:'browser',format:'esm',write:false});
 const worker=new Miniflare(convertV4MiniflareOptions({host:'127.0.0.1',workers:[
  {name,compatibilityDate:'2026-12-10',modules:true,script:bundle.outputFiles[0].text,d1Databases:['DB'],r2Buckets:['PROOFS'],bindings:{STUDIO_GUEST_PILOT:'enabled',AUTH_ORIGIN:'https://fixture.invalid',STUDIO_ENV:'isolated-test'},serviceBindings:{IDENTITY(req){const actor=req.headers.get('cookie')?.match(/(?:^|;\s*)fixture=([^;]+)/)?.[1];return Response.json([owner,other,guest,guest2,staff,emptyOwner].includes(actor)?{user:{id:actor,emailVerified:true},session:{userId:actor,expiresAt:new Date(Date.now()+3600000).toISOString()}}:null);}},outboundService:'offline'},
  {name:'offline',compatibilityDate:'2026-12-10',modules:true,script:'export default{fetch(){return new Response(null,{status:503})}}'}
 ]}));
 const db=await worker.getD1Database('DB',name),bucket=await worker.getR2Bucket('PROOFS',name);
 await migrate(db,['migrations/0001_photo_studio.sql','migrations/0002_private_review.sql']);
 for(const [id,actor,label] of [[sid,owner,'Fictional Event Studio'],[otherSid,other,'Other private fixture studio'],['fixture-empty-studio',emptyOwner,'Empty fictional Studio']]){
  await db.prepare('INSERT INTO photo_verified_purchases VALUES(?,?,1)').bind('synthetic-purchase-'+id,actor).run();
  await db.prepare('INSERT INTO photo_studios VALUES(?,?,?,?,?,?)').bind(id,label,'synthetic-purchase-'+id,actor,'fixture','fixture').run();
  await db.prepare('INSERT INTO photo_studio_memberships VALUES(?,?,1,?,?)').bind(id,actor,'fixture','fixture').run();
 }
 await db.prepare('INSERT INTO photo_studio_memberships VALUES(?,?,1,?,?)').bind(sid,staff,'fixture','fixture').run();
 await migrate(db,['migrations/0003_owner_activation.sql','proposed/0004_studio_requests.sql','proposed/0005_booking_history.sql','proposed/0006_studio_operations.sql','proposed/0007_guest.sql']);
 const origin=(await worker.ready).origin;
 const req=(actor,url,{method='GET',body,png:bytes,context=actor}={})=>fetch(origin+url,{method,headers:{cookie:'fixture='+actor,origin,...(context?{'x-studio-context':encodeURIComponent(context)}:{}),...(body?{'content-type':'application/json'}:{}),...(bytes?{'content-type':'image/png'}:{})},...(body?{body:JSON.stringify(body)}:{}),...(bytes?{body:bytes}:{})});
 const json=async(r,status=200)=>{assert.equal(r.status,status,await r.clone().text());return r.json()};
 const post=(actor,url,body,status=201)=>req(actor,url,{method:'POST',body}).then(r=>json(r,status));
 const createGallery=async(actor,studio,withProofs)=>{
  const base='/api/studios/'+studio,client=await post(actor,base+'/clients',{name:'Fictional client'}),project=await post(actor,base+'/projects',{name:'Fictional project',clientId:client.id}),gallery=await post(actor,base+'/galleries',{name:title,projectId:project.id});
  await post(actor,base+'/galleries/'+gallery.id+'/revisions',{expectedVersion:0,items:proofIds.map((assetId,i)=>({assetId,fileName:'synthetic-'+(i+1)+'.png',ceremony:'Reception'}))});
  if(withProofs)for(let i=0;i<3;i++){const r=await req(actor,base+'/galleries/'+gallery.id+'/proofs/'+proofIds[i],{method:'PUT',png:png(i)});assert.equal(r.status,201,await r.text());}
  return gallery;
 };
 const gallery=await createGallery(owner,sid,true),foreignGallery=await createGallery(other,otherSid,false);
 const event=await post(owner,'/api/events',{gallery:gallery.id,version:1,minutes:60});
 const closed=await post(owner,'/api/events',{gallery:gallery.id,version:1,minutes:30});
 await post(owner,'/api/events/'+closed.code+'/close',{},200);
 const expired=await post(owner,'/api/events',{gallery:gallery.id,version:1,minutes:30});
 await db.prepare('UPDATE photo_events SET until=unixepoch()-1 WHERE code=?').bind(expired.code).run();
 const foreign=await post(other,'/api/events',{gallery:foreignGallery.id,version:1,minutes:60});
 for(const actor of [guest,guest2])await post(actor,'/api/events/'+event.code+'/request',{notice:'manual-photo-request-v1'},200);
 const mine=await json(await req(guest,'/api/events/'+event.code+'/mine')),mine2=await json(await req(guest2,'/api/events/'+event.code+'/mine'));
 // A newer gallery revision must not alter the old event's pinned revision.
 await post(owner,'/api/studios/'+sid+'/galleries/'+gallery.id+'/revisions',{expectedVersion:1,items:[{assetId:'fixture-new-proof',fileName:'new-synthetic.png',ceremony:'Reception'}]});
 const newProof=await req(owner,'/api/studios/'+sid+'/galleries/'+gallery.id+'/proofs/fixture-new-proof',{method:'PUT',png:png(4)});assert.equal(newProof.status,201,await newProof.text());
 const browser=await chromium.launch({executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE||undefined,args:['--no-sandbox','--disable-dev-shm-usage','--renderer-process-limit=2']});
 const errors=[],outside=[];
 async function visit(actor=owner,width=390,pathName='/desk/events/'){
  const context=await browser.newContext({viewport:{width,height:850},reducedMotion:'reduce'});await context.addCookies([{name:'fixture',value:actor,url:origin}]);
  await context.route('**/*',r=>{const u=new URL(r.request().url());if(u.origin!==origin&&u.protocol!=='blob:'&&u.protocol!=='data:'){outside.push(u.origin);return r.abort();}if(u.pathname==='/brand/brand-symbol.webp')return r.fulfill({status:200,contentType:'image/webp',path:path.join(root,'public/brand/brand-symbol.webp')});return r.continue();});
  const page=await context.newPage();page.setDefaultTimeout(8000);page.on('pageerror',e=>errors.push(e.message));page.on('dialog',d=>d.accept());await page.goto(origin+pathName);return page;
 }
 t.after(async()=>{await browser.close();await worker.dispose();assert.deepEqual(outside,[]);assert.deepEqual(errors,[]);});
 return {db,bucket,origin,req,json,post,visit,event,closed,expired,foreign,gallery,mine,mine2};
}
async function capture(page,prefix,widths=[320,360,390,768,1440]){
 const dir=process.env.STUDIO_EVENT_CAPTURE_DIR;
 if(dir)await fs.mkdir(dir,{recursive:true});
 for(const width of widths){
  await page.setViewportSize({width,height:850});
  await page.evaluate(()=>{document.activeElement?.blur();window.scrollTo(0,0);});
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'document overflow '+prefix+' '+width);
  const outOfBounds=await page.evaluate(()=>[...document.querySelectorAll('main button:not(:disabled),main select,main a.studio-primary,main a.studio-text-action')].filter(el=>!el.closest('[hidden]')).map(el=>{const r=el.getBoundingClientRect();return {label:el.textContent,rect:{x:r.x,y:r.y,width:r.width,height:r.height,right:r.right}};}).filter(({rect:r})=>r.width>0&&(r.height<44||r.x<0||r.right>innerWidth+1)));
  assert.deepEqual(outOfBounds,[],'control bounds '+prefix+' '+width);
  if(width===390){
   const controls=prefix==='event-history'?[page.locator('#event-new-jump'),page.getByRole('button',{name:/Manage event/}).first()]:[page.getByRole('link',{name:'Find a guest request'})];
   for(const control of controls){const box=await control.boundingBox();assert.ok(box&&box.y>=0&&box.y+box.height<=850,'first action outside mobile viewport '+prefix+' '+JSON.stringify(box));}
  }
  if(dir)await page.screenshot({path:path.join(dir,prefix+'-'+width+'.png'),fullPage:true});
 }
}
test('actual optional owner event desk, private manual release and genuine states', {timeout:120000}, async t=>{
 const x=await fixture(t),page=await x.visit();

 const wait=async message=>{await page.getByText(message,{exact:false}).first().waitFor();await page.locator('#event-content:not([inert])').waitFor({state:'attached'});};
 const card=code=>page.locator('.event-card[data-code="'+code+'"]');
 const press=(label)=>page.getByRole('button',{name:label,exact:true}).click();
 await wait("Owner workspace verified");
 await card(x.event.code).waitFor();
 assert.equal(await page.locator('.event-card').count(),3);
 assert.equal(await card(x.foreign.code).count(),0);
 assert.equal(await card(x.event.code).locator('.event-state').textContent(),'Open');
 assert.equal(await card(x.closed.code).locator('.event-state').textContent(),'Closed');
 assert.equal(await card(x.expired.code).locator('.event-state').textContent(),'Expired');
 assert.deepEqual(await card(x.event.code).locator('.event-metrics>div').evaluateAll(nodes=>nodes.map(n=>[...n.children].map(child=>[child.tagName,child.textContent]))),[[['DT','Proof records'],['DD','3 / 4']],[['DT','Active requests'],['DD','2']],[['DT','Visible grants'],['DD','0']]]);
 assert.match(await card(x.event.code).innerText(),/Latest gallery revision 2 is separate/);
 assert.equal(await page.locator('#event-gallery option:checked').getAttribute('value'),x.gallery.id);
 assert.match(await page.locator('#event-gallery option:checked').textContent(),/v2$/);
 await capture(page,'event-history');await page.route('**/api/events?historyState=closed',r=>r.abort('failed'),{times:1});await page.locator('#event-filter').selectOption('closed');await wait('Connection or response unavailable.');assert.equal(await page.locator('#event-filter').inputValue(),'');assert.equal(await page.locator('.event-card').count(),3);await page.setViewportSize({width:390,height:850});await page.getByRole('button',{name:'New event',exact:true}).click();assert.equal(await page.locator('#create-title').evaluate(e=>document.activeElement===e),true);
 await page.locator('#event-filter').selectOption('closed');await wait('Event records refreshed.');
 assert.equal(await page.locator('.event-card').count(),1);assert.equal(await card(x.closed.code).count(),1);
 await page.locator('#event-filter').selectOption('');await wait('Event records refreshed.');
 await card(x.event.code).getByRole('button',{name:/Manage event/}).click();
 await page.getByRole('img',{name:'Event QR'}).waitFor();await wait('No request selected.');await page.getByRole('link',{name:'Find a guest request'}).click();assert.equal(await page.locator('#event-guest-request').evaluate(e=>document.activeElement===e),true);
 assert.equal(await page.getByLabel('Guest request code').inputValue(),'');
 assert.equal(await page.locator('.event-proof').count(),0);
 assert.equal((await x.req(other,'/api/events/'+x.event.code+'/manage?explicit=1')).status,404);
 assert.equal((await x.req(staff,'/api/events/'+x.event.code+'/manage?explicit=1')).status,404);
 assert.equal((await x.req(owner,'/api/events',{context:'wrong-account'})).status,403);
 const explicit=await x.json(await x.req(owner,'/api/events/'+x.event.code+'/manage?explicit=1'));assert.equal(explicit.ticket,null);assert.deepEqual(explicit.assets,[]);
 const invalidHistory=await x.req(owner,'/api/events?historyState=open&historyState=expired');assert.equal(invalidHistory.status,400);
 const guestPage=await x.visit(guest,390,'/photos/#'+x.event.code);
 await guestPage.getByText('No photos have been released yet.',{exact:false}).waitFor();
 await page.getByLabel('Guest request code').fill(randomUUID());await press('Find request');await wait('No active request matches that code.');
 assert.equal(await page.locator('.event-proof').count(),0);
 await page.getByLabel('Guest request code').fill(x.mine.request.ticket);await press('Find request');
 await wait('Request '+x.mine.request.ticket);
 await page.waitForFunction(()=>document.querySelectorAll('.event-proof-frame img').length===3&&[...document.querySelectorAll('.event-proof-frame img')].every(img=>img.complete&&img.naturalWidth===120));
 assert.equal(await page.locator('.event-proof').count(),3);assert.equal(await page.locator('[data-asset=fixture-new-proof]').count(),0);
 assert.match(await page.locator('[data-asset=fixture-proof-1]').innerText(),/synthetic-1.png/);
 assert.equal(await page.getByRole('button',{name:'Release '+proofIds[0]}).isDisabled(),true);
 await capture(page,'event-request-before-verification');
 await page.getByRole('checkbox',{name:'I verified this request code directly with the guest.'}).check();
 // Typed but unsubmitted guest code must never leave old release actions usable.
 await page.getByLabel('Guest request code').fill(x.mine2.request.ticket);
 await wait('Request code changed.');
 assert.equal(await page.getByRole('button',{name:'Release '+proofIds[0]}).isVisible(),false);
 await page.getByLabel('Guest request code').fill(x.mine.request.ticket);
 assert.equal(await page.getByRole('button',{name:'Release '+proofIds[0]}).isDisabled(),true);
 await page.getByRole('checkbox',{name:'I verified this request code directly with the guest.'}).check();
 const releaseOne=page.getByRole('button',{name:'Release '+proofIds[0]});
 await page.getByRole('checkbox',{name:'Allow download of '+proofIds[0]}).check();
 await releaseOne.click();
 await wait("Proof release saved.");
 let grants=await x.db.prepare('SELECT * FROM photo_guest_releases WHERE ticket=?').bind(x.mine.request.ticket).all();
 assert.equal(grants.results.length,1);assert.equal(grants.results[0].asset,proofIds[0]);assert.equal(grants.results[0].download,1);
 let mine=await x.json(await x.req(guest,'/api/events/'+x.event.code+'/mine'));assert.deepEqual(mine.photos.map(p=>p.asset),[proofIds[0]]);
 const mine2=await x.json(await x.req(guest2,'/api/events/'+x.event.code+'/mine'));assert.deepEqual(mine2.photos,[]);
 assert.equal((await x.req(guest2,'/api/events/'+x.event.code+'/view/'+proofIds[0])).status,404);
 assert.equal((await x.req(guest,'/api/events/'+x.event.code+'/download/'+proofIds[0])).status,200);
 await guestPage.getByRole('button',{name:'Refresh access'}).click();await guestPage.getByRole('button',{name:'Download '+proofIds[0]}).waitFor();
 await capture(page,'event-manage-released');
 await page.getByRole('button',{name:'Disable download '+proofIds[0]}).click();await wait('Download permission disabled.');
 assert.equal((await x.req(guest,'/api/events/'+x.event.code+'/download/'+proofIds[0])).status,404);
 assert.equal((await x.req(guest,'/api/events/'+x.event.code+'/view/'+proofIds[0])).status,200);
 // If stored bytes disappear, owner can still revoke an actual prior grant.
 const missing=await x.db.prepare('SELECT storage_key FROM photo_proofs WHERE asset_id=? AND gallery_id=?').bind(proofIds[0],x.gallery.id).first();
 await x.bucket.delete(missing.storage_key);
 await press('Refresh access');await wait('Event access refreshed.');
 await page.locator('[data-asset='+proofIds[0]+']').getByText('Proof unavailable.',{exact:false}).waitFor();
 await page.getByRole('button',{name:'Suppress '+proofIds[0]}).click();await wait('Proof access suppressed.');
 mine=await x.json(await x.req(guest,'/api/events/'+x.event.code+'/mine'));assert.deepEqual(mine.photos,[]);
 // A real committed release whose response is lost must not be repeated.
 await page.getByRole('checkbox',{name:'I verified this request code directly with the guest.'}).check();
 await page.route('**/api/events/'+x.event.code+'/release',async route=>{const r=await route.fetch();assert.equal(r.status(),200);await route.abort('failed');},{times:1});
 await page.getByRole('button',{name:'Release '+proofIds[1]}).click();await wait('Could not confirm this change.');
 grants=await x.db.prepare('SELECT * FROM photo_guest_releases WHERE ticket=?').bind(x.mine.request.ticket).all();assert.equal(grants.results.length,2);assert.equal(grants.results.find(g=>g.asset===proofIds[1]).download,0);
 await press('Refresh access');await wait('Event access refreshed.');
 assert.equal(await page.locator('[data-asset='+proofIds[1]+']').getByText('View only',{exact:true}).isVisible(),true);
 assert.equal(await page.getByRole('button',{name:'Release '+proofIds[1]}).count(),0);
 await x.post(guest,'/api/events/'+x.event.code+'/withdraw',{},200);
 await press('Refresh access');await wait('No active request matches that code.');
 assert.equal(await page.locator('.event-proof').count(),0);
 assert.equal((await x.req(guest,'/api/events/'+x.event.code+'/view/'+proofIds[1])).status,404);
 await press('Close event');await wait('Event closed.');
 assert.equal(await card(x.event.code).locator('.event-state').textContent(),'Closed');
 assert.equal(await page.getByRole('img',{name:'Event QR'}).count(),0);
 assert.equal((await x.req(guest2,'/api/events/'+x.event.code+'/view/'+proofIds[1])).status,404);
 // A committed create with lost acknowledgement is not automatically replayed.
 const before=(await x.db.prepare('SELECT count(*) n FROM photo_events WHERE owner=?').bind(owner).first()).n;
 await page.locator('#event-minutes').fill('45');
 await page.route('**/api/events',async route=>{if(route.request().method()!=='POST')return route.continue();const r=await route.fetch();assert.equal(r.status(),201);await route.abort('failed');},{times:1});
 await press('Create event');await wait('Could not confirm event creation.');
 assert.equal(await page.locator('#event-create-button').isDisabled(),true);
 assert.equal((await x.db.prepare('SELECT count(*) n FROM photo_events WHERE owner=?').bind(owner).first()).n,before+1);
 await press('Refresh access');await wait('Owner workspace verified.');
 assert.equal(await page.locator('.event-card[data-code]').count(),4);
 const created=await x.db.prepare('SELECT code,version FROM photo_events WHERE owner=? AND closed=0 AND until>unixepoch()').bind(owner).first();assert.equal(created.version,2);
 assert.equal(await card(created.code).locator('.event-metrics>div').first().locator('dd').textContent(),'1 / 1');
 assert.equal((await x.db.prepare('SELECT count(*) n FROM photo_events WHERE owner=?').bind(owner).first()).n,before+1);
 // An event expiring during a managed session clears its QR and controls.
 await x.db.prepare('UPDATE photo_events SET until=unixepoch()+5 WHERE code=?').bind(created.code).run();
 await card(created.code).getByRole('button',{name:/Manage event/}).click();
 await page.getByRole('img',{name:'Event QR'}).waitFor();
 await page.waitForFunction(id=>!document.querySelector('#event-manage img')&&[...document.querySelectorAll('.event-card')].some(r=>r.dataset.code===id&&r.querySelector('.event-state').textContent==='Expired'),created.code,{timeout:12000});
 // Page the actual persistent ledger, preserving the status filter and no duplicates.
 await x.db.batch(Array.from({length:27},(_,i)=>x.db.prepare('INSERT INTO photo_events(code,studio_id,gallery_id,version,owner,until) VALUES(?,?,?,?,?,unixepoch()-?)').bind(randomUUID(),sid,x.gallery.id,1,owner,i+1)));
 await page.locator('#event-filter').selectOption('expired');await wait('Event records refreshed.');
 assert.equal(await page.locator('.event-card').count(),25);
 await press('Load earlier events');await wait('Earlier event records loaded.');
 assert.equal(await page.locator('.event-card').count(),29);
 const ids=await page.locator('.event-card').evaluateAll(nodes=>nodes.map(n=>n.dataset.code));assert.equal(new Set(ids).size,29);
 assert.equal(await page.getByRole('button',{name:'Load earlier events'}).isVisible(),false);
 // Recheck same-browser account changes and revocation; no stale owner cards/ticket.
 await page.context().addCookies([{name:'fixture',value:other,url:x.origin}]);
 await press('Refresh access');await wait('Owner workspace verified.');
 assert.equal(await card(x.foreign.code).count(),1);assert.equal(await card(x.event.code).count(),0);
 assert.equal(await page.locator('#event-minutes').inputValue(),'');
 const empty=await x.visit(emptyOwner);await empty.getByText('Save a gallery revision in the gallery desk before creating an event.',{exact:false}).waitFor();assert.equal(await empty.locator('#event-create-button').isVisible(),false);
 const inactive=await x.visit(staff);await inactive.getByText('Event releases require an active Studio owner account.',{exact:false}).waitFor();
 const signedOut=await x.visit('no-account');await signedOut.getByRole('link',{name:'Sign in to your account'}).waitFor();
 const active=await x.post(owner,'/api/events',{gallery:x.gallery.id,version:2,minutes:60});assert.equal((await x.req(owner,'/api/events/'+active.code+'/manage?explicit=1')).status,200);
 await x.db.prepare('UPDATE photo_studio_memberships SET active=0 WHERE studio_id=? AND subject=?').bind(sid,owner).run();
 const revoked=await x.visit(owner);await revoked.getByText('Event releases require an active Studio owner account.',{exact:false}).waitFor();
 assert.equal((await x.req(owner,'/api/events/'+active.code+'/manage?explicit=1')).status,404);
});

test('existing optional feature remains hidden when flag is off',async()=>{
 const {createPhotoStudioWorker}=await import('../worker.mjs'),{guestPilot}=await import('../guest-pilot.mjs');
 const studio=createPhotoStudioWorker({guestPilot});
 for(const route of ['/desk/events/','/desk/events/app.js','/desk/events/style.css','/photos/','/photos/app.js']){
  const response=await studio.fetch(new Request('https://fixture.invalid'+route),{STUDIO_GUEST_PILOT:'disabled'});
  assert.equal(response.status,404,route);
 }
});

test('keyboard focus follows the opened event and returns to its history card',{timeout:120000},async t=>{
 const x=await fixture(t),page=await x.visit(owner,390);
 const settled=()=>page.waitForFunction(()=>!document.querySelector('#event-content').hidden&&!document.querySelector('#event-content').inert);
 await page.getByText('Owner workspace verified',{exact:false}).waitFor();await settled();
 assert.equal(await page.evaluate(()=>document.activeElement===document.body),true,'automatic initialization must not move focus');
 const status=page.getByLabel('Status');
 await status.focus();await status.selectOption('closed');await settled();
 assert.equal(await status.evaluate(e=>document.activeElement===e),true,'status filter keeps keyboard context');
 await status.selectOption('');await settled();
 const card=page.locator('.event-card[data-code="'+x.event.code+'"]');
 const open=card.getByRole('button',{name:/Manage event/});
 // A recoverable read failure must leave the keyboard on its still-visible retry action.
 await page.route('**/api/events/'+x.event.code+'/manage?*',r=>r.fulfill({status:503,contentType:'application/json',body:'{}'}),{times:1});
 await open.focus();await open.press('Enter');await page.getByText('Connection or response unavailable.',{exact:false}).waitFor();await settled();
 assert.equal(await open.isVisible(),true);assert.equal(await open.isEnabled(),true);
 assert.equal(await open.evaluate(e=>document.activeElement===e),true,'failed read restores keyboard focus to the retry action');
 await open.press('Enter');await page.getByRole('img',{name:'Event QR'}).waitFor();await settled();
 const title=page.locator('#event-manage .event-panel h2').first();
 assert.equal(await title.evaluate(e=>document.activeElement===e),true,'keyboard focus must reach the opened event heading after inert is lifted');
 const back=page.getByRole('button',{name:'All events',exact:true});
 await back.focus();await back.press('Enter');await open.waitFor();await settled();
 assert.equal(await open.evaluate(e=>document.activeElement===e),true,'keyboard focus must return to exact event card');
 const visibleFocus=el=>el.evaluate(e=>{const r=e.getBoundingClientRect();return document.activeElement===e&&r.width>0&&r.height>0&&r.top>=0&&r.left>=0&&r.bottom<=innerHeight&&r.right<=innerWidth+1;});
 for(const w of [320,360,390,768,1440]){
  await page.setViewportSize({width:w,height:850});
  await open.focus();await open.press('Enter');await page.getByRole('img',{name:'Event QR'}).waitFor();await settled();
  assert.equal(await visibleFocus(title),true,'opened heading focus in viewport '+w);
  const returnButton=page.getByRole('button',{name:'All events',exact:true});await returnButton.focus();await returnButton.press('Enter');await open.waitFor();await settled();
  assert.equal(await visibleFocus(open),true,'restored exact action focus in viewport '+w);
 }
 await page.setViewportSize({width:390,height:850});
 await open.press('Enter');await page.getByRole('img',{name:'Event QR'}).waitFor();await settled();
 await page.getByLabel('Guest request code').fill(x.mine.request.ticket);await page.getByRole('button',{name:'Find request'}).focus();await page.getByRole('button',{name:'Find request'}).press('Enter');
 await page.getByText('Proofs from revision 1',{exact:true}).waitFor();await settled();
 const proof=page.getByRole('heading',{name:'Proofs from revision 1'});
 assert.equal(await proof.evaluate(e=>document.activeElement===e),true,'keyboard focus must reach proof heading after lookup');
 // If someone moves to another visible control during an asynchronous read,
 // the completion must not pull their focus back into the workspace.
 await page.getByRole('button',{name:'All events',exact:true}).click();await open.waitFor();await settled();
 let release,started;const gate=new Promise(r=>release=r),requestStarted=new Promise(r=>started=r);
 await page.route('**/api/events/'+x.event.code+'/manage?*',async r=>{started();await gate;return r.continue();},{times:1});
 await open.focus();await open.press('Enter');await requestStarted;
 const account=page.getByRole('link',{name:'My Shubhavele account'});
 await account.focus();release();await page.getByRole('img',{name:'Event QR'}).waitFor();await settled();
 assert.equal(await account.evaluate(e=>document.activeElement===e),true,'completion must not steal focus from unrelated navigation');
 const close=page.getByRole('button',{name:'Close event',exact:true});await close.focus();await close.press('Enter');
 await page.getByText('Event closed.',{exact:true}).waitFor();await settled();
 assert.equal(await page.locator('#event-list-heading').evaluate(e=>document.activeElement===e),true,'closed record has no action; focus falls back to history heading');
 assert.equal(await card.locator('.event-state').textContent(),'Closed');
});

test('connected event creation setup preserves exact revision and unsaved minutes on refresh',{timeout:120000},async t=>{
 const x=await fixture(t),page=await x.visit(owner,390),el=s=>page.locator(s);
 const settled=()=>page.waitForFunction(()=>!document.querySelector('#event-content').hidden&&!document.querySelector('#event-content').inert);
 const refresh=async()=>{await page.getByRole('button',{name:'Refresh access'}).click();await settled();};
 await page.getByText('Owner workspace verified',{exact:false}).waitFor();await settled();
 assert.equal(await el('#event-gallery').inputValue(),x.gallery.id);assert.match(await el('#event-gallery option:checked').textContent(),/v2$/);
 await el('#event-minutes').fill('35');
 const captures=process.env.STUDIO_EVENT_CAPTURE_DIR;if(captures){await fs.mkdir(captures,{recursive:true});for(const width of [320,360,390,768,1440]){await page.setViewportSize({width,height:850});await page.screenshot({path:path.join(captures,'event-setup-'+width+'.png'),fullPage:true});}}
 await x.post(owner,'/api/studios/'+sid+'/galleries/'+x.gallery.id+'/revisions',{expectedVersion:2,items:[{assetId:'fixture-new-proof',fileName:'new-synthetic.png',ceremony:'Reception'}]});
 await refresh();
 assert.equal(await el('#event-gallery').inputValue(),'','refresh must not silently select a different pinned revision');
 assert.equal(await el('#event-minutes').inputValue(),'35','same-account unsaved minutes remain available');
 assert.equal(await el('#event-gallery').getAttribute('aria-invalid'),'true');
 assert.match(await el('#event-gallery-error').innerText(),/changed or is no longer available/);
 const count=async()=> (await x.db.prepare('SELECT count(*) n FROM photo_events WHERE owner=?').bind(owner).first()).n;
 const before=await count(),create=page.getByRole('button',{name:'Create event',exact:true});
 await create.click();assert.equal(await el('#event-gallery').evaluate(e=>document.activeElement===e),true);assert.equal(await count(),before);
 await el('#event-gallery').selectOption(x.gallery.id);assert.match(await el('#event-gallery option:checked').textContent(),/v3$/);
 assert.equal(await el('#event-gallery-error').isVisible(),false);
 const link=new URL(await el('#event-open-gallery').getAttribute('href'),x.origin);
 assert.equal(link.searchParams.get('gallery'),x.gallery.id);
 assert.equal(link.searchParams.get('project'),(await x.db.prepare('SELECT project_id FROM photo_galleries WHERE id=?').bind(x.gallery.id).first()).project_id);
 await el('#event-minutes').fill('0');await create.click();
 assert.equal(await el('#event-minutes').evaluate(e=>document.activeElement===e),true);
 assert.equal(await el('#event-minutes').getAttribute('aria-invalid'),'true');
 assert.match(await el('#event-minutes-error').innerText(),/whole number from 1 to 1440/);
 assert.equal(await count(),before);
 if(captures){for(const width of [320,360,390,768,1440]){await page.setViewportSize({width,height:850});await el('#event-minutes').focus();assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));await page.screenshot({path:path.join(captures,'event-validation-'+width+'.png'),fullPage:true});await page.screenshot({path:path.join(captures,'event-validation-viewport-'+width+'.png')});}}
 await page.setViewportSize({width:390,height:850});await el('#event-minutes').fill('45');
 assert.equal(await el('#event-minutes-error').isVisible(),false);
 assert.match(await el('#event-draft-state').innerText(),/Unsaved setup/);
 // Clear setup is deliberate; cancel keeps exact form contents, confirm creates no event.
 page.removeAllListeners('dialog');page.once('dialog',d=>d.dismiss());
 await page.getByRole('button',{name:'Clear setup'}).click();
 assert.equal(await el('#event-minutes').inputValue(),'45');assert.equal(await el('#event-gallery').inputValue(),x.gallery.id);
 page.once('dialog',d=>d.accept());await page.getByRole('button',{name:'Clear setup'}).click();
 assert.equal(await el('#event-minutes').inputValue(),'');assert.equal(await el('#event-gallery').inputValue(),'');assert.equal(await count(),before);
 // Another saved revision can change between selecting and submitting.
 await el('#event-gallery').selectOption(x.gallery.id);await el('#event-minutes').fill('25');
 await x.post(owner,'/api/studios/'+sid+'/galleries/'+x.gallery.id+'/revisions',{expectedVersion:3,items:[{assetId:'fixture-new-proof',fileName:'new-synthetic.png',ceremony:'Reception'}]});
 page.on('dialog',d=>d.accept());await create.click();
 await page.getByText('Event creation was not accepted.',{exact:false}).waitFor();await settled();
 assert.equal(await el('#event-create-button').isDisabled(),true);assert.equal(await count(),before);
 await refresh();assert.equal(await el('#event-gallery').inputValue(),'');assert.equal(await el('#event-minutes').inputValue(),'25');
 await el('#event-gallery').selectOption(x.gallery.id);assert.match(await el('#event-gallery option:checked').textContent(),/v4$/);
 // Successful create receipt is exact even when the following authorized list read fails.
 let receipt=null,breakRead=false;
 await page.route('**/api/events',async r=>{
  if(r.request().method()==='POST'){const res=await r.fetch();assert.equal(res.status(),201);receipt=(await res.json()).code;breakRead=true;return r.fulfill({response:res});}
  if(breakRead){breakRead=false;return r.fulfill({status:503,contentType:'application/json',body:'{}'});}
  return r.continue();
 });
 await create.click();await page.getByText('Event created. Refresh access to read it back',{exact:false}).waitFor();
 await page.waitForFunction(()=>!document.querySelector('#event-content').inert);
 assert.equal(await count(),before+1);assert.ok(receipt);
 await page.getByRole('button',{name:'Refresh access'}).click();await settled();
 await page.getByRole('img',{name:'Event QR'}).waitFor();await settled();
 assert.match(await page.locator('#event-manage').innerText(),new RegExp(receipt.slice(0,8)));
 assert.equal(await count(),before+1);
 // A contextual close can be canceled without a write, then confirmed once.
 const close=page.getByRole('button',{name:'Close event',exact:true});
 page.removeAllListeners('dialog');page.once('dialog',async d=>{assert.match(d.message(),/revision 4/);await d.dismiss();});
 await close.focus();await close.press('Enter');assert.equal(await close.isVisible(),true);
 assert.equal((await x.db.prepare('SELECT closed FROM photo_events WHERE code=?').bind(receipt).first()).closed,0);
 page.once('dialog',d=>d.accept());await close.press('Enter');await page.getByText('Event closed.',{exact:true}).waitFor();await settled();
 assert.equal((await x.db.prepare('SELECT closed FROM photo_events WHERE code=?').bind(receipt).first()).closed,1);
 assert.equal(await count(),before+1);
 assert.equal(await el('#event-minutes').inputValue(),'');
});

test('unknown event create acknowledgement remains blocked after same-owner refresh',{timeout:120000},async t=>{
 const x=await fixture(t),page=await x.visit(owner,390),el=s=>page.locator(s);
 const settled=()=>page.waitForFunction(()=>!document.querySelector('#event-content').hidden&&!document.querySelector('#event-content').inert);
 await page.getByText('Owner workspace verified',{exact:false}).waitFor();await settled();
 const count=async()=> (await x.db.prepare('SELECT count(*) n FROM photo_events WHERE owner=?').bind(owner).first()).n;
 const before=await count();
 await el('#event-minutes').fill('45');
 await page.route('**/api/events',async r=>{if(r.request().method()!=='POST')return r.continue();const res=await r.fetch();assert.equal(res.status(),201);await r.abort('failed');},{times:1});
 await page.getByRole('button',{name:'Create event',exact:true}).click();
 await page.getByText('Could not confirm event creation.',{exact:false}).waitFor();await settled();
 assert.equal(await count(),before+1);assert.equal(await el('#event-create-button').isDisabled(),true);
 await page.getByRole('button',{name:'Refresh access'}).click();await settled();
 assert.equal(await el('#event-create-button').isDisabled(),true,'an unknown prior request cannot become retryable just because access refreshed');
 assert.match(await el('#event-create-recovery-text').innerText(),/could not be confirmed/);
 assert.match(await el('#event-create-recovery-text').innerText(),/missing record does not prove/);
 // Only an explicit choice of an exact matching existing record can release the local setup.
 const known=(await x.db.prepare('SELECT code FROM photo_events WHERE owner=? AND version=2 AND closed=0').bind(owner).first()).code;
 const open=code=>page.locator('.event-card[data-code="'+code+'"]').getByRole('button',{name:/Manage event/});
 await open(x.event.code).click();await page.getByRole('img',{name:'Event QR'}).waitFor();await settled();
 assert.equal(await page.getByRole('button',{name:'Use this existing event'}).count(),0,'different pinned revision cannot be used as recovery');
 await page.getByRole('button',{name:'All events'}).click();await settled();
 await open(known).click();await page.getByRole('button',{name:'Use this existing event'}).waitFor();await settled();
 await page.getByRole('button',{name:'Use this existing event'}).click();
 await page.getByText('Using this existing event. The earlier creation was not confirmed',{exact:false}).waitFor();
 assert.equal(await count(),before+1);
 await page.getByRole('button',{name:'All events'}).click();await settled();
 assert.equal(await el('#event-create-button').isEnabled(),true);assert.equal(await el('#event-minutes').inputValue(),'');
 // An interrupted request without an observed local row stays blocked, even after readback.
 await x.post(owner,'/api/studios/'+sid+'/galleries/'+x.gallery.id+'/revisions',{expectedVersion:2,items:[{assetId:'fixture-new-proof',fileName:'new-synthetic.png',ceremony:'Reception'}]});
 await page.getByRole('button',{name:'Refresh access'}).click();await settled();
 await el('#event-gallery').selectOption(x.gallery.id);await el('#event-minutes').fill('30');
 await page.route('**/api/events',r=>r.request().method()==='POST'?r.abort('failed'):r.continue(),{times:1});
 await page.getByRole('button',{name:'Create event',exact:true}).click();await page.getByText('Could not confirm event creation.',{exact:false}).waitFor();await settled();
 assert.equal(await count(),before+1);
 await page.getByRole('button',{name:'Review event history'}).click();await settled();
 assert.equal(await el('#event-create-button').isDisabled(),true);
 assert.equal(await page.locator('.event-card').filter({hasText:'Matches the earlier selected gallery'}).count(),0);
 // A different account must not see this unresolved creation or unsaved minutes.
 await page.context().addCookies([{name:'fixture',value:other,url:x.origin}]);
 await page.getByRole('button',{name:'Refresh access'}).click();await settled();
 assert.equal(await el('#event-create-recovery').isVisible(),false);assert.equal(await el('#event-minutes').inputValue(),'');
 assert.equal(await page.locator('.event-card[data-code="'+known+'"]').count(),0);
});


test('event owner return during a held read masks the old workspace before refreshing current actor',{timeout:120000},async t=>{
 const x=await fixture(t),page=await x.visit(owner,390),el=s=>page.locator(s);
 const settled=()=>page.waitForFunction(()=>!document.querySelector('#event-content').hidden&&!document.querySelector('#event-content').inert);
 await page.getByText('Owner workspace verified',{exact:false}).waitFor();await settled();
 const old=page.locator('.event-card[data-code="'+x.event.code+'"]'),foreign=page.locator('.event-card[data-code="'+x.foreign.code+'"]');
 let release,started;const gate=new Promise(r=>release=r),held=new Promise(r=>started=r);
 await page.route('**/api/events/'+x.event.code+'/manage?*',async r=>{const res=await r.fetch();assert.equal(res.status(),200);started();await gate;await r.fulfill({response:res});},{times:1});
 await old.getByRole('button',{name:/Manage event/}).click();await held;
 await page.context().addCookies([{name:'fixture',value:other,url:x.origin}]);
 await page.evaluate(()=>document.dispatchEvent(new Event('visibilitychange')));
 assert.equal(await el('#event-content').isVisible(),false,'return while a read is pending masks the prior workspace');
 release();await foreign.waitFor();await settled();
 assert.equal(await old.count(),0);assert.equal(await page.getByRole('img',{name:'Event QR'}).count(),0);assert.equal(await el('#event-minutes').inputValue(),'');
});


test('pending confirmed event receipt remains refresh target after opening another event',{timeout:120000},async t=>{
 const x=await fixture(t),page=await x.visit(owner,390),el=s=>page.locator(s);
 const settled=()=>page.waitForFunction(()=>!document.querySelector('#event-content').hidden&&!document.querySelector('#event-content').inert);
 await page.getByText('Owner workspace verified',{exact:false}).waitFor();await settled();
 let receipt=null,breakRead=false,pendingMissing=true;
 await page.route('**/api/events',async r=>{
  if(r.request().method()==='POST'){const res=await r.fetch();assert.equal(res.status(),201);receipt=(await res.json()).code;breakRead=true;return r.fulfill({response:res});}
  if(breakRead){breakRead=false;return r.fulfill({status:503,contentType:'application/json',body:'{}'});}return r.continue();
 });
 await page.route('**/api/events/*/manage?*',async r=>{
  if(pendingMissing&&new URL(r.request().url()).pathname==='/api/events/'+receipt+'/manage'){pendingMissing=false;return r.fulfill({status:404,contentType:'application/json',body:'{}'});}return r.continue();
 });
 await el('#event-minutes').fill('25');await el('#event-create-button').click();
 await page.getByText('Event created. Refresh access to read it back',{exact:false}).waitFor();
 await page.waitForFunction(()=>!document.querySelector('#event-content').inert);
 await page.getByRole('button',{name:'Refresh access'}).click();await settled();
 const prior=page.locator('.event-card[data-code="'+x.event.code+'"]').getByRole('button',{name:/Manage event/});
 await prior.click();await page.getByRole('img',{name:'Event QR'}).waitFor();await settled();
 await page.getByRole('button',{name:'Refresh access'}).click();await settled();
 assert.match(await el('#event-manage').innerText(),new RegExp(receipt.slice(0,8)),'refresh should resolve exact confirmed pending receipt rather than unrelated currently opened event');
});
