import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {randomBytes,createHash} from 'node:crypto';
import {deflateSync} from 'node:zlib';
import {createServer} from 'node:http';
import {build} from 'esbuild';
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
import {chromium} from 'playwright';
import {expect} from '@playwright/test';
import {readAuthEmail} from '../workers/application/auth-email.mjs';
import {verifyCustomerWorkspaceArtifact} from '../src/lib/customer-workspace-static-build.mjs';

// Actual ordinary Customer upload receipt-loss diagnostic. Own generated
// geometric PNG only; no actual media, provider, deletion, publication,
// entitlement, real customer or new upload authority. Disposable native DB/R2.
const root=fileURLToPath(new URL('../',import.meta.url)),dist=path.resolve(process.env.CUSTOMER_NATIVE_DIST||path.join(root,'dist'));
const staticTypes={'.html':'text/html; charset=utf-8','.js':'text/javascript','.mjs':'text/javascript','.css':'text/css','.woff2':'font/woff2','.woff':'font/woff'};
const migrations=['0001_auth.sql','0002_invitations.sql','0003_payments.sql','0004_publication.sql','0005_hosting.sql','0006_commerce.sql'];
const sha=x=>createHash('sha256').update(x).digest('hex');
// One own generated geometric RGB fixture; retry exact same bytes.
function crc32(bytes){let crc=0xffffffff;for(const byte of bytes){crc^=byte;for(let i=0;i<8;i++)crc=(crc>>>1)^((crc&1)?0xedb88320:0);}return (crc^0xffffffff)>>>0;}
function png(n){
 const width=5+n,height=3+n,ihdr=Buffer.alloc(13);ihdr.writeUInt32BE(width,0);ihdr.writeUInt32BE(height,4);ihdr[8]=8;ihdr[9]=2;
 const chunk=(name,data)=>{const label=Buffer.from(name),all=Buffer.concat([label,data]),len=Buffer.alloc(4),crc=Buffer.alloc(4);len.writeUInt32BE(data.length);crc.writeUInt32BE(crc32(all));return Buffer.concat([len,all,crc]);};
 const raw=Buffer.alloc(height*(1+width*3));for(let y=0;y<height;y++)for(let x=0;x<width;x++){
  const i=y*(1+width*3)+1+x*3;raw[i]=(n*37+x*11)%256;raw[i+1]=(y*43+n)%256;raw[i+2]=(x^y^n)*17%256;
 }
 return {number:n,width,height,bytes:Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),chunk('IHDR',ihdr),chunk('IDAT',deflateSync(raw)),chunk('IEND',Buffer.alloc(0))])};
}

test('Actual native private image upload receipt loss must not consume a second stored slot on deliberate same-file retry',{timeout:120000},async t=>{
 const artifact=await verifyCustomerWorkspaceArtifact(pathToFileURL(dist));t.diagnostic('UPLOAD_RECOVERY_ARTIFACT '+JSON.stringify(artifact));
 const generated=png(1),file={name:'fictional-geometric-preview.png',mimeType:'image/png',buffer:generated.bytes};
 const uploads=[],writes=[],unexpected=[],outside=[],outbound=[],errors=[];
 let origin,mf,worker,browser,ctx,invitationId=null,owner=null,phase='setup',expectedWrite=null,allowSave=false,saveUsed=false;
 const usedUploads=new Set(),intercept={first:false,second:false,aborted:false,forwarded:false,errors:[]};
 const deferred=()=>{let resolve,reject;const promise=new Promise((yes,no)=>{resolve=yes;reject=no});return {promise,resolve,reject}};
 const firstDone=deferred(),secondCommitted=deferred(),releaseSecond=deferred(),secondDone=deferred();
 // Attach handlers immediately; a route failure is surfaced by the bounded
 // latch, not an unhandled rejection or a synthetic browser request.
 for(const latch of [firstDone,secondCommitted,secondDone])void latch.promise.catch(()=>{});
 const bounded=async(p,label,ms=15000)=>{let timer;try{return await Promise.race([p,new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('Timed out: '+label)),ms)})]);}finally{clearTimeout(timer);}};
 const reads=new Set(['/api/auth/capabilities','/api/auth/get-session','/api/auth/operator-capabilities','/api/templates','/api/save-date/capabilities','/api/invitations']);
 const redact=p=>p.replace(/[-a-f0-9]{36}/g,'<fictional>');
 const server=createServer(async(req,res)=>{
  try{
   const u=new URL(req.url,origin),p=u.pathname,m=req.method,detail=invitationId?'/api/invitations/'+invitationId:null,mode=phase;
   const exactQuery=!u.search||p==='/api/auth/get-session'&&u.search==='?disableCookieCache=true';
   const ownedAsset=uploads.some(x=>x.receipt?.url===p);
   const isRead=m==='GET'&&exactQuery&&(reads.has(p)||detail&&[detail,detail+'/orders',detail+'/publication',detail+'/previews'].includes(p)||ownedAsset);
   const isUpload=m==='POST'&&!u.search&&detail&&p===detail+'/uploads'&&['first','retry'].includes(mode)&&!usedUploads.has(mode);
   const isSave=m==='PUT'&&!u.search&&detail&&p===detail&&phase==='acknowledged'&&allowSave&&!saveUsed;
   if(isUpload||isSave||isRead){
    if(isUpload)usedUploads.add(mode);
    if(isSave){allowSave=false;saveUsed=true;}
    const chunks=[];for await(const c of req)chunks.push(c);const raw=Buffer.concat(chunks);
    if(isUpload){assert.equal(req.headers['content-type'],'image/png');assert.ok(raw.equals(generated.bytes),'real browser sent exact own generated file');}
    if(isSave)assert.deepEqual(JSON.parse(raw.toString('utf8')),expectedWrite);
    if(p===detail&&m==='GET')assert.equal(req.headers['x-invitation-context'],encodeURIComponent(owner));
    // Actual native handler receives original browser headers/body. No
    // replacement provider, API DTO, upload receipt or source mutation.
    const native=await worker.fetch(u.href,{method:m,redirect:'manual',headers:Object.fromEntries(Object.entries(req.headers).filter(([k])=>k!=='host')),...(m==='GET'?{}:{body:raw})});
    const bytes=Buffer.from(await native.arrayBuffer()),headers=Object.fromEntries(native.headers),cookies=native.headers.getSetCookie();
    delete headers['set-cookie'];if(cookies.length)headers['set-cookie']=cookies;
    if(isUpload){
     const receipt=JSON.parse(bytes.toString('utf8'));uploads.push({mode,status:native.status,receipt,sha:sha(raw)});
    }
    if(isSave)writes.push({status:native.status,input:JSON.parse(raw.toString('utf8')),receipt:JSON.parse(bytes.toString('utf8'))});
    if(ownedAsset){assert.equal(native.status,200);assert.ok(bytes.equals(generated.bytes));}
    delete headers['content-length'];delete headers['content-encoding'];headers['content-length']=bytes.length;headers['cache-control']='no-store';
    res.writeHead(native.status,headers);res.end(bytes);return;
   }
   if(p.startsWith('/api/')||p.startsWith('/preview/')){unexpected.push(m+' '+redact(p));res.writeHead(404);res.end();return;}
   // Decorative bytes denied prior to filesystem reads; only the one exact
   // generated local owner asset is eligible in this disposable fixture.
   if(m==='GET'&&(/^\/(art|brand|audio|music)\//.test(p)||/\.(?:webp|png|jpe?g|gif|svg|ico|mp3|wav|ogg|m4a|mp4|webm)$/i.test(p))){
    res.writeHead(404,{'cache-control':'no-store','content-length':'0'});res.end();return;
   }
   const exactApp=p==='/app/'&&u.search==='?invitation='+invitationId;
   if(m!=='GET'||(u.search&&!exactApp)||(p!=='/app/'&&!/^\/app\/[A-Za-z0-9._-]+\.(?:js|css)$/.test(p)&&!/^\/_astro\/[A-Za-z0-9._-]+\.(?:js|css|woff2?)$/.test(p))){
    unexpected.push(m+' '+redact(p));res.writeHead(404);res.end();return;
   }
   const f=path.resolve(dist,'.'+p+(p.endsWith('/')?'index.html':''));
   if(!f.startsWith(dist+path.sep)||!staticTypes[path.extname(f)])throw Error('Outside compiled Customer fixture');
   const bytes=await fs.readFile(f);res.writeHead(200,{'content-type':staticTypes[path.extname(f)],'cache-control':'no-store','content-length':bytes.length});res.end(bytes);
  }catch(e){unexpected.push('Native upload HTTP fixture '+e.name);if(!res.headersSent)res.writeHead(404);res.end();}
 });
 t.after(async()=>{
  releaseSecond.resolve();
  const failures=[];const close=async fn=>{try{await fn()}catch(e){failures.push(e)}};
  if(ctx)await close(()=>ctx.close());if(browser)await close(()=>browser.close());
  if(server.listening)await close(()=>new Promise((yes,no)=>{server.closeAllConnections();server.close(e=>e?no(e):yes())}));
  if(mf)await close(()=>mf.dispose());
  for(const record of [outside,outbound,unexpected,errors,intercept.errors])await close(()=>assert.deepEqual(record,[]));
  if(failures.length)throw new AggregateError(failures,'Native upload fixture cleanup/egress');
 });
 await new Promise((yes,no)=>{server.once('error',no);server.listen(0,'127.0.0.1',yes)});origin='http://127.0.0.1:'+server.address().port;
 // Cap 2 is a fictional local setting accepted by the existing native
 // storeMedia contract. It demonstrates duplicate quota consumption without
 // triggering the existing quota-rejection temporary-object cleanup/delete.
 const bindings={APP_ORIGIN:origin,APP_ENV:'development',AUTH_LOCAL_DEV:'true',AUTH_EMAIL_MODE:'capture',
  BETTER_AUTH_SECRET:randomBytes(32).toString('hex'),AUTH_EMAIL_OUTBOX_KEY:randomBytes(32).toString('hex'),
  MAX_UPLOAD_BYTES:'1048576',MAX_IMAGE_DIMENSION:'2048',MAX_IMAGES_PER_INVITATION:'2'};
 const {outputFiles}=await build({entryPoints:[path.join(root,'workers/application/index.mjs')],bundle:true,write:false,platform:'browser',format:'esm',conditions:['workerd','worker','module'],external:['node:*','cloudflare:*']});
 mf=new Miniflare(convertV4MiniflareOptions({workers:[{name:'app',modules:true,script:outputFiles[0].text,compatibilityDate:'2026-12-10',compatibilityFlags:['nodejs_compat'],
  d1Databases:['DB'],r2Buckets:['DRAFTS','PUBLISHED_HTML','PUBLIC_ASSETS'],bindings,outboundService:'deny'},
 {name:'deny',modules:true,compatibilityDate:'2026-12-10',script:'export default{fetch(req,env){return env.RECORD.fetch(req)}}',serviceBindings:{RECORD(req){outbound.push(new URL(req.url).hostname);return new Response(null,{status:502})}}}]}));
 worker=await mf.getWorker('app');const db=await mf.getD1Database('DB','app'),bucket=await mf.getR2Bucket('DRAFTS','app');
 for(const name of migrations){const sql=(await fs.readFile(path.join(root,'workers/application/migrations',name),'utf8')).replace(/^\s*--.*$/gm,'');await db.batch(sql.split(/;(?=\s*(?:CREATE|INSERT|ALTER|$))/).map(x=>x.trim()).filter(Boolean).map(x=>db.prepare(x)));}
 const call=(p,{cookie,method='GET',data,headers={}}={})=>worker.fetch(origin+p,{method,redirect:'manual',
  headers:{origin,...(cookie?{cookie}:{}),...(data===undefined?{}:{'content-type':'application/json'}),...headers},...(data===undefined?{}:{body:JSON.stringify(data)})});
 const json=async(value,status)=>{const r=await value;assert.equal(r.status,status,await r.clone().text());return r.json()};
 const email='fictional-upload-recovery-owner@example.invalid',password='Fixture-'+randomBytes(20).toString('hex');
 await json(call('/api/auth/sign-up/email',{method:'POST',data:{name:'Fictional media owner',email,password}}),200);
 const mail=await readAuthEmail(bindings,await db.prepare("SELECT * FROM auth_email_outbox WHERE purpose='verify'").first());assert.equal(mail.email,email);
 const verified=await worker.fetch(mail.url,{redirect:'manual'});assert.ok([302,303].includes(verified.status));await verified.body?.cancel();
 const signIn=await call('/api/auth/sign-in/email',{method:'POST',data:{email,password}});
 const cookie=signIn.headers.getSetCookie().find(x=>/^(?:__Secure-)?better-auth\.session_token=/.test(x)).split(';')[0];await json(signIn,200);
 const identity=await json(call('/api/auth/get-session?disableCookieCache=true',{cookie}),200);
 assert.equal(identity.user.emailVerified,true);assert.equal(identity.session.userId,identity.user.id);owner=identity.user.id;
 const created=await json(call('/api/invitations',{cookie,method:'POST',data:{templateId:'naadu'}}),201);
 invitationId=created.id;const detail='/api/invitations/'+invitationId,uploadPath=detail+'/uploads';
 const baseline=await json(call(detail,{cookie,method:'PUT',headers:{'x-invitation-context':encodeURIComponent(owner)},data:{version:created.version,draft:{...created.draft,title:'Fictional image recovery demonstration'}}}),200);
 assert.equal(baseline.draft.coverImageAssetId,'');
 const nativeDetail=()=>json(call(detail,{cookie,headers:{'x-invitation-context':encodeURIComponent(owner)}}),200);
 const checkDraft=async expected=>{
  const actual=await nativeDetail(),row=await db.prepare('SELECT owner_id,draft_version,draft FROM invitations WHERE id=?').bind(invitationId).first();
  assert.equal(row.owner_id,owner);assert.equal(row.draft_version,expected.version);assert.deepEqual(JSON.parse(row.draft),expected.draft);
  assert.equal(actual.version,expected.version);assert.deepEqual(actual.draft,expected.draft);
 };
 const unaffected=async()=>Promise.all(['invitations','revisions','preview_grants','payment_orders','payment_captures','entitlements','publication_jobs','publication_live'].map(async table=>Number((await db.prepare('SELECT count(*) n FROM '+table).first()).n)));
 const initial=await unaffected();assert.deepEqual(initial,[1,0,0,0,0,0,0,0]);
 const stored=async()=>{
  const all=(await db.prepare('SELECT * FROM media WHERE invitation_id=? ORDER BY id').bind(invitationId).all()).results;
  assert.equal(Number((await db.prepare('SELECT count(*) n FROM media').first()).n),all.length);
  const objects=await bucket.list();assert.equal(objects.truncated,false);assert.deepEqual(objects.objects.map(x=>x.key).sort(),all.map(x=>x.storage_key).sort());
  for(const row of all){
   assert.equal(row.mime,'image/png');assert.equal(row.width,generated.width);assert.equal(row.height,generated.height);assert.equal(row.bytes,generated.bytes.length);assert.equal(row.sha256,sha(generated.bytes));
   const object=await bucket.get(row.storage_key);assert.ok(object);assert.ok(Buffer.from(await object.arrayBuffer()).equals(generated.bytes));
  }
  return all;
 };
 assert.deepEqual(await stored(),[]);await checkDraft(baseline);
 browser=await chromium.launch({executablePath:process.env.LOCAL_CHROMIUM||process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE||undefined,headless:true,args:['--no-sandbox','--disable-dev-shm-usage','--mute-audio']});
 ctx=await browser.newContext({viewport:{width:390,height:844},serviceWorkers:'block',reducedMotion:'reduce'});
 const eq=cookie.indexOf('=');await ctx.addCookies([{name:cookie.slice(0,eq),value:cookie.slice(eq+1),url:origin,httpOnly:true,sameSite:'Lax'}]);
 await ctx.route('**/*',async route=>{
  const req=route.request(),u=new URL(req.url()),p=u.pathname,m=req.method();
  if(u.origin!==origin){outside.push(u.origin);return route.abort();}
  if(['image','media'].includes(req.resourceType())||/^\/(art|brand|audio|music)\//.test(p)||p==='/favicon.ico'){
   if(m==='GET'&&!u.search&&uploads.some(x=>x.receipt?.url===p))return route.continue();return route.abort();
  }
  if(m!=='GET'&&!(m==='PUT'&&p===detail&&!u.search&&allowSave&&!saveUsed)){unexpected.push(m+' '+redact(p));return route.abort();}
  return route.continue();
 });
 const page=await ctx.newPage();page.on('pageerror',e=>errors.push(e.message));page.setDefaultTimeout(15000);
 // Actual exact upload navigation intercepted only at the acknowledgement
 // transport. route.fetch sends the real request to native local Worker
 // once; no redirects, automatic retries or fabricated upload outcome.
 await page.route(origin+uploadPath,async route=>{
  const mode=phase;
  try{
   assert.equal(route.request().method(),'POST');assert.ok(['first','retry'].includes(mode));
   assert.equal(intercept[mode==='first'?'first':'second'],false);
   intercept[mode==='first'?'first':'second']=true;
   const response=await route.fetch({maxRedirects:0,maxRetries:0,timeout:15000});
   const actual=await response.json();assert.ok([200,201].includes(response.status()));
   assert.equal(actual.url,uploadPath+'/'+actual.id);assert.equal(actual.width,generated.width);assert.equal(actual.height,generated.height);
   if(mode==='first'){
    assert.equal(response.status(),201);assert.equal(uploads.length,1);assert.deepEqual(uploads[0].receipt,actual);
    // Native committed receipt exists, but the original page never receives
    // it. The deterministic abort latch replaces requestfailed timing.
    await route.abort('failed');intercept.aborted=true;firstDone.resolve(actual);
   }else{
    assert.equal(uploads.length,2);assert.deepEqual(uploads[1].receipt,actual);secondCommitted.resolve(actual);
    await releaseSecond.promise;await route.fulfill({response});intercept.forwarded=true;secondDone.resolve(actual);
   }
  }catch(e){intercept.errors.push(e.name);firstDone.reject(e);secondCommitted.reject(e);secondDone.reject(e);try{await route.abort('failed')}catch{/* cleanup */}}
 });
 await page.goto(origin+'/app/?invitation='+invitationId,{waitUntil:'domcontentloaded'});
 const picker=page.locator('#cover-file'),feedback=page.locator('#cover-upload-feedback'),cover=page.locator('#cover-status'),save=page.locator('#save-state'),version=page.locator('#editor-draft-version');
 await expect(page.locator('#editor')).toBeVisible();await expect(page.locator('#draft-form [name=title]')).toHaveValue(baseline.draft.title);
 await expect(cover).toHaveText('No cover image attached.');await expect(save).toHaveText('Saved');await expect(picker).toBeEnabled();
 phase='first';await picker.setInputFiles(file);
 const original=await bounded(firstDone.promise,'real native first upload commit and dropped acknowledgement');
 await expect(feedback).toHaveText('Image upload didn’t finish. Choose the file again to retry.');await expect(picker).toBeEnabled();
 await expect(cover).toHaveText('No cover image attached.');await expect(save).toHaveText('Saved');
 await expect(version).toContainText('Saved draft version '+baseline.version);
 const firstRows=await stored();assert.equal(firstRows.length,1);assert.equal(firstRows[0].id,original.id);
 await checkDraft(baseline);assert.deepEqual(writes,[]);assert.deepEqual(await unaffected(),initial);
 // Exact same generated file, explicit second file selection only. Pause its
 // genuine receipt so no client attachment or draft write can be mistaken
 // for native image storage before acknowledgement.
 phase='retry';await picker.setInputFiles(file);const retry=await bounded(secondCommitted.promise,'real native explicit same-file retry');
 await expect(feedback).toHaveText('Uploading image…');await expect(picker).toBeDisabled();
 await expect(cover).toHaveText('No cover image attached.');await expect(version).toContainText('Saved draft version '+baseline.version);
 const retryRows=await stored();assert.ok([1,2].includes(retryRows.length));assert.ok(retryRows.some(x=>x.id===original.id));
 assert.ok(retryRows.some(x=>x.id===retry.id));await checkDraft(baseline);assert.deepEqual(writes,[]);
 assert.deepEqual(await unaffected(),initial);
 // The actual acknowledged result can now attach and save exactly once.
 // No user or fixture deletion; no third attempted upload.
 expectedWrite={version:baseline.version,draft:{...baseline.draft,coverImageAssetId:retry.id}};allowSave=true;phase='acknowledged';
 const saveResponse=page.waitForResponse(r=>new URL(r.url()).pathname===detail&&r.request().method()==='PUT');
 releaseSecond.resolve();await bounded(secondDone.promise,'deliver original actual retry response');
 await expect(cover).toHaveText('Cover image attached.');await expect(picker).toBeEnabled();
 await page.locator('#draft-save-primary').click();
 const saved=await saveResponse;assert.equal(saved.status(),200);const final=await saved.json();
 assert.equal(final.version,baseline.version+1);assert.deepEqual(final.draft,expectedWrite.draft);
 await expect(save).toHaveText('Saved');await expect(version).toContainText('Saved draft version '+final.version);
 await checkDraft(final);assert.equal(writes.length,1);assert.deepEqual(writes[0],{status:200,input:expectedWrite,receipt:final});
 await page.goto(origin+'/app/?invitation='+invitationId,{waitUntil:'domcontentloaded'});await expect(page.locator('#editor')).toBeVisible();
 await expect(cover).toHaveText('Cover image attached.');await expect(save).toHaveText('Saved');await checkDraft(final);
 const finalRows=await stored();assert.deepEqual(finalRows,retryRows);assert.deepEqual(await unaffected(),initial);
 for(const name of ['PUBLISHED_HTML','PUBLIC_ASSETS']){const b=await mf.getR2Bucket(name,'app');assert.deepEqual((await b.list()).objects,[]);}
 assert.equal(uploads.length,2);assert.equal(uploads[0].mode,'first');assert.equal(uploads[1].mode,'retry');
 assert.ok(uploads.every(x=>x.sha===sha(generated.bytes)));assert.equal(uploads[0].status,201);
 assert.equal(intercept.first,true);assert.equal(intercept.second,true);assert.equal(intercept.aborted,true);assert.equal(intercept.forwarded,true);
 assert.deepEqual(intercept.errors,[]);assert.deepEqual(errors,[]);assert.deepEqual(unexpected,[]);assert.deepEqual(outside,[]);assert.deepEqual(outbound,[]);
 t.diagnostic('UPLOAD_RECOVERY_NATIVE '+JSON.stringify({firstNative:uploads[0].status,retryNative:uploads[1].status,
  firstRows:firstRows.length,retryRows:retryRows.length,finalRows:finalRows.length,sameAsset:original.id===retry.id,
  priorDraftUnchangedUntilAck:true,nativeSaveCount:writes.length,currentAttachmentIsReceipt:true,configuredStoredLimit:2}));
 assert.ok(finalRows.length===1&&retry.id===original.id,
  'Explicit retry of an acknowledged-lost identical upload should recover its original private asset without consuming a second stored slot.');
});
