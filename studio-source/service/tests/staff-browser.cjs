/** Local only. Disposable D1/R2. No real purchase, electronic messages, cloud resources or photos.
 * Run npm ci in ../service, install Playwright, then CHROME_BINARY=/path/to/chromium node service/tests/staff-browser.cjs.
 */
const {createRequire}=require('node:module'),path=require('node:path'),http=require('node:http'),fs=require('node:fs/promises'),assert=require('node:assert/strict');
const {Miniflare,convertV4MiniflareOptions}=createRequire(path.resolve(__dirname,'../package.json'))('miniflare');
const {chromium}=require('playwright'),{png}=require('../../qa/lib.cjs');
(async()=>{const svc=path.resolve(__dirname,'..'),name='private-proof-service';let worker,browser,front;const paths=[],errs=[],egress=[];
 try{
 const mods=await Promise.all(['worker.mjs','review.mjs','images.mjs','recipient.mjs','desk.mjs','owner-activation.mjs'].map(async p=>({type:'ESModule',path:p,contents:await fs.readFile(path.join(svc,p),'utf8')})));
 worker=new Miniflare(convertV4MiniflareOptions({host:'127.0.0.1',workers:[{name,compatibilityDate:'2026-12-01',modules:mods,d1Databases:['DB'],r2Buckets:['PROOFS'],bindings:{AUTH_ORIGIN:'https://identity.example.test'},serviceBindings:{IDENTITY(req){const id={'s=team':'test-operator','s=owner':'test-studio-owner'}[req.headers.get('cookie')];return Response.json(id?{user:{id,emailVerified:true},session:{userId:id,expiresAt:new Date(Date.now()+3600000).toISOString()}}:null)}},outboundService:'offline'},{name:'offline',compatibilityDate:'2026-12-01',modules:true,script:'export default {fetch(){return new Response("offline",{status:503})}}'}]}));
 const db=await worker.getD1Database('DB',name);for(const f of ['0001_photo_studio.sql','0002_private_review.sql','0003_owner_activation.sql']){const sql=await fs.readFile(path.join(svc,'migrations',f),'utf8');await db.batch(sql.replace(/^\s*--.*$/gm,'').split(/;[ \t]*(?:\r?\n|$)/).map(s=>s.trim()).filter(Boolean).map(s=>db.prepare(s)))}
 await db.prepare('INSERT INTO photo_team_operators VALUES(?,1)').bind('test-operator').run();await db.prepare('INSERT INTO photo_verified_purchases VALUES(?,?,1)').bind('demo-sale','test-studio-owner').run();
 front=http.createServer(async(req,res)=>{try{const chunks=[];for await(const c of req)chunks.push(c);const p=req.url;paths.push(p);const bytes=Buffer.concat(chunks);const w=await worker.dispatchFetch('http://'+req.headers.host+p,{method:req.method,headers:req.headers,...(bytes.length?{body:bytes}:{})});res.writeHead(w.status,Object.fromEntries(w.headers.entries())).end(Buffer.from(await w.arrayBuffer()))}catch{res.writeHead(500).end('Test transport failed')}});
 await new Promise(r=>front.listen(0,'127.0.0.1',r));const base='http://127.0.0.1:'+front.address().port;
 const req=async(p,method='GET',payload,who='owner',pngBody=false)=>{const res=await fetch(base+p,{method,headers:{Cookie:'s='+who,...(payload?{'Content-Type':pngBody?'image/png':'application/json',Origin:base}:{})},...(payload?{body:pngBody?payload:JSON.stringify(payload)}:{})});assert.ok(res.ok,method+' fixture '+p+' returned '+res.status);return res.json()};
 browser=await chromium.launch({executablePath:process.env.CHROME_BINARY||undefined,headless:true,args:['--no-sandbox','--disable-dev-shm-usage']});
 const teamCtx=await browser.newContext({viewport:{width:320,height:740},isMobile:true,hasTouch:true});
 await teamCtx.addCookies([{name:'s',value:'team',url:base}]);
 const teamTab=await teamCtx.newPage();teamTab.on('pageerror',e=>errs.push(e.message));
 // A temporary proxy outage must not ask an already signed-in operator to sign in.
 let sessionChecks=0;
 await teamTab.route('**/api/session',route=>++sessionChecks===1?
  route.fulfill({status:503,contentType:'text/plain',body:'Synthetic temporary proxy outage'}):route.continue());
 await teamTab.goto(base+'/activate/team/');
 await teamTab.waitForFunction(()=>document.getElementById('result').textContent!=='Checking team access…');
 const failure=await teamTab.locator('#result').textContent();
 assert.match(failure,/Could not check team access/);
 assert.equal(await teamTab.locator('#team').isVisible(),false);
 assert.equal(paths.filter(x=>x.startsWith('/api/team/studios')).length,0);
 assert.equal(await teamTab.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
 await teamTab.getByRole('button',{name:'Retry access'}).click();
 await teamTab.locator('#team').waitFor();
 assert.equal(sessionChecks,2);
 assert.equal(await teamTab.evaluate(()=>document.activeElement.id),'name');
 assert.equal(await teamTab.getByRole('button',{name:'Retry access'}).isVisible(),false);
 await teamTab.goto(base+'/desk/');await teamTab.getByRole('link',{name:'Manage studio owner activation'}).click();
 await teamTab.getByLabel('Studio name').fill('Synthetic Studio');
 await teamTab.getByLabel('Purchase reference').fill('not-on-ledger');
 await teamTab.getByLabel('Verified owner account ID').fill('test-studio-owner');
 const prepare=teamTab.getByRole('button',{name:'Prepare purchased studio'});
 await prepare.click();await teamTab.waitForFunction(()=>document.getElementById('result').textContent.includes('Verify the details'));
 assert.equal(await teamTab.locator('#action').isVisible(),false);
 await teamTab.getByLabel('Purchase reference').fill('demo-sale');await prepare.click();
 await teamTab.getByRole('button',{name:'Issue 24-hour link'}).click();
 await teamTab.locator('#delivery').waitFor();const first=await teamTab.locator('#link').inputValue();
 assert(first.startsWith(base+'/activate/#activation='));assert.equal(new URL(teamTab.url()).hash,'');
 const replace=teamTab.getByRole('button',{name:'Replace previous link'});
 assert(await replace.isDisabled());await teamTab.getByLabel('I understand the previous link').check();
 await replace.click();await teamTab.waitForFunction(previous=>document.getElementById('link').value!==previous&&!document.getElementById('delivery').hidden,first);
 const latest=await teamTab.locator('#link').inputValue();assert.notEqual(latest,first);
 const old=await fetch(base+'/api/studio-activation/consume',{method:'POST',headers:{'Content-Type':'application/json',Origin:base,Cookie:'s=owner'},body:JSON.stringify({token:new URLSearchParams(new URL(first).hash.slice(1)).get('activation')})});assert.equal(old.status,409);
 await teamTab.getByRole('button',{name:'Hide link'}).click();assert.equal(await teamTab.locator('#link').inputValue(),'');
 await teamTab.getByLabel('Studio name').fill('Other studio');assert(!await teamTab.locator('#action').isVisible());
 assert.equal(await teamTab.evaluate(()=>localStorage.length+sessionStorage.length),0);await teamCtx.close();
 const issued={activationPath:new URL(latest).pathname+new URL(latest).hash};
 const ctx=await browser.newContext({viewport:{width:393,height:870},acceptDownloads:true});
 const page=await ctx.newPage();page.on('pageerror',e=>errs.push(e.message));
 await page.setViewportSize({width:320,height:690});
 await ctx.route('**/*',route=>{const u=route.request().url();if(u.startsWith(base+'/')||u.startsWith('blob:')||u.startsWith('data:'))return route.continue();egress.push(new URL(u).origin);return route.abort()});
 await page.goto(base+'/activate/team/');await page.waitForFunction(()=>document.getElementById('result').textContent.includes('Sign in'));assert(!await page.locator('#team').isVisible());assert(await page.getByRole('button',{name:'Retry access'}).isVisible());
 await page.goto(base+issued.activationPath);const activate=page.getByRole('button',{name:'Activate my studio'});
 await page.waitForFunction(()=>!document.querySelector('#activate').disabled);
 assert.equal(new URL(page.url()).hash,'');assert.equal(paths.filter(p=>p==='/api/studio-activation/consume').length,1);
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth && localStorage.length===0 && sessionStorage.length===0),true);
 assert.deepEqual((await req('/api/session','GET',undefined,'owner')).studios,[]);
 await activate.click();await page.waitForFunction(()=>document.querySelector('#status').textContent.includes('Sign in with your verified'));
 await ctx.addCookies([{name:'s',value:'owner',url:base}]);
 await activate.focus();await page.keyboard.press('Enter');await page.waitForFunction(()=>document.querySelector('#status').textContent.includes('Your Photo Studio is active'));
 assert.equal(await activate.isDisabled(),true);assert(!paths.some(p=>p.includes('sa1_')));
 await page.locator('#desk').click();await page.locator('#workspace').waitFor();assert(!await page.locator('#team-entry').isVisible());
 const offLimits=await ctx.newPage();await offLimits.goto(base+'/activate/team/');await offLimits.waitForFunction(()=>document.getElementById('result').textContent.includes('Only the Shubhavele'));assert(!await offLimits.locator('#team').isVisible());await offLimits.close();
 await page.setViewportSize({width:393,height:870});
 await page.locator('#workspace').waitFor();assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'mobile overflow');
 for(const [kind,value] of [['client','Fictional client'],['project','Winter portraits'],['gallery','Wedding review']]){await page.locator('#new-'+kind).fill(value);await page.locator('#add-'+kind).click();await page.waitForFunction(v=>document.querySelector('#'+v).value!=='',kind)}
 const original=png(7),file={name:'DSC_0001.png',mimeType:'image/png',buffer:original};
 const damaged={name:'damaged <fixture> proof.png',mimeType:'image/png',buffer:Buffer.from('Synthetic invalid PNG')};
 await page.locator('#files').setInputFiles([damaged,file]);await page.locator('#upload').click();
 await page.waitForFunction(()=>!document.querySelector('#workspace').inert);
 const prepared=(await db.prepare('SELECT COUNT(*) AS n FROM photo_proofs').first()).n;
 assert.equal(prepared,1,'A malformed local file prevented a later valid proof from being saved');
 assert.match(await page.locator('#status').textContent(),/1 proof ready.*1 file not imported/);
 const issue=page.getByRole('region',{name:'Files to check'});
 assert.ok(await issue.isVisible());
 assert.match(await issue.locator('li').textContent(),/File 1: damaged <fixture> proof\.png.*Choose a readable JPEG or PNG/);
 assert.equal(await issue.locator('fixture').count(),0);
 assert.equal(await page.locator('#files').evaluate(input=>input.files.length),2);
 for(const width of [320,393]){
  await page.setViewportSize({width,height:870});
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true,'mixed-file list overflows at '+width+'px');
 }
 const localRevision=await db.prepare('SELECT version,items_json FROM photo_gallery_revisions').first();
 assert.equal(localRevision.version,1);assert.equal(JSON.parse(localRevision.items_json).length,1);
 // Simulate an unavailable immutable proof without altering its gallery reference.
 // A repeated PUT is a real 409, not evidence that the file remains readable.
 const proofRow=await db.prepare('SELECT storage_key,asset_id FROM photo_proofs').first();
 assert.ok(proofRow);
 const proofBucket=await worker.getR2Bucket('PROOFS',name),persisted=await proofBucket.get(proofRow.storage_key);
 const saved=new Uint8Array(await persisted.arrayBuffer());
 const lastProofUrl=paths.findLast(p=>p.includes('/proofs/'));
 assert.equal(decodeURIComponent(lastProofUrl.split('/').at(-1)),proofRow.asset_id);
 await proofBucket.delete(proofRow.storage_key); // disposable synthetic object only
 const laterValid={name:'later-valid.png',mimeType:'image/png',buffer:png(9)};
 await page.locator('#files').setInputFiles([file,laterValid]);
 assert.equal(await issue.isVisible(),false);
 const conflicted=page.waitForResponse(r=>r.request().method()==='PUT'&&new URL(r.url()).pathname===lastProofUrl);
 await page.locator('#upload').click();assert.equal((await conflicted).status(),409);
 await page.waitForFunction(()=>!document.querySelector('#workspace').inert);
 assert.match(await page.locator('#status').textContent(),/Could not confirm the existing proof/);
 assert.equal(await page.locator('#files').evaluate(input=>input.files.length),2);
 assert.equal((await db.prepare('SELECT COUNT(*) AS n FROM photo_proofs').first()).n,1);
 assert.equal((await db.prepare('SELECT COUNT(*) AS n FROM photo_gallery_revisions').first()).n,1);
 assert.equal((await proofBucket.list()).objects.length,0);
 // After restoring the exact fixture bytes, replay acknowledges the existing
 // readable proof without claiming that it uploaded or replaced anything.
 await proofBucket.put(proofRow.storage_key,saved,{httpMetadata:persisted.httpMetadata});
 const replaceAttempt=await fetch(base+lastProofUrl,{method:'PUT',
  headers:{Cookie:'s=owner',Origin:base,'Content-Type':'image/png'},body:png(8)});
 assert.equal(replaceAttempt.status,409);
 assert.deepEqual(new Uint8Array(await (await proofBucket.get(proofRow.storage_key)).arrayBuffer()),saved);
 await page.locator('#files').setInputFiles([file]);await page.locator('#upload').click();
 await page.waitForFunction(()=>document.querySelector('#status').textContent.includes('Existing proof kept'));
 assert.equal((await proofBucket.list()).objects.length,1);
 assert.equal(await page.locator('#files').evaluate(input=>input.files.length),0);
 await page.locator('#role').selectOption('couple');await page.locator('#issue').click();await page.locator('#out').waitFor();const link=await page.locator('#out').inputValue();assert(link.startsWith(base+'/review/#review='));
 const client=await browser.newContext({viewport:{width:390,height:844}}),guest=await client.newPage();await guest.goto(link);await guest.locator('.proof img').waitFor();await guest.locator('.proof').click();await guest.waitForFunction(()=>document.querySelector('#status').textContent==='Saved');guest.once('dialog',d=>d.accept());await guest.locator('#approve').click();await guest.waitForFunction(()=>document.querySelector('#tally').textContent.includes('Finalized'));
 await page.locator('#refresh').click();await page.waitForFunction(()=>!document.querySelector('#export').disabled);const [dl]=await Promise.all([page.waitForEvent('download'),page.locator('#export').click()]);const stream=await dl.createReadStream(),chunks=[];for await(const chunk of stream)chunks.push(chunk);const data=JSON.parse(Buffer.concat(chunks).toString());assert.equal(data.revision,1);assert.equal(data.records[0].fileName,file.name);assert.equal(data.records[0].sourceSHA256,require('node:crypto').createHash('sha256').update(original).digest('hex'));
 await page.locator('#grants button').click();await page.waitForFunction(()=>document.querySelector('#grants').textContent.includes('revoked'));await guest.goto(link);await guest.waitForFunction(()=>document.querySelector('#status').textContent.includes('expired'));assert.equal(await guest.locator('.proof').count(),0);
 assert.deepEqual(egress,[]);assert.deepEqual(errs,[]);console.log('PASS: 320px session outage fails closed and retries without losing authorization guidance; team desk entry with no photographer membership, ledger mismatch blocked, deliberate replacement invalidates its predecessor, raw link safely hidden; explicit keyboard activation (320px), no activation on link open, signed-out recovery and URL cleanup; staff browser (393px), purchased studio project and gallery, original-file hash, local resize, actual private D1/R2 upload, idempotent reimport, couple link (390px), full review, exact approved JSON download and revocation.');
 }finally{if(browser)await browser.close();if(front){front.closeAllConnections();await new Promise(r=>front.close(r))}if(worker)await worker.dispose()}
})().catch(err=>{console.error(String(err.stack||err).replace(/(?:ps1|sa1)_[a-f0-9]{64}/g,'[redacted]'));process.exitCode=1});
