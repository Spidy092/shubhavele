import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFile,stat} from 'node:fs/promises';
import {resolve,extname,sep} from 'node:path';
import {chromium} from '@playwright/test';
import {supportFixture} from './fixtures/customer-support-local.mjs';

const dist=resolve(process.env.SUPPORT_STATIC_DIST||'dist');
const mime={'.html':'text/html; charset=utf-8','.js':'text/javascript','.css':'text/css','.woff2':'font/woff2','.webp':'image/webp','.png':'image/png','.ico':'image/x-icon'};

for(const focusMode of ['uninterrupted','outside'])test('actual local in-app support shell '+focusMode+' submits, recovers same receipt and looks up status', {timeout:180000},async t=>{
 let fixture,drop=true,releaseAmbiguous,committedAmbiguous;const posts=[];
 const held=new Promise(resolve=>{committedAmbiguous=resolve});
 const release=new Promise(resolve=>{releaseAmbiguous=resolve});
 t.after(()=>releaseAmbiguous());
 const server=createServer(async(req,res)=>{
  try{
   const url=new URL(req.url,'http://localhost');
   if(url.pathname.startsWith('/api/')){
    if(!fixture){res.writeHead(503);res.end();return}
    const headers=new Headers();
    for(const [name,value] of Object.entries(req.headers))if(typeof value==='string')headers.set(name,value);
    const chunks=[];for await(const chunk of req)chunks.push(chunk);
    const body=chunks.length?Buffer.concat(chunks):undefined;
    const response=await fixture.mf.dispatchFetch(fixture.origin+req.url,{method:req.method,headers,redirect:'manual',...(body?{body}:{})});
    const bytes=Buffer.from(await response.arrayBuffer());
    if(url.pathname==='/api/support/requests'&&req.method==='POST')posts.push({body:JSON.parse(body),status:response.status});
    // Only a disposable ambiguous response, after the actual app accepted
    // the exact first request. The browser must explicitly retry the same key.
    if(drop&&url.pathname==='/api/support/requests'&&req.method==='POST'&&response.status===201){drop=false;committedAmbiguous();await release;res.writeHead(503,{'Content-Type':'application/json','Cache-Control':'no-store'});res.end(JSON.stringify({error:'fixture_receipt_not_confirmed'}));return}
    const output=Object.fromEntries(response.headers);delete output['content-length'];delete output['content-encoding'];
    const cookies=response.headers.getSetCookie();if(cookies.length)output['set-cookie']=cookies;
    res.writeHead(response.status,output);res.end(bytes);return;
   }
   const name=decodeURIComponent(url.pathname);let path=resolve(dist,'.'+name);
   if(path!==dist&&!path.startsWith(dist+sep))throw Error('outside fixture');
   if((await stat(path)).isDirectory())path=resolve(path,'index.html');
   const bytes=await readFile(path);res.writeHead(200,{'Content-Type':mime[extname(path)]||'application/octet-stream'});res.end(bytes);
  }catch{if(!res.headersSent)res.writeHead(404);res.end()}
 });
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 t.after(()=>new Promise(r=>server.close(r)));
 const origin='http://127.0.0.1:'+server.address().port;
 fixture=await supportFixture(t,{origin});
 const a=await fixture.account('support-browser');
 assert.ok(process.env.LOCAL_CHROMIUM,'set LOCAL_CHROMIUM to the authorized local Chromium executable');
 const browser=await chromium.launch({executablePath:process.env.LOCAL_CHROMIUM,headless:true,args:['--no-sandbox','--disable-dev-shm-usage','--mute-audio']});
 t.after(()=>browser.close());
 const context=await browser.newContext({viewport:{width:390,height:844}});
 const blocked=[];
 await context.route('**/*',route=>{const u=new URL(route.request().url());if(u.origin===origin)return route.continue();blocked.push(u.origin);return route.abort()});
 const page=await context.newPage();page.setDefaultTimeout(20000);
 await page.goto(origin+'/app/support/',{waitUntil:'load'});
 await page.locator('#support-unavailable').waitFor({state:'visible'});
 assert.equal(await page.locator('#support-private').isVisible(),false);
 const at=a.cookie.indexOf('=');
 await context.addCookies([{name:a.cookie.slice(0,at),value:a.cookie.slice(at+1),url:origin,httpOnly:true,sameSite:'Lax'}]);
 await page.reload({waitUntil:'load'});
 await page.locator('#support-private').waitFor({state:'visible'});
 assert.equal(await page.locator('#support-category option[value="studio_assistance"]').isDisabled(),true);
 const continuity=(await page.locator('#support-continuity').textContent())||'';
 assert.match(continuity,/hosting continues through its purchased term/);assert.match(continuity,/platform technical support/);assert.match(continuity,/not passwords/);assert.match(continuity,/does not automatically transfer custody or incur a new charge/);
 await page.locator('#support-category').selectOption('platform_technical');
 await page.locator('#support-subject').fill('Fictional paid-site question');
 await page.locator('#support-message').fill('A fictional support request for continuity.');
 await page.locator('#support-send').click();
 await held;
 const outside=page.getByRole('link',{name:'Invitation studio',exact:true});
 if(focusMode==='outside'){await outside.focus();assert.equal(await outside.evaluate(e=>document.activeElement===e),true);}
 releaseAmbiguous();
 const retry=page.locator('#support-retry');await retry.waitFor({state:'visible'});
 await page.waitForFunction(()=>!document.querySelector('#support-retry').disabled);
 if(focusMode==='outside')assert.equal(await outside.evaluate(e=>document.activeElement===e),true,'Deliberate outside focus must not move to Retry');
 else assert.equal(await retry.evaluate(e=>document.activeElement===e),true,'Uninterrupted ambiguous receipt must focus Retry');
 assert.equal(posts.length,1);assert.equal(posts[0].status,201);
 t.diagnostic(JSON.stringify({focusMode,active:await page.evaluate(()=>({tag:document.activeElement.tagName,id:document.activeElement.id})),committed:posts.length}));
 assert.equal(await page.locator('#support-subject').getAttribute('readonly'),'');
 assert.equal((await fixture.db.prepare('SELECT COUNT(*) n FROM support_intake_requests').first()).n,1);
 if(focusMode==='uninterrupted')await page.keyboard.press('Enter');else await retry.click();
 await page.locator('#support-receipt').waitFor({state:'visible'});
 assert.equal(posts.length,2);assert.deepEqual(posts[1].body,posts[0].body);assert.equal(posts[1].status,200);
 const code=(await page.locator('#support-receipt-code').textContent()).trim();
 assert.match(code,/^SV-SUP-[A-F0-9]{8}$/);
 assert.equal((await page.locator('#support-receipt-state').textContent()).trim(),'Submitted');
 assert.match(await page.locator('#support-receipt-notice').textContent(),/does not authorize charges or guarantee a deadline/);
 assert.equal(await page.locator('#support-history-list').isVisible(),false);
 assert.match(await page.locator('#support-history-note').textContent(),/Check or refresh this case/);
 assert.equal((await fixture.db.prepare('SELECT COUNT(*) n FROM support_intake_requests').first()).n,1);
 assert.equal((await fixture.db.prepare('SELECT COUNT(*) n FROM support_intake_events').first()).n,1);
 for(const width of [320,360,390,768,1440]){
  await page.setViewportSize({width,height:900});
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
 }
 await page.reload({waitUntil:'load'});
 await page.locator('#support-private').waitFor({state:'visible'});
 assert.equal(await page.locator('#support-receipt').isVisible(),false);
 await page.locator('#support-code').fill(code);
 await page.locator('#support-find').click();
 await page.locator('#support-receipt').waitFor({state:'visible'});
 assert.equal((await page.locator('#support-receipt-code').textContent()).trim(),code);
 assert.equal((await page.locator('#support-receipt-state').textContent()).trim(),'Submitted');
 assert.equal(await page.evaluate(()=>document.activeElement.id),'support-receipt-heading');
 assert.equal(await page.locator('#support-history-list').isVisible(),true);
 assert.equal(await page.locator('#support-history-list li').count(),1);
 assert.match(await page.locator('#support-history-list li').textContent(),/^Submitted · /);
 assert.match(await page.locator('#support-history-note').textContent(),/do not establish a transfer or resolve the underlying problem/);
 // The actual recorded history remains readable at every existing width;
 // this checks the same rendered receipt, with no further case request.
 for(const width of [320,360,390,768,1440]){
  await page.setViewportSize({width,height:900});
  assert.equal(await page.locator('#support-history-list').isVisible(),true);
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
  assert.ok(await page.locator('#support-history-list li').evaluate(el=>{const r=el.getBoundingClientRect();return r.left>=0&&r.right<=innerWidth+1&&el.scrollWidth<=el.clientWidth+1}));
 }
 // A displayed case is tied to the normalized lookup value. Editing to
 // another value must not leave the previous receipt or its Refresh action
 // visible, and an ordinary in-flight read must not overwrite an edit.
 await page.locator('#support-code').fill(code.toLowerCase());
 assert.equal(await page.locator('#support-receipt').isVisible(),true);
 await page.locator('#support-code').fill('SV-SUP-');
 assert.equal(await page.locator('#support-receipt').isVisible(),false);
 assert.equal(await page.locator('#support-refresh').isVisible(),false);
 assert.equal(await page.locator('#support-history-list li').count(),0);
 assert.equal(await page.locator('#support-code').inputValue(),'SV-SUP-');
 await page.locator('#support-code').fill(code);
 let resume;const hold=new Promise(resolve=>{resume=resolve});
 const existingCase=origin+'/api/support/requests/'+code;
 await page.route(existingCase,async route=>{await hold;await route.continue()});
 try{
  const requested=page.waitForRequest(existingCase);
  await page.locator('#support-find').click();await requested;
  assert.equal(await page.locator('#support-code').evaluate(e=>e.readOnly),true);
  // A deliberate focus move during a pending successful lookup must not be undone by its result.
  await page.locator('#support-subject').focus();
  assert.equal(await page.evaluate(()=>document.activeElement.id),'support-subject');
 }finally{resume();}
 await page.locator('#support-receipt').waitFor({state:'visible'});
 assert.equal(await page.locator('#support-code').evaluate(e=>e.readOnly),false);
 assert.equal(await page.evaluate(()=>document.activeElement.id),'support-subject');
 assert.equal((await page.locator('#support-receipt-code').textContent()).trim(),code);
 assert.equal(await page.locator('#support-history-list li').count(),1);
 assert.equal((await fixture.db.prepare('SELECT COUNT(*) n FROM support_intake_requests').first()).n,1);
 assert.equal((await fixture.db.prepare('SELECT COUNT(*) n FROM support_intake_events').first()).n,1);
 assert.deepEqual(blocked,[]);
 await context.close();
 const staticContext=await browser.newContext({javaScriptEnabled:false,viewport:{width:320,height:800}});
 await staticContext.route('**/*',route=>{const u=new URL(route.request().url());if(u.origin===origin)return route.continue();blocked.push(u.origin);return route.abort()});
 const staticPage=await staticContext.newPage();await staticPage.goto(origin+'/app/support/',{waitUntil:'load'});
 assert.match(await staticPage.locator('noscript').textContent(),/JavaScript and a verified account/);
 assert.equal((await staticPage.locator('#support-status').textContent()).trim(),'Use a verified account and JavaScript to request support.');
 assert.equal(await staticPage.locator('#support-private').isVisible(),false);
 await staticContext.close();assert.deepEqual(blocked,[]);
});

test('support ordinary GET deadline includes headers and body while POST remains untouched (source fixture)',async()=>{
 const source=await readFile(new URL('../src/lib/customer-support-client.ts',import.meta.url),'utf8');
 const start=source.indexOf('class ApiError extends Error'),end=source.indexOf('async function sessionOwner()',start);
 assert.ok(start>=0&&end>start);
 const {stripTypeScriptTypes}=await import('node:module');
 const code=stripTypeScriptTypes(source.slice(start,end),{mode:'transform'});
 const wait=()=>new Promise(r=>setImmediate(r));
 const make=(mode)=>{
  let callback,cleared=0,signal,seen;
  const defer=s=>new Promise((_,reject)=>s?.addEventListener('abort',()=>reject(new DOMException('aborted','AbortError')),{once:true}));
  const fetch=async(path,opts)=>{seen={path,opts};signal=opts.signal;
   if(mode==='headers')return defer(signal);
   return {ok:true,status:200,headers:new Map([['content-type','application/json']]),
    json:()=>mode==='body'?defer(signal):Promise.resolve({case:'fictional'})};};
  const api=new Function('fetch','AbortController','setTimeout','clearTimeout',code+'return api;')(fetch,AbortController,(f,ms)=>{assert.equal(ms,10000);callback=f;return 77},x=>{assert.equal(x,77);cleared++});
  return {api,expire:()=>{assert.equal(typeof callback,'function','GET deadline absent');callback()},get:()=>({cleared,signal,seen,callback})};
 };
 // Exact existing POST method, JSON body and context are preserved.
 const post=make('post'),payload={clientRequestId:'fictional-same-key',category:'platform_technical',subject:'Fictional',message:'Fictional request'};
 assert.deepEqual(await post.api('/api/support/requests',payload,'fixture-owner'),{case:'fictional'});
 assert.equal(post.get().callback,undefined);assert.equal(post.get().signal,undefined);
 assert.equal(post.get().seen.opts.method,'POST');assert.equal(post.get().seen.opts.body,JSON.stringify(payload));
 assert.equal(post.get().seen.opts.headers['x-invitation-context'],'fixture-owner');
 for(const mode of ['headers','body']){
  const f=make(mode),outcome=f.api('/api/support/requests/SV-SUP-ABCDEF12').then(()=>({state:'resolved'}),e=>({state:'rejected',code:e.code}));
  await wait();f.expire();assert.deepEqual(await Promise.race([outcome,wait().then(()=>({state:'pending'}))]),{state:'rejected',code:'read_timed_out'});
  assert.equal(f.get().signal.aborted,true);assert.equal(f.get().cleared,1);assert.equal(f.get().seen.opts.cache,'no-store');assert.equal(f.get().seen.opts.method,'GET');
 }
});

test('actual verified support history reopens only via explicit retry after headers/body stalls and conceals uncertain identity',{timeout:180000},async t=>{
 const off=resolve(process.env.SUPPORT_STATIC_OFF_DIST||'dist-off');
 assert.ok((await stat(off)).isDirectory(),'designated default-off static build');
 await assert.rejects(stat(resolve(off,'app/support/index.html')),e=>e.code==='ENOENT');
 assert.ok((await stat(resolve(dist,'app/support/index.html'))).isFile());
 const code='SV-SUP-ABCDEF12',path='/api/support/requests/'+code;
 let fixture,nextHold=null,corruptOnce=false;
 const holds=new Set(),reads=[],sessions=[],unexpected=[],blocked=[],errors=[];
 const hold=(target,kind)=>{assert.equal(nextHold,null);let found,finish;
  const started=new Promise(r=>found=r),wait=new Promise(r=>finish=r);
  const current={target,kind,found,wait,finish};nextHold=current;holds.add(current);
  return {started,release(){finish();holds.delete(current)}};
 };
 const server=createServer(async(req,res)=>{
  try{
   const url=new URL(req.url,'http://localhost');
   if(url.pathname.startsWith('/api/')){
    if(!fixture||req.method!=='GET'||!['/api/auth/get-session','/api/support/requests',path].includes(url.pathname)){
     unexpected.push(req.method+' '+url.pathname);res.writeHead(404,{'Content-Type':'application/json'});res.end('{"error":"outside_fixture"}');return;
    }
    if(url.pathname===path)reads.push(path);
    if(url.pathname==='/api/auth/get-session')sessions.push(url.pathname);
    const h=nextHold?.target===url.pathname?nextHold:null;if(h)nextHold=null;
    const headers=new Headers();for(const [name,value] of Object.entries(req.headers))if(typeof value==='string')headers.set(name,value);
    const response=await fixture.mf.dispatchFetch(fixture.origin+req.url,{method:req.method,headers,redirect:'manual'});
    let bytes=Buffer.from(await response.arrayBuffer());
    // Explicit defensive inconsistent fictional transport response, not a
    // reachable server mismatch or real case. Never render its receipt.
    if(corruptOnce&&url.pathname===path&&response.status===200){corruptOnce=false;const data=JSON.parse(bytes);data.case.acknowledgementCode='SV-SUP-12345678';bytes=Buffer.from(JSON.stringify(data));}
    const output=Object.fromEntries(response.headers);delete output['content-length'];delete output['content-encoding'];
    if(h?.kind==='headers'){h.found();await h.wait;if(res.destroyed)return;}
    res.writeHead(response.status,output);
    if(h?.kind==='body'){res.write(bytes.subarray(0,1));h.found();await h.wait;if(res.destroyed)return;res.end(bytes.subarray(1));return;}
    res.end(bytes);return;
   }
   let file=resolve(dist,'.'+decodeURIComponent(url.pathname));if(file!==dist&&!file.startsWith(dist+sep))throw Error('outside fixture');
   if((await stat(file)).isDirectory())file=resolve(file,'index.html');
   res.writeHead(200,{'Content-Type':mime[extname(file)]||'application/octet-stream'});res.end(await readFile(file));
  }catch{if(!res.headersSent)res.writeHead(404);res.end();}
 });
 await new Promise((ok,fail)=>{server.once('error',fail);server.listen(0,'127.0.0.1',ok)});
 t.after(async()=>{for(const h of holds)h.finish();server.closeAllConnections();await new Promise(r=>server.close(r))});
 const origin='http://127.0.0.1:'+server.address().port;
 fixture=await supportFixture(t,{origin});const a=await fixture.account('support-history-deadline');
 const stamp=Date.now()-1000,caseId='fictional-history-case';
 // Inert pre-recorded metadata in the disposable local fixture, not any
 // support submission, transition, charge or actual requester data.
 await fixture.db.prepare(`INSERT INTO support_intake_requests
  (id,requester_id,client_request_id,category,routing_queue,subject,message,state,acknowledgement_code,created_at,updated_at)
  VALUES(?,?,?,'platform_technical','platform_engineering','Fictional continuity','Fictional support case','submitted',?,?,?)`).bind(caseId,a.id,'fixture-history-intent',code,stamp,stamp).run();
 await fixture.db.prepare(`INSERT INTO support_intake_events(id,request_id,actor_id,action,next_state,recorded_at)
  VALUES(?,?,?,'submitted','submitted',?)`).bind('fictional-history-event',caseId,a.id,stamp).run();
 const snapshot=async()=>({cases:(await fixture.db.prepare('SELECT * FROM support_intake_requests ORDER BY id').all()).results,events:(await fixture.db.prepare('SELECT * FROM support_intake_events ORDER BY id').all()).results});
 const before=await snapshot();
 assert.ok(process.env.LOCAL_CHROMIUM);
 const browser=await chromium.launch({executablePath:process.env.LOCAL_CHROMIUM,headless:true,args:['--no-sandbox','--disable-dev-shm-usage','--mute-audio']});t.after(()=>browser.close());
 const context=await browser.newContext({viewport:{width:390,height:844},serviceWorkers:'block'});t.after(()=>context.close());
 await context.route('**/*',route=>{if(new URL(route.request().url()).origin===origin)return route.continue();blocked.push(route.request().url());return route.abort()});
 const page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));page.setDefaultTimeout(16000);
 const input=page.locator('#support-code'),find=page.locator('#support-find'),receipt=page.locator('#support-receipt'),history=page.locator('#support-history-list'),error=page.locator('#support-error'),privatePage=page.locator('#support-private');
 const {expect}=await import('@playwright/test');
 const addCookie=async()=>{const at=a.cookie.indexOf('=');await context.addCookies([{name:a.cookie.slice(0,at),value:a.cookie.slice(at+1),url:origin,httpOnly:true,sameSite:'Lax'}]);};
 await addCookie();await page.goto(origin+'/app/support/',{waitUntil:'load'});await expect(privatePage).toBeVisible();assert.equal(reads.length,0);
 const verify=async()=>{await expect(receipt).toBeVisible();await expect(page.locator('#support-receipt-code')).toHaveText(code);await expect(history).toBeVisible();await expect(history.locator('li')).toHaveCount(1);await expect(history.locator('li')).toHaveText(/^Submitted · /);};
 await input.fill(code);await find.click();await verify();assert.equal(reads.length,1);
 for(const kind of ['headers','body']){
  const h=hold(path,kind),count=reads.length,sessionCount=sessions.length;
  await find.click();await h.started;
  await expect(receipt).toBeHidden();await expect(history.locator('li')).toHaveCount(0);await expect(find).toBeDisabled();await expect(input).toHaveAttribute('readonly','');
  try{
   await expect(error).toHaveText('Case status check timed out. Check status again.',{timeout:14000});
   await expect(find).toBeEnabled();await expect(input).not.toHaveAttribute('readonly','');await expect(input).toHaveValue(code);
   assert.equal(reads.length,count+1,'only one explicit read, no automatic retry');assert.ok(sessions.length>=sessionCount+2,'fresh verified session before and after timeout');
  }finally{h.release()}
  await expect(receipt).toBeHidden();await expect(history.locator('li')).toHaveCount(0);
  await find.click();await verify();assert.equal(reads.length,count+2);
 }
 corruptOnce=true;const prior=reads.length;await find.click();
 await expect(error).toHaveText('Could not check case status. Try again.');await expect(receipt).toBeHidden();await expect(history.locator('li')).toHaveCount(0);
 await expect(input).toHaveValue(code);assert.equal(reads.length,prior+1);
 await find.click();await verify();
 const h=hold(path,'headers'),count=reads.length;await find.click();await h.started;await context.clearCookies();
 try{await expect(privatePage).toBeHidden({timeout:14000});await expect(input).toHaveValue('');await expect(history.locator('li')).toHaveCount(0);assert.equal(reads.length,count+1);}
 finally{h.release()}
 await addCookie();await page.locator('#support-check-again').click();await expect(privatePage).toBeVisible();await expect(input).toHaveValue('');
 await expect(receipt).toBeHidden();assert.equal(reads.length,count+1);
 assert.deepEqual(await snapshot(),before);assert.deepEqual(unexpected,[]);assert.deepEqual(blocked,[]);assert.deepEqual(errors,[]);
 t.diagnostic('Actual local verified own historical receipt GET; header/body timeout and explicit recovery only; no support POST or changed case/charge/transfer.');
});
