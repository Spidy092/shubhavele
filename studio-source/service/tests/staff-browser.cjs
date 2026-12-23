/** Local only. Disposable D1/R2. No real purchase, electronic messages, cloud resources or photos.
 * Run npm ci in ../service, install Playwright, then CHROME_BINARY=/path/to/chromium node service/tests/staff-browser.cjs.
 */
const {createRequire}=require('node:module'),path=require('node:path'),http=require('node:http'),fs=require('node:fs/promises'),assert=require('node:assert/strict');
const {Miniflare,convertV4MiniflareOptions}=createRequire(path.resolve(__dirname,'../package.json'))('miniflare');
const {chromium}=require('playwright'),{png}=require('../../qa/lib.cjs');
const {createHash}=require('node:crypto'),{tmpdir}=require('node:os');
const fingerprint=bytes=>createHash('sha256').update(bytes).digest('hex');
const fixtureExifText='Synthetic private JPEG metadata - never part of a proof';
const pngMagic=Buffer.from([137,80,78,71,13,10,26,10]);
async function asymmetricPortrait(page){
 // Four opaque synthetic shapes, never a real portrait or device capture.
 const colors=[[210,40,48],[41,175,98],[30,102,215],[217,177,40]];
 const jpeg=Buffer.from(await page.evaluate(async colors=>{
  const canvas=document.createElement('canvas');canvas.width=1280;canvas.height=768;
  const ctx=canvas.getContext('2d');
  colors.forEach(([r,g,b],i)=>{ctx.fillStyle='rgb('+[r,g,b].join(',')+')';ctx.fillRect(i%2*640,Math.floor(i/2)*384,640,384);});
  const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/jpeg',.96));
  return [...new Uint8Array(await blob.arrayBuffer())];
 },colors));
 assert.equal(jpeg.readUInt16BE(0),0xffd8);
 // Minimal little-endian EXIF: Orientation 6 and fictional ImageDescription.
 const note=Buffer.from(fixtureExifText+'\0');
 const tiff=Buffer.alloc(38+note.length);
 tiff.write('II');tiff.writeUInt16LE(42,2);tiff.writeUInt32LE(8,4);tiff.writeUInt16LE(2,8);
 tiff.writeUInt16LE(0x010e,10);tiff.writeUInt16LE(2,12);tiff.writeUInt32LE(note.length,14);tiff.writeUInt32LE(38,18);
 tiff.writeUInt16LE(0x0112,22);tiff.writeUInt16LE(3,24);tiff.writeUInt32LE(1,26);tiff.writeUInt16LE(6,30);
 note.copy(tiff,38);
 const exif=Buffer.concat([Buffer.from('Exif\0\0'),tiff]),app1=Buffer.alloc(4);
 app1.writeUInt16BE(0xffe1);app1.writeUInt16BE(exif.length+2,2);
 return {bytes:Buffer.concat([jpeg.subarray(0,2),app1,exif,jpeg.subarray(2)]),colors};
}
function pngTypes(bytes){
 const b=Buffer.from(bytes),kinds=[];
 assert.deepEqual(b.subarray(0,8),pngMagic);
 for(let offset=8;offset<b.length;){
  assert.ok(offset+12<=b.length);
  const length=b.readUInt32BE(offset);
  assert.ok(offset+length+12<=b.length);
  kinds.push(b.toString('ascii',offset+4,offset+8));offset+=length+12;
 }
 return kinds;
}
(async()=>{const svc=path.resolve(__dirname,'..'),name='private-proof-service';let worker,browser,front,fixtureDir;const paths=[],errs=[],egress=[],submittedProofs=[];
 try{
 const mods=await Promise.all(['worker.mjs','review.mjs','images.mjs','recipient.mjs','desk.mjs','owner-activation.mjs'].map(async p=>({type:'ESModule',path:p,contents:await fs.readFile(path.join(svc,p),'utf8')})));
 worker=new Miniflare(convertV4MiniflareOptions({host:'127.0.0.1',workers:[{name,compatibilityDate:'2026-12-01',modules:mods,d1Databases:['DB'],r2Buckets:['PROOFS'],bindings:{AUTH_ORIGIN:'https://identity.example.test'},serviceBindings:{IDENTITY(req){const id={'s=team':'test-operator','s=owner':'test-studio-owner'}[req.headers.get('cookie')];return Response.json(id?{user:{id,emailVerified:true},session:{userId:id,expiresAt:new Date(Date.now()+3600000).toISOString()}}:null)}},outboundService:'offline'},{name:'offline',compatibilityDate:'2026-12-01',modules:true,script:'export default {fetch(){return new Response("offline",{status:503})}}'}]}));
 const db=await worker.getD1Database('DB',name);for(const f of ['0001_photo_studio.sql','0002_private_review.sql','0003_owner_activation.sql']){const sql=await fs.readFile(path.join(svc,'migrations',f),'utf8');await db.batch(sql.replace(/^\s*--.*$/gm,'').split(/;[ \t]*(?:\r?\n|$)/).map(s=>s.trim()).filter(Boolean).map(s=>db.prepare(s)))}
 await db.prepare('INSERT INTO photo_team_operators VALUES(?,1)').bind('test-operator').run();await db.prepare('INSERT INTO photo_verified_purchases VALUES(?,?,1)').bind('demo-sale','test-studio-owner').run();
 front=http.createServer(async(req,res)=>{try{const chunks=[];for await(const c of req)chunks.push(c);const p=req.url;paths.push(p);const bytes=Buffer.concat(chunks);if(req.method==='PUT'&&p.includes('/proofs/'))submittedProofs.push({
  png:bytes.subarray(0,8).equals(pngMagic),hasExif:bytes.includes(fixtureExifText),sha:fingerprint(bytes)
 });const w=await worker.dispatchFetch('http://'+req.headers.host+p,{method:req.method,headers:req.headers,...(bytes.length?{body:bytes}:{})});res.writeHead(w.status,Object.fromEntries(w.headers.entries())).end(Buffer.from(await w.arrayBuffer()))}catch{res.writeHead(500).end('Test transport failed')}});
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
 for(const [kind,value] of [['client','Fictional client'],['project','Winter portraits'],['gallery','Wedding review']]){await page.locator('#new-'+kind).fill(value);await page.locator('#add-'+kind).click();await page.waitForFunction(v=>document.querySelector('#'+v).value!==''&&!document.querySelector('#workspace').inert&&!document.querySelector('#studio-tools').hidden,kind)}
 const {bytes:original,colors}=await asymmetricPortrait(page);
 assert.ok(original.includes(fixtureExifText));
 const originalName='DSC_0001.jpg',originalHash=fingerprint(original);
 fixtureDir=await fs.mkdtemp(path.join(tmpdir(),'synthetic-desk-exif-'));
 const file=path.join(fixtureDir,originalName),damaged=path.join(fixtureDir,'damaged <fixture> proof.png');
 await fs.writeFile(file,original,{mode:0o600});
 await fs.writeFile(damaged,'Synthetic invalid PNG',{mode:0o600});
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
 const storedTypes=pngTypes(saved);
 assert.equal(storedTypes[0],'IHDR');
 assert.equal(storedTypes.at(-1),'IEND');
 assert.ok(storedTypes.includes('IDAT')&&storedTypes.every(kind=>['IHDR','IDAT','IEND'].includes(kind)),'Persisted proof should not contain ancillary EXIF or text chunks');
 assert.ok(!Buffer.from(saved).includes(fixtureExifText));
 assert.equal(proofRow.asset_id,'sha256:'+originalHash);
 const lastProofUrl=paths.findLast(p=>p.includes('/proofs/'));
 assert.equal(decodeURIComponent(lastProofUrl.split('/').at(-1)),proofRow.asset_id);
 await proofBucket.delete(proofRow.storage_key); // disposable synthetic object only
 const laterValid=path.join(fixtureDir,'later-valid.png');
 await fs.writeFile(laterValid,png(9),{mode:0o600});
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
 const client=await browser.newContext({viewport:{width:390,height:844}});
 await client.route('**/*',route=>{const u=route.request().url();if(u.startsWith(base+'/')||u.startsWith('blob:')||u.startsWith('data:'))return route.continue();egress.push(new URL(u).origin);return route.abort()});
 const guest=await client.newPage();guest.on('pageerror',e=>errs.push(e.message));
 // Fail only this browser's metadata reads, not any proof or write endpoint.
 // The successful retry still reaches the real local Worker with the same pass.
 const reviewFaults=['proxy','transport'];
 await guest.route('**/api/review',route=>{
  const fault=reviewFaults.shift();
  if(fault==='proxy')return route.fulfill({status:503,contentType:'text/plain',body:'Synthetic temporary review outage'});
  if(fault==='transport')return route.abort('internetdisconnected');
  return route.continue();
 });
 const retryReview=guest.getByRole('button',{name:'Retry private review',exact:true});
 const reviewWrites=()=>paths.filter(p=>p==='/api/review/picks'||p==='/api/review/approve').length;
 async function retryAvailable(){
  await guest.waitForFunction(()=>/^Private review (?:temporarily )?unavailable$/.test(document.getElementById('name').textContent));
  assert.equal(await retryReview.count(),1,'a temporary read failure must not require re-entering an issued pass');
  await retryReview.waitFor();
  assert.equal(await retryReview.evaluate(el=>el===document.activeElement),true);
  assert.equal(await guest.locator('.proof,#approve,#review-pass').count(),0);
  assert.equal(new URL(guest.url()).hash,'');
  assert.deepEqual(await guest.evaluate(()=>[localStorage.length,sessionStorage.length]),[0,0]);
 }
 await guest.goto(link);await retryAvailable();assert.equal(reviewFaults.length,1);
 await retryReview.press('Enter');await guest.waitForFunction(()=>document.querySelector('#retry-review:not([aria-disabled=true])'));
 await retryAvailable();assert.equal(reviewFaults.length,0);
 await retryReview.press('Enter');
 const rendered=guest.locator('.proof img');await rendered.waitFor();
 assert.equal(await guest.evaluate(()=>document.activeElement.id),'tally');assert.equal(reviewWrites(),0);
 assert.equal(await retryReview.count(),0);
 const proof=await rendered.evaluate(img=>{
  const width=img.naturalWidth,height=img.naturalHeight,canvas=document.createElement('canvas');
  canvas.width=width;canvas.height=height;
  const g=canvas.getContext('2d');g.drawImage(img,0,0);
  return {width,height,colors:[[.25,.25],[.75,.25],[.25,.75],[.75,.75]].map(([x,y])=>Array.from(g.getImageData(Math.floor(width*x),Math.floor(height*y),1,1).data.slice(0,3)))};
 });
 assert.deepEqual([proof.width,proof.height],[720,1200],'EXIF rotates first; proof keeps the oriented aspect ratio at the 1,200px cap');
 const clockwise=[colors[2],colors[0],colors[3],colors[1]];
 assert.ok(proof.colors.every((pixel,i)=>pixel.every((value,c)=>Math.abs(value-clockwise[i][c])<=15)),
  'The private review proof pixels must actually rotate clockwise, not just swap dimensions');
 await guest.locator('.proof').click();await guest.waitForFunction(()=>document.querySelector('#status').textContent==='Saved');guest.once('dialog',d=>d.accept());await guest.locator('#approve').click();await guest.waitForFunction(()=>document.querySelector('#tally').textContent.includes('Finalized'));
 await page.locator('#refresh').click();await page.waitForFunction(()=>!document.querySelector('#export').disabled);const [dl]=await Promise.all([page.waitForEvent('download'),page.locator('#export').click()]);const stream=await dl.createReadStream(),chunks=[];for await(const chunk of stream)chunks.push(chunk);const data=JSON.parse(Buffer.concat(chunks).toString());assert.equal(data.revision,1);assert.equal(data.records[0].fileName,originalName);assert.equal(data.records[0].sourceSHA256,originalHash);
 assert.deepEqual(await fs.readFile(file),original,'Local selected original bytes and its EXIF remain unchanged');
 assert.ok(submittedProofs.length>=2&&submittedProofs.every(body=>body.png&&!body.hasExif&&body.sha!==originalHash),'Only private PNG derivatives, never originals or their EXIF, were submitted');
 await page.waitForFunction(()=>document.querySelector('#status').textContent.startsWith('Downloaded the approved file list')&&!document.querySelector('#workspace').inert);
 await page.locator('#grants').getByRole('button',{name:'Revoke',exact:true}).click();
 await page.waitForFunction(()=>document.querySelector('#status').textContent==='Pass revoked.'&&document.querySelector('#grants').textContent.includes('revoked')&&!document.querySelector('#workspace').inert);
 reviewFaults.push('proxy');await guest.goto(link);await retryAvailable();
 const beforeRevokedRetry=reviewWrites();await retryReview.press('Enter');
 await guest.waitForFunction(()=>document.querySelector('#status').textContent.includes('expired'));
 assert.equal(await guest.locator('.proof,#approve').count(),0);
 assert.equal(await retryReview.count(),0);assert.equal(await guest.locator('#review-pass').isVisible(),true);
 assert.equal(reviewWrites(),beforeRevokedRetry);
 console.log('PASS review recovery: HTTP 503 and transport outage retry with focus; same private pass recovers exact proof without replaying writes or saving the pass; revoked retry remains denied.');
 // Refreshing access is not a project switch. Work from a non-default
 // hierarchy so a silent first-option fallback would be observable.
 await page.setViewportSize({width:320,height:740});
 const deskReady=()=>page.waitForFunction(()=>!document.querySelector('#workspace').inert&&!document.querySelector('#studio-tools').hidden);
 const deskScope=()=>page.evaluate(()=>Object.fromEntries(['studio','client','project','gallery'].map(id=>[id,document.getElementById(id).value])));
 const addDesk=async(kind,value)=>{
  await page.locator('#new-'+kind).fill(value);await page.locator('#add-'+kind).click();await deskReady();
  return (await deskScope())[kind];
 };
 const otherClient=await addDesk('client','Fictional second client');
 const otherProject=await addDesk('project','Fictional second project');
 const keptGallery=await addDesk('gallery','Fictional spare empty gallery');
 const missingGallery=await addDesk('gallery','Fictional removable empty gallery');
 const dirs=await page.locator('#client option').evaluateAll(els=>els.map(el=>el.value).filter(Boolean));
 assert.equal(dirs.length,2);
 await page.locator('#client').selectOption(dirs[1]);await deskReady();
 const beforeRefresh=await deskScope();assert.equal(beforeRefresh.client,dirs[1]);assert.ok(beforeRefresh.project&&beforeRefresh.gallery);
 const refreshAccess=page.getByRole('button',{name:'Refresh studio access',exact:true});
 await refreshAccess.press('Enter');await deskReady();
 assert.deepEqual(await deskScope(),beforeRefresh,'refresh must preserve the explicit non-default, still-authorized project and gallery');
 assert.equal(await page.locator('#out').inputValue(),'');assert.equal(await page.locator('#outlabel').isVisible(),false);

 // Remove only an empty fixture gallery from this disposable DB. The other
 // valid gallery must not be substituted when refreshed lists omit the old one.
 await page.locator('#client').selectOption(otherClient);await deskReady();
 await page.locator('#project').selectOption(otherProject);await deskReady();
 await page.locator('#gallery').selectOption(missingGallery);await deskReady();
 assert.equal((await deskScope()).gallery,missingGallery);
 await db.prepare('DELETE FROM photo_galleries WHERE studio_id=? AND id=? AND NOT EXISTS (SELECT 1 FROM photo_gallery_revisions WHERE gallery_id=?)')
  .bind(beforeRefresh.studio,missingGallery,missingGallery).run();
 const sinceMissing=paths.length;await refreshAccess.press('Enter');await deskReady();
 assert.deepEqual(await deskScope(),{studio:beforeRefresh.studio,client:otherClient,project:otherProject,gallery:''});
 assert.match(await page.locator('#status').textContent(),/previous.*selection.*no longer available/i);
 assert.ok(!paths.slice(sinceMissing).some(p=>p.includes('/galleries/'+keptGallery)||p.includes('/galleries/'+missingGallery)));
 assert.equal(await page.locator('#upload').isDisabled(),true);
 assert.equal(await page.locator('#gallery option:checked').textContent(),'Choose a gallery');
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
 await page.locator('#gallery').selectOption(keptGallery);await deskReady();
 assert.equal(await page.locator('#upload').isEnabled(),true);

 // A real membership withdrawal is still authoritative on the next refresh.
 await db.prepare('UPDATE photo_studio_memberships SET active=0 WHERE studio_id=? AND subject=?').bind(beforeRefresh.studio,'test-studio-owner').run();
 const sinceWithdrawal=paths.length;await refreshAccess.press('Enter');
 await page.waitForFunction(()=>!document.getElementById('reload-access').disabled&&document.getElementById('status').textContent.includes('no active studio access'));
 assert.equal(await page.locator('#workspace').isVisible(),false);
 assert.equal(await page.locator('#out').inputValue(),'');
 assert.ok(!paths.slice(sinceWithdrawal).some(p=>p.startsWith('/api/studios/')));
 console.log('PASS Desk access refresh: 320px reauthorization keeps exact selected client/project/gallery; a missing gallery requires explicit selection, and a withdrawn membership clears the workspace.');
 assert.deepEqual(egress,[]);assert.deepEqual(errs,[]);console.log('PASS EXIF: private proof 720×1200, clockwise pixels, no ancillary/EXIF, unchanged original on disk and exact approved SHA after retry.');console.log('PASS: 320px session outage fails closed and retries without losing authorization guidance; team desk entry with no photographer membership, ledger mismatch blocked, deliberate replacement invalidates its predecessor, raw link safely hidden; explicit keyboard activation (320px), no activation on link open, signed-out recovery and URL cleanup; staff browser (393px), purchased studio project and gallery, original-file hash, local resize, actual private D1/R2 upload, idempotent reimport, couple link (390px), full review, exact approved JSON download and revocation.');
 }finally{if(browser)await browser.close();if(front){front.closeAllConnections();await new Promise(r=>front.close(r))}if(worker)await worker.dispose();if(fixtureDir)await fs.rm(fixtureDir,{recursive:true,force:true})}
})().catch(err=>{console.error(String(err.stack||err).replace(/(?:ps1|sa1)_[a-f0-9]{64}/g,'[redacted]'));process.exitCode=1});
