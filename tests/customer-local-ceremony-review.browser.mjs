import test from 'node:test';
import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import {readFile,stat} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {resolve,sep} from 'node:path';
import {build} from 'esbuild';
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
import {chromium,expect} from '@playwright/test';
import {readAuthEmail} from '../workers/application/auth-email.mjs';
const root=fileURLToPath(new URL('../',import.meta.url)),origin='https://localhost:8788',dist=resolve(process.env.CUSTOMER_NATIVE_DIST||resolve(root,'dist'));
const deferred=()=>{let resolve;const promise=new Promise(r=>resolve=r);return {promise,resolve};};
async function ddl(db,path){
 let buf='',trigger=false;
 for(const line of (await readFile(resolve(root,path),'utf8')).split(/\r?\n/)){
  if(/^\s*--/.test(line)||!line.trim())continue;
  buf+=line+'\n';if(/CREATE TRIGGER/i.test(line))trigger=true;
  if((trigger&&/\bEND;\s*$/i.test(line))||(!trigger&&/;\s*$/.test(line))){await db.prepare(buf.trim()).run();buf='';trigger=false;}
 }
 assert.equal(buf.trim(),'');
}

test('actual mounted Customer local programme review, confirmed frozen receipt and exact retry',{timeout:180000},async t=>{
 const bindings={APP_ORIGIN:origin,APP_ENV:'development',AUTH_LOCAL_DEV:'true',AUTH_EMAIL_MODE:'capture',
  BETTER_AUTH_SECRET:randomBytes(36).toString('hex'),AUTH_EMAIL_OUTBOX_KEY:randomBytes(36).toString('hex'),
  SHARED_PREVIEW_POLICY:JSON.stringify({scope:'preview',recipientVerification:'verified-email',ownerCounts:true,pendingReserves:true,replacements:false,clock:'issuance',replenish:false}),
  TEST_CUSTOMER_FROZEN_CEREMONY_REVIEW:'local-v1'};
 // Exact normal product entry, not a fixture adapter or fake API.
 const {outputFiles}=await build({entryPoints:[resolve(root,'workers/application/index.mjs')],bundle:true,write:false,platform:'browser',format:'esm',conditions:['workerd','worker','module'],external:['node:*','cloudflare:*']});
 const outgoing=[];let runtime,browser,context,baselineBrowser,baselineContext,hold=null;
 t.after(async()=>{try{hold?.release.resolve();if(context){await Promise.all(context.pages().map(p=>p.close()));await context.unrouteAll({behavior:'wait'});await context.close();}}
 finally{try{await baselineContext?.close();await baselineBrowser?.close();await browser?.close();}finally{await runtime?.dispose();assert.deepEqual(outgoing,[]);}}});
 const worker=(name,env)=>({name,compatibilityDate:'2026-12-10',compatibilityFlags:['nodejs_compat'],modules:[{type:'ESModule',path:'application.mjs',contents:outputFiles[0].text}],bindings:env,
  d1Databases:{DB:'fictional-calendar-app'},r2Buckets:{DRAFTS:'private',PUBLISHED_HTML:'ordinary',PUBLIC_ASSETS:'assets'},outboundService:'deny'});
 runtime=new Miniflare(convertV4MiniflareOptions({cf:false,workers:[worker('app',bindings),worker('off',{...bindings,TEST_CUSTOMER_FROZEN_CEREMONY_REVIEW:''}),
 {name:'deny',compatibilityDate:'2026-12-10',modules:true,script:'export default {fetch(r,e){return e.RECORD.fetch(r)}}',serviceBindings:{RECORD(r){outgoing.push(new URL(r.url).hostname);return new Response(null,{status:502})}}}
 ]}));
 const app=await runtime.getWorker('app'),off=await runtime.getWorker('off'),db=await runtime.getD1Database('DB','app'),drafts=await runtime.getR2Bucket('DRAFTS','app');
 for(const name of ['0001_auth.sql','0002_invitations.sql','0003_payments.sql','0004_publication.sql','0005_hosting.sql','0006_commerce.sql']){
  const sql=await readFile(resolve(root,'workers/application/migrations',name),'utf8');await db.batch(sql.replace(/^\s*--.*$/gm,'').split(';').map(x=>x.trim()).filter(Boolean).map(x=>db.prepare(x)));
 }
 await ddl(db,'tests/fixtures/customer-local-ceremony-review.sql');
 const json=async(r,status)=>{assert.equal(r.status,status,await r.clone().text());return r.json();};
 const post=(path,body,cookie)=>app.fetch(origin+path,{method:'POST',redirect:'manual',headers:{origin,'content-type':'application/json',...(cookie?{cookie}:{})},body:JSON.stringify(body)});
 async function account(label){
  const email='fictional-calendar-'+label+'@example.invalid',password='Fictional-'+randomBytes(20).toString('hex');
  const previous=new Set((await db.prepare("SELECT id FROM auth_email_outbox WHERE purpose='verify'").all()).results.map(x=>x.id));
  await json(await post('/api/auth/sign-up/email',{name:'Fictional '+label,email,password}),200);
  const rows=(await db.prepare("SELECT * FROM auth_email_outbox WHERE purpose='verify'").all()).results.filter(x=>!previous.has(x.id));assert.equal(rows.length,1);
  const mail=await readAuthEmail(bindings,rows[0]);assert.equal(mail.email,email);
  const verify=await app.fetch(mail.url,{redirect:'manual'});assert.ok([302,303].includes(verify.status));await verify.body?.cancel();
  const signed=await post('/api/auth/sign-in/email',{email,password}),
   cookie=signed.headers.getSetCookie().find(x=>/^(?:__Secure-)?better-auth.session_token=/.test(x)).split(';')[0];
  await json(signed,200);const native=await json(await app.fetch(origin+'/api/auth/get-session?disableCookieCache=true',{headers:{cookie}}),200);
  assert.equal(native.user.emailVerified,true);assert.equal(native.session.userId,native.user.id);return {id:native.user.id,cookie,sessionId:native.session.id,email,password};
 }
 const owner=await account('owner'),other=await account('other');
 const created=await json(await post('/api/invitations',{templateId:'naadu'},owner.cookie),201),api='/api/invitations/'+created.id;
 const row=(id,title,enabled=true,date='2030-01-02',time='09:30')=>({id,title,enabled,date,time,timeZone:'Asia/Kolkata',venue:'Fictional hall'});
 const ceremonies=[row('visible-first','Fictional morning ceremony'),row('hidden','Private fixture ceremony',false),
 row('canceled','Fictional canceled ceremony'),row('date-only','Fictional date-only ceremony',true,'2030-01-03','')];
  const saved=await json(await app.fetch(origin+api,{method:'PUT',headers:{origin,cookie:owner.cookie,'content-type':'application/json'},
 body:JSON.stringify({version:created.version,draft:{...created.draft,title:'Fictional frozen invitation',ceremonies}})}),200);

 const base=api+'/ceremony-calendar',planUrl=base+'?draftVersion='+saved.version,ctxFor=who=>({'x-invitation-context':encodeURIComponent(who.id)});
 const get=(path,who=owner,which=app)=>which.fetch(origin+path,{headers:{origin,cookie:who.cookie,...ctxFor(who)}});
 const rows=async table=>(await db.prepare('SELECT * FROM '+table).all()).results;
 const invariants=['invitations','revisions','preview_grants','payment_orders','payment_captures','entitlements','publication_jobs','publication_live','local_frozen_ceremony_calendars'];
 const snapshot=()=>Promise.all(invariants.map(rows));
 assert.equal((await json(await get(api),200)).calendarReview,undefined);
 assert.deepEqual(await json(await get(planUrl),200),{state:'unavailable'});
 browser=await chromium.launch({headless:true,...(process.env.LOCAL_CHROMIUM||process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE?{executablePath:process.env.LOCAL_CHROMIUM||process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE}:{}),
  args:['--no-sandbox','--disable-dev-shm-usage','--mute-audio','--blink-settings=defaultFontSize=32,minimumFontSize=32']});
 context=await browser.newContext({viewport:{width:390,height:844},reducedMotion:'reduce',serviceWorkers:'block'});
 const addCookie=async (who,target=context)=>{const pos=who.cookie.indexOf('=');await target.addCookies([{name:who.cookie.slice(0,pos),value:who.cookie.slice(pos+1),url:origin,httpOnly:true,secure:true,sameSite:'Lax'}]);};
 await addCookie(owner);
 const unexpected=[],outside=[],errors=[],calls=[],postBodies=[],reviewReplies=[];let dropConfirm=false,dropped=null,heldReview=false;
 const routeHandler=async route=>{
  const req=route.request(),u=new URL(req.url()),method=req.method(),p=u.pathname;
  if(u.origin!==origin){outside.push(u.origin);return route.abort();}
  if(['image','media'].includes(req.resourceType())||/\.(?:mp3|wav|ogg|m4a|webm|mp4)$/i.test(p))return route.abort();
  if(p.startsWith('/api/')||p.startsWith('/preview/')){
   if(p.startsWith('/preview/')&&(p!=='/preview/'+created.id+'/'||u.search||method!=='GET')){unexpected.push(method+' '+p);return route.abort();}
   const read=method==='GET'&&(p.startsWith('/api/auth/')||p==='/api/templates'||p==='/api/invitations'||(p==='/api/save-date/capabilities'&&!u.search)||[api,api+'/previews',api+'/orders',api+'/publication',base].includes(p));
   const write=(method==='PUT'&&p===api)||(method==='POST'&&[api+'/previews',base+'/review',base+'/confirm'].includes(p));
   if(p.startsWith('/api/')&&!read&&!write){unexpected.push(method+' '+p);return route.abort();}
   const headers=new Headers(await req.allHeaders());headers.set('origin',origin);
   const response=await app.fetch(req.url(),{method,headers,body:req.postDataBuffer()||undefined,redirect:'manual'});
   const body=Buffer.from(await response.arrayBuffer());calls.push({p,method,status:response.status});
   if(method==='POST'&&p.startsWith(base))postBodies.push({p,data:req.postDataJSON()});
   if(p===base+'/review'&&method==='POST')reviewReplies.push(JSON.parse(body.toString()));
   if(p===base+'/review'&&heldReview){
    heldReview=false;const h=hold;h.ready.resolve();await h.release.promise;
   }
   if(p===base+'/confirm'&&dropConfirm){
    dropConfirm=false;assert.equal(response.status,200);dropped=JSON.parse(body.toString());assert.equal(dropped.state,'recorded');return route.abort('failed');
   }
   return route.fulfill({status:response.status,headers:Object.fromEntries(response.headers),body});
  }
  let file=resolve(dist,'.'+decodeURIComponent(p));if(!file.startsWith(dist+sep))return route.abort();
  try{if((await stat(file)).isDirectory())file=resolve(file,'index.html');return route.fulfill({path:file});}catch{return route.fulfill({status:404,body:'Not present in compiled fixture'});}
 };
 await context.route('**/*',routeHandler);
 const page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));page.setDefaultTimeout(20000);
 await page.goto(origin+'/app/?invitation='+created.id);
 await expect(page.locator('#draft-form')).toBeVisible();
 const panel=page.locator('#customer-ceremony-calendar'),status=panel.getByRole('status');
 await expect(panel).toBeAttached();await expect(panel).toBeHidden();await expect(page.locator('#share-preview')).toBeVisible();
 assert.equal(await page.evaluate(()=>{const probe=document.createElement('div');probe.style.fontSize='medium';document.body.append(probe);const value=getComputedStyle(probe).fontSize;probe.remove();return value;}),'32px');
 const baseline=await snapshot();assert.deepEqual(baseline.at(-1),[]);
 const previewAck=page.waitForResponse(r=>new URL(r.url()).pathname===api+'/previews'&&r.request().method()==='POST');
 await page.locator('#share-preview button[type=submit]').click();const previewResponse=await previewAck;assert.equal(previewResponse.status(),201);
 const preview=await previewResponse.json();await expect(panel).toBeVisible();
 assert.equal(calls.filter(x=>x.p===api+'/previews'&&x.method==='POST').length,1);
 const marker=(await json(await get(api),200)).calendarReview;
 assert.equal(marker.contract,'local-frozen-ceremony-calendar-review/v1');assert.equal(marker.draftVersion,saved.version);
 const frozen=await db.prepare('SELECT * FROM revisions WHERE id=? AND invitation_id=?').bind(marker.revisionId,created.id).first();
 assert.ok(frozen);assert.deepEqual(JSON.parse(frozen.snapshot)._versions,{schema:1,template:1,renderer:1});
 const grant=await db.prepare('SELECT revision_id,html_key FROM preview_grants WHERE id=?').bind(preview.id).first();assert.equal(grant.revision_id,frozen.id);
 const oldHtml=await (await drafts.get(grant.html_key)).text(),before=await snapshot();
 assert.equal((await json(await get(api,owner,off),200)).calendarReview,undefined);assert.equal((await get(planUrl,owner,off)).status,404);
 assert.deepEqual(await json(await get(planUrl,other),200),{state:'unavailable'});
 assert.equal((await get(planUrl+'&draftVersion='+saved.version)).status,400);
 const trigger='local_frozen_ceremony_calendars_no_replace';
 const triggerDef=(await db.prepare("SELECT sql FROM sqlite_master WHERE type='trigger' AND name=?").bind(trigger).first()).sql;
 await db.prepare('DROP TRIGGER '+trigger).run();
 assert.equal((await json(await get(api),200)).calendarReview,undefined);
 assert.deepEqual(await json(await get(planUrl),200),{state:'unavailable'});
 assert.deepEqual(await snapshot(),before);
 await db.prepare(triggerDef).run();
 const staleContext=await app.fetch(origin+planUrl,{headers:{origin,cookie:owner.cookie,'x-invitation-context':encodeURIComponent(other.id)}});
 assert.equal(staleContext.status,409);await staleContext.body?.cancel();
 assert.equal((await app.fetch(origin+base+'/review',{method:'GET',headers:{origin,cookie:owner.cookie,...ctxFor(owner)}})).status,404);

 const open=panel.getByRole('button',{name:'Review saved programme',exact:true}),check=panel.getByRole('button',{name:'Review calendar entries',exact:true}),cancel=panel.getByRole('button',{name:'Cancel review',exact:true}),save=panel.getByRole('button',{name:'Confirm reviewed programme',exact:true}),retry=panel.getByRole('button',{name:'Check same confirmation',exact:true});
 const firstGroup=panel.getByRole('group',{name:'Fictional morning ceremony'}),canceledGroup=panel.getByRole('group',{name:'Fictional canceled ceremony'}),dateOnly=panel.getByRole('group',{name:'Fictional date-only ceremony'});
 // Measure a normal native browser displaying the same mounted panel and
 // exact saved scope, no mutation. Then measure enlarged label glyph ranges.
 const measureLabel=select=>select.evaluate(node=>{
  const label=node.closest('label'),textNode=[...label.childNodes].find(n=>n.nodeType===Node.TEXT_NODE&&n.textContent.trim());
  if(!textNode)throw Error('Label text absent');
  const first=textNode.textContent.search(/\S/);if(first<0||!textNode.textContent.trim().startsWith('Function status'))throw Error('Unexpected function label');
  const range=document.createRange();range.setStart(textNode,first);range.setEnd(textNode,first+1);
  const box=range.getBoundingClientRect();return {glyph:textNode.textContent[first],width:box.width,height:box.height,css:getComputedStyle(label).fontSize};
 });
 baselineBrowser=await chromium.launch({headless:true,...(process.env.LOCAL_CHROMIUM||process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE?{executablePath:process.env.LOCAL_CHROMIUM||process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE}:{}),
  args:['--no-sandbox','--disable-dev-shm-usage','--mute-audio','--blink-settings=defaultFontSize=16,minimumFontSize=0']});
 baselineContext=await baselineBrowser.newContext({viewport:{width:390,height:844},reducedMotion:'reduce',serviceWorkers:'block'});
 await addCookie(owner,baselineContext);await baselineContext.route('**/*',routeHandler);
 const baselinePage=await baselineContext.newPage();baselinePage.on('pageerror',e=>errors.push(e.message));await baselinePage.goto(origin+'/app/?invitation='+created.id);
 const baselinePanel=baselinePage.locator('#customer-ceremony-calendar');await baselinePanel.getByRole('button',{name:'Review saved programme',exact:true}).click();
 await baselinePanel.getByLabel('Event status').selectOption('scheduled');
 const baselineGlyph=await measureLabel(baselinePanel.getByRole('group',{name:'Fictional morning ceremony'}).getByLabel('Function status'));
 assert.ok(baselineGlyph.glyph==='F'&&baselineGlyph.width>0&&baselineGlyph.height>0);await baselineContext.close();baselineContext=null;await baselineBrowser.close();baselineBrowser=null;
 const choose=async({utc='2030-01-02T04:00:00Z'}={})=>{
  await open.click();await expect(panel.getByLabel('Event status')).toHaveValue('');
  await panel.getByLabel('Event status').selectOption('scheduled');
  await expect(firstGroup.getByLabel('Function status')).toHaveValue('');
  await firstGroup.getByLabel('Function status').selectOption('scheduled');
  await firstGroup.getByLabel('Confirmed UTC start').fill(utc);
  await canceledGroup.getByLabel('Function status').selectOption('canceled');
  await dateOnly.getByLabel('Function status').selectOption('scheduled');
  await expect(dateOnly.getByLabel('Confirmed UTC start')).toBeHidden();
  await expect(panel.getByRole('group',{name:'Private fixture ceremony'})).toHaveCount(0);
 };
 const reflow=async()=>{
  for(const width of [320,390]){
   await page.setViewportSize({width,height:844});
   const geometry=await panel.evaluate(el=>({page:document.documentElement.scrollWidth,viewport:innerWidth,
    overflow:[...el.querySelectorAll('button,input,select,fieldset')].filter(n=>n.getClientRects().length&&(()=>{const b=n.getBoundingClientRect();return b.left<0||b.right>innerWidth+1||b.width<=0;})()).map(n=>n.tagName)}));
   assert.ok(geometry.page<=width+1&&geometry.overflow.length===0,JSON.stringify(geometry));
  }
 };

 // Explicit non-scheduled overall state suppresses the ceremony review, not
 // cancellation of any actual invitation or already saved schedule.
 await open.click();await panel.getByLabel('Event status').selectOption('canceled');
 await expect(firstGroup).toBeHidden();await check.click();await expect(save).toBeVisible();
 await expect(panel.getByRole('heading',{name:'Canceled',exact:true})).toBeVisible();
 await expect(panel).not.toContainText('Calendar entry prepared for this revision');
 await cancel.click();assert.deepEqual(await snapshot(),before);
 await choose({utc:'2030-01-02T03:30:00Z'});const enlargedGlyph=await measureLabel(firstGroup.getByLabel('Function status'));
 const glyphRatio={width:enlargedGlyph.width/baselineGlyph.width,height:enlargedGlyph.height/baselineGlyph.height};
 assert.ok(enlargedGlyph.glyph===baselineGlyph.glyph&&enlargedGlyph.height>=32&&glyphRatio.width>=1.8&&glyphRatio.height>=1.8,JSON.stringify({baselineGlyph,enlargedGlyph,glyphRatio}));
 t.diagnostic('Native same-panel first function label glyph baseline/enlarged range: '+JSON.stringify({baselineGlyph,enlargedGlyph,glyphRatio}));await reflow();
 // Native server must reject the explicit but incorrect named-zone round trip.
 await check.click();await expect(status).toContainText('Review unavailable');await expect(save).toBeHidden();assert.deepEqual(await snapshot(),before);
 await cancel.click();await expect(status).toContainText('Review cancelled');
 await choose();
 // Hold actual native review response; same-account focus starts a new scope
 // epoch and must scrub data. No fixture API or replacement response.
 hold={ready:deferred(),release:deferred()};heldReview=true;const pendingHold=hold;let holdTimer;
 try{
  await check.click();await Promise.race([pendingHold.ready.promise,new Promise((_,reject)=>{holdTimer=setTimeout(()=>reject(Error('Native review did not reach held response')),15000);})]);
  const scope=page.waitForResponse(r=>new URL(r.url()).pathname==='/api/auth/get-session');
  await page.evaluate(()=>window.dispatchEvent(new Event('focus')));await scope;
  await expect(open).toBeVisible();await expect(save).toBeHidden();
 }finally{clearTimeout(holdTimer);pendingHold.release.resolve();hold=null;heldReview=false;}
 await choose();await check.click();await expect(save).toBeVisible();
 await expect(panel).toContainText('2030-01-02 09:30 (Asia/Kolkata)');await expect(panel).toContainText('Calendar entry prepared for this revision');
 await expect(panel).toContainText('Canceled');await expect(panel).toContainText('time to be announced');await expect(panel).not.toContainText('BEGIN:VCALENDAR');
 await reflow();assert.deepEqual(await snapshot(),before,'preview, canceled review, and held response are read-only');
 // Deliberate cancel after valid review, then keyboard activation and same review.
 await cancel.click();await expect(status).toContainText('Review cancelled');await expect(save).toBeHidden();assert.deepEqual(await snapshot(),before);
 await choose();await check.focus();await page.keyboard.press('Enter');await expect(save).toBeVisible();
 // JSON key ordering is transport-only, not an authority or identity difference.
 const latestReview=reviewReplies.at(-1);assert.equal(latestReview.state,'review-ready');
 const original=postBodies.filter(x=>x.p===base+'/review').at(-1).data;
 const reorder=c=>({functions:c.functions.map(f=>({...('startsAt' in f?{startsAt:f.startsAt}:{}),status:f.status,id:f.id})),eventState:c.eventState,draftVersion:c.draftVersion,revisionId:c.revisionId,invitationId:c.invitationId});
 const localSubmit=(action,body)=>app.fetch(origin+base+'/'+action,{method:'POST',headers:{origin,cookie:owner.cookie,...ctxFor(owner),'content-type':'application/json'},body:JSON.stringify(body)}).then(r=>json(r,200));
 const reorderedReview={command:reorder(original.command),snapshotDigest:original.snapshotDigest,expectedOwnerId:original.expectedOwnerId};
 const nativeReordered=await localSubmit('review',reorderedReview);assert.equal(nativeReordered.state,'review-ready');assert.equal(nativeReordered.review.reviewRef,latestReview.review.reviewRef);
 dropConfirm=true;await save.click();await expect(retry).toBeVisible();await expect(status).toContainText('Confirmation unconfirmed');
 const recordedRows=await rows('local_frozen_ceremony_calendars');assert.equal(recordedRows.length,1);
 await retry.click();await expect(status).toContainText('Programme review recorded');await expect(retry).toBeHidden();
 const confirmations=postBodies.filter(x=>x.p===base+'/confirm');assert.equal(confirmations.length,2);assert.deepEqual(confirmations[0].data,confirmations[1].data);
 assert.deepEqual(await rows('local_frozen_ceremony_calendars'),recordedRows);assert.equal(dropped.review.reviewRef,confirmations[0].data.reviewRef);
 const nativeReplay=await localSubmit('confirm',{reviewed:true,reviewRef:dropped.review.reviewRef,...reorderedReview});assert.deepEqual(nativeReplay,dropped);
 assert.deepEqual(await rows('local_frozen_ceremony_calendars'),recordedRows);
 await page.reload();await expect(open).toBeVisible();await open.click();await expect(status).toContainText('A review was recorded');await expect(save).toBeHidden();
 await expect(cancel).toBeHidden();await expect(panel.getByRole('button',{name:'Close review',exact:true})).toBeVisible();
 assert.deepEqual(await rows('local_frozen_ceremony_calendars'),recordedRows);
 assert.deepEqual((await snapshot()).slice(0,-1),before.slice(0,-1));
 // Switch the actual cookie while confirmed private review is visibly mounted.
 await expect(panel).toContainText('2030-01-02 09:30');await context.clearCookies();await addCookie(other);
 const otherScope=page.waitForResponse(r=>new URL(r.url()).pathname==='/api/auth/get-session'&&r.status()===200);
 await page.evaluate(()=>window.dispatchEvent(new Event('focus')));const otherSession=await otherScope;assert.equal((await otherSession.json()).user.id,other.id);
 await expect(panel).toBeHidden();await expect(panel).not.toContainText('2030-01-02 09:30');await expect(panel).not.toContainText('A review was recorded');
 await context.clearCookies();await addCookie(owner);await page.reload();await expect(open).toBeVisible();await open.click();await expect(status).toContainText('A review was recorded');
 await expect(panel).toContainText('2030-01-02 09:30');await expect(cancel).toBeHidden();
 // Ordinary later saved edit clears the current-version local marker; not a
 // guest event update. Exact prior frozen row and receipt persist unchanged.
 const put=page.waitForResponse(r=>new URL(r.url()).pathname===api&&r.request().method()==='PUT');
 await page.locator('#draft-form [name="title"]').fill('Fictional later ordinary edit');const putResponse=await put;assert.equal(putResponse.status(),200);
 await expect(page.locator('#save-state')).toHaveText('Saved');await expect(panel).toBeHidden();
 assert.deepEqual(await rows('local_frozen_ceremony_calendars'),recordedRows);
 assert.deepEqual(await db.prepare('SELECT * FROM revisions WHERE id=?').bind(frozen.id).first(),frozen);
 assert.equal(await (await drafts.get(grant.html_key)).text(),oldHtml);
 assert.deepEqual(await json(await get(planUrl),200),{state:'unavailable'});
 for(const table of ['payment_orders','payment_captures','entitlements','publication_jobs','publication_live'])assert.equal((await rows(table)).length,0,table);
 assert.deepEqual(outgoing,[]);assert.deepEqual(outside,[]);assert.deepEqual(errors,[]);assert.deepEqual(unexpected,[]);
 t.diagnostic('Actual mounted native local programme review, exact saved frozen V1, explicit UTC, canceled preview, scope-held read, lost confirmed ACK and same receipt retry, native same-panel enlarged glyph range at 320/390, stale draft and account scope. No guest delivery, payment, media or production.');
});
