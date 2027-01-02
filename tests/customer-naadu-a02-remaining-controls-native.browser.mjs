import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {randomBytes,createHash} from 'node:crypto';
import {deflateSync} from 'node:zlib';
import {createServer} from 'node:http';
import {isDeepStrictEqual} from 'node:util';
import {build} from 'esbuild';
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
import {chromium} from 'playwright';
import {expect} from '@playwright/test';
import {readAuthEmail} from '../workers/application/auth-email.mjs';
import {ORDINARY_NAADU_V1_CAPABILITY,SECTION_TYPES,normalizeInvitation} from '../workers/shared/invitations.mjs';
import {verifyCustomerWorkspaceArtifact} from '../src/lib/customer-workspace-static-build.mjs';

// Bounded A02 evidence for the remaining ordinary native Naadu V1 controls.
// Do not repeat prior story/ceremony/title exercise or invalid PUT matrix.
// No actual paid order, public publication, external media, actual account,
// template promotion, new capability/authorization or full acceptance claim.
const root=fileURLToPath(new URL('../',import.meta.url)),dist=path.resolve(process.env.CUSTOMER_NATIVE_DIST||path.join(root,'dist'));
const staticTypes={'.html':'text/html; charset=utf-8','.js':'text/javascript','.mjs':'text/javascript','.css':'text/css','.woff2':'font/woff2','.woff':'font/woff'};
const migrations=['0001_auth.sql','0002_invitations.sql','0003_payments.sql','0004_publication.sql','0005_hosting.sql','0006_commerce.sql'];
const sha=x=>createHash('sha256').update(x).digest('hex');
// Own generated geometric RGB fixture only. Six distinct byte sequences.
function crc32(bytes){let crc=0xffffffff;for(const byte of bytes){crc^=byte;for(let i=0;i<8;i++)crc=(crc>>>1)^((crc&1)?0xedb88320:0);}return (crc^0xffffffff)>>>0;}
function png(n){
 const width=5+n,height=3+n,ihdr=Buffer.alloc(13);ihdr.writeUInt32BE(width,0);ihdr.writeUInt32BE(height,4);ihdr[8]=8;ihdr[9]=2;
 const chunk=(name,data)=>{const label=Buffer.from(name),all=Buffer.concat([label,data]),len=Buffer.alloc(4),crc=Buffer.alloc(4);len.writeUInt32BE(data.length);crc.writeUInt32BE(crc32(all));return Buffer.concat([len,all,crc]);};
 const raw=Buffer.alloc(height*(1+width*3));for(let y=0;y<height;y++)for(let x=0;x<width;x++){
  const i=y*(1+width*3)+1+x*3;raw[i]=(n*37+x*11)%256;raw[i+1]=(y*43+n)%256;raw[i+2]=(x^y^n)*17%256;
 }
 return {number:n,width,height,bytes:Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),chunk('IHDR',ihdr),chunk('IDAT',deflateSync(raw)),chunk('IEND',Buffer.alloc(0))])};
}

test('Actual packaged ordinary Naadu V1 remaining base, image and gallery controls persist and render in private preview',{timeout:180000},async t=>{
 const artifact=await verifyCustomerWorkspaceArtifact(pathToFileURL(dist));t.diagnostic('A02_SCOPED_PACKAGED_ARTIFACT '+JSON.stringify(artifact));
 let origin,mf,worker,browser,ctx,invitationId=null,owner=null,allowUpload=null;
 let saveScope=null,saveInFlight=false,ackVersion=null,ackDraft=null;
 const unexpected=[],outside=[],outbound=[],errors=[],writes=[],uploaded=[],previewReads=[],mediaReads=[],detailReads=[],serverBlocked=[],generated=new Map();
 const baseReads=new Set(['/api/auth/capabilities','/api/auth/get-session','/api/auth/operator-capabilities','/api/templates','/api/save-date/capabilities','/api/invitations']);
 const normalizedPath=p=>p.replace(/\/api\/invitations\/[a-f0-9-]+/,'/api/invitations/<fixture>').replace(/\/preview\/[a-f0-9-]+/,'/preview/<fixture>');

 const allowedValue=(candidate,prior,target)=>isDeepStrictEqual(candidate,prior)||isDeepStrictEqual(candidate,target);
 const generatedNumber=(id,n)=>[...generated.values()].some(asset=>asset.id===id&&asset.number===n);
 function authorizeDeliberateSave(input){
  assert.ok(saveScope&&ackDraft&&Number.isSafeInteger(ackVersion));
  assert.deepEqual(Object.keys(input).sort(),['draft','version']);assert.equal(input.version,ackVersion);
  const raw=input.draft;assert.ok(raw&&typeof raw==='object'&&!Array.isArray(raw));
  assert.ok(Object.keys(raw).every(k=>Object.hasOwn(ackDraft,k)),'unexpected browser draft property');
  assert.ok(Array.isArray(raw.sections)&&raw.sections.every(row=>row&&typeof row==='object'&&
   Object.keys(row).every(k=>['id','type','enabled','title','text','imageAssetId','imageAlt','images'].includes(k))&&
   (row.images===undefined||Array.isArray(row.images)&&row.images.every(photo=>photo&&typeof photo==='object'&&Object.keys(photo).sort().join(',')==='alt,assetId'))));
  // This is a fixture permission fence only. Do not alter the body or replace
  // the actual native validator; the genuine Worker receives original bytes.
  const next=normalizeInvitation(raw,{templateId:'naadu'}),previous=ackDraft,scope=saveScope;
  assert.ok(!isDeepStrictEqual(next,previous),'duplicate/no-op native save is not part of this fixture');
  if(scope.kind==='base'||scope.kind==='cover'){
   for(const key of Object.keys(previous)){
    if(scope.kind==='base'&&Object.hasOwn(scope.values,key))
     assert.ok(allowedValue(next[key],previous[key],scope.values[key]),'unexpected field edit: '+key);
    else if(scope.kind==='cover'&&key==='coverImageAssetId')
     assert.ok(next[key]===previous[key]||generatedNumber(next[key],1),'unexpected cover asset');
    else if(scope.kind==='cover'&&key==='coverImageAlt')
     assert.ok(allowedValue(next[key],previous[key],scope.alt),'unexpected cover description');
    else assert.deepEqual(next[key],previous[key],'unrelated draft field changed: '+key);
   }
   return next;
  }
  for(const key of Object.keys(previous))if(key!=='sections')assert.deepEqual(next[key],previous[key],'unrelated draft field changed: '+key);
  if(scope.id===null){
   assert.equal(next.sections.length,previous.sections.length+1);
   assert.deepEqual(next.sections.slice(0,-1),previous.sections);
   scope.id=next.sections.at(-1).id;
  }
  const oldIndex=previous.sections.findIndex(row=>row.id===scope.id),newIndex=next.sections.findIndex(row=>row.id===scope.id);
  assert.equal(newIndex,oldIndex<0?previous.sections.length:oldIndex);
  assert.equal(next.sections.length,previous.sections.length+(oldIndex<0?1:0));
  assert.deepEqual(next.sections.filter(row=>row.id!==scope.id),previous.sections.filter(row=>row.id!==scope.id));
  const row=next.sections[newIndex],old=oldIndex<0?{id:scope.id,type:scope.type,enabled:true,title:'',text:'',imageAssetId:'',imageAlt:'',images:[]}:previous.sections[oldIndex];
  assert.equal(row.id,old.id);assert.equal(row.type,scope.type);assert.equal(row.enabled,true);
  if(scope.kind==='gallery-remove'){
   assert.ok(oldIndex>=0&&old.images.some(im=>im.assetId===scope.removeId));
   assert.deepEqual(row,{...old,images:old.images.filter(im=>im.assetId!==scope.removeId)});
   return next;
  }
  assert.ok(allowedValue(row.title,old.title,scope.title));assert.ok(allowedValue(row.text,old.text,scope.text));
  assert.ok(row.imageAssetId===old.imageAssetId||(scope.imageNumbers??[]).some(n=>generatedNumber(row.imageAssetId,n)),'unexpected section image');
  assert.ok(allowedValue(row.imageAlt,old.imageAlt,scope.alt??''),'unexpected section image description');
  if(scope.type!=='gallery')assert.deepEqual(row.images,old.images);
  else {
   assert.ok(row.images.length>=old.images.length&&row.images.length<=2,'gallery addition only in this phase');
   const alt=['Fictional first gallery description','Fictional second gallery description'];
   for(let j=0;j<row.images.length;j++){
    const image=row.images[j],prior=old.images[j];
    assert.ok(prior?image.assetId===prior.assetId:generatedNumber(image.assetId,5+j),'unexpected gallery asset/order');
    assert.ok(allowedValue(image.alt,prior?.alt??'',alt[j]),'unexpected gallery description');
   }
  }
  return next;
 }
 const server=createServer(async(req,res)=>{
  let ownsSave=false;
  try{
   const u=new URL(req.url,origin),p=u.pathname,m=req.method,detail=invitationId?'/api/invitations/'+invitationId:null;
   const media=generated.get(p),preview=detail?'/preview/'+invitationId+'/':null;
   const exactReadQuery=!u.search||p==='/api/auth/get-session'&&u.search==='?disableCookieCache=true';
   const isRead=m==='GET'&&exactReadQuery&&(baseReads.has(p)||detail&&[detail,detail+'/orders',detail+'/publication',detail+'/previews',preview].includes(p)||!!media);
   const isSave=m==='PUT'&&!u.search&&detail&&p===detail&&saveScope!==null&&!saveInFlight;
   const isUpload=m==='POST'&&!u.search&&detail&&p===detail+'/uploads'&&allowUpload!==null;
   if(isRead||isSave||isUpload){
    let expectedUpload=null;if(isUpload){expectedUpload=allowUpload;allowUpload=null;}
    if(isSave){saveInFlight=true;ownsSave=true;}
    const chunks=[];for await(const c of req)chunks.push(c);const bytes=Buffer.concat(chunks);
    if(isUpload){assert.equal(req.headers['content-type'],'image/png');assert.ok(bytes.equals(expectedUpload.bytes));}
    const saveInput=isSave?JSON.parse(bytes.toString('utf8')):null;
    const canonical=isSave?authorizeDeliberateSave(saveInput):null;
    const context=req.headers['x-invitation-context'];
    if(p===detail&&m==='GET')assert.equal(context,encodeURIComponent(owner));
    const response=await worker.fetch(u.href,{method:m,redirect:'manual',headers:Object.fromEntries(Object.entries(req.headers).filter(([k])=>k!=='host')),
     ...(m==='GET'?{}:{body:bytes})});
    const body=Buffer.from(await response.arrayBuffer()),headers=Object.fromEntries(response.headers),cookies=response.headers.getSetCookie();
    delete headers['set-cookie'];if(cookies.length)headers['set-cookie']=cookies;
    if(isSave){
     const receipt=JSON.parse(body.toString('utf8'));writes.push({input:saveInput,status:response.status,receipt});
     if(response.status===200){assert.equal(receipt.version,ackVersion+1);assert.deepEqual(receipt.draft,canonical);ackVersion=receipt.version;ackDraft=receipt.draft;}
    }
    if(isUpload){
     const receipt=JSON.parse(body.toString('utf8'));uploaded.push({status:response.status,receipt,expected:expectedUpload});
     if(response.status===201){
      assert.equal(receipt.url,detail+'/uploads/'+receipt.id);assert.equal(receipt.width,expectedUpload.width);assert.equal(receipt.height,expectedUpload.height);
      generated.set(receipt.url,{...expectedUpload,id:receipt.id});
     }
    }
    if(p===detail&&m==='GET'){detailReads.push({status:response.status,context,value:JSON.parse(body.toString('utf8'))});}
    if(p===preview)previewReads.push(response.status);
    if(media){assert.equal(response.status,200);assert.ok(body.equals(media.bytes));mediaReads.push({id:media.id,status:response.status,sha:sha(body)});}
    delete headers['content-length'];delete headers['content-encoding'];headers['content-length']=body.length;headers['cache-control']='no-store';
    res.writeHead(response.status,headers);res.end(body);return;
   }
   // Deny all media before any filesystem read, even if Chromium sent a
   // speculative decorative request before its resource route intercepted.
   if(m==='GET'&&(/^\/(art|brand|audio|music)\//.test(p)||/\.(?:webp|png|jpe?g|gif|svg|ico|mp3|wav|ogg|m4a|mp4|webm)$/i.test(p))){
    serverBlocked.push(normalizedPath(p));res.writeHead(404,{'cache-control':'no-store','content-length':'0'});res.end();return;
   }
   const exactAppEntry=p==='/app/'&&invitationId!==null&&u.search==='?invitation='+invitationId;
   if(m!=='GET'||(u.search&&!exactAppEntry)||(p!=='/app/'&&!/^\/app\/[A-Za-z0-9._-]+\.(?:js|css)$/.test(p)&&!/^\/_astro\/[A-Za-z0-9._-]+\.(?:js|css|woff2?)$/.test(p))){
    unexpected.push(m+' '+normalizedPath(p));res.writeHead(404);res.end();return;
   }
   const f=path.resolve(dist,'.'+p+(p.endsWith('/')?'index.html':''));
   if(!f.startsWith(dist+path.sep)||!staticTypes[path.extname(f)])throw Error('Outside compiled Customer fixture');
   const bytes=await fs.readFile(f);res.writeHead(200,{'content-type':staticTypes[path.extname(f)],'cache-control':'no-store','content-length':bytes.length});res.end(bytes);
  }catch(e){unexpected.push('A02 native HTTP fixture failure '+e.name);if(!res.headersSent)res.writeHead(404);res.end();}finally{if(ownsSave)saveInFlight=false;}
 });
 t.after(async()=>{
  const failure=[];const close=async f=>{try{await f();}catch(e){failure.push(e);}};
  if(ctx)await close(()=>ctx.close());if(browser)await close(()=>browser.close());
  if(server.listening)await close(()=>new Promise((yes,no)=>{server.closeAllConnections();server.close(e=>e?no(e):yes());}));
  if(mf)await close(()=>mf.dispose());for(const a of [unexpected,outside,outbound,errors])await close(()=>assert.deepEqual(a,[]));
  if(failure.length)throw new AggregateError(failure,'A02 bounded fixture cleanup/egress');
 });
 await new Promise((yes,no)=>{server.once('error',no);server.listen(0,'127.0.0.1',yes);});origin='http://127.0.0.1:'+server.address().port;
 const bindings={APP_ORIGIN:origin,APP_ENV:'development',AUTH_LOCAL_DEV:'true',AUTH_EMAIL_MODE:'capture',
  BETTER_AUTH_SECRET:randomBytes(32).toString('hex'),AUTH_EMAIL_OUTBOX_KEY:randomBytes(32).toString('hex'),
  MAX_UPLOAD_BYTES:'1048576',MAX_IMAGE_DIMENSION:'2048',MAX_IMAGES_PER_INVITATION:'8'};
 const {outputFiles}=await build({entryPoints:[path.join(root,'workers/application/index.mjs')],bundle:true,write:false,platform:'browser',format:'esm',conditions:['workerd','worker','module'],external:['node:*','cloudflare:*']});
 mf=new Miniflare(convertV4MiniflareOptions({workers:[{name:'app',modules:true,script:outputFiles[0].text,compatibilityDate:'2026-12-10',compatibilityFlags:['nodejs_compat'],
  d1Databases:['DB'],r2Buckets:['DRAFTS','PUBLISHED_HTML','PUBLIC_ASSETS'],bindings,outboundService:'deny'},
 {name:'deny',modules:true,compatibilityDate:'2026-12-10',script:'export default{fetch(req,env){return env.RECORD.fetch(req)}}',serviceBindings:{RECORD(req){outbound.push(new URL(req.url).hostname);return new Response(null,{status:502});}}}]}));
 worker=await mf.getWorker('app');const db=await mf.getD1Database('DB','app'),draftsBucket=await mf.getR2Bucket('DRAFTS','app');
 for(const name of migrations){const sql=(await fs.readFile(path.join(root,'workers/application/migrations',name),'utf8')).replace(/^\s*--.*$/gm,'');
  await db.batch(sql.split(/;(?=\s*(?:CREATE|INSERT|ALTER|$))/).map(x=>x.trim()).filter(Boolean).map(x=>db.prepare(x)));}
 const call=(p,{cookie,method='GET',data,headers={}}={})=>worker.fetch(origin+p,{method,redirect:'manual',
  headers:{origin,...(cookie?{cookie}:{}),...(data===undefined?{}:{'content-type':'application/json'}),...headers},
  ...(data===undefined?{}:{body:JSON.stringify(data)})});
 const json=async(r,status)=>{const x=await r;assert.equal(x.status,status,await x.clone().text());return x.json();};
 const email='fictional-naadu-capability-media@example.invalid',password='Fixture-'+randomBytes(20).toString('hex');
 await json(call('/api/auth/sign-up/email',{method:'POST',data:{name:'Fictional native owner',email,password}}),200);
 const mail=await readAuthEmail(bindings,await db.prepare("SELECT * FROM auth_email_outbox WHERE purpose='verify'").first());assert.equal(mail.email,email);
 const verified=await worker.fetch(mail.url,{redirect:'manual'});assert.ok([302,303].includes(verified.status));await verified.body?.cancel();
 const signed=await call('/api/auth/sign-in/email',{method:'POST',data:{email,password}});
 const cookie=signed.headers.getSetCookie().find(x=>/^(?:__Secure-)?better-auth\.session_token=/.test(x)).split(';')[0];await json(signed,200);
 const identity=await json(call('/api/auth/get-session?disableCookieCache=true',{cookie}),200);
 assert.equal(identity.user.emailVerified,true);assert.equal(identity.session.userId,identity.user.id);owner=identity.user.id;
 const created=await json(call('/api/invitations',{cookie,method:'POST',data:{templateId:'naadu'}}),201);
 invitationId=created.id;const detail='/api/invitations/'+invitationId,previewPath='/preview/'+invitationId+'/';
 // Fixed title is setup only; no repeat of the prior title/story/ceremony
 // exercise. Use exact ordinary native canonical seed empty remaining rows.
 const seed=await json(call(detail,{cookie,method:'PUT',data:{version:created.version,draft:{...created.draft,title:'Fictional capability media fixture',sections:[],ceremonies:[]}}}),200);
 ackVersion=seed.version;ackDraft=seed.draft;
 const nativeDetail=()=>json(call(detail,{cookie,headers:{'x-invitation-context':encodeURIComponent(owner)}}),200);
 const descriptor=await nativeDetail();assert.deepEqual(descriptor.ordinaryCapability,ORDINARY_NAADU_V1_CAPABILITY);assert.deepEqual(descriptor.draft,seed.draft);
 const confirm=async expected=>{
  const actual=await nativeDetail(),row=await db.prepare('SELECT owner_id,draft,draft_version FROM invitations WHERE id=?').bind(invitationId).first();
  assert.equal(row.owner_id,owner);assert.equal(row.draft_version,actual.version);assert.deepEqual(JSON.parse(row.draft),actual.draft);
  assert.deepEqual(actual.draft,expected);assert.deepEqual(actual.ordinaryCapability,ORDINARY_NAADU_V1_CAPABILITY);return actual;
 };
 const count=async name=>Number((await db.prepare('SELECT count(*) n FROM '+name).first()).n);
 const financial=['revisions','preview_grants','payment_orders','payment_captures','entitlements','publication_jobs','publication_live'];
 assert.deepEqual(await Promise.all(financial.map(count)),[0,0,0,0,0,0,0]);
 assert.equal(await count('invitations'),1);assert.equal(await count('media'),0);
 browser=await chromium.launch({executablePath:process.env.LOCAL_CHROMIUM||process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE||undefined,headless:true,args:['--no-sandbox','--disable-dev-shm-usage','--mute-audio']});
 ctx=await browser.newContext({viewport:{width:390,height:844},serviceWorkers:'block',reducedMotion:'reduce'});
 const eq=cookie.indexOf('=');await ctx.addCookies([{name:cookie.slice(0,eq),value:cookie.slice(eq+1),url:origin,httpOnly:true,sameSite:'Lax'}]);
 await ctx.route('**/*',async route=>{
  const req=route.request(),u=new URL(req.url()),p=u.pathname,m=req.method();
  if(u.origin!==origin){outside.push(u.origin);return route.abort();}
  const ownAsset=generated.has(p)&&!u.search&&m==='GET';
  if(['image','media'].includes(req.resourceType())||/^\/(art|brand|audio|music)\//.test(p)||/\.(?:mp3|wav|ogg|m4a|mp4|webm)$/i.test(p)){
   if(ownAsset)return route.continue();return route.abort();
  }
  if(m!=='GET'&&!(m==='PUT'&&p===detail&&!u.search&&saveScope!==null)&&!(m==='POST'&&p===detail+'/uploads'&&!u.search&&allowUpload!==null)){
   unexpected.push(m+' '+normalizedPath(p));return route.abort();
  }
  return route.continue();
 });
 const page=await ctx.newPage();page.on('pageerror',e=>errors.push(e.message));page.setDefaultTimeout(15000);
 const saveState=page.locator('#save-state'),field=name=>page.locator('#draft-form [name="'+name+'"]'),sectionList=page.locator('#section-list [data-section]');
 const open=async()=>{await page.goto(origin+'/app/?invitation='+invitationId,{waitUntil:'domcontentloaded'});await expect(page.locator('#editor')).toHaveAttribute('data-ordinary-capability','naadu-v1');await expect(saveState).toHaveText('Saved');};
 await open();
 assert.ok(detailReads.length>0);assert.deepEqual(detailReads.at(-1).value.ordinaryCapability,ORDINARY_NAADU_V1_CAPABILITY);
 const limits=ORDINARY_NAADU_V1_CAPABILITY.fieldLimits,sectionLimits=ORDINARY_NAADU_V1_CAPABILITY.sectionFieldLimits;
 const values={description:'Fictional invitation wording — ಕನ್ನಡ समारोह',celebrants:'Fictional names — ಅನನ್ಯ आरव',
  eventDate:'2031-04-05',eventTime:'18:45',venue:'Fictional garden hall',address:'Fictional address Bengaluru',mapUrl:'https://example.invalid/fixture-directions'};
 saveScope={kind:'base',values};
 for(const [name,value] of Object.entries(values)){
  const input=field(name);await expect(input).toBeVisible();
  if(name==='eventDate'||name==='eventTime')await expect(input).toHaveAttribute('type',name==='eventDate'?'date':'time');
  else await expect(input).toHaveAttribute('maxlength',String(limits[name]));
  await input.fill(value);
 }
 await expect(field('coverImageAlt')).toHaveAttribute('maxlength',String(limits.coverImageAlt));
 async function settle(expected){
  await page.locator('#draft-save-primary').click();
  await expect(saveState).toHaveText('Saved',{timeout:15000});
  const saved=await confirm(expected);assert.ok(saved.version>seed.version);
  assert.ok(writes.length>0&&writes.every(x=>x.status===200));
  assert.equal(writes.at(-1).receipt.version,saved.version);assert.deepEqual(writes.at(-1).receipt.draft,saved.draft);
  assert.equal(saveInFlight,false);saveScope=null;
  return saved;
 }
 let expected={...seed.draft,...values};
 await settle(expected);
 const assetById=new Map();
 async function upload(input,n){
  const generatedImage=png(n);assert.equal(allowUpload,null);allowUpload=generatedImage;
  const before=uploaded.length,response=page.waitForResponse(r=>new URL(r.url()).pathname===detail+'/uploads'&&r.request().method()==='POST');
  await input.setInputFiles({name:'fictional-geometric-'+n+'.png',mimeType:'image/png',buffer:generatedImage.bytes});
  const r=await response;assert.equal(r.status(),201);const receipt=await r.json();
  assert.equal(uploaded.length,before+1);assert.equal(allowUpload,null);assert.equal(receipt.url,detail+'/uploads/'+receipt.id);
  const row=await db.prepare('SELECT * FROM media WHERE id=? AND invitation_id=?').bind(receipt.id,invitationId).first();
  assert.equal(row.mime,'image/png');assert.equal(row.width,generatedImage.width);assert.equal(row.height,generatedImage.height);assert.equal(row.bytes,generatedImage.bytes.length);assert.equal(row.sha256,sha(generatedImage.bytes));
  const object=await draftsBucket.get(row.storage_key);assert.ok(object);assert.ok(Buffer.from(await object.arrayBuffer()).equals(generatedImage.bytes));
  assetById.set(receipt.id,{...generatedImage,key:row.storage_key,url:receipt.url,id:receipt.id});return receipt.id;
 }
 saveScope={kind:'cover',alt:'Fictional geometric cover description'};
 const cover=await upload(page.locator('#cover-file'),1);await expect(page.locator('#cover-status')).toHaveText('Cover image attached.');
 await field('coverImageAlt').fill('Fictional geometric cover description');expected={...expected,coverImageAssetId:cover,coverImageAlt:'Fictional geometric cover description'};await settle(expected);
 // Remaining eight declared section types. Story was already independently
 // joined and is deliberately not added; no ceremony/title repeat.
 const wanted=SECTION_TYPES.filter(type=>type!=='story'),selection=page.locator('#add-section select[name=type]');
 assert.deepEqual(await selection.locator('option').evaluateAll(rows=>rows.map(x=>x.value)),[...SECTION_TYPES]);
 let replacementOld=null,removedGallery=null;
 for(const type of wanted){
  const title='Fictional '+type+' heading',text=type==='schedule'?'Fictional arrival at hall\nFictional welcome at courtyard':'Fictional '+type+' wording';
  const scope={kind:'section',id:null,type,title,text,alt:type==='image'||type==='text-image'?'Fictional '+type+' image description':'',imageNumbers:type==='image'?[2]:type==='text-image'?[4]:[]};saveScope=scope;
  const before=await sectionList.count();await selection.selectOption(type);await page.locator('#add-section button[type=submit]').click();
  await expect(sectionList).toHaveCount(before+1);const card=sectionList.last(),id=await card.getAttribute('data-section');assert.ok(id);
  if(scope.id===null)scope.id=id;else assert.equal(scope.id,id);
  const titleField=card.locator('[data-field=title]'),textField=card.locator('[data-field=text]');
  await expect(titleField).toHaveAttribute('maxlength',String(sectionLimits.title));await expect(textField).toHaveAttribute('maxlength',String(sectionLimits.text));
  await titleField.fill(title);await textField.fill(text);
  const row={id,type,enabled:true,title,text,imageAssetId:'',imageAlt:'',images:[]};
  if(type==='image'||type==='text-image'){
   const imageAlt=card.locator('[data-field=imageAlt]');await expect(imageAlt).toHaveAttribute('maxlength',String(sectionLimits.imageAlt));
   const asset=await upload(card.locator('[data-field=file]'),type==='image'?2:4);
   await expect(card.getByText('Image attached.',{exact:true})).toBeVisible();const alt='Fictional '+type+' image description';await imageAlt.fill(alt);
   row.imageAssetId=asset;row.imageAlt=alt;
   if(type==='image'){
    // Save exact initial image then replace through the existing control.
    expected={...expected,sections:[...expected.sections,{...row}]};await settle(expected);
    replacementOld=asset;saveScope={...scope,id,imageNumbers:[3]};const replacement=await upload(card.locator('[data-field=file]'),3);
    await expect(card.locator('[data-field=imageAlt]')).toHaveValue(alt);
    row.imageAssetId=replacement;expected={...expected,sections:expected.sections.map(s=>s.id===id?row:s)};
    await settle(expected);continue;
   }
  }else if(type==='gallery'){
   const first=await upload(card.locator('[data-field=file]'),5);
   const alt1=card.locator('[data-field=gallery-alt][data-index="0"]');await expect(alt1).toHaveAttribute('maxlength',String(sectionLimits.imageAlt));await alt1.fill('Fictional first gallery description');
   const second=await upload(card.locator('[data-field=file]'),6);
   const alt2=card.locator('[data-field=gallery-alt][data-index="1"]');await expect(alt2).toHaveAttribute('maxlength',String(sectionLimits.imageAlt));await alt2.fill('Fictional second gallery description');
   row.images=[{assetId:first,alt:'Fictional first gallery description'},{assetId:second,alt:'Fictional second gallery description'}];
   expected={...expected,sections:[...expected.sections,{...row,images:[...row.images]}]};await settle(expected);
   // Existing Remove photo control changes only the current gallery
   // reference; it must not invent deletion of the uploaded bytes.
   saveScope={kind:'gallery-remove',id,type,removeId:first};
   await card.locator('[data-action=gallery-remove][data-index="0"]').click();
   removedGallery=first;row.images=[row.images[1]];
   await expect(card.locator('[data-field=gallery-alt]')).toHaveCount(1);await expect(card.locator('[data-field=gallery-alt]')).toHaveValue('Fictional second gallery description');
   expected={...expected,sections:expected.sections.map(s=>s.id===id?row:s)};await settle(expected);continue;
  }else await expect(card.locator('[data-field=file]')).toHaveCount(0);
  expected={...expected,sections:[...expected.sections,row]};await settle(expected);
 }
 assert.deepEqual(expected.sections.map(s=>s.type),wanted);assert.ok(replacementOld&&removedGallery);
 const last=await confirm(expected),writesBefore= writes.length;await page.reload({waitUntil:'domcontentloaded'});await expect(page.locator('#editor')).toHaveAttribute('data-ordinary-capability','naadu-v1');await expect(saveState).toHaveText('Saved');
 for(const [name,value] of Object.entries(values))await expect(field(name)).toHaveValue(value);
 await expect(field('coverImageAlt')).toHaveValue(expected.coverImageAlt);await expect(sectionList).toHaveCount(wanted.length);
 for(const row of expected.sections){
  const card=page.locator('#section-list [data-section="'+row.id+'"]');await expect(card.locator('[data-field=title]')).toHaveValue(row.title);await expect(card.locator('[data-field=text]')).toHaveValue(row.text);
  if(row.imageAssetId)await expect(card.locator('[data-field=imageAlt]')).toHaveValue(row.imageAlt);
  if(row.images.length)await expect(card.locator('[data-field=gallery-alt]')).toHaveValue(row.images[0].alt);
 }
 assert.deepEqual((await confirm(expected)).draft,last.draft);assert.equal(writes.length,writesBefore);
 const privateLink=page.locator('#private-preview');await expect(privateLink).toHaveAttribute('href',previewPath);
 const [preview]=await Promise.all([ctx.waitForEvent('page'),privateLink.click()]);preview.on('pageerror',e=>errors.push(e.message));await preview.waitForLoadState('domcontentloaded');
 await expect(preview.getByText(values.description,{exact:true})).toBeVisible();await expect(preview.getByText(values.celebrants,{exact:true})).toBeVisible();
 await expect(preview.locator('time[datetime="'+values.eventDate+'"]')).toBeVisible();await expect(preview.locator('time[datetime="'+values.eventTime+'"]')).toBeVisible();
 await expect(preview.locator('dd').filter({hasText:values.venue})).toContainText(values.address);
 await expect(preview.getByRole('link',{name:'Get directions'})).toHaveAttribute('href',values.mapUrl); // no external navigation
 const visibleAssets=new Map([[cover,expected.coverImageAlt]]);
 for(const row of expected.sections){
  const rendered=preview.locator('section.section-'+row.type);await expect(rendered.getByRole('heading',{name:row.title,exact:true})).toBeVisible();
  if(row.type==='schedule')await expect(rendered.locator('ol.schedule li')).toHaveText(row.text.split('\n'));
  else await expect(rendered.getByText(row.text,{exact:true})).toBeVisible();
  if(row.imageAssetId)visibleAssets.set(row.imageAssetId,row.imageAlt);
  for(const image of row.images)visibleAssets.set(image.assetId,image.alt);
 }
 for(const [id,alt] of visibleAssets){
  const asset=assetById.get(id),img=preview.locator('img[src="'+asset.url+'"]');
  await expect(img).toHaveAttribute('alt',alt);await img.scrollIntoViewIfNeeded();
  const decoded=await img.evaluate(async node=>{await node.decode();return {width:node.naturalWidth,height:node.naturalHeight,complete:node.complete};});
  assert.deepEqual(decoded,{width:asset.width,height:asset.height,complete:true});
 }
 for(const removed of [replacementOld,removedGallery])await expect(preview.locator('img[src="'+assetById.get(removed).url+'"]')).toHaveCount(0);
 assert.equal(visibleAssets.size,4);assert.equal(assetById.size,6);
 assert.ok([...visibleAssets.keys()].every(id=>mediaReads.some(r=>r.id===id&&r.status===200&&r.sha===sha(assetById.get(id).bytes))));
 assert.equal(await preview.evaluate(()=>document.documentElement.scrollWidth),390);assert.deepEqual(previewReads,[200]);
 await preview.close();assert.equal(writes.length,writesBefore);assert.deepEqual((await confirm(expected)).draft,last.draft);
 assert.equal(await count('invitations'),1);assert.equal(await count('media'),6);
 assert.equal(last.version,seed.version+writes.length);for(let i=0;i<writes.length;i++){assert.equal(writes[i].input.version,seed.version+i);assert.equal(writes[i].receipt.version,seed.version+i+1);}
 const objects=await draftsBucket.list();assert.equal(objects.truncated,false);assert.deepEqual(objects.objects.map(x=>x.key).sort(),[...assetById.values()].map(x=>x.key).sort());
 for(const asset of assetById.values()){const object=await draftsBucket.get(asset.key);assert.ok(object);assert.ok(Buffer.from(await object.arrayBuffer()).equals(asset.bytes));}
 assert.deepEqual(await Promise.all(financial.map(count)),[0,0,0,0,0,0,0]);
 for(const name of ['PUBLISHED_HTML','PUBLIC_ASSETS'])assert.deepEqual((await (await mf.getR2Bucket(name,'app')).list()).objects,[]);
 assert.deepEqual(unexpected,[]);assert.deepEqual(outside,[]);assert.deepEqual(outbound,[]);assert.deepEqual(errors,[]);
 t.diagnostic('A02_SCOPED_REMAINING '+JSON.stringify({descriptor:'naadu V1',types:wanted,baseFields:Object.keys(values).concat('coverImageAlt'),nativeSaveCount:writes.length,
  acceptedVersion:last.version,generatedUploads:assetById.size,renderedGeneratedImages:visibleAssets.size,priorUnreferencedAssetsRetained:2,
  previewReads:previewReads.length,serverDeniedDecorative:serverBlocked.length,formalAcceptance:false}));
});
