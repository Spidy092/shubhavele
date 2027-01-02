import test from 'node:test';
import assert from 'node:assert/strict';
import {randomBytes,createHash} from 'node:crypto';
import {deflateSync,inflateSync} from 'node:zlib';
import {readFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {resolve} from 'node:path';
import {build} from 'esbuild';
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
import {readAuthEmail} from '../workers/application/auth-email.mjs';

// REQ038/AT-D03 bounded red-only causal probe. Real native fictional owner
// upload, local D1/R2, generated pixels. No actual picture, provider, public
// artifact, payment, entitlement, product edit or production operation.
const root=fileURLToPath(new URL('../',import.meta.url)),origin='https://localhost:8788';
const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
function crc32(data){
 let crc=0xffffffff;
 for(const byte of data){crc^=byte;for(let bit=0;bit<8;bit++)crc=(crc>>>1)^((crc&1)?0xedb88320:0);}
 return (crc^0xffffffff)>>>0;
}
function chunk(type,bytes){
 const name=Buffer.from(type),length=Buffer.alloc(4),crc=Buffer.alloc(4);
 length.writeUInt32BE(bytes.length);crc.writeUInt32BE(crc32(Buffer.concat([name,bytes])));
 return Buffer.concat([length,name,bytes,crc]);
}
const width=96,height=48,stride=width*3+1;
const ihdr=Buffer.alloc(13);ihdr.writeUInt32BE(width,0);ihdr.writeUInt32BE(height,4);ihdr[8]=8;ihdr[9]=2;
const pixels=Buffer.alloc(stride*height);
for(let y=0;y<height;y++)for(let x=0;x<width;x++)for(let c=0;c<3;c++)pixels[y*stride+1+x*3+c]=(40+c*50+((x+y)%2)*12)%256;
const compressed=deflateSync(pixels);
const poisoned=Buffer.alloc(compressed.length); // exact original length, invalid zlib header / stream
function png(idat){return Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),chunk('IHDR',ihdr),chunk('IDAT',idat),chunk('IEND',Buffer.alloc(0))]);}
const good=png(compressed),bad=png(poisoned);

test('ordinary verified owner rejects structurally valid PNG with invalid IDAT zlib before storage or media slot',{timeout:120000},async t=>{
 // Independent proof this is specifically malformed image data, NOT an outer
 // PNG/signature/CRC/type/dimension/size failure. Recompute the real CRC of
 // every changed chunk; exact stream validation must distinguish these files.
 assert.equal(good.length,bad.length);assert.notEqual(sha(good),sha(bad));
 assert.deepEqual(inflateSync(compressed),pixels);assert.throws(()=>inflateSync(poisoned));
 assert.deepEqual(good.subarray(0,33),bad.subarray(0,33));assert.deepEqual(good.subarray(-12),bad.subarray(-12));
 for(const bytes of [good,bad]){
  let at=8,count=0;
  while(at+12<=bytes.length){
   const n=bytes.readUInt32BE(at);assert.ok(n<=bytes.length-at-12);
   assert.equal(bytes.readUInt32BE(at+8+n),crc32(bytes.subarray(at+4,at+8+n)));
   count++;at+=12+n;
  }
  assert.equal(at,bytes.length);assert.equal(count,3);
 }
 const bindings={APP_ORIGIN:origin,APP_ENV:'development',AUTH_LOCAL_DEV:'true',AUTH_EMAIL_MODE:'capture',
  BETTER_AUTH_SECRET:randomBytes(36).toString('hex'),AUTH_EMAIL_OUTBOX_KEY:randomBytes(36).toString('hex'),
  MAX_UPLOAD_BYTES:'1048576',MAX_IMAGE_DIMENSION:'2048',MAX_IMAGES_PER_INVITATION:'2'};
 const {outputFiles}=await build({entryPoints:[resolve(root,'workers/application/index.mjs')],bundle:true,write:false,
  platform:'browser',format:'esm',conditions:['workerd','worker','module'],external:['node:*','cloudflare:*']});
 const outgoing=[];let runtime;
 t.after(async()=>{await runtime?.dispose();assert.deepEqual(outgoing,[]);});
 runtime=new Miniflare(convertV4MiniflareOptions({cf:false,workers:[
  {name:'app',compatibilityDate:'2026-12-10',compatibilityFlags:['nodejs_compat'],
   modules:[{type:'ESModule',path:'app.mjs',contents:outputFiles[0].text}],bindings,
   d1Databases:{DB:'fictional-png-upload-db'},r2Buckets:{DRAFTS:'private',PUBLISHED_HTML:'unused-live',PUBLIC_ASSETS:'unused-public'},outboundService:'deny'},
  {name:'deny',compatibilityDate:'2026-12-10',modules:true,script:'export default {fetch(request,env){return env.RECORD.fetch(request)}}',
   serviceBindings:{RECORD(request){outgoing.push(new URL(request.url).hostname);return new Response(null,{status:502});}}}
 ]}));
 const app=await runtime.getWorker('app'),db=await runtime.getD1Database('DB','app');
 const bucket=await runtime.getR2Bucket('DRAFTS','app'),live=await runtime.getR2Bucket('PUBLISHED_HTML','app'),publicAssets=await runtime.getR2Bucket('PUBLIC_ASSETS','app');
 for(const name of ['0001_auth.sql','0002_invitations.sql','0003_payments.sql','0004_publication.sql','0005_hosting.sql','0006_commerce.sql']){
  const sql=await readFile(resolve(root,'workers/application/migrations',name),'utf8');
  await db.batch(sql.replace(/^\s*--.*$/gm,'').split(';').map(x=>x.trim()).filter(Boolean).map(x=>db.prepare(x)));
 }
 const json=async(r,status)=>{assert.equal(r.status,status,await r.clone().text());return r.json();};
 const req=(path,{method='GET',cookie='',data,body,type}={})=>app.fetch(origin+path,{method,redirect:'manual',
  headers:{origin,...(cookie?{cookie}:{}),...(data!==undefined?{'content-type':'application/json'}:type?{'content-type':type}:{})},
  body:data===undefined?body:JSON.stringify(data)});
 const email='fictional-owner-malformed-png@example.invalid',password='Fictional-'+randomBytes(20).toString('hex');
 await json(await req('/api/auth/sign-up/email',{method:'POST',data:{name:'Fictional PNG owner',email,password}}),200);
 const mail=await readAuthEmail(bindings,await db.prepare("SELECT * FROM auth_email_outbox WHERE purpose='verify'").first());
 assert.equal(mail.email,email);assert.equal(new URL(mail.url).origin,origin);
 const verified=await app.fetch(mail.url,{redirect:'manual'});assert.ok([302,303].includes(verified.status));await verified.body?.cancel();
 const signed=await req('/api/auth/sign-in/email',{method:'POST',data:{email,password}});
 const cookie=signed.headers.getSetCookie().find(x=>/^(?:__Secure-)?better-auth.session_token=/.test(x)).split(';')[0];await json(signed,200);
 const owner=(await json(await req('/api/auth/get-session',{cookie}),200)).user;assert.equal(owner.emailVerified,true);
 const blank=await json(await req('/api/invitations',{method:'POST',cookie,data:{templateId:'naadu'}}),201);
 const id=blank.id,api='/api/invitations/'+id,upload=bytes=>req(api+'/uploads',{method:'POST',cookie,body:bytes,type:'image/png'});
 assert.equal((await db.prepare('SELECT owner_id FROM invitations WHERE id=?').bind(id).first()).owner_id,owner.id);
 // Exact valid generated PNG proves the existing ordinary route, auth, cap,
 // size, MIME and dimensions are all configured and functioning.
 const accepted=await json(await upload(good),201);
 assert.equal(accepted.width,width);assert.equal(accepted.height,height);assert.ok(accepted.id);
 const saved=await json(await req(api,{method:'PUT',cookie,data:{version:blank.version,draft:{...blank.draft,title:'Fictional valid prior cover',coverImageAssetId:accepted.id,coverImageAlt:'Fictional colored pixels'}}}),200);
 assert.equal(saved.draft.coverImageAssetId,accepted.id);
 const readPrior=async()=>{
  const rows=(await db.prepare('SELECT * FROM media WHERE invitation_id=? ORDER BY id').bind(id).all()).results;
  const draft=await db.prepare('SELECT draft,draft_version FROM invitations WHERE id=?').bind(id).first();
  const objects={};
  for(const item of (await bucket.list()).objects){
   const object=await bucket.get(item.key);assert.ok(object);
   const contents=Buffer.from(await object.arrayBuffer());
   objects[item.key]={version:object.version,etag:object.httpEtag,size:object.size,sha:sha(contents),metadata:object.customMetadata};
  }
  return {rows,draft,objects};
 };
 const before=await readPrior();assert.equal(before.rows.length,1);assert.equal(Object.keys(before.objects).length,1);
 assert.equal(before.rows[0].sha256,sha(good));assert.equal(Object.values(before.objects)[0].sha,sha(good));
 const priorView=await req(api+'/uploads/'+accepted.id,{cookie});assert.equal(priorView.status,200);assert.deepEqual(Buffer.from(await priorView.arrayBuffer()),good);
 // Isolated single causal request; record all observations before asserting
 // the desired rejection so a native red still identifies actual persistence.
 const rejected=await upload(bad),result=await rejected.json();
 const after=await readPrior(),detail=await json(await req(api,{cookie}),200);
 const priorAgain=await req(api+'/uploads/'+accepted.id,{cookie});
 assert.equal(priorAgain.status,200);assert.deepEqual(Buffer.from(await priorAgain.arrayBuffer()),good);
 t.diagnostic('Malformed compressed PNG native observation '+JSON.stringify({status:rejected.status,result,valid:{bytes:good.length,sha:sha(good)},invalid:{bytes:bad.length,sha:sha(bad)},beforeMedia:before.rows.map(x=>({id:x.id,sha:x.sha256})),afterMedia:after.rows.map(x=>({id:x.id,sha:x.sha256})),beforeKeys:Object.keys(before.objects),afterKeys:Object.keys(after.objects),unchangedDraft:JSON.stringify(after.draft)===JSON.stringify(before.draft),validCoverStillReadable:detail.draft.coverImageAssetId===accepted.id}));
 assert.equal(rejected.status,415,'Invalid compressed PNG must not be accepted by native ordinary upload');
 assert.deepEqual(result,{error:'invalid_image'});assert.deepEqual(after,before,'Rejected upload must not consume media slot or write private R2');
 assert.equal(detail.version,saved.version);assert.deepEqual(detail.draft,saved.draft);
 // Cap was two: after rejected attempt, a valid second file must still fit.
 const second=await json(await upload(good),201);assert.notEqual(second.id,accepted.id);
 const afterSecond=await readPrior();assert.equal(afterSecond.rows.length,2);assert.equal(Object.keys(afterSecond.objects).length,2);
 assert.deepEqual(afterSecond.draft,before.draft);
 for(const table of ['payment_orders','payment_captures','entitlements','publication_jobs','publication_live','preview_grants'])assert.equal((await db.prepare('SELECT count(*) n FROM '+table).first()).n,0,table);
 assert.equal((await live.list()).objects.length,0);assert.equal((await publicAssets.list()).objects.length,0);assert.deepEqual(outgoing,[]);
 t.diagnostic('Actual invalid compressed data is rejected before persistence, prior acknowledged cover and draft remain intact, and valid second upload proves remaining capacity. No public bytes, provider, grant, payment or full AT-D03 acceptance.');
});
