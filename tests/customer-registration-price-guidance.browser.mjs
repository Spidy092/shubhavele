import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFile,stat} from 'node:fs/promises';
import {resolve,sep,extname} from 'node:path';
import {createHash} from 'node:crypto';
import {chromium,expect} from '@playwright/test';

// Current compiled ordinary disabled organizer draft, checked fictional
// GET DTOs only. No real identity/backend/settings, new drafts or writes.
const origin='http://127.0.0.1:19998',owner='fictional-ticket-price-owner';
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
for(const width of [320,390])test('Disabled organizer ticket-price guidance corrects and restores without writing at native32 width '+width,{timeout:60000},async t=>{
 assert.ok(process.env.LOCAL_CHROMIUM,'Use designated existing Chromium');
 assert.equal(blobHash(await readFile(resolve(dist,'app/studio.js'))),'977487289af760aad5e96f243165598d2719f6d3');
 assert.equal(blobHash(await readFile(resolve(dist,'app/customer-registration-drafts.js'))),'d30a6251ed08478a76ea4a6c7e4f01b09dee4361');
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
  if(failures.length)throw new AggregateError(failures,'Ticket-price guidance fixture cleanup/egress');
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
 const precisionReason=g=>g.associated.some(n=>/\b2\b/.test(n.text)&&/decimal/i.test(n.text));
 const rangeReason=g=>g.associated.some(n=>/\b1\.00\b/.test(n.text)&&/\b1000\.00\b/.test(n.text)&&/INR/.test(n.text));
 const snapshot=async()=>({price:await guidance(price),capacity:await guidance(capacity),deadline:await guidance(deadline),geometry:await page.evaluate(()=>{
  const c=document.querySelector('#registration-price').getBoundingClientRect();
  return {root:parseFloat(getComputedStyle(document.documentElement).fontSize),viewport:innerWidth,documentWidth:document.documentElement.scrollWidth,left:c.left,right:c.right};
 })});
 const untouched=async(expectedCapacity='5')=>{
  await expect(capacity).toHaveValue(expectedCapacity);await expect(deadline).toHaveValue(initialDeadline);await expect(name).toHaveValue(descriptor.name);
  await expect(saved).toHaveText(initialSaved);await expect(row).toHaveAttribute('aria-current','true');
  await expect(fees).toContainText('Registration disabled; no payment is taken.');
  await expect(page.locator('#registration-zone-group')).toBeHidden();
  await expect(page.locator('#registration-deadline-label')).toHaveText('Registration deadline (UTC)');
  await expect(page.locator('#registration-deadline-help')).toContainText('Enter the date and time in UTC.');
  assert.ok((await deadline.getAttribute('aria-describedby')||'').split(/\s+/).includes('registration-deadline-help'));
 };
 await untouched();
 // Actual selected-record fixture pins minTicketMinor=100, maxTicketMinor=100000, precision=2.
 // Only local text input changes; no Save or POST.
 const rejected=[];
 for(const [kind,value] of [['precision','12.345'],['below','0.99'],['above','1000.01']]){
  await price.fill(value);await expect(price).toBeFocused();await expect(price).toHaveValue(value);
  await expect(save).toBeDisabled();await expect(status).toHaveText('Unsaved changes in this tab. Registration remains disabled.');await untouched();
  await expect(fees).not.toContainText('not a final price or payment');
  const observed=await snapshot();rejected.push(observed);t.diagnostic('PRICE_REJECTED '+JSON.stringify({width,kind,value,...observed,saveDisabled:!(await save.isEnabled())}));
 }
 await price.fill('23.45');await expect(price).toBeFocused();await expect(price).toHaveValue('23.45');await expect(save).toBeEnabled();
 await expect(status).toHaveText('Unsaved changes in this tab. Registration remains disabled.');await untouched();await expect(fees).toContainText('not a final price or payment');
 const corrected=await snapshot();t.diagnostic('PRICE_CORRECTED '+JSON.stringify({width,...corrected,saveEnabled:await save.isEnabled()}));
 await price.fill('12.34');await expect(price).toBeFocused();await expect(price).toHaveValue('12.34');await expect(save).toBeDisabled();await expect(status).toHaveText('Current disabled draft loaded.');await untouched();await expect(fees).toHaveText(originalFees);
 const restored=await snapshot();t.diagnostic('PRICE_RESTORED '+JSON.stringify({width,...restored}));
 // A valid saved price must remain neutral when unrelated checked capacity is invalid.
 await capacity.fill('1');await expect(capacity).toBeFocused();await expect(price).toHaveValue('12.34');await untouched('1');
 await expect(save).toBeDisabled();await expect(fees).not.toContainText('not a final price or payment');await expect(status).toHaveText('Unsaved changes in this tab. Registration remains disabled.');
 const invalidCapacity=await snapshot();t.diagnostic('PRICE_VALID_CAPACITY_INVALID '+JSON.stringify({width,...invalidCapacity,saveDisabled:!(await save.isEnabled())}));
 await capacity.fill('5');await expect(price).toHaveValue('12.34');await expect(save).toBeDisabled();await expect(status).toHaveText('Current disabled draft loaded.');await untouched();await expect(fees).toHaveText(originalFees);
 const capacityRestored=await snapshot();t.diagnostic('PRICE_CAPACITY_RESTORED '+JSON.stringify({width,...capacityRestored,reads,writes:writes.length,recordUnchanged:JSON.stringify({receipt,listing})===before}));
 for(const stage of [...rejected,corrected,restored,invalidCapacity,capacityRestored]){
  assert.equal(stage.geometry.root,32);assert.equal(stage.geometry.viewport,width);assert.ok(stage.geometry.documentWidth<=width+1&&stage.geometry.left>=-1&&stage.geometry.right<=width+1);
  assert.notEqual(stage.deadline.invalid,'true');
 }
 for(const stage of [...rejected,corrected,restored,capacityRestored])assert.notEqual(stage.capacity.invalid,'true');
 for(const stage of [corrected,restored,invalidCapacity,capacityRestored]){assert.notEqual(stage.price.invalid,'true');assert.equal(precisionReason(stage.price),false);assert.equal(rangeReason(stage.price),false);}
 assert.equal(invalidCapacity.capacity.invalid,'true');assert.ok(invalidCapacity.capacity.associated.some(n=>/\b2\b.*\b10\b/.test(n.text)&&/whole|integer/i.test(n.text)));
 assert.deepEqual(reads,[listPath,listPath,detailPath]);assert.equal(JSON.stringify({receipt,listing}),before);
 assert.deepEqual(writes,[]);assert.deepEqual(unexpected,[]);assert.deepEqual(outside,[]);assert.deepEqual(errors,[]);
 // All existing local gates and controls are observed before requiring the price-specific feedback.
 for(const stage of rejected)assert.equal(stage.price.invalid,'true','Rejected ticket amount needs field-local invalid state');
 assert.equal(precisionReason(rejected[0].price),true,'Excess precision needs visible associated two-decimal guidance');
 for(const stage of rejected.slice(1))assert.equal(rangeReason(stage.price),true,'Out-of-bounds price needs visible associated actual checked INR range');
});
