import test from 'node:test';
import assert from 'node:assert/strict';
import {randomBytes,createHash} from 'node:crypto';
import {deflateSync} from 'node:zlib';
import {readFile,stat} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {resolve,sep} from 'node:path';
import {build} from 'esbuild';
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
import {chromium,expect} from '@playwright/test';
import {readAuthEmail} from '../workers/application/auth-email.mjs';
import {NAADU_FORMAL_V8_PINS,NAADU_FORMAL_V8_MANIFEST,emptyNaaduFormalV8Draft} from '../workers/shared/naadu-formal-v8.mjs';
import {formalNaaduLocalReleaseEnabled} from '../workers/application/template-version.mjs';
import {prepareReviewedNaaduFormalSnapshot} from '../workers/application/formal-invitation-review.mjs';
import {commitReviewedNaaduFormalRevision} from '../workers/application/formal-invitation-freeze.mjs';
import {prepareInvitationRender} from '../workers/application/naadu-formal-render-dispatch.mjs';
import {getInvitationAssetIds} from '../workers/shared/invitations.mjs';

// Existing local V8 owner workflow only. All geometry is generated in memory;
// no actual photos, artwork, audio, provider, checkout, guest grant or publication.
const root=fileURLToPath(new URL('../',import.meta.url));
const origin='https://localhost:8788',dist=resolve(process.env.CUSTOMER_NATIVE_DIST||resolve(root,'dist'));
const formalRelease=JSON.stringify({version:8,approvalRef:'fixture-formal-only',effectiveAt:1,templates:['naadu']});
const navigationRelease=JSON.stringify({version:4,approvalRef:'fixture-navigation-only',effectiveAt:1,templates:['naadu']});
const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
function crc32(data){
 let crc=0xffffffff;for(const byte of data){crc^=byte;for(let bit=0;bit<8;bit++)crc=(crc>>>1)^((crc&1)?0xedb88320:0);}return (crc^0xffffffff)>>>0;
}
function chunk(type,bytes){
 const name=Buffer.from(type),length=Buffer.alloc(4),crc=Buffer.alloc(4);
 length.writeUInt32BE(bytes.length);crc.writeUInt32BE(crc32(Buffer.concat([name,bytes])));
 return Buffer.concat([length,name,bytes,crc]);
}
function geometryPng(width,height,rgb){
 const ihdr=Buffer.alloc(13);ihdr.writeUInt32BE(width,0);ihdr.writeUInt32BE(height,4);ihdr[8]=8;ihdr[9]=2;
 const stride=width*3+1,pixels=Buffer.alloc(stride*height);
 for(let y=0;y<height;y++)for(let x=0;x<width;x++)for(let c=0;c<3;c++)pixels[y*stride+1+x*3+c]=(rgb[c]+((x+y)%2)*12)%256;
 return Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),chunk('IHDR',ihdr),chunk('IDAT',deflateSync(pixels)),chunk('IEND',Buffer.alloc(0))]);
}
const geometry=[
 {key:'cover',width:96,height:48,rgb:[40,120,180],alt:'Fictional landscape cover'},
 {key:'gallery',width:48,height:96,rgb:[160,70,35],alt:'Fictional portrait gallery'},
 {key:'hidden',width:72,height:36,rgb:[60,160,70],alt:'Fictional hidden image'},
].map(x=>({...x,png:geometryPng(x.width,x.height,x.rgb)}));
const title='Fictional V8 media study',wording='Fictional host wording',hostName='Fictional inviting family';
const formalBinding={kind:'formal-invitation',version:1,sectionId:'formal-one',parties:[{name:hostName,role:'Host',honorific:'Mx'}],functionIds:['function-one']};

test('actual local V8 own non-square media upload, preview decode and exact immutable review artifact',{timeout:180000},async t=>{
 const bindings={APP_ORIGIN:origin,APP_ENV:'development',AUTH_LOCAL_DEV:'true',AUTH_EMAIL_MODE:'capture',
  BETTER_AUTH_SECRET:randomBytes(36).toString('hex'),AUTH_EMAIL_OUTBOX_KEY:randomBytes(36).toString('hex'),
  INVITATION_NAVIGATION_RELEASE:navigationRelease,INVITATION_FORMAL_NAADU_RELEASE:formalRelease,
  MAX_UPLOAD_BYTES:'1048576',MAX_IMAGE_DIMENSION:'2048',MAX_IMAGES_PER_INVITATION:'8'};
 const {outputFiles}=await build({entryPoints:[resolve(root,'workers/application/index.mjs')],bundle:true,write:false,
  platform:'browser',format:'esm',conditions:['workerd','worker','module'],external:['node:*','cloudflare:*']});
 const outgoing=[];let runtime,browser,ctx;
 t.after(async()=>{
  try{if(ctx){await Promise.all(ctx.pages().map(p=>p.close()));await ctx.unrouteAll({behavior:'wait'});await ctx.close();}}
  finally{try{await browser?.close();}finally{await runtime?.dispose();assert.deepEqual(outgoing,[]);}}
 });
 runtime=new Miniflare(convertV4MiniflareOptions({workers:[
  {name:'formal',compatibilityDate:'2026-12-10',compatibilityFlags:['nodejs_compat'],modules:[{type:'ESModule',path:'app.mjs',contents:outputFiles[0].text}],
   bindings,d1Databases:{DB:'v8-media-local'},r2Buckets:{DRAFTS:'v8-media-private',PUBLISHED_HTML:'v8-media-unused-live',PUBLIC_ASSETS:'v8-media-unused-assets'},outboundService:'deny'},
  {name:'deny',compatibilityDate:'2026-12-10',modules:true,script:'export default {fetch(req,env){return env.DENY.fetch(req)}}',
   serviceBindings:{DENY(req){outgoing.push(new URL(req.url).hostname);return new Response(null,{status:502});}}}
 ]}));
 const on=await runtime.getWorker('formal'),db=await runtime.getD1Database('DB','formal'),bucket=await runtime.getR2Bucket('DRAFTS','formal');
 for(const name of ['0001_auth.sql','0002_invitations.sql','0003_payments.sql','0004_publication.sql','0005_hosting.sql','0006_commerce.sql']){
  const sql=await readFile(resolve(root,'workers/application/migrations',name),'utf8');
  await db.batch(sql.replace(/^\s*--.*$/gm,'').split(';').map(x=>x.trim()).filter(Boolean).map(x=>db.prepare(x)));
 }
 const reviewSql=await readFile(resolve(root,'workers/application/optional-migrations/formal-invitation-review/0001.sql'),'utf8');
 await db.batch(reviewSql.split(/^-- @statement\s*$/m).slice(1).map(x=>x.replace(/^\s*--.*$/gm,'').trim()).filter(Boolean).map(x=>db.prepare(x)));
 const json=async(r,status)=>{assert.equal(r.status,status,await r.clone().text());return r.json();};
 const send=(path,{method='GET',cookie='',data}={})=>on.fetch(origin+path,{method,redirect:'manual',
  headers:{origin,...(cookie?{cookie}:{}),...(data===undefined?{}:{'content-type':'application/json'})},
  ...(data===undefined?{}:{body:JSON.stringify(data)})});
 const account=async tag=>{
  const email='fictional-v8-media-'+tag+'@example.invalid',password='Fictional-'+randomBytes(20).toString('hex');
  await json(await send('/api/auth/sign-up/email',{method:'POST',data:{name:'Fictional '+tag,email,password}}),200);
  const captured=await db.prepare("SELECT * FROM auth_email_outbox WHERE purpose='verify' ORDER BY created_at DESC LIMIT 1").first();
  const mail=await readAuthEmail(bindings,captured);assert.equal(mail.email,email);assert.equal(new URL(mail.url).origin,origin);
  const verified=await on.fetch(mail.url,{redirect:'manual'});assert.ok([302,303].includes(verified.status));await verified.body?.cancel();
  const signed=await send('/api/auth/sign-in/email',{method:'POST',data:{email,password}});
  const cookie=signed.headers.getSetCookie().find(x=>x.startsWith('__Secure-better-auth.session_token=')).split(';')[0];await json(signed,200);
  const user=(await json(await send('/api/auth/get-session',{cookie}),200)).user;assert.equal(user.emailVerified,true);
  return {cookie,id:user.id};
 };
 const host=await account('host'),other=await account('other');assert.notEqual(host.id,other.id);
 const cookie=host.cookie,own=(path,options={})=>send(path,{...options,cookie});
 const blank=await json(await own('/api/invitations',{method:'POST',data:{templateId:'naadu'}}),201);
 assert.deepEqual(blank.draft,emptyNaaduFormalV8Draft());
 const id=blank.id,api='/api/invitations/'+id,preview='/preview/'+id+'/',review=api+'/formal-review',assetPath=a=>api+'/uploads/'+a;
 const initial={...blank.draft,title,
  sections:[{id:'formal-one',type:'text',title:'Formal wording',text:wording,enabled:true},
   {id:'visible-gallery',type:'gallery',enabled:true,title:'Visible fictional photos',images:[]},
   {id:'hidden-gallery',type:'gallery',enabled:false,title:'Private fictional gallery',images:[]}],
  ceremonies:[{id:'function-one',enabled:true,title:'Fictional function',date:'2028-02-29',time:'00:30',timeZone:'Asia/Kolkata',venue:'Fictional hall'}],
  formalBindings:[formalBinding]};
 let saved=await json(await own(api,{method:'PUT',data:{version:blank.version,draft:initial}}),200);
 const savedRow=()=>db.prepare('SELECT * FROM invitations WHERE id=? AND owner_id=?').bind(id,host.id).first();
 const count=async table=>(await db.prepare('SELECT count(*) n FROM '+table).first()).n;
 const assertSaved=async value=>{
  assert.deepEqual(value.draft._versions,NAADU_FORMAL_V8_PINS);assert.deepEqual(value.draft.formalBindings,[formalBinding]);
  assert.equal(value.draft._formalReview,undefined);
  const detail=await json(await own(api),200),row=await savedRow();
  assert.deepEqual(detail.formalManifest,NAADU_FORMAL_V8_MANIFEST);assert.equal(detail.version,value.version);assert.deepEqual(detail.draft,value.draft);
  assert.equal(row.draft_version,value.version);assert.equal(row.draft,JSON.stringify(value.draft));
 };
 await assertSaved(saved);
 browser=await chromium.launch({headless:true,...(process.env.LOCAL_CHROMIUM||process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE?{executablePath:process.env.LOCAL_CHROMIUM||process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE}:{}),args:['--no-sandbox','--disable-dev-shm-usage','--mute-audio']});
 ctx=await browser.newContext({viewport:{width:390,height:844},reducedMotion:'reduce',serviceWorkers:'block'});
 const pos=cookie.indexOf('=');await ctx.addCookies([{name:cookie.slice(0,pos),value:cookie.slice(pos+1),url:origin,httpOnly:true,secure:true,sameSite:'Lax'}]);
 const errors=[],unexpected=[],outside=[],writes=[],imageReads=[],reviewPosts=[];
 await ctx.route('**/*',async route=>{
  const req=route.request(),u=new URL(req.url()),method=req.method(),p=u.pathname;
  if(u.origin!==origin){outside.push(u.origin);return route.abort();}
  const assetRead=(method==='GET'||method==='HEAD')&&p.startsWith(api+'/uploads/')&&/^[a-f0-9-]{36}$/.test(p.slice((api+'/uploads/').length))&&!u.search;
  if(!assetRead&&(['image','media'].includes(req.resourceType())||/\.(?:mp3|wav|ogg|m4a|webm|mp4)$/i.test(p)))return route.abort();
  if(p.startsWith('/api/')||p.startsWith('/preview/')){
   if(p.startsWith('/preview/')&&(p!==preview||u.search||method!=='GET')){unexpected.push(method+' '+p);return route.abort();}
   if(p.startsWith('/api/')&&!assetRead&&method==='GET'&&!(p.startsWith('/api/auth/')||p==='/api/templates'||p==='/api/invitations'||(p==='/api/save-date/capabilities'&&!u.search)||[api,api+'/previews',api+'/orders',api+'/publication',review].includes(p))){unexpected.push(method+' '+p);return route.abort();}
   if(method!=='GET'&&!(assetRead&&method==='HEAD')&&!(method==='PUT'&&p===api)&&!(method==='POST'&&[api+'/uploads',review].includes(p))){unexpected.push(method+' '+p);return route.abort();}
   const headers=new Headers(await req.allHeaders());headers.set('origin',origin);
   const response=await on.fetch(req.url(),{method,headers,body:req.postDataBuffer()||undefined,redirect:'manual'});
   const body=Buffer.from(await response.arrayBuffer());
   if(assetRead)imageReads.push({p,method,status:response.status,sha:sha(body)});
   if(method==='PUT'||method==='POST')writes.push({p,method,status:response.status});
   if(method==='POST'&&p===review)reviewPosts.push(req.postDataJSON());
   return route.fulfill({status:response.status,headers:Object.fromEntries(response.headers),body});
  }
  let file=resolve(dist,'.'+decodeURIComponent(p));if(!file.startsWith(dist+sep))return route.abort();
  try{if((await stat(file)).isDirectory())file=resolve(file,'index.html');return route.fulfill({path:file});}catch{return route.fulfill({status:404,body:'Not present in compiled fixture'});}
 });
 const page=await ctx.newPage();page.on('pageerror',e=>errors.push(e.message));page.setDefaultTimeout(20000);
 await page.goto(origin+'/app/?invitation='+id);
 await expect(page.locator('#draft-form')).toBeVisible();await expect(page.locator('#formal-review-panel')).toBeVisible();
 await expect(page.locator('[data-formal-editor="formal-one"]')).toBeVisible();
 const section=id=>page.locator('#section-list > [data-section="'+id+'"]');
 const slot=id=>saved.draft.sections.find(x=>x.id===id);
 const ack=async action=>{
  const waiting=page.waitForResponse(r=>new URL(r.url()).pathname===api&&r.request().method()==='PUT');
  await action();const response=await waiting;assert.equal(response.status(),200);const value=await response.json();
  assert.equal(value.id,id);assert.equal(value.version,saved.version+1);await expect(page.locator('#save-state')).toHaveText('Saved');
  await assertSaved(value);saved=value;
 };
 const media={};
 for(const item of geometry){
  const input=item.key==='cover'?page.locator('#cover-file'):section(item.key==='gallery'?'visible-gallery':'hidden-gallery').locator('[data-field="file"]');
  const upload=page.waitForResponse(r=>new URL(r.url()).pathname===api+'/uploads'&&r.request().method()==='POST');
  await ack(async()=>{await input.setInputFiles({name:item.key+'.png',mimeType:'image/png',buffer:item.png});
   const u=await upload;assert.equal(u.status(),201);const value=await u.json();assert.equal(value.width,item.width);assert.equal(value.height,item.height);assert.ok(value.id);media[item.key]={...item,id:value.id};});
  const a=media[item.key];
  if(item.key==='cover'){
   assert.equal(saved.draft.coverImageAssetId,a.id);
   await ack(()=>page.locator('#draft-form [name="coverImageAlt"]').fill(a.alt));assert.equal(saved.draft.coverImageAlt,a.alt);
  }else{
   const sid=item.key==='gallery'?'visible-gallery':'hidden-gallery';
   assert.equal(slot(sid).images.length,1);assert.equal(slot(sid).images[0].assetId,a.id);
   await ack(()=>section(sid).locator('[data-field="gallery-alt"][data-index="0"]').fill(a.alt));
   assert.deepEqual(slot(sid).images,[{assetId:a.id,alt:a.alt}]);
  }
  const row=await db.prepare('SELECT * FROM media WHERE id=? AND invitation_id=?').bind(a.id,id).first();
  assert.ok(row);assert.equal(row.mime,'image/png');assert.equal(row.width,a.width);assert.equal(row.height,a.height);
  assert.equal(row.bytes,a.png.length);assert.equal(row.sha256,sha(a.png));
  const object=await bucket.get(row.storage_key);assert.ok(object);assert.equal(object.customMetadata.sha256,sha(a.png));assert.deepEqual(Buffer.from(await object.arrayBuffer()),a.png);
 }
 assert.equal(slot('hidden-gallery').enabled,false);assert.equal(await count('media'),3);
 assert.deepEqual([...new Set(getInvitationAssetIds(saved.draft))].sort(),Object.values(media).map(a=>a.id).sort());
 await page.reload();await expect(page.locator('#draft-form [name="coverImageAlt"]')).toHaveValue(media.cover.alt);
 await expect(section('visible-gallery').locator('[data-field="gallery-alt"]')).toHaveValue(media.gallery.alt);
 await expect(section('hidden-gallery').getByLabel('Show this section')).not.toBeChecked();
 await assertSaved(saved);
 // Clear editor cover request observations, then test exact private preview.
 imageReads.length=0;const writesBeforePreview=writes.length;
 const popupPromise=page.waitForEvent('popup');await page.locator('#private-preview').click();
 const popup=await popupPromise;popup.on('pageerror',e=>errors.push(e.message));await popup.waitForURL(origin+preview);
 await expect(popup.getByText(wording,{exact:true})).toBeVisible();
 await expect(popup.getByText(hostName,{exact:true})).toBeVisible();
 await expect(popup.getByText('Asia/Kolkata',{exact:true})).toBeVisible();
 for(const a of [media.cover,media.gallery]){
  const img=popup.getByRole('img',{name:a.alt,exact:true});await img.scrollIntoViewIfNeeded();await expect(img).toBeVisible();
  await expect.poll(()=>img.evaluate(el=>[el.complete,el.naturalWidth,el.naturalHeight])).toEqual([true,a.width,a.height]);
  const geometry=await img.evaluate(el=>{const b=el.getBoundingClientRect();return {left:b.left,right:b.right,width:b.width,height:b.height,viewport:innerWidth,src:new URL(el.currentSrc).pathname};});
  assert.ok(geometry.width>0&&geometry.height>0&&geometry.left>=-1&&geometry.right<=geometry.viewport+1,JSON.stringify(geometry));
  assert.equal(geometry.src,assetPath(a.id));
  assert.ok(imageReads.some(x=>x.p===assetPath(a.id)&&x.status===200&&x.sha===sha(a.png)),JSON.stringify(imageReads));
 }
 await expect(popup.getByRole('img',{name:media.hidden.alt,exact:true})).toHaveCount(0);
 await expect(popup.locator('#guest-section-hidden-gallery')).toHaveCount(0);
 assert.ok(!imageReads.some(x=>x.p===assetPath(media.hidden.id)));
 assert.equal(await popup.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
 assert.equal(writes.length,writesBeforePreview);
 await popup.close();
 // Actual native private/media ownership denial. No request to any public route.
 for(const path of [preview,...Object.values(media).map(a=>assetPath(a.id))]){
  const foreign=await send(path,{cookie:other.cookie});assert.equal(foreign.status,404);
  const raw=Buffer.from(await foreign.arrayBuffer());assert.notEqual(sha(raw),sha(media.cover.png));assert.notEqual(sha(raw),sha(media.gallery.png));assert.notEqual(sha(raw),sha(media.hidden.png));assert.ok(!raw.toString().includes(title));
  const signedOut=await send(path);assert.equal(signedOut.status,401);await signedOut.body?.cancel();
 }
 // Actual explicit local V8 host review; existing trusted fixture freeze helper
 // follows prior #315 contract, not a public/checkout route.
 const version=saved.version,check=page.locator('#formal-review-check'),record=page.locator('#formal-review-record');
 await expect(check).toBeEnabled();const checkResponse=page.waitForResponse(r=>new URL(r.url()).pathname===review&&r.request().method()==='GET'&&new URL(r.url()).searchParams.get('draftVersion')===String(version));
 await check.click();const checked=await checkResponse;assert.equal(checked.status(),200);assert.deepEqual(await checked.json(),{state:'needs-review',draftVersion:version});
 await expect(record).toBeEnabled();const posted=page.waitForResponse(r=>new URL(r.url()).pathname===review&&r.request().method()==='POST');
 await record.click();const receiptResponse=await posted;assert.equal(receiptResponse.status(),200);
 const receipt=await receiptResponse.json();assert.equal(receipt.state,'review-recorded');assert.equal(receipt.draftVersion,version);
 assert.deepEqual(reviewPosts,[{draftVersion:version}]);
 const nativeEnv={...bindings,DB:db},row=await savedRow(),input={actorId:host.id,invitationId:id,expectedDraftVersion:version},trusted={localReviewEnabled:true};
 assert.equal(formalNaaduLocalReleaseEnabled(nativeEnv,new Request(origin+api),row.created_at),true);
 const prep=await prepareReviewedNaaduFormalSnapshot(nativeEnv,input,trusted);assert.equal(prep.state,'reviewed');assert.equal(prep.observedDraftJson,row.draft);
 assert.deepEqual([...new Set(getInvitationAssetIds(prep.snapshot))].sort(),Object.values(media).map(a=>a.id).sort());
 const plan=await prepareInvitationRender(prep.snapshot,{projectId:id,draftVersion:version,mode:'frozen',formalEnabled:true,formalManifest:NAADU_FORMAL_V8_MANIFEST});
 const calls=[];
 const mediaUrl=a=>{assert.ok([media.cover.id,media.gallery.id].includes(a),'hidden or foreign resolver called');calls.push(a);return assetPath(a);};
 const original=await plan.render({mediaUrl});
 assert.deepEqual([...new Set(calls)].sort(),[media.cover.id,media.gallery.id].sort());
 assert.ok(original.includes(media.cover.alt)&&original.includes(media.gallery.alt)&&!original.includes(media.hidden.alt)&&!original.includes(assetPath(media.hidden.id))&&!original.includes(receipt.receiptId));
 const committed=await commitReviewedNaaduFormalRevision(nativeEnv,{...input,expectedSnapshotJson:JSON.stringify(prep.snapshot)},trusted);
 assert.equal(committed.state,'frozen');assert.equal(committed.replayed,false);assert.equal(committed.revision.draft_version,version);
 const immutable=await db.prepare('SELECT * FROM revisions WHERE id=? AND invitation_id=?').bind(committed.revision.id,id).first();assert.deepEqual(immutable,committed.revision);
 const readback=await prepareInvitationRender(JSON.parse(immutable.snapshot),{projectId:id,draftVersion:version,mode:'frozen',formalEnabled:true,formalManifest:NAADU_FORMAL_V8_MANIFEST});
 assert.equal(await readback.render({mediaUrl}),original);
 // A newer acknowledged visibility edit invalidates host review but cannot
 // rewrite old immutable media references, proof or bytes.
 await ack(()=>section('visible-gallery').getByLabel('Show this section').uncheck());
 assert.equal(saved.version,version+1);assert.equal(slot('visible-gallery').enabled,false);
 const stale=await own(review+'?draftVersion='+version);assert.equal(stale.status,409);await stale.body?.cancel();
 assert.deepEqual(await json(await own(review+'?draftVersion='+saved.version),200),{state:'needs-review',draftVersion:saved.version});
 assert.equal((await prepareReviewedNaaduFormalSnapshot(nativeEnv,{...input,expectedDraftVersion:saved.version},trusted)).state,'needs-review');
 assert.deepEqual(await db.prepare('SELECT * FROM revisions WHERE id=?').bind(immutable.id).first(),immutable);
 assert.equal(await readback.render({mediaUrl}),original);
 const current=await own(preview);assert.equal(current.status,200);const currentHtml=await current.text();
 assert.ok(currentHtml.includes(media.cover.alt));assert.ok(!currentHtml.includes(media.gallery.alt)&&!currentHtml.includes(media.hidden.alt)&&!currentHtml.includes(assetPath(media.gallery.id)));
 for(const table of ['payment_orders','payment_captures','entitlements','publication_jobs','publication_live','preview_grants'])assert.equal(await count(table),0,table);
 assert.equal(await count('media'),3);assert.equal(await count('formal_invitation_reviews'),1);assert.equal(await count('revisions'),1);
 assert.deepEqual((await db.prepare('PRAGMA foreign_key_check').all()).results,[]);
 assert.deepEqual(errors,[]);assert.deepEqual(outside,[]);assert.deepEqual(unexpected,[]);
 assert.ok(writes.every(x=>[200,201].includes(x.status)),JSON.stringify(writes));
 t.diagnostic('Actual local owner V8 non-square cover/gallery decoded from owned native bytes, hidden image excluded, other actor/anonymous denied, exact review/stale immutable local revision retained; no provider, guest, publication or physical-device claim.');
});
