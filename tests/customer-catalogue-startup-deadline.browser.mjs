import assert from 'node:assert/strict';
import {test} from 'node:test';
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {resolve,sep,extname} from 'node:path';
import {chromium} from 'playwright';
import {expect} from '@playwright/test';

// Deadline recovery diagnostic: actual compiled Customer page, genuine loopback
// HTTP transport, fictional existing read DTOs; no real auth/Worker/writes.
const id='a1111111-1111-4111-8111-111111111111';
const owner={id:'fictional-startup-owner',email:'startup@example.invalid',emailVerified:true};
const record={id,version:3,draft:{templateId:'naadu',title:'Fictional family celebration',celebrants:'Fictional family',description:'Please join us.',eventDate:'',eventTime:'',venue:'',address:'',mapUrl:'',coverImageAlt:'',sections:[],ceremonies:[]}};
const api='/api/invitations/'+id;
assert.ok(process.env.CUSTOMER_STARTUP_DIST,'Exact reviewed compiled Customer artifact required');
const dist=resolve(process.env.CUSTOMER_STARTUP_DIST);
const mime={'.html':'text/html; charset=utf-8','.js':'text/javascript','.css':'text/css','.woff':'font/woff','.woff2':'font/woff2'};
const dto=new Map([
 ['/api/auth/capabilities',[200,{password:true,google:false}]],
 ['/api/auth/get-session',[200,{user:owner}]],
 ['/api/auth/operator-capabilities',[404,{}]],
 ['/api/save-date/capabilities',[404,{}]],
 ['/api/templates',[200,{invitationCreateIntentVersion:1,templates:[{id:'naadu',name:'Naadu',category:'wedding'}],checkoutEnabled:false,sharedPreviewsEnabled:false}]],
 ['/api/invitations',[200,{ownerId:owner.id,invitations:[record],pageCursor:null,nextCursor:null}]],
 [api,[200,record]],
 [api+'/orders',[200,{order:null}]],
 [api+'/publication',[200,{state:'not-published',entitled:false,publicId:null,publicPath:null,url:null,liveGeneration:0,pending:null}]],
 [api+'/previews',[200,{previews:[]}]],
]);
test('Ordinary startup bounds a held catalogue read and requires explicit Retry',{timeout:60000},async t=>{
 assert.ok(process.env.LOCAL_CHROMIUM,'Use designated Chromium');
 const before=JSON.stringify(record),reads=[],browserReads=[],writes=[],outside=[],unexpected=[],errors=[],blocked=[];
 let origin,browser,ctx,signalCatalogue,releaseCatalogue,timer,held=false,expired=false,released=false,firstClosed=false,firstWriteAttempted=false;
 const failedCatalogue=[];
 const started=new Promise(r=>signalCatalogue=r);
 const gate=new Promise(r=>releaseCatalogue=r);
 const release=()=>{if(!released){released=true;clearTimeout(timer);releaseCatalogue();}};
 const server=createServer(async(req,res)=>{
  const p=new URL(req.url,origin).pathname;
  const respond=(status,type,body)=>{if(res.destroyed)return;res.writeHead(status,{'content-type':type,'content-length':body.length,'cache-control':'no-store'});res.end(body);};
  if(req.method!=='GET'){writes.push(req.method+' '+p);respond(405,'text/plain',Buffer.alloc(0));return;}
  if(dto.has(p)){
   reads.push(p);
   if(p==='/api/templates'&&!held){
    held=true;res.on('close',()=>{if(!res.writableEnded)firstClosed=true;});
    timer=setTimeout(()=>{expired=true;release();},30000);signalCatalogue();await gate;
    firstWriteAttempted=true;
    // Deliberately different old receipt: it may never arrive once transport closes.
    respond(200,'application/json',Buffer.from(JSON.stringify({invitationCreateIntentVersion:1,templates:[{id:'classic-ivory',name:'Classic Ivory',category:'wedding'}],checkoutEnabled:false,sharedPreviewsEnabled:false})));return;
   }
   const [status,body]=dto.get(p);respond(status,'application/json',Buffer.from(JSON.stringify(body)));return;
  }
  if(p!=='/app/'&&!/^\/app\/[A-Za-z0-9._-]+\.(?:js|css)$/.test(p)&&!/^\/_astro\/[A-Za-z0-9._-]+\.(?:js|css|woff2?)$/.test(p)){unexpected.push(p);respond(404,'text/plain',Buffer.alloc(0));return;}
  try{const file=resolve(dist,'.'+(p==='/app/'?'/app/index.html':p));assert.ok(file.startsWith(dist+sep));respond(200,mime[extname(file)],await readFile(file));}
  catch{unexpected.push(p);respond(404,'text/plain',Buffer.alloc(0));}
 });
 t.after(async()=>{
  release();
  const failures=[];const close=async f=>{try{await f();}catch(e){failures.push(e);}};
  if(ctx)await close(()=>ctx.close());if(browser)await close(()=>browser.close());
  if(server.listening)await close(()=>new Promise((r,j)=>{server.closeAllConnections();server.close(e=>e?j(e):r());}));
  for(const rows of [outside,writes,unexpected,errors])await close(()=>assert.deepEqual(rows,[]));
  if(failures.length)throw new AggregateError(failures,'Startup fixture cleanup/egress');
 });
 await new Promise((r,j)=>{server.once('error',j);server.listen(0,'127.0.0.1',r);});origin='http://127.0.0.1:'+server.address().port;
 browser=await chromium.launch({executablePath:process.env.LOCAL_CHROMIUM,headless:true,args:['--no-sandbox','--disable-dev-shm-usage','--mute-audio']});
 ctx=await browser.newContext({viewport:{width:390,height:844},serviceWorkers:'block',reducedMotion:'reduce'});
 await ctx.route('**/*',async route=>{
  const req=route.request(),u=new URL(req.url()),p=u.pathname;
  if(u.origin!==origin){outside.push(u.origin);return route.abort();}
  if(req.method()!=='GET'){writes.push(req.method()+' '+p);return route.abort();}
  if(['image','media'].includes(req.resourceType())||/^\/(art|brand|audio|music)\//.test(p)){blocked.push(p);return route.abort();}
  if(p.startsWith('/api/'))browserReads.push(p);
  return route.continue();
 });
 const page=await ctx.newPage();page.on('pageerror',e=>errors.push(e.message));
 page.on('requestfailed',r=>{if(new URL(r.url()).pathname==='/api/templates')failedCatalogue.push(r.failure()?.errorText||'failed');});
 const boot=page.locator('#studio-boot'),workspace=page.locator('#workspace'),card=page.locator('#invite-list button[data-id="'+id+'"]'),form=page.locator('#draft-form');
 const doc=await page.goto(origin+'/app/',{waitUntil:'domcontentloaded'});assert.equal(doc.status(),200);
 // Wait for the actual HTTP request (not for an arbitrary startup sleep).
 let startTimeout;
 try{await Promise.race([started,new Promise((_,j)=>{startTimeout=setTimeout(()=>j(Error('First catalogue request not observed')),10000);})]);}
 finally{clearTimeout(startTimeout);}
 await expect(boot).toHaveText('Opening the studio…');await expect(boot).toBeVisible();
 await expect(workspace).toBeHidden();await expect(page.locator('#auth')).toBeHidden();await expect(card).toHaveCount(0);await expect(form).toBeHidden();
 // Fixed local observation window while first HTTP response is deliberately
 // still withheld; this is not an approved timing threshold.
 await page.waitForTimeout(350);
 assert.equal(held,true);assert.equal(released,false);assert.equal(expired,false);
 const pre={serverReads:[...reads],browserReads:[...browserReads],boot:await boot.isVisible(),workspace:await workspace.isVisible(),cardCount:await card.count(),form:await form.isVisible()};
 t.diagnostic('STARTUP_GATE_HELD '+JSON.stringify(pre));
 for(const observed of [pre.serverReads,pre.browserReads]){
  assert.equal(observed.filter(p=>p==='/api/auth/capabilities').length,1);
  assert.equal(observed.filter(p=>p==='/api/templates').length,1);
  assert.equal(observed.includes('/api/auth/get-session'),false);
  assert.equal(observed.includes('/api/invitations'),false);
 }
 assert.equal(pre.boot,true);assert.equal(pre.workspace,false);assert.equal(pre.cardCount,0);assert.equal(pre.form,false);
 // Keep the first response withheld beyond the existing ordinary ten-second
 // deadline. The observation allows browser scheduling tolerance, not a CWV target.
 let deadlineFailure;
 try{await expect(workspace).toBeVisible({timeout:12500});}catch(error){deadlineFailure=error;}
 const selector=page.locator('#template-select'),create=page.locator('#create-submit'),retry=page.locator('#catalogue-retry'),feedback=page.locator('#create-intent-feedback');
 const afterDeadline={reads:[...reads],browserReads:[...browserReads],boot:await boot.isVisible(),workspace:await workspace.isVisible(),cardCount:await card.count(),selectorDisabled:!(await selector.isEnabled()),createDisabled:!(await create.isEnabled()),retryVisible:await retry.isVisible(),feedback:await feedback.textContent(),firstClosed,failedCatalogue:[...failedCatalogue],released,expired};
 t.diagnostic('CATALOGUE_DEADLINE_HELD '+JSON.stringify(afterDeadline));
 if(deadlineFailure)throw deadlineFailure;
 assert.equal(released,false);assert.equal(expired,false);
 await expect(boot).toBeHidden();await expect(card).toBeVisible();await expect(form).toBeHidden();
 await expect(selector).toBeDisabled();await expect(create).toBeDisabled();
 await expect(selector.locator('option')).toHaveText('Designs couldn’t be checked');
 await expect(feedback).toHaveText('Could not load designs. Retry the catalogue; no new draft was started.');
 await expect(retry).toBeVisible();await expect(retry).toBeEnabled();
 assert.equal(reads.filter(p=>p==='/api/templates').length,1,'No automatic catalogue retry');
 assert.equal(firstClosed,true,'Original held header response transport cancelled');
 assert.equal(failedCatalogue.length,1,'Original catalogue browser request failed once');
 const detail=page.waitForResponse(r=>new URL(r.url()).pathname===api);
 await card.click();const detailResponse=await detail;assert.equal(detailResponse.status(),200);assert.deepEqual(await detailResponse.json(),record);
 await expect(form).toBeVisible();await expect(form.locator('[name=title]')).toHaveValue(record.draft.title);
 await expect(page.locator('#editor-draft-version')).toContainText('Saved draft version 3');await expect(page.locator('#save-state')).toHaveText('Saved');
 await expect(create).toBeDisabled();
 await expect(page.locator('#share-disabled')).toBeVisible();await expect(page.locator('#share-preview')).toBeHidden();
 await expect(page.locator('#checkout-disabled')).toBeVisible();await expect(page.locator('#checkout')).toBeHidden();
 assert.equal(reads.includes(api+'/previews'),false,'No shared-preview read without checked capability');
 // The only second catalogue request is the existing explicit Retry.
 const recovered=page.waitForResponse(r=>new URL(r.url()).pathname==='/api/templates'&&r.status()===200);
 await retry.click();const receipt=await recovered;assert.deepEqual(await receipt.json(),dto.get('/api/templates')[1]);
 await expect(selector).toBeEnabled();await expect(selector).toBeFocused();
 await expect(selector.locator('option[value=naadu]')).toHaveText('Naadu');await expect(create).toBeEnabled();await expect(retry).toBeHidden();
 await expect(page.locator('#chosen-template')).toHaveText('Naadu');
 release();await expect.poll(()=>firstWriteAttempted).toBe(true);
 await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
 await expect(selector.locator('option[value=classic-ivory]')).toHaveCount(0);
 await expect(selector.locator('option[value=naadu]')).toHaveText('Naadu');
 await expect(form.locator('[name=title]')).toHaveValue(record.draft.title);await expect(page.locator('#save-state')).toHaveText('Saved');
 const after={reads:[...reads],browserReads:[...browserReads],firstClosed,firstWriteAttempted,failedCatalogue:[...failedCatalogue],expired,recordUnchanged:JSON.stringify(record)===before,blocked};
 t.diagnostic('CATALOGUE_DEADLINE_RECOVERED '+JSON.stringify(after));
 assert.equal(expired,false);assert.equal(after.recordUnchanged,true);
 for(const observed of [after.reads,after.browserReads]){
  for(const p of ['/api/auth/capabilities','/api/auth/get-session','/api/invitations',api])assert.equal(observed.filter(x=>x===p).length,1);
  assert.equal(observed.filter(x=>x==='/api/templates').length,2);
  assert.ok(observed.indexOf('/api/templates')<observed.indexOf('/api/auth/get-session'));
  assert.ok(observed.indexOf('/api/auth/get-session')<observed.indexOf('/api/invitations'));
  assert.ok(observed.lastIndexOf('/api/templates')>observed.indexOf(api));
 }
 // No creation intent persisted even though its exact catalogue is recovered.
 assert.equal(await page.evaluate(()=>Object.keys(localStorage).concat(Object.keys(sessionStorage)).some(k=>/create.?intent/i.test(k))),false);
});

// Additional distinct catalogue transport cases: actual successful incomplete
// JSON body and known unavailable 503 incomplete body, never complete the
// original response. Preserve the original header-held test above byte-for-byte.
for(const statusCode of [200,503])test('Ordinary startup recovers incomplete catalogue body '+statusCode,{timeout:60000},async t=>{
 assert.ok(process.env.LOCAL_CHROMIUM,'Use designated Chromium');
 const before=JSON.stringify(record),reads=[],browserReads=[],writes=[],outside=[],unexpected=[],errors=[],blocked=[];
 let origin,browser,ctx,firstResponse,firstRequest=null,headersSent=false,closed=false,catalogueReads=0,terminal=null,responseStatus=null;
 let signalStart;const started=new Promise(r=>{signalStart=r;});
 const server=createServer(async(req,res)=>{
  const p=new URL(req.url,origin).pathname;
  const respond=(status,type,body)=>{if(res.destroyed)return;res.writeHead(status,{'content-type':type,'content-length':body.length,'cache-control':'no-store'});res.end(body);};
  if(req.method!=='GET'){writes.push(req.method+' '+p);respond(405,'text/plain',Buffer.alloc(0));return;}
  if(dto.has(p)){
   reads.push(p);
   if(p==='/api/templates'&&++catalogueReads===1){
    firstResponse=res;res.on('close',()=>{closed=true;});
    res.writeHead(statusCode,{'content-type':'application/json','cache-control':'no-store'});
    res.flushHeaders();headersSent=res.headersSent;
    // Intentionally incomplete local JSON, no usable design/capability receipt.
    res.write(statusCode===200?'{"templates":[':'{"error":');
    signalStart();return;
   }
   const [status,body]=dto.get(p);respond(status,'application/json',Buffer.from(JSON.stringify(body)));return;
  }
  if(p!=='/app/'&&!/^\/app\/[A-Za-z0-9._-]+\.(?:js|css)$/.test(p)&&!/^\/_astro\/[A-Za-z0-9._-]+\.(?:js|css|woff2?)$/.test(p)){unexpected.push(p);respond(404,'text/plain',Buffer.alloc(0));return;}
  try{const file=resolve(dist,'.'+(p==='/app/'?'/app/index.html':p));assert.ok(file.startsWith(dist+sep));respond(200,mime[extname(file)],await readFile(file));}
  catch{unexpected.push(p);respond(404,'text/plain',Buffer.alloc(0));}
 });
 t.after(async()=>{
  const failures=[];const close=async fn=>{try{await fn();}catch(e){failures.push(e);}};
  if(ctx)await close(()=>ctx.close());if(browser)await close(()=>browser.close());
  await close(()=>{firstResponse?.destroy();});
  if(server.listening)await close(()=>new Promise((r,j)=>{server.closeAllConnections();server.close(e=>e?j(e):r());}));
  for(const rows of [outside,writes,unexpected,errors])await close(()=>assert.deepEqual(rows,[]));
  if(failures.length)throw new AggregateError(failures,'Startup body fixture cleanup/egress');
 });
 await new Promise((r,j)=>{server.once('error',j);server.listen(0,'127.0.0.1',r);});origin='http://127.0.0.1:'+server.address().port;
 browser=await chromium.launch({executablePath:process.env.LOCAL_CHROMIUM,headless:true,args:['--no-sandbox','--disable-dev-shm-usage','--mute-audio']});
 ctx=await browser.newContext({viewport:{width:390,height:844},serviceWorkers:'block',reducedMotion:'reduce'});
 await ctx.route('**/*',async route=>{
  const req=route.request(),u=new URL(req.url()),p=u.pathname;
  if(u.origin!==origin){outside.push(u.origin);return route.abort();}
  if(req.method()!=='GET'){writes.push(req.method()+' '+p);return route.abort();}
  if(['image','media'].includes(req.resourceType())||/^\/(art|brand|audio|music)\//.test(p)){blocked.push(p);return route.abort();}
  if(p.startsWith('/api/'))browserReads.push(p);
  return route.continue();
 });
 const page=await ctx.newPage();page.on('pageerror',e=>errors.push(e.message));
 page.on('request',r=>{if(!firstRequest&&new URL(r.url()).pathname==='/api/templates')firstRequest=r;});
 page.on('response',res=>{if(res.request()===firstRequest)responseStatus=res.status();});
 page.on('requestfailed',r=>{if(r===firstRequest)terminal={kind:'requestfailed',error:r.failure()?.errorText||'failed'};});
 page.on('requestfinished',r=>{if(r===firstRequest)terminal={kind:'requestfinished'};});
 const boot=page.locator('#studio-boot'),workspace=page.locator('#workspace'),card=page.locator('#invite-list button[data-id="'+id+'"]'),form=page.locator('#draft-form');
 const selector=page.locator('#template-select'),create=page.locator('#create-submit'),retry=page.locator('#catalogue-retry'),feedback=page.locator('#create-intent-feedback');
 const doc=await page.goto(origin+'/app/',{waitUntil:'domcontentloaded'});assert.equal(doc.status(),200);
 let startTimeout;
 try{await Promise.race([started,new Promise((_,j)=>{startTimeout=setTimeout(()=>j(Error('Incomplete catalogue response not observed')),10000);})]);}
 finally{clearTimeout(startTimeout);}
 assert.equal(headersSent,true);assert.ok(firstRequest);await expect.poll(()=>responseStatus).toBe(statusCode);
 const observed=async()=>({statusCode,responseStatus,headersSent,bodyEnded:firstResponse.writableEnded,closed,terminal,reads:[...reads],browserReads:[...browserReads],boot:await boot.isVisible(),workspace:await workspace.isVisible(),cardCount:await card.count(),createDisabled:!(await create.isEnabled()),retryVisible:await retry.isVisible()});
 if(statusCode===200){
  // The successful response is still waiting for its JSON; original serial
  // session/list reads and verified workspace must remain withheld so far.
  await page.waitForTimeout(350);
  const pre=await observed();t.diagnostic('CATALOGUE_INCOMPLETE_BODY_HELD '+JSON.stringify(pre));
  assert.equal(pre.bodyEnded,false);assert.equal(pre.closed,false);assert.equal(pre.terminal,null);
  assert.equal(pre.boot,true);assert.equal(pre.workspace,false);assert.equal(pre.cardCount,0);
  for(const a of [pre.reads,pre.browserReads])assert.deepEqual(a,['/api/auth/capabilities','/api/templates']);
 }
 // Known unavailable status must recover before the ordinary 10s deadline,
 // independently of its unused payload. Successful incomplete JSON gets the
 // existing bounded deadline, not a new latency or field threshold.
 let failure;
 try{await expect(workspace).toBeVisible({timeout:statusCode===200?12500:5000});}
 catch(error){failure=error;}
 t.diagnostic('CATALOGUE_INCOMPLETE_BODY_RECOVERY '+JSON.stringify(await observed()));
 if(failure)throw failure;
 await expect(boot).toBeHidden();await expect(card).toBeVisible();await expect(form).toBeHidden();
 await expect(selector).toBeDisabled();await expect(create).toBeDisabled();
 await expect(selector.locator('option')).toHaveText('Designs couldn’t be checked');
 await expect(feedback).toHaveText('Could not load designs. Retry the catalogue; no new draft was started.');
 await expect(retry).toBeVisible();await expect(retry).toBeEnabled();
 await expect.poll(()=>terminal?.kind).toBe('requestfailed');assert.ok(terminal.error);
 await expect.poll(()=>closed).toBe(true);assert.equal(firstResponse.writableEnded,false);
 for(const a of [reads,browserReads]){
  assert.equal(a.filter(p=>p==='/api/templates').length,1,'No automatic retry');
  assert.equal(a.filter(p=>p==='/api/auth/get-session').length,1);assert.equal(a.filter(p=>p==='/api/invitations').length,1);
  assert.ok(a.indexOf('/api/templates')<a.indexOf('/api/auth/get-session')&&a.indexOf('/api/auth/get-session')<a.indexOf('/api/invitations'));
 }
 // The existing verified saved card remains usable, while creative checkout
 // and share controls stay default-off. Read only this fictional owned detail.
 const detail=page.waitForResponse(r=>new URL(r.url()).pathname===api);
 await card.click();const detailResponse=await detail;assert.equal(detailResponse.status(),200);assert.deepEqual(await detailResponse.json(),record);
 await expect(form.locator('[name=title]')).toHaveValue(record.draft.title);await expect(page.locator('#save-state')).toHaveText('Saved');
 await expect(page.locator('#editor-draft-version')).toContainText('Saved draft version 3');
 await expect(page.locator('#share-disabled')).toBeVisible();await expect(page.locator('#share-preview')).toBeHidden();
 await expect(page.locator('#checkout-disabled')).toBeVisible();await expect(page.locator('#checkout')).toBeHidden();await expect(create).toBeDisabled();
 assert.equal(reads.includes(api+'/previews'),false);
 // Explicit existing Retry only; no creation, publication, or checkout.
 const recovered=page.waitForResponse(r=>new URL(r.url()).pathname==='/api/templates'&&r.status()===200);
 await retry.click();const receipt=await recovered;assert.deepEqual(await receipt.json(),dto.get('/api/templates')[1]);
 await expect(selector).toBeEnabled();await expect(selector).toBeFocused();await expect(selector.locator('option[value=naadu]')).toHaveText('Naadu');
 await expect(create).toBeEnabled();await expect(retry).toBeHidden();await expect(page.locator('#chosen-template')).toHaveText('Naadu');
 await expect(form.locator('[name=title]')).toHaveValue(record.draft.title);await expect(page.locator('#save-state')).toHaveText('Saved');
 assert.equal(catalogueReads,2);assert.equal(JSON.stringify(record),before);
 for(const a of [reads,browserReads]){
  for(const p of ['/api/auth/capabilities','/api/auth/get-session','/api/invitations',api])assert.equal(a.filter(x=>x===p).length,1);
  assert.equal(a.filter(p=>p==='/api/templates').length,2);
  assert.ok(a.lastIndexOf('/api/templates')>a.indexOf(api));
 }
 assert.equal(await page.evaluate(()=>Object.keys(localStorage).concat(Object.keys(sessionStorage)).some(k=>/create.?intent/i.test(k))),false);
 t.diagnostic('CATALOGUE_INCOMPLETE_BODY_DONE '+JSON.stringify({...await observed(),recordUnchanged:JSON.stringify(record)===before,blocked}));
});
