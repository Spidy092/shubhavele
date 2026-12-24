/** Local only. Disposable D1/R2. No real purchase, electronic messages, cloud resources or photos.
 * Run npm ci in ../service, install Playwright, then CHROME_BINARY=/path/to/chromium node review/worker-browser.cjs.
 */
const {createRequire}=require('node:module'),path=require('node:path'),http=require('node:http'),fs=require('node:fs/promises'),assert=require('node:assert/strict');
const {Miniflare,convertV4MiniflareOptions}=createRequire(path.resolve(__dirname,'../service/package.json'))('miniflare');
const {chromium}=require('playwright'),{png}=require('../qa/lib.cjs');
(async()=>{const svc=path.resolve(__dirname,'../service'),name='private-proof-service';let worker,browser,front;const paths=[],errs=[],egress=[];
 try{
 const albumUI=await require('./album-assets.cjs')();
 const mods=await Promise.all(['pilot.mjs','worker.mjs','album-pilot.mjs','review.mjs','images.mjs','recipient.mjs','desk.mjs','owner-activation.mjs'].map(async p=>({type:'ESModule',path:p,contents:p==='pilot.mjs'?"import {createPhotoStudioWorker} from './worker.mjs';import {albumPilot} from './album-pilot.mjs';export default createPhotoStudioWorker({albumPilot});":await fs.readFile(path.join(svc,p),'utf8')})));
 worker=new Miniflare(convertV4MiniflareOptions({host:'127.0.0.1',workers:[{name,compatibilityDate:'2026-12-01',modules:mods,d1Databases:['DB'],r2Buckets:['PROOFS','ALBUM_FILES'],bindings:{STUDIO_ALBUM_PILOT:'enabled',STUDIO_PROOF_ALLOWANCE:'enabled',STUDIO_REVIEW_NOTES:'enabled',AUTH_ORIGIN:'https://identity.example.test'},serviceBindings:{ALBUM_UI:albumUI,IDENTITY(req){const id={'s=client':'customer-album','s=team':'test-operator','s=owner':'test-studio-owner'}[req.headers.get('cookie')];return Response.json(id?{user:{id,emailVerified:true},session:{userId:id,expiresAt:new Date(Date.now()+3600000).toISOString()}}:null)}},outboundService:'offline'},{name:'offline',compatibilityDate:'2026-12-01',modules:true,script:'export default {fetch(){return new Response("offline",{status:503})}}'}]}));
 const db=await worker.getD1Database('DB',name);for(const f of ['0001_photo_studio.sql','0002_private_review.sql','0003_owner_activation.sql','../proposed/0004_studio_requests.sql','../proposed/0005_booking_history.sql','../proposed/0006_studio_operations.sql','../proposed/0008_review_notes.sql','../proposed/0009_album_delivery.sql','../proposed/0011_proof_allowance.sql']){const sql=await fs.readFile(path.join(svc,'migrations',f),'utf8');await db.batch(sql.replace(/^\s*--.*$/gm,'').split(/;[ \t]*(?:\r?\n|$)/).map(s=>s.trim()).filter(Boolean).map(s=>db.prepare(s)))}
 await db.prepare('INSERT INTO photo_team_operators VALUES(?,1)').bind('test-operator').run();await db.prepare('INSERT INTO photo_verified_purchases VALUES(?,?,1)').bind('demo-sale','test-studio-owner').run();
 front=http.createServer(async(req,res)=>{try{const chunks=[];for await(const c of req)chunks.push(c);const p=req.url;paths.push(p);const bytes=Buffer.concat(chunks);const w=await worker.dispatchFetch('http://'+req.headers.host+p,{method:req.method,headers:req.headers,...(bytes.length?{body:bytes}:{})});res.writeHead(w.status,Object.fromEntries(w.headers.entries())).end(Buffer.from(await w.arrayBuffer()))}catch{res.writeHead(500).end('Test transport failed')}});
 await new Promise(r=>front.listen(0,'127.0.0.1',r));const base='http://127.0.0.1:'+front.address().port;
 const req=async(p,method='GET',payload,who='owner',pngBody=false)=>{const res=await fetch(base+p,{method,headers:{Cookie:'s='+who,...(payload?{'Content-Type':pngBody?'image/png':'application/json',Origin:base}:{})},...(payload?{body:pngBody?payload:JSON.stringify(payload)}:{})});assert.ok(res.ok,method+' fixture '+p+' returned '+res.status);return res.json()};
 const s=await req('/api/team/studios','POST',{name:'Synthetic Studio',purchaseReference:'demo-sale',ownerSubject:'test-studio-owner'},'team'),org='/api/studios/'+s.id;
 const issued=await req('/api/team/studios/'+s.id+'/activation','POST',{expectedGeneration:0},'team');
 await req('/api/studio-activation/consume','POST',{token:new URLSearchParams(issued.activationPath.split('#')[1]).get('activation')},'owner');
 await db.prepare("INSERT INTO photo_proof_allowances VALUES(?,?,?,unixepoch()+3600)").bind(s.id,'fixture-offer-1',1_000_000).run();
 const cl=await req(org+'/clients','POST',{name:'Fictional couple'}),p=await req(org+'/projects','POST',{name:'January ceremony',clientId:cl.id}),g=await req(org+'/galleries','POST',{name:'Synthetic proof session',projectId:p.id}),gal=org+'/galleries/'+g.id;
 await req(gal+'/revisions','POST',{expectedVersion:0,items:[{assetId:'portrait-A',fileName:'IMG_0001.png'},{assetId:'portrait-B',fileName:'IMG_0001.png'},{assetId:'preview-pending',fileName:'unuploaded-synthetic.png'}]});
 for(const [i,id]of ['portrait-A','portrait-B'].entries())await req(gal+'/proofs/'+id,'PUT',png(i+1),'owner',true);
 const grant=role=>req(gal+'/grants','POST',{version:1,role,expiresInHours:1}),ff=await grant('family'),cc=await grant('couple'),other=await grant('couple');
 browser=await chromium.launch({executablePath:process.env.CHROME_BINARY||undefined,headless:true,args:['--no-sandbox','--disable-dev-shm-usage']});
 async function entry(grant,w=390,manual=false){const cx=await browser.newContext({viewport:{width:w,height:800},isMobile:w<600,hasTouch:w<600});await cx.route('**/*',r=>{let u=r.request().url();if(u.startsWith(base+'/')||u.startsWith('blob:')||u.startsWith('data:'))return r.continue();egress.push(new URL(u).origin);return r.abort()});const tab=await cx.newPage();tab.on('pageerror',e=>errs.push(e.message));tab.setDefaultTimeout(13000);await tab.goto(base+'/review/'+(manual?'':'#review='+grant.token));if(manual){await tab.locator('input[type=password]').fill(grant.token);await tab.getByRole('button',{name:/open|enter/i}).first().click()}await tab.locator('.proof').first().waitFor();assert.equal(new URL(tab.url()).hash,'');return tab}
 const staleFamily=await entry(ff,390),a=await entry(ff,320), proof=(tab,id)=>tab.locator('.proof').filter({hasText:id});await a.waitForFunction(()=>[...document.querySelectorAll('.proof img')].length===2&&[...document.querySelectorAll('.proof img')].every(im=>im.complete&&im.naturalWidth>0));await proof(a,'portrait-B').focus();await a.keyboard.press('Space');await a.waitForFunction(()=>document.querySelector('#status').textContent==='Saved');
 assert.equal(await proof(a,'portrait-B').evaluate(button=>document.activeElement===button),true,'Keyboard focus must stay on the selected proof after saving');
 assert.equal(await proof(a,'portrait-B').evaluate(button=>getComputedStyle(button).outlineColor),'rgb(30, 89, 130)','Selected keyboard focus is visually distinct');
 await a.keyboard.press('Shift+Tab');
 assert.equal(await proof(a,'portrait-A').evaluate(button=>document.activeElement===button),true,'Keyboard reading order continues from the focused proof');
 assert.equal(await proof(a,'portrait-B').evaluate(button=>getComputedStyle(button).outlineColor),'rgb(35, 87, 62)','A selected but unfocused proof keeps its separate selected outline');
 // This tab was opened before another device saved. Keep the same proof control
 // focused when a normal edition conflict reloads the authoritative selection.
 await proof(staleFamily,'portrait-A').focus();await staleFamily.keyboard.press('Enter');
 await staleFamily.waitForFunction(()=>document.querySelector('#status').textContent.includes('Another device changed these picks.'));
 assert.equal(await proof(staleFamily,'portrait-A').evaluate(button=>document.activeElement===button),true,'Focus must follow the same proof after a conflict reload');
 assert.equal(await proof(staleFamily,'portrait-B').getAttribute('aria-pressed'),'true');
 assert.equal(await proof(staleFamily,'portrait-A').getAttribute('aria-pressed'),'false');
 await staleFamily.context().close();
 assert.equal(await a.locator('#approve').count(),0);assert(await a.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
 assert.match(await proof(a,'preview-pending').textContent(),/Preview not available yet/);
 assert.ok(await proof(a,'preview-pending').isDisabled(),'metadata without a private preview cannot be selected in this tab');
 assert.equal(await a.getByRole('button',{name:'Retry unavailable previews'}).isVisible(),false);
 // A saved selection belongs to a real preview, not merely its D1 row. An
 // unavailable private blob must not leave the recipient's approval button active.
 const recoveryPass=await grant('couple'),beforeLoss=await entry(recoveryPass,320);
 await beforeLoss.waitForFunction(()=>document.querySelector('.proof img')?.naturalWidth>0);
 await proof(beforeLoss,'portrait-A').click();
 await beforeLoss.waitForFunction(()=>document.querySelector('#status').textContent==='Saved');
 await beforeLoss.context().close();
 const bucket=await worker.getR2Bucket('PROOFS',name);
 const key=(await db.prepare("SELECT storage_key FROM photo_proofs WHERE gallery_id=? AND asset_id='portrait-A'").bind(g.id).first()).storage_key;
 const storedProof=await bucket.get(key),savedBytes=new Uint8Array(await storedProof.arrayBuffer());
 await bucket.delete(key); // disposable fixture only
 const bypass=await worker.dispatchFetch('http://127.0.0.1/api/review/approve',{
   method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+recoveryPass.token},
   body:JSON.stringify({expectedEdition:1})
 });
 assert.equal(bypass.status,409);
 assert.match((await bypass.json()).error,/preview unavailable/);
 const recovery=await entry(recoveryPass,320);
 await proof(recovery,'portrait-A').getByText('Preview unavailable',{exact:true}).waitFor();
 assert.equal(await proof(recovery,'portrait-A').getAttribute('aria-pressed'),'true','saved choice was lost on failed readback');
 assert.ok(await recovery.locator('#approve').isDisabled(),'An unavailable selected preview left approval enabled');
 assert.match(await recovery.locator('#preview-note').textContent(),/Retry unavailable previews or remove/);
 assert.equal(await proof(recovery,'portrait-B').getAttribute('aria-pressed'),'false');
 assert.equal(await recovery.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
 const retry=recovery.getByRole('button',{name:'Retry unavailable previews'});
 assert.ok(await retry.isEnabled());
 await bucket.put(key,savedBytes,{httpMetadata:storedProof.httpMetadata});
 await retry.focus();await recovery.keyboard.press('Enter');
 await proof(recovery,'portrait-A').locator('img').waitFor();
 await retry.waitFor({state:'hidden'});
 assert.equal(await recovery.locator('#tally').evaluate(el=>document.activeElement===el),true,'A resolved retry focuses the selection tally instead of disappearing under the keyboard');
 await recovery.waitForFunction(()=>!document.querySelector('#approve').disabled);
 assert.equal(await proof(recovery,'portrait-A').getAttribute('aria-pressed'),'true');
 assert.equal(await proof(recovery,'portrait-B').getAttribute('aria-pressed'),'false');
 assert.equal((await req(gal+'/couple-approval')).approval,null,'retry must not finalize or publish');
 await recovery.context().close();
 const b=await entry(cc),c=await entry(other,1100);assert.match(await proof(b,'portrait-B').textContent(),/1 family suggestion/);await proof(c,'portrait-B').click();await c.waitForFunction(()=>document.querySelector('#status').textContent==='Saved');
 await proof(b,'portrait-A').click();await b.waitForFunction(()=>document.querySelector('#status').textContent==='Saved');b.once('dialog',d=>d.accept());await b.locator('#approve').focus();await b.keyboard.press('Enter');await b.waitForFunction(()=>/Approved/.test(document.querySelector('#status').textContent));
 assert.equal(await b.locator('#tally').evaluate(el=>document.activeElement===el),true,'Finalizing focuses the final read-only selection tally');const verified=await req(gal+'/couple-approval');assert.deepEqual(verified.approval.assetIds,['portrait-A']);
 c.once('dialog',d=>d.accept());await c.locator('#approve').click();await c.waitForFunction(()=>document.querySelector('#tally').textContent.includes('Finalized'));assert.equal(await proof(c,'portrait-A').getAttribute('aria-pressed'),'true');assert.equal(await proof(c,'portrait-B').getAttribute('aria-pressed'),'false');assert(await c.locator('#approve').isDisabled());
 assert(!paths.some(s=>s.includes('ps1_')),'No token should enter HTTP URLs');assert.deepEqual(errs,[]);assert.deepEqual(egress,[]);
 const stored=await b.evaluate(()=>JSON.stringify(Object.entries(sessionStorage))+JSON.stringify(Object.entries(localStorage)));assert(!stored.includes('ps1_'),'Pass must not persist after closing/reloading');
 await a.getByRole('button',{name:'Close private review'}).click();await a.waitForFunction(()=>document.querySelectorAll('.proof').length===0);
 const m=await entry(cc,393,true);assert.equal(await proof(m,'portrait-A').getAttribute('aria-pressed'),'true');
 // Exercise the photographer's actual interface against the same Worker. No authentication bypass is exposed in it.
 const own=await browser.newContext({viewport:{width:393,height:830},acceptDownloads:true});await own.addCookies([{name:'s',value:'owner',url:base,httpOnly:true,sameSite:'Strict'}]);const desk=await own.newPage();desk.setDefaultTimeout(15000);desk.on('pageerror',e=>errs.push(e.message));await desk.goto(base+'/desk/');await desk.waitForFunction(()=>document.querySelector('#status').textContent==='Private studio connected.');
 for(const [kind,text]of [['client','Second test household'],['project','Temple evening'],['gallery','Photographer E2E']]){await desk.locator('#new-'+kind).fill(text);await desk.locator('#add-'+kind).click();await desk.waitForFunction(([k,txt])=>document.querySelector('#'+k+' option:checked')?.text===txt&&!document.querySelector('#workspace').inert&&!document.querySelector('#studio-tools').hidden,[kind,text])}
 await desk.getByRole('button',{name:'Check proof storage'}).click();
 await desk.getByText(/bytes used, 0 reserved, 1000000 allowed/).waitFor();
 const source = await fs.mkdtemp(path.join(require('node:os').tmpdir(),'studio-proof-'));
 const originals=[];
 let chosenPath;
 try{
   for(const [folder,id] of [['Morning',20],['Evening',35]]){
     await fs.mkdir(path.join(source,folder));
     await fs.writeFile(path.join(source,folder,'=SUM(1,2).png'),png(id));
   }
   const folderInput=desk.locator('#folder');
   await folderInput.waitFor({state:'visible'});
   try {
     await folderInput.setInputFiles(source);
   } catch(error) {
     const state=await folderInput.evaluate(input=>({
       directory:input.webkitdirectory, disabled:input.disabled,
       inert:!!input.closest('[inert]'), fileCount:input.files.length
     }),undefined,{timeout:1000}).catch(()=>null);
     throw new Error('Folder selection failed in Chromium '+browser.version()+': '+JSON.stringify(state),{cause:error});
   }
   const relative=await desk.locator('#folder').evaluate(el=>Array.from(el.files,f=>f.webkitRelativePath));
   assert.equal(relative.length,2);
   for(const name of relative){
     assert.ok([path.basename(source)+'/Morning/=SUM(1,2).png',path.basename(source)+'/Evening/=SUM(1,2).png'].includes(name));
     originals.push(await fs.readFile(path.join(path.dirname(source),name)));
   }
   chosenPath=relative[1];
   await desk.locator('#upload').click();
   await desk.waitForFunction(()=>document.querySelector('#status').textContent.includes('2 proofs ready'));
 }finally{
   await fs.rm(source,{recursive:true,force:true});
 }
 assert(!await desk.locator('#export').isEnabled());
 await desk.locator('#role').selectOption('couple');await desk.locator('#issue').click();await desk.waitForFunction(()=>document.querySelector('#outlabel').hidden===false&&document.querySelector('#out').value.includes('#review='));
 const sent=new URL(await desk.locator('#out').inputValue());assert.equal(sent.origin,base);assert.equal(sent.pathname,'/review/');const generatedToken=new URLSearchParams(sent.hash.slice(1)).get('review');
 const recipient=await entry({token:generatedToken},393);await recipient.locator('.proof').nth(1).click();await recipient.waitForFunction(()=>document.querySelector('#status').textContent==='Saved');const staleNotes=await entry({token:generatedToken},390);
 await staleNotes.getByLabel('Photo note').waitFor();
 const noteText='Reduce glare <test> · ಬೆಳಕು';
 await recipient.getByLabel('Photo note').fill(noteText);
 assert.equal(await recipient.locator('#approve').isDisabled(),true);
 await recipient.getByRole('button',{name:'Save note'}).click();
 await recipient.getByText('Note saved').waitFor();
 staleNotes.once('dialog',d=>d.accept());
 await staleNotes.locator('#approve').click();
 await staleNotes.getByText('Review the latest retouching notes before approval').waitFor();
 assert.equal(await staleNotes.getByLabel('Photo note').inputValue(),noteText);
 await staleNotes.close();
 recipient.once('dialog',d=>d.accept());await recipient.locator('#approve').click();await recipient.waitForFunction(()=>document.querySelector('#tally').textContent.includes('Finalized'));
 async function checkWidths(page) {
   for(const width of [320,360,390,768,1024,1440]){
     await page.setViewportSize({width,height:830});
     assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),page.url().split('#')[0]+' width '+width);
   }
   await page.setViewportSize({width:393,height:830});
 }
 await checkWidths(recipient);
 await checkWidths(desk);
 await desk.locator('#refresh').click();await desk.waitForFunction(()=>!document.querySelector('#export').disabled);
 await desk.locator('#grants').getByText(noteText,{exact:false}).waitFor();
 const [download]=await Promise.all([desk.waitForEvent('download'),desk.locator('#export').click()]);const manifest=JSON.parse(await fs.readFile(await download.path(),'utf8'));assert.equal(manifest.records.length,1);assert.equal(manifest.records[0].fileName,'=SUM(1,2).png');assert.equal(manifest.records[0].sourceSHA256,require('node:crypto').createHash('sha256').update(originals[1]).digest('hex'));assert(!paths.some(p=>p.includes('ps1_')));assert.deepEqual(errs,[]);assert(await desk.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
 const [csvDownload]=await Promise.all([desk.waitForEvent('download'),desk.locator('#csv').click()]);
 const csv=await fs.readFile(await csvDownload.path(),'utf8');
 assert.equal(manifest.records[0].sourcePath,chosenPath);
 assert.ok(csv.includes(manifest.records[0].assetId)&&csv.includes(chosenPath));
 assert.ok(csv.includes("\"'=SUM(1,2).png\""));
 await desk.locator('#grants button').first().click();
 await desk.getByText('Pass revoked.').waitFor();
 const denied=await recipient.evaluate(async token=>(await fetch('/api/review',{headers:{Authorization:'Bearer '+token}})).status,generatedToken);
 assert.equal(denied,404);
 await desk.locator('#album-entry').click();
 await desk.getByLabel('Approved originals').setInputFiles({name:'=SUM(1,2).png',mimeType:'image/png',buffer:originals[0]});
 await desk.getByRole('button',{name:'Match originals & open editor'}).click();
 await desk.getByText(/Originals do not match/).waitFor();
 await desk.getByLabel('Approved originals').setInputFiles({name:'=SUM(1,2).png',mimeType:'image/png',buffer:originals[1]});
 await desk.getByRole('button',{name:'Match originals & open editor'}).click();
 await desk.locator('[data-input="photo"] option').nth(1).waitFor({state:'attached'});
 assert.equal(manifest.revision,2);
 await desk.locator('.al-inspect').getByText('Couple-approved selection · Gallery v'+manifest.revision).waitFor();
 await checkWidths(desk);
 const field=id=>desk.locator('[data-input="'+id+'"]');
 await field('photo').selectOption(manifest.records[0].assetId);
 await desk.locator('.al-stage .al-frame img').first().waitFor();
 await field('side').selectOption('right');
 await field('photo').selectOption(manifest.records[0].assetId);
 await desk.locator('.al-stage .al-frame img').nth(1).waitFor();
 await desk.locator('#lab summary').click();
 for(const [k,v] of Object.entries({width:254,height:254,bleed:3,margin:6,gutter:8,ppi:300,colour:'Synthetic only',output:'Test fixture'}))
   await desk.locator('#lab input[name='+k+']').fill(String(v));
 await desk.getByRole('button',{name:'Check current spread'}).click();
 await desk.locator('#lab').getByText(/Low resolution/).first().waitFor();
 assert.equal(await desk.locator('[data-guide]').count(),2);
 await checkWidths(desk);
 await desk.locator('#lab summary').click();
 await desk.locator('[data-guide]').first().waitFor({state:'detached'});
 await desk.locator('[data-act=freeze]').first().click();
 await desk.getByText('approved source selection · Gallery v'+manifest.revision,{exact:false}).first().waitFor();
 await desk.waitForFunction(()=>document.querySelector('[data-act=print]')?.disabled===false);
 assert.deepEqual(errs,[]);assert.deepEqual(egress,[]);
 const exported=[];
 desk.on('download',d=>exported.push(d.suggestedFilename()));
 const validPrint=desk.waitForEvent('download');
 await desk.locator('[data-act=print]').first().click();
 const firstFile=await validPrint;assert.match(firstFile.suggestedFilename(),/album-proof-r1.pdf/);
 const byButton=(p,text)=>p.getByRole('button',{name:text,exact:true});
 async function share(n){
   await desk.getByLabel('Verified client account ID').fill('customer-album');
   await desk.getByLabel('Access in minutes').fill('60');
   desk.once('dialog',d=>d.accept());
   await byButton(desk,'Share frozen PDF').click();
   await desk.getByText(new RegExp('Proof '+n+' .*waiting')).first().waitFor();
 }
 await share(1);
 const customer=await browser.newContext({viewport:{width:390,height:820},acceptDownloads:true});
 await customer.addCookies([{name:'s',value:'client',url:base,httpOnly:true,sameSite:'Strict'}]);
 const album=await customer.newPage();album.setDefaultTimeout(12000);
 album.on('dialog',d=>d.accept());
 album.on('pageerror',e=>errs.push(e.message));
 await album.goto(base+'/albums/');
 const downloadBytes=async label=>{
   const [file]=await Promise.all([album.waitForEvent('download'),byButton(album,label).click()]);
   return fs.readFile(await file.path());
 };
 const activeOffer=()=>album.evaluate(async()=> (await (await fetch('/api/albums',{headers:{'x-studio-context':'customer-album'}})).json())[0]);
 const offerStatus=(page,actor,offer,action,decision)=>page.evaluate(async({actor,offer,action,decision})=>{
   const res=await fetch('/api/albums/'+offer.id+'/'+action,{method:decision?'POST':'GET',headers:{'x-studio-context':actor,'content-type':'application/json'},body:decision?JSON.stringify({decision,digest:offer.digest,feedback:'late'}):undefined});
   return res.status;
 },{actor,offer,action,decision});
 const one=await activeOffer();
 assert.ok(one && !one.storage_key);
 assert.equal(await offerStatus(desk,'test-studio-owner',one,'proof'),404);
 assert.equal(await offerStatus(album,'customer-album',one,'delivery'),404);
 const firstPDF=await downloadBytes('Download review PDF');
 assert.deepEqual(firstPDF,await fs.readFile(await firstFile.path()));
 await checkWidths(album);
 await album.getByLabel('Page numbers and corrections').fill('Repeat spread one');
 await byButton(album,'Request changes').click();
 await album.getByText('Changes requested',{exact:true}).waitFor();
 await byButton(desk,'Refresh proof history').click();
 await desk.getByText('Repeat spread one',{exact:true}).waitFor();
 assert.equal(await byButton(desk,'Deliver approved PDF').count(),0);
 await desk.locator('[data-act=edit]').first().click();
 await desk.locator('[data-act=copy]').first().click();
 await desk.locator('[data-act=freeze]').first().click();
 await desk.waitForFunction(()=>document.querySelector('[data-act=print]')?.disabled===false);
 const [secondFile]=await Promise.all([desk.waitForEvent('download'),desk.locator('[data-act=print]').first().click()]);
 await desk.getByText(/Frozen proof 2 · PDF/).waitFor();
 await share(2);
 await album.reload();
 assert.equal(await offerStatus(album,'customer-album',one,'proof'),404);
 assert.equal(await offerStatus(album,'customer-album',one,'decide','approved'),404);
 const two=await activeOffer();
 assert.notEqual(one.digest,two.digest);
 assert.equal(await offerStatus(album,'customer-album',{...two,digest:one.digest},'decide','approved'),404);
 const revised=await downloadBytes('Download review PDF');
 assert.notDeepEqual(revised,firstPDF);
 assert.deepEqual(revised,await fs.readFile(await secondFile.path()));
 await album.route('**/api/albums/*/decide',async route=>{
   const response=await route.fetch();
   assert.equal(response.status(),200);
   await route.abort('failed');
 },{times:1});
 await byButton(album,'Approve this proof').click();
 await album.getByText('Decision confirmed after reconnecting.').waitFor();
 await album.getByText('Approved',{exact:true}).waitFor();
 assert.equal(await byButton(album,'Download approved album').count(),0);
 assert.equal(await offerStatus(album,'customer-album',two,'decide','changes'),409);
 const replay=await album.evaluate(async row=>{
   const response=await fetch('/api/albums/'+row.id+'/decide',{method:'POST',
     headers:{'content-type':'application/json','x-studio-context':encodeURIComponent('customer-album')},
     body:JSON.stringify({digest:row.digest,decision:'approved',feedback:''})});
   return {status:response.status,body:await response.json()};
 },two);
 assert.deepEqual(replay,{status:200,body:{saved:true,replayed:true}});

 await byButton(desk,'Refresh proof history').click();
 await byButton(desk,'Deliver approved PDF').click();
 await desk.getByText(/Proof 2 .*delivered/).waitFor();
 await album.reload();
 assert.deepEqual(await downloadBytes('Download approved album'),revised);
 desk.once('dialog',d=>d.accept());
 await byButton(desk,'Revoke album access').click();
 await desk.getByText(/Proof 2 .*access ended/).waitFor();
 await byButton(album,'Download approved album').click();
 await album.getByText(/Access or decision changed/).waitFor();
 await assert.rejects(db.prepare('DELETE FROM photo_album_deliveries WHERE id=?').bind(two.id).run(),/Frozen delivery/);
 await assert.rejects(db.prepare('UPDATE photo_album_deliveries SET recorded=0 WHERE id=?').bind(two.id).run(),/Frozen delivery/);
 await assert.rejects(db.prepare('DELETE FROM photo_album_answers WHERE id=?').bind(one.id).run(),/Frozen decision/);
 await customer.close();
 console.log('PASS frozen PDF corrections, second version approval, explicit delivery and revocation.');
 await own.clearCookies();
 await desk.locator('[data-act=portable]').first().click();
 await desk.getByText(/selection is no longer available/).first().waitFor();
 assert.deepEqual(exported,['album-proof-r1.pdf','album-proof-r2.pdf']);
 // A previously closed proof must never prevent the Studio being suspended.
 const pause=db.prepare('INSERT INTO photo_workspace_events(studio_id,revision,paused,actor) VALUES(?,?,?,?)');
 await pause.bind(s.id,1,1,'test-operator').run();
 assert.equal(await db.prepare("SELECT active FROM photo_studio_memberships WHERE studio_id=? AND subject='test-studio-owner'").bind(s.id).first('active'),0);
 await pause.bind(s.id,2,0,'test-operator').run();
 assert.equal(await db.prepare('SELECT COUNT(*) n FROM photo_album_offers WHERE studio_id=? AND closed=0').bind(s.id).first('n'),0);
 await assert.rejects(db.prepare('UPDATE photo_album_offers SET closed=0 WHERE id=?').bind(two.id).run(),/Access ended/);
 const quotaGallery=await req(org+'/galleries','POST',{projectId:p.id,name:'Concurrent quota'});
 const quotaPath=org+'/galleries/'+quotaGallery.id;
 await req(quotaPath+'/revisions','POST',{expectedVersion:0,items:[{assetId:'race-a',fileName:'a.png'},{assetId:'race-b',fileName:'b.png'}]});
 const currentUsage=(await req(org+'/galleries?usage')).allowance;
 const fixture=png(20);
 await db.prepare("UPDATE photo_proof_allowances SET max_bytes=? WHERE studio_id=?").bind(currentUsage.storedBytes+fixture.length,s.id).run();
 const uploadQuota=asset=>fetch(base+quotaPath+'/proofs/'+asset,{method:'PUT',headers:{Cookie:'s=owner',Origin:base,'Content-Type':'image/png'},body:fixture});
 const parallel=await Promise.all([uploadQuota('race-a'),uploadQuota('race-b')]);
 assert.deepEqual(parallel.map(r=>r.status).sort(),[201,507]);
 const finalUsage=(await req(org+'/galleries?usage')).allowance;
 assert.equal(finalUsage.reservedBytes,0);
 assert.ok(finalUsage.storedBytes>currentUsage.storedBytes&&finalUsage.storedBytes<=finalUsage.limitBytes);
 assert.equal((await fetch(base+org+'/galleries?usage',{headers:{Cookie:'s=client'}})).status,404);
 await db.prepare("UPDATE photo_proof_allowances SET expires_at=unixepoch()-1,max_bytes=1000000 WHERE studio_id=?").bind(s.id).run();
 assert.equal((await uploadQuota(parallel[0].status===201?'race-b':'race-a')).status,507);
 console.log('PASS scoped proof allowance, concurrent capacity, expiry and owner usage.');
 console.log('PASS owner gallery to album: rejected wrong duplicate-name original, matched approved bytes and froze proof.');
 console.log('PASS actual /desk/ browser: verified synthetic session → create distinct client/project/gallery → select two same-filename PNGs → private derivative upload → issue couple pass → approve exact second file on separate device context → refresh studio desk → download approved JSON; SHA256 matches original selected bytes.');
 console.log('PASS local Chromium 320 / 390 / 393 / 1100px: provision purchased fixture, import duplicate-name proof bytes, family private suggestions, independent couple picks, server finalized exact IDs, losing couple sees authoritative list, pass stripped from URLs and not persisted, private pass entry, private images display, no third-party requests/page crashes.');
 }finally{if(browser)await browser.close();if(front){front.closeAllConnections();await new Promise(r=>front.close(r))}if(worker)await worker.dispose()}
})().catch(err=>{console.error(String(err.stack||err).replace(/ps1_[a-f0-9]{64}/g,'[redacted]'));process.exitCode=1});
