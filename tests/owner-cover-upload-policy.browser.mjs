import assert from 'node:assert/strict';
import test from 'node:test';
import {randomBytes,createHash} from 'node:crypto';
import {readFile,stat} from 'node:fs/promises';
import {resolve,extname,sep} from 'node:path';
import {fileURLToPath} from 'node:url';
import {build} from 'esbuild';
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
import {chromium,expect} from '@playwright/test';
import {readAuthEmail} from '../workers/application/auth-email.mjs';
import {imageInfo} from '../workers/application/media.mjs';

const origin='https://localhost:8788',root=fileURLToPath(new URL('..',import.meta.url)),dist=resolve(root,'dist');
const mime={'.html':'text/html; charset=utf-8','.js':'text/javascript','.mjs':'text/javascript','.css':'text/css','.woff2':'font/woff2','.png':'image/png','.jpg':'image/jpeg','.webp':'image/webp','.svg':'image/svg+xml'};
const limits={MAX_UPLOAD_BYTES:'2000000',MAX_IMAGE_DIMENSION:'3000',MAX_IMAGES_PER_INVITATION:'10'};
const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGOQy9sHAAH4AUsjwV/pAAAAAElFTkSuQmCC','base64');
let browser,compiled;
test.before(async()=>{
 assert.ok(process.env.LOCAL_CHROMIUM);
 browser=await chromium.launch({executablePath:process.env.LOCAL_CHROMIUM,args:['--no-sandbox','--disable-dev-shm-usage','--mute-audio']});
 compiled=(await build({stdin:{contents:"export { default } from './workers/application/index.mjs';",resolveDir:root},
  bundle:true,write:false,platform:'browser',format:'esm',conditions:['workerd','worker','module'],external:['node:*','cloudflare:*']})).outputFiles[0].text;
});
test.after(async()=>await browser?.close());
async function fixture(t,configured=false){
 const bindings={APP_ORIGIN:origin,APP_ENV:'development',AUTH_LOCAL_DEV:'true',AUTH_EMAIL_MODE:'capture',
  AUTH_EMAIL_OUTBOX_KEY:randomBytes(36).toString('hex'),BETTER_AUTH_SECRET:randomBytes(36).toString('hex'),...(configured?limits:{})};
 const egress=[];
 const mf=new Miniflare(convertV4MiniflareOptions({workers:[
  {name:'cover-app',compatibilityDate:'2026-12-10',compatibilityFlags:['nodejs_compat'],
   modules:[{type:'ESModule',path:'application.mjs',contents:compiled}],bindings,
   d1Databases:['DB'],r2Buckets:['DRAFTS','PUBLISHED_HTML','PUBLIC_ASSETS'],outboundService:'blocked-egress'},
  {name:'blocked-egress',compatibilityDate:'2026-12-10',modules:true,script:'export default {fetch(r,e){return e.RECORD.fetch(r)}}',
   serviceBindings:{RECORD(r){egress.push(new URL(r.url).hostname);return new Response(null,{status:502})}}}
 ]}));t.after(async()=>{await mf.dispose();assert.deepEqual(egress,[])});
 const db=await mf.getD1Database('DB','cover-app'),drafts=await mf.getR2Bucket('DRAFTS','cover-app');
 const published=await mf.getR2Bucket('PUBLISHED_HTML','cover-app'),publicAssets=await mf.getR2Bucket('PUBLIC_ASSETS','cover-app');
 for(const migration of ['0001_auth.sql','0002_invitations.sql','0003_payments.sql','0004_publication.sql']){
  const sql=(await readFile(resolve(root,'workers/application/migrations',migration),'utf8')).replace(/^\s*--.*$/gm,'');
  await db.batch(sql.split(';').map(s=>s.trim()).filter(Boolean).map(s=>db.prepare(s)));
 }
 function request(path,{cookie,method='GET',json,image,mimeType='image/png',headers={}}={}){
  const url=new URL(path,origin);assert.equal(url.origin,origin);
  return mf.dispatchFetch(url,{method,redirect:'manual',headers:{...(cookie?{cookie}:{}),...(['GET','HEAD'].includes(method)?{}:{origin}),
   ...(json?{'content-type':'application/json'}:{}),...(image?{'content-type':mimeType}:{}),...headers},
   ...(json?{body:JSON.stringify(json)}:image?{body:image}:{})});
 }
 const responseJson=async(response,status)=>{const data=await response.json();assert.equal(response.status,status,JSON.stringify(data));return data};
 const post=(cookie,path,json)=>request(path,{method:'POST',cookie,json});
 async function account(label){
  const email=label+'@example.invalid',password='Fictional only passphrase '+randomBytes(12).toString('hex');
  const reg=await responseJson(await post(null,'/api/auth/sign-up/email',{name:label,email,password}),200);
  assert.equal(reg.user.emailVerified,false);
  const queued=await db.prepare("SELECT * FROM auth_email_outbox WHERE purpose='verify' AND ciphertext IS NOT NULL").all();
  let found=false;
  for(const q of queued.results){const mail=await readAuthEmail(bindings,q);if(mail.email!==email)continue;
   const v=await request(mail.url);assert.ok([302,303].includes(v.status));found=true;break;}
  assert.ok(found);
  async function signIn(){
   const r=await post(null,'/api/auth/sign-in/email',{email,password});
   const cookie=r.headers.getSetCookie().find(v=>v.startsWith('__Secure-better-auth.session_token='));
   await responseJson(r,200);assert.ok(cookie);const sessionCookie=cookie.split(';')[0];
   const session=await responseJson(await request('/api/auth/get-session',{cookie:sessionCookie}),200);
   assert.equal(session.user.id,reg.user.id);assert.equal(session.user.emailVerified,true);
   return sessionCookie;
  }
  return {cookie:await signIn(),signIn,id:reg.user.id};
 }
 const owner=await account('cover-fixture-owner'),other=await account('cover-fixture-other');
 const created=await responseJson(await post(owner.cookie,'/api/invitations',{templateId:'classic-ivory'}),201),path='/api/invitations/'+created.id;
 const saved=await responseJson(await request(path,{cookie:owner.cookie,method:'PUT',json:{version:created.version,draft:{...created.draft,title:'Fictional cover rehearsal',coverImageAlt:'Synthetic cover illustration'}}}),200);
 const storedDraft=()=>db.prepare('SELECT draft,draft_version FROM invitations WHERE id=?').bind(created.id).first();
 const mediaRows=()=>db.prepare('SELECT * FROM media WHERE invitation_id=? ORDER BY created_at,id').bind(created.id).all().then(r=>r.results);
 const uploads=[],writes=[],errors=[],external=[];
 async function browserAs(cookie){
  const ctx=await browser.newContext({viewport:{width:390,height:844},reducedMotion:'reduce',serviceWorkers:'block'});t.after(()=>ctx.close());
  const eq=cookie.indexOf('=');await ctx.addCookies([{name:cookie.slice(0,eq),value:cookie.slice(eq+1),url:origin+'/',httpOnly:true,secure:true,sameSite:'Lax'}]);
  await ctx.route('**/*',async route=>{
   const req=route.request(),url=new URL(req.url()),method=req.method(),p=url.pathname;
   if(url.origin!==origin){external.push(url.origin);return route.abort();}
   if(p.startsWith('/api/')||p.startsWith('/preview/')){
    const imageUpload=method==='POST'&&p===path+'/uploads',before=imageUpload?await storedDraft():null;
    const raw=req.postDataBuffer();if(!['GET','HEAD'].includes(method))writes.push(method+' '+p);
    const result=await mf.dispatchFetch(url,{method,headers:await req.allHeaders(),redirect:'manual',...(raw?{body:raw}:{})});
    const body=Buffer.from(await result.arrayBuffer());
    if(imageUpload){
     // The upload returns immutable media metadata; no draft write until the separate save.
     assert.deepEqual(await storedDraft(),before);
     uploads.push({status:result.status,body:JSON.parse(body.toString())});
    }
    return route.fulfill({status:result.status,headers:Object.fromEntries(result.headers),body});
   }
   if(method!=='GET')return route.fulfill({status:404,body:''});
   try{let file=resolve(dist,'.'+decodeURIComponent(p));assert.ok(file===dist||file.startsWith(dist+sep));if((await stat(file)).isDirectory())file=resolve(file,'index.html');
    return route.fulfill({status:200,contentType:mime[extname(file)]||'application/octet-stream',body:await readFile(file)});
   }catch{return route.fulfill({status:404,body:''});}
  });
  const page=await ctx.newPage();page.on('pageerror',e=>errors.push(e.message));page.setDefaultTimeout(10000);
  await page.goto(origin+'/app/?invitation='+created.id,{waitUntil:'domcontentloaded',timeout:30000});
  await expect(page.locator('#draft-form [name=title]')).toHaveValue(saved.draft.title);
  return {page,ctx};
 }
 async function noPublic(){
  assert.equal((await published.list()).objects.length,0);assert.equal((await publicAssets.list()).objects.length,0);
  for(const table of ['preview_grants','payment_orders','publication_jobs'])assert.equal(await db.prepare('SELECT count(*) AS n FROM '+table).first('n'),0,table);
  assert.ok(writes.every(v=>v==='POST '+path+'/uploads'||v==='PUT '+path),JSON.stringify(writes));
  assert.deepEqual(errors,[]);assert.deepEqual(external,[]);
 }
 return {db,drafts,owner,other,created,saved,path,storedDraft,mediaRows,uploads,writes,request,responseJson,browserAs,noPublic};
}
const file=(name,mimeType,buffer)=>({name,mimeType,buffer});
const cover=p=>p.locator('#cover-file'),feedback=p=>p.locator('#cover-upload-feedback');
async function syntheticImage(page,type,width=20,height=12){
 const result=await page.evaluate(({type,width,height})=>{
  const c=document.createElement('canvas');c.width=width;c.height=height;const g=c.getContext('2d');g.fillStyle='#456789';g.fillRect(0,0,width,height);
  const data=c.toDataURL(type);return {mime:data.slice(5,data.indexOf(';')),data:data.split(',')[1]};
 },{type,width,height});
 assert.equal(result.mime,type);const bytes=Buffer.from(result.data,'base64');
 const info=imageInfo(bytes);assert.equal(info?.mime,type);assert.equal(info.width,width);assert.equal(info.height,height);
 return bytes;
}
test('actual Studio cover upload with absent policy reproduces exact 503 and writes no bytes or draft', {timeout:90000},async t=>{
 const f=await fixture(t),{page}=await f.browserAs(f.owner.cookie),before=await f.storedDraft();
 await cover(page).setInputFiles(file('synthetic-cover.png','image/png',png));
 await expect(feedback(page)).toHaveText('This feature isn’t enabled here yet.');
 assert.deepEqual(f.uploads,[{status:503,body:{error:'upload_policy_not_configured'}}]);
 assert.deepEqual(await f.storedDraft(),before);assert.deepEqual(await f.mediaRows(),[]);
 assert.equal((await f.drafts.list()).objects.length,0);await f.noPublic();
});
test('configured representative local policy: real cover PNG/JPEG/WebP upload, immutable private bytes/save/reopen/preview and failure boundaries', {timeout:120000},async t=>{
 const f=await fixture(t,true),{page,ctx}=await f.browserAs(f.owner.cookie);
 const images=[];
 for(const type of ['image/png','image/jpeg','image/webp']){
  const bytes=await syntheticImage(page,type),n=f.uploads.length,prior=await f.storedDraft();
  await cover(page).setInputFiles(file('fictional-cover.'+type.split('/')[1],type,bytes));
  await expect(feedback(page)).toContainText('Image added to the draft.');
  await expect(page.locator('#save-state')).toHaveText('Saved');
  assert.equal(f.uploads.length,n+1);const receipt=f.uploads.at(-1);assert.equal(receipt.status,201);assert.ok(receipt.body.id);
  const current=await f.responseJson(await f.request(f.path,{cookie:f.owner.cookie}),200);
  assert.equal(current.version,prior.draft_version+1);assert.equal(current.draft.coverImageAssetId,receipt.body.id);
  const row=(await f.mediaRows()).find(r=>r.id===receipt.body.id);assert.ok(row);
  assert.match(row.storage_key,new RegExp('^owned/'+f.created.id+'/'));
  assert.equal(row.mime,type);assert.equal(row.bytes,bytes.length);assert.equal(row.sha256,createHash('sha256').update(bytes).digest('hex'));
  const object=await f.drafts.get(row.storage_key);assert.deepEqual(Buffer.from(await object.arrayBuffer()),bytes);
  const read=await f.request(receipt.body.url,{cookie:f.owner.cookie,headers:{'If-None-Match':'*',Range:'bytes=0-3'}});
  assert.equal(read.status,200);assert.match(read.headers.get('cache-control'),/private, no-store/);assert.equal(read.headers.get('content-type'),type);
  assert.deepEqual(Buffer.from(await read.arrayBuffer()),bytes);
  images.push({receipt:receipt.body,type,bytes});
 }
 const final=images.at(-1),before=await f.storedDraft(),beforeMedia=await f.mediaRows(),beforeKeys=(await f.drafts.list()).objects.map(o=>o.key).sort();
 const invalid=[
  [file('wrong-mime.jpg','image/jpeg',images[0].bytes),415],
  [file('too-large.png','image/png',Buffer.alloc(2000001)),413],
  [file('too-wide.png','image/png',await syntheticImage(page,'image/png',3001,1)),415],
 ];
 for(const [input,status] of invalid){
  const next=f.uploads.length+1;
  await cover(page).setInputFiles(input);await expect.poll(()=>f.uploads.length).toBe(next);
  assert.equal(f.uploads.at(-1).status,status);
  await expect(feedback(page)).toHaveText(status===413?'This image is too large. Choose a smaller file.':/We couldn’t read this image/);
  await expect(page.locator('#cover-status')).toHaveText('Cover image attached.');
 }
 for(const [cookie,status] of [[undefined,401],[f.other.cookie,404]]){
  assert.equal((await f.request(f.path+'/uploads',{cookie,method:'POST',image:png})).status,status);
  assert.equal((await f.request(final.receipt.url,{cookie})).status,status);
  assert.equal((await f.request('/preview/'+f.created.id+'/',{cookie})).status,status);
 }
 assert.deepEqual(await f.storedDraft(),before);assert.deepEqual(await f.mediaRows(),beforeMedia);
 assert.deepEqual((await f.drafts.list()).objects.map(o=>o.key).sort(),beforeKeys);
 // Fresh independent owner login reopens saved version and private preview with exact current cover.
 const reopened=await f.browserAs(await f.owner.signIn());
 await expect(reopened.page.locator('#cover-status')).toHaveText('Cover image attached.');
 const preview=await reopened.ctx.newPage();
 assert.equal((await preview.goto(origin+'/preview/'+f.created.id+'/')).status(),200);
 const image=preview.locator('img[src="'+final.receipt.url+'"]');
 await expect(image).toBeVisible();await expect.poll(()=>image.evaluate(el=>el.naturalWidth)).toBe(20);
 assert.equal(await preview.locator('img[src="'+images[0].receipt.url+'"]').count(),0);
 // Removing/replacing a cover changes a draft reference, not private object retention policy.
 for(const {receipt,bytes} of images){const r=await f.request(receipt.url,{cookie:f.owner.cookie});assert.equal(r.status,200);assert.deepEqual(Buffer.from(await r.arrayBuffer()),bytes)}
 await f.noPublic();
});
