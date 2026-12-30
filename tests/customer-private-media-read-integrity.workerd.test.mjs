import assert from 'node:assert/strict';
import {randomBytes,createHash} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {test} from 'node:test';
import {build} from 'esbuild';
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
import {readAuthEmail} from '../workers/application/auth-email.mjs';

const origin='https://localhost:8788';
const root=fileURLToPath(new URL('..',import.meta.url));
// Exact previously approved one-pixel fictional fixture. No customer media.
const pixel=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGNg+M8AAAICAQB7CYF4AAAAAElFTkSuQmCC','base64');
const sha=createHash('sha256').update(pixel).digest('hex');

test('native existing private media read keeps valid bytes and denies inconsistent stored metadata', {timeout:120_000}, async t=>{
 const {outputFiles}=await build({
  stdin:{contents:"export {default} from './workers/application/index.mjs';",resolveDir:root},
  bundle:true,write:false,platform:'browser',format:'esm',
  conditions:['workerd','worker','module'],external:['node:*','cloudflare:*'],
 });
 const bindings={APP_ORIGIN:origin,APP_ENV:'development',AUTH_LOCAL_DEV:'true',AUTH_EMAIL_MODE:'capture',
  BETTER_AUTH_SECRET:randomBytes(36).toString('hex'),AUTH_EMAIL_OUTBOX_KEY:randomBytes(36).toString('hex'),
  MAX_UPLOAD_BYTES:'1048576',MAX_IMAGE_DIMENSION:'2048',MAX_IMAGES_PER_INVITATION:'8'};
 const outbound=[];
 const runtime=new Miniflare(convertV4MiniflareOptions({workers:[
  {name:'app-fixture',compatibilityDate:'2026-12-10',compatibilityFlags:['nodejs_compat'],
   modules:[{type:'ESModule',path:'application.mjs',contents:outputFiles[0].text}],bindings,
   d1Databases:['DB'],r2Buckets:{DRAFTS:'owned',PUBLISHED_HTML:'live',PUBLIC_ASSETS:'assets'},outboundService:'no-egress'},
  {name:'no-egress',compatibilityDate:'2026-12-10',modules:true,
   script:'export default {fetch(request,env){return env.RECORD.fetch(request)}}',
   serviceBindings:{RECORD(request){outbound.push(new URL(request.url).hostname);return new Response(null,{status:502});}}}
 ]}));
 t.after(async()=>{await runtime.dispose();assert.deepEqual(outbound,[]);});
 const worker=await runtime.getWorker('app-fixture');
 const db=await runtime.getD1Database('DB','app-fixture');
 const assets=await runtime.getR2Bucket('DRAFTS','app-fixture');
 for(const name of ['0001_auth.sql','0002_invitations.sql','0003_payments.sql','0004_publication.sql']){
  const sql=await readFile(new URL('../workers/application/migrations/'+name,import.meta.url),'utf8');
  await db.batch(sql.replace(/^\s*--.*$/gm,'').split(';').map(line=>line.trim()).filter(Boolean).map(statement=>db.prepare(statement)));
 }
 const json=async(response,code)=>{assert.equal(response.status,code,await response.clone().text());return response.json();};
 const post=(path,data,cookie)=>worker.fetch(origin+path,{method:'POST',redirect:'manual',headers:{origin,'content-type':'application/json',...(cookie?{cookie}:{})},body:JSON.stringify(data)});
 async function owner(email){
  const password='Fictional-'+randomBytes(20).toString('hex');
  await json(await post('/api/auth/sign-up/email',{name:'Fictional Owner',email,password}),200);
  const {results}=await db.prepare("SELECT * FROM auth_email_outbox WHERE purpose='verify'").all();
  let mail;
  for(const row of results){const m=await readAuthEmail(bindings,row);if(m?.email===email){mail=m;break;}}
  assert.ok(mail);
  const verify=await worker.fetch(mail.url,{redirect:'manual'});
  assert.ok([302,303].includes(verify.status));await verify.body?.cancel();
  const signed=await post('/api/auth/sign-in/email',{email,password});
  const cookie=signed.headers.getSetCookie().find(h=>h.startsWith('__Secure-better-auth.session_token=')).split(';')[0];
  await json(signed,200);
  assert.equal((await json(await worker.fetch(origin+'/api/auth/get-session',{headers:{cookie}}),200)).user.emailVerified,true);
  return cookie;
 }
 const cookie=await owner('fictional-media-a@example.invalid');
 const other=await owner('fictional-media-b@example.invalid');
 const invite=await json(await post('/api/invitations',{templateId:'classic-ivory'},cookie),201);
 const upload=await json(await worker.fetch(origin+'/api/invitations/'+invite.id+'/uploads',{
  method:'POST',headers:{origin,cookie,'content-type':'image/png'},body:pixel}),201);
 const row=await db.prepare('SELECT * FROM media WHERE id=? AND invitation_id=?').bind(upload.id,invite.id).first();
 assert.ok(row);assert.equal(row.sha256,sha);assert.equal(row.bytes,pixel.length);assert.equal(row.mime,'image/png');
 const valid=await assets.head(row.storage_key);assert.equal(valid.size,row.bytes);assert.equal(valid.customMetadata.sha256,sha);
 const get=(method='GET',session=cookie)=>worker.fetch(origin+upload.url,{method,headers:{cookie:session,'if-none-match':'"fictional-stale"','range':'bytes=0-1'}});
 async function assertValid(){
  const resp=await get();
  assert.equal(resp.status,200);assert.equal(resp.headers.get('content-type'),'image/png');
  assert.equal(resp.headers.get('content-length'),String(pixel.length));assert.equal(resp.headers.get('accept-ranges'),'none');
  assert.match(resp.headers.get('cache-control'),/private.*no-store/);assert.equal(resp.headers.get('content-range'),null);
  assert.deepEqual(Buffer.from(await resp.arrayBuffer()),pixel);
  const head=await get('HEAD');assert.equal(head.status,200);assert.equal(head.headers.get('content-length'),String(pixel.length));
  assert.equal((await head.arrayBuffer()).byteLength,0);
 }
 async function assertDenied(name){
  for(const method of ['GET','HEAD']){
   const resp=await get(method);
   const status=resp.status;
   await resp.body?.cancel();
   assert.equal(status,404,name+' '+method+' must deny');
   assert.match(resp.headers.get('cache-control'),/no-store/);
   assert.notEqual(resp.headers.get('content-type'),'image/png');
  }
 }
 await assertValid();
 for(const method of ['GET','HEAD']){
  const denied=await get(method,other);assert.equal(denied.status,404);await denied.body?.cancel();
 }
 // Recreate only synthetic fixture metadata/storage faults. DB row immutable.
 const storageOptions=customMetadata=>({httpMetadata:{contentType:'image/png'},customMetadata});
 await assets.put(row.storage_key,pixel,storageOptions({sha256:'0'.repeat(64)}));
 await assertDenied('wrong stored hash');
 await assets.put(row.storage_key,pixel,storageOptions({}));
 await assertDenied('missing stored hash');
 await assets.put(row.storage_key,pixel.subarray(0,pixel.length-1),storageOptions({sha256:sha}));
 await assertDenied('wrong stored length');
 await assets.delete(row.storage_key);await assertDenied('absent stored object');
 await assets.put(row.storage_key,pixel,storageOptions({sha256:sha}));await assertValid();
 assert.deepEqual(await db.prepare('SELECT * FROM media WHERE id=?').bind(row.id).first(),row);
 assert.equal(await db.prepare('SELECT count(*) AS n FROM media').first('n'),1);
 console.log('private media exact valid GET/HEAD; wrong hash, absent hash, wrong length, missing object denied; unowned denied; valid restore, unchanged DB');
});
