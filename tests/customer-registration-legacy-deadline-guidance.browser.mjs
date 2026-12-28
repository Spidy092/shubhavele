import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFile,stat} from 'node:fs/promises';
import {resolve,sep,extname} from 'node:path';
import {createHash} from 'node:crypto';
import {chromium,expect} from '@playwright/test';

// Current compiled ordinary disabled organizer draft, checked fictional
// GET DTOs only. No real identity/backend/settings, new drafts or writes.
const origin='http://127.0.0.1:19998',owner='fictional-legacy-deadline-owner';
const id='00000000-0000-4000-8000-000000000001',registrationId='00000000-0000-4000-8000-000000000011';
const config='a'.repeat(64),limits={currency:'INR',precision:2,minTicketMinor:100,maxTicketMinor:100000,maxCapacity:10,quantityLimit:2,feeMinor:50,feePayer:'organizer',feeBasis:'per_registration',reservationTtlMs:60000,maxDeadlineHorizonMs:604800000,nameLimit:40,maxEvents:3,allowDuplicateNames:false};
const cap={available:true,state:'draft-disabled',registrationEnabled:false,configRef:config,limits};
const template='classic-ivory',invite={id,templateId:template,version:1,draft:{templateId:template,title:'Fictional organizer invitation',sections:[]}};
const base='/api/invitations/'+id, listPath=base+'/registration-drafts', detailPath=base+'/registration-draft/'+registrationId;
const descriptor={registrationId,name:'Fictional organizer event',nameVersion:1,draftVersion:1};
const mime={'.html':'text/html; charset=utf-8','.js':'text/javascript','.css':'text/css','.woff':'font/woff','.woff2':'font/woff2'};
assert.ok(process.env.REGISTRATION_STATIC_DIST,'Exact current compiled artifact required');
const dist=resolve(process.env.REGISTRATION_STATIC_DIST);
const blobHash=bytes=>createHash('sha1').update('blob '+bytes.length+'\0').update(bytes).digest('hex');
for(const width of [320,390])test('Disabled organizer legacy UTC deadline guidance corrects and restores without writing at native32 width '+width,{timeout:60000},async t=>{
 assert.ok(process.env.LOCAL_CHROMIUM,'Use designated existing Chromium');
 assert.equal(blobHash(await readFile(resolve(dist,'app/studio.js'))),'aa1492125361cfaa058f71ec14d016091170c57a');
 assert.equal(blobHash(await readFile(resolve(dist,'app/customer-registration-drafts.js'))),'86c59b16e5634a034e497120627b4547e315a116');
 assert.equal(blobHash(await readFile(resolve(dist,'app/customer-planning.js'))),'1cb753ca94a55fcb79e4f581027074638007c942');
 assert.equal(blobHash(await readFile(resolve(dist,'app/index.html'))),'0c4f48b7a877601bfaf4ed5456d798228965cb44');
 const now=Date.now(),draft={version:1,state:'draft-disabled',configRef:config,currency:'INR',precision:2,ticketMinor:1234,feeMinor:50,feePayer:'organizer',feeBasis:'per_registration',capacity:5,quantityLimit:2,reservationTtlMs:60000,registrationDeadlineMs:now+2*3600000,createdAt:now-1000};
 const receipt={...cap,eventKey:registrationId,version:1,draft},listing={...cap,registrations:[descriptor]};
 const before=JSON.stringify({receipt,listing}),reads=[],writes=[],unexpected=[],outside=[],errors=[];
 let browser,ctx;
 t.after(async()=>{
  const failures=[];const close=async fn=>{try{await fn();}catch(e){failures.push(e);}};
  if(ctx)await close(()=>ctx.close());if(browser)await close(()=>browser.close());
  for(const a of [writes,unexpected,outside,errors])await close(()=>assert.deepEqual(a,[]));
  if(failures.length)throw new AggregateError(failures,'Legacy UTC deadline guidance fixture cleanup/egress');
 });
 browser=await chromium.launch({executablePath:process.env.LOCAL_CHROMIUM,headless:true,args:['--no-sandbox','--disable-dev-shm-usage','--mute-audio','--blink-settings=defaultFontSize=32']});
 ctx=await browser.newContext({viewport:{width,height:844},serviceWorkers:'block',reducedMotion:'reduce',timezoneId:'Asia/Kolkata'});
 const page=await ctx.newPage();page.on('pageerror',e=>errors.push(e.message));
 await ctx.route('**/*',async route=>{
  const req=route.request(),u=new URL(req.url()),p=u.pathname,m=req.method();
  const json=(body,status=200)=>route.fulfill({status,contentType:'application/json',body:JSON.stringify(body)});
  if(u.origin!==origin){outside.push(u.origin);return route.abort();}
  if(!['GET','HEAD'].includes(m)){writes.push(m+' '+p);return route.abort();}
  if(p.startsWith('/preview/')||p.startsWith('/i/')||(/^\/api\//.test(p)&&/\/(?:uploads|media|assets|scene-assets|qr|calendar)(?:\/|$)/.test(p))){unexpected.push(m+' '+p);return route.abort();}
  if(['image','media'].includes(req.resourceType())||/^\/(art|brand|audio|music)\//.test(p))return route.abort();
  if(p==='/api/auth/capabilities')return json({password:true,google:false});
  if(p==='/api/auth/get-session')return json({user:{id:owner,email:'fictional@example.invalid',emailVerified:true}});
  if(p==='/api/auth/operator-capabilities'||p==='/api/save-date/capabilities')return json({},404);
  if(p==='/api/templates')return json({invitationCreateIntentVersion:1,templates:[{id:template,name:'Classic Ivory'}],checkoutEnabled:false,sharedPreviewsEnabled:false});
  if(p==='/api/invitations')return json({ownerId:owner,invitations:[invite],pageCursor:null,nextCursor:null});
  if(p===base)return json({...invite,registrationDraft:cap});
  if(p===base+'/orders')return json({order:null});
  if(p===base+'/publication')return json({state:'not-published',entitled:false});
  if(p===listPath){assert.equal(u.search,'');reads.push(p);return json(listing);}
  if(p===detailPath){assert.equal(u.search,'');reads.push(p);return json(receipt);}
  if(p.startsWith('/api/')){unexpected.push(m+' '+p);return json({},404);}
  if(p!=='/app/'&&!/^\/app\/[A-Za-z0-9._-]+\.(?:js|css)$/.test(p)&&!/^\/_astro\/[A-Za-z0-9._-]+\.(?:js|css|woff2?)$/.test(p)){unexpected.push('static '+p);return route.abort();}
  try{let f=resolve(dist,'.'+decodeURIComponent(p));assert.ok(f.startsWith(dist+sep));if((await stat(f)).isDirectory())f=resolve(f,'index.html');return route.fulfill({contentType:mime[extname(f)],path:f});}
  catch{unexpected.push('missing '+p);return route.abort();}
 });
 await page.goto('about:blank');assert.equal(await page.evaluate(()=>parseFloat(getComputedStyle(document.documentElement).fontSize)),32);
 await page.goto(origin+'/app/?invitation='+id);
 const panel=page.locator('#customer-registration-panel'),status=page.locator('#registration-drafts-status'),name=page.locator('#registration-name-edit'),price=page.locator('#registration-price'),capacity=page.locator('#registration-capacity'),deadline=page.locator('#registration-deadline'),save=page.locator('#registration-terms-save'),fees=page.locator('#registration-fees'),saved=page.locator('#registration-saved-terms');
 await expect(panel).toBeVisible();await panel.getByRole('button',{name:'Show registration drafts',exact:true}).click();
 const row=panel.getByRole('button',{name:'Open Fictional organizer event · draft 1',exact:true});await expect(row).toBeVisible();await row.click();
 await expect(page.locator('#registration-detail-heading')).toHaveText(descriptor.name);await expect(capacity).toHaveValue('5');
 await expect(price).toHaveValue('12.34');await expect(name).toHaveValue(descriptor.name);await expect(status).toHaveText('Current disabled draft loaded.');
 await expect(save).toBeDisabled();await expect(fees).toContainText('not a final price or payment');await expect(fees).toContainText('Registration disabled; no payment is taken.');
 const initialDeadline=await deadline.inputValue(),initialSaved=await saved.textContent(),originalFees=await fees.textContent();
 assert.ok(initialDeadline);assert.match(initialSaved,/Saved terms v1/);
 assert.deepEqual(reads,[listPath,listPath,detailPath]);
 const guidance=field=>field.evaluate(el=>{
  const ids=(el.getAttribute('aria-describedby')||'').split(/\s+/).filter(Boolean);
  const associated=ids.map(id=>document.getElementById(id)).filter(Boolean).filter(n=>n.getClientRects().length&&getComputedStyle(n).visibility==='visible').map(n=>({text:n.textContent.trim()}));
  return {invalid:el.getAttribute('aria-invalid'),associated};
 });
 const futureReason=g=>g.associated.some(n=>/future|after.*now|later than.*now/i.test(n.text));
 const horizonReason=g=>g.associated.some(n=>/\b7\s+days?\b/i.test(n.text)&&/within|horizon|no more than|at most|limit/i.test(n.text));
 const snapshot=async()=>({deadline:await guidance(deadline),capacity:await guidance(capacity),price:await guidance(price),geometry:await page.evaluate(()=>{
  const c=document.querySelector('#registration-deadline').getBoundingClientRect();
  return {root:parseFloat(getComputedStyle(document.documentElement).fontSize),viewport:innerWidth,documentWidth:document.documentElement.scrollWidth,left:c.left,right:c.right};
 })});
 const untouched=async()=>{
  await expect(price).toHaveValue('12.34');await expect(capacity).toHaveValue('5');await expect(name).toHaveValue(descriptor.name);
  await expect(saved).toHaveText(initialSaved);await expect(row).toHaveAttribute('aria-current','true');
  await expect(fees).toHaveText(originalFees);await expect(fees).toContainText('Registration disabled; no payment is taken.');
  await expect(page.locator('#registration-zone-group')).toBeHidden();
  await expect(page.locator('#registration-deadline-label')).toHaveText('Registration deadline (UTC)');
  await expect(page.locator('#registration-deadline-help')).toContainText('Enter the date and time in UTC.');
  await expect(page.locator('#registration-deadline-help')).toContainText('No deadline is selected automatically.');
  assert.ok((await deadline.getAttribute('aria-describedby')||'').split(/\s+/).includes('registration-deadline-help'));
 };
 await untouched();
 const utcInput=ms=>new Date(ms).toISOString().slice(0,-1);
 // Valid capacity and price remain unchanged throughout; only local deadline
 // input is altered. Use actual checked current horizon, not browser timezone.
 const past=now-3600000;await deadline.fill(utcInput(past));await expect(deadline).toBeFocused();
 const enteredPast=Date.parse((await deadline.inputValue())+'Z');assert.ok(Number.isFinite(enteredPast)&&enteredPast<now);
 await expect(save).toBeDisabled();await expect(status).toHaveText('Unsaved changes in this tab. Registration remains disabled.');await untouched();
 const invalidPast=await snapshot();t.diagnostic('LEGACY_DEADLINE_PAST '+JSON.stringify({width,...invalidPast,saveDisabled:!(await save.isEnabled())}));
 const beyond=now+limits.maxDeadlineHorizonMs+24*3600000;await deadline.fill(utcInput(beyond));await expect(deadline).toBeFocused();
 const enteredBeyond=Date.parse((await deadline.inputValue())+'Z');assert.ok(Number.isFinite(enteredBeyond)&&enteredBeyond-now>limits.maxDeadlineHorizonMs);
 await expect(save).toBeDisabled();await expect(status).toHaveText('Unsaved changes in this tab. Registration remains disabled.');await untouched();
 const invalidHorizon=await snapshot();t.diagnostic('LEGACY_DEADLINE_HORIZON '+JSON.stringify({width,...invalidHorizon,saveDisabled:!(await save.isEnabled())}));
 const valid=now+3*3600000;await deadline.fill(utcInput(valid));await expect(deadline).toBeFocused();
 const enteredValid=Date.parse((await deadline.inputValue())+'Z');assert.ok(Number.isFinite(enteredValid)&&enteredValid>now&&enteredValid-now<=limits.maxDeadlineHorizonMs);
 await expect(save).toBeEnabled();await expect(status).toHaveText('Unsaved changes in this tab. Registration remains disabled.');await untouched();
 const corrected=await snapshot();t.diagnostic('LEGACY_DEADLINE_CORRECTED '+JSON.stringify({width,...corrected,saveEnabled:await save.isEnabled()}));
 await deadline.fill(initialDeadline);await expect(deadline).toBeFocused();await expect(deadline).toHaveValue(initialDeadline);
 await expect(save).toBeDisabled();await expect(status).toHaveText('Current disabled draft loaded.');await untouched();
 const restored=await snapshot();t.diagnostic('LEGACY_DEADLINE_RESTORED '+JSON.stringify({width,...restored,reads,writes:writes.length,recordUnchanged:JSON.stringify({receipt,listing})===before}));
 // Neutral control: a valid legacy deadline is not invalid merely because
 // the existing checked capacity blocks Save; keep its own feedback intact.
 await capacity.fill('1');await expect(capacity).toBeFocused();await expect(deadline).toHaveValue(initialDeadline);
 await expect(price).toHaveValue('12.34');await expect(name).toHaveValue(descriptor.name);await expect(saved).toHaveText(initialSaved);
 await expect(save).toBeDisabled();await expect(fees).not.toContainText('not a final price or payment');await expect(fees).toContainText('Registration disabled; no payment is taken.');
 await expect(status).toHaveText('Unsaved changes in this tab. Registration remains disabled.');await expect(row).toHaveAttribute('aria-current','true');
 const invalidCapacity=await snapshot();t.diagnostic('LEGACY_DEADLINE_VALID_CAPACITY_INVALID '+JSON.stringify({width,...invalidCapacity,saveDisabled:!(await save.isEnabled())}));
 await capacity.fill('5');await expect(deadline).toHaveValue(initialDeadline);await expect(save).toBeDisabled();await expect(status).toHaveText('Current disabled draft loaded.');await untouched();
 const capacityRestored=await snapshot();t.diagnostic('LEGACY_DEADLINE_CAPACITY_RESTORED '+JSON.stringify({width,...capacityRestored,recordUnchanged:JSON.stringify({receipt,listing})===before,writes:writes.length}));
 assert.equal(invalidCapacity.capacity.invalid,'true');assert.ok(invalidCapacity.capacity.associated.some(n=>/\b2\b.*\b10\b/.test(n.text)&&/whole|integer/i.test(n.text)));
 assert.notEqual(invalidCapacity.deadline.invalid,'true');assert.equal(futureReason(invalidCapacity.deadline),false);assert.equal(horizonReason(invalidCapacity.deadline),false);
 assert.notEqual(invalidCapacity.price.invalid,'true');
 assert.equal(invalidCapacity.geometry.root,32);assert.equal(invalidCapacity.geometry.viewport,width);assert.ok(invalidCapacity.geometry.documentWidth<=width+1);
 for(const stage of [invalidPast,invalidHorizon,corrected,restored,capacityRestored]){
  assert.equal(stage.geometry.root,32);assert.equal(stage.geometry.viewport,width);assert.ok(stage.geometry.documentWidth<=width+1&&stage.geometry.left>=-1&&stage.geometry.right<=width+1);
  for(const other of [stage.price,stage.capacity])assert.notEqual(other.invalid,'true');
 }
 for(const stage of [corrected,restored,capacityRestored]){assert.notEqual(stage.deadline.invalid,'true');assert.equal(futureReason(stage.deadline),false);assert.equal(horizonReason(stage.deadline),false);}
 assert.deepEqual(reads,[listPath,listPath,detailPath]);assert.equal(JSON.stringify({receipt,listing}),before);
 assert.deepEqual(writes,[]);assert.deepEqual(unexpected,[]);assert.deepEqual(outside,[]);assert.deepEqual(errors,[]);
 // Both real rejected conditions and valid recovery are observed before
 // testing field-local presentation; no new temporal rule is introduced.
 assert.equal(invalidPast.deadline.invalid,'true','Past legacy UTC deadline needs field-local invalid state');
 assert.equal(futureReason(invalidPast.deadline),true,'Past deadline needs a visible associated future-time correction');
 assert.equal(invalidHorizon.deadline.invalid,'true','Beyond-horizon legacy UTC deadline needs field-local invalid state');
 assert.equal(horizonReason(invalidHorizon.deadline),true,'Beyond-horizon deadline needs visible associated checked seven-day guidance');

});
