import assert from 'node:assert/strict';
import test from 'node:test';
import {randomBytes} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {build} from 'esbuild';
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
import {readAuthEmail} from '../workers/application/auth-email.mjs';

const origin='https://localhost:8788',root=fileURLToPath(new URL('..',import.meta.url));
const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGOQy9sHAAH4AUsjwV/pAAAAAElFTkSuQmCC','base64');
const limits={MAX_UPLOAD_BYTES:'2000000',MAX_IMAGE_DIMENSION:'3000',MAX_IMAGES_PER_INVITATION:'10'};
// Local test-only configuration switch. The injected reader is deliberately
// used only as a negative test. Production source is the actual default Worker;
// no fixture mode/header exists in product code. No live origin or provider.
const entry=String.raw`
import app,{createApp} from './workers/application/index.mjs';
export default {async fetch(request,env,ctx){
 const mode=request.headers.get('x-fixture-pilot-mode');
 const headers=new Headers(request.headers);headers.delete('x-fixture-pilot-mode');
 const req=new Request(request,{headers});
 if(!mode)return app.fetch(req,env,ctx);
 const config=await env.FIXTURE_CONFIG.fetch('https://fixture.invalid/current');
 const approved=await config.json();
 const production={...env,APP_ENV:'production',AUTH_LOCAL_DEV:'false',AUTH_PRODUCTION_APPROVED:'true',...approved};
 if(mode==='fake-adapter'){
  const fake=createApp({getIdentity:async()=>({id:JSON.parse(approved.PRIVATE_DRAFT_UPLOAD_PILOT_SUBJECTS)[0],emailVerified:true})});
  return fake.fetch(req,production,ctx);
 }
 return app.fetch(req,production,ctx);
}};
`;

test('actual native signed owner sessions: production upload opt-in/roster/valid caps; immutable storage, no public grant and rollback readback', {timeout:90000},async t=>{
 let configuration={};const egress=[];
 const bindings={APP_ORIGIN:origin,APP_ENV:'development',AUTH_LOCAL_DEV:'true',AUTH_EMAIL_MODE:'capture',
  AUTH_EMAIL_OUTBOX_KEY:randomBytes(36).toString('hex'),BETTER_AUTH_SECRET:randomBytes(36).toString('hex'),...limits};
 const bundled=await build({stdin:{contents:entry,resolveDir:root},bundle:true,write:false,platform:'browser',format:'esm',conditions:['workerd','worker','module'],external:['node:*','cloudflare:*']});
 const mf=new Miniflare(convertV4MiniflareOptions({workers:[
  {name:'upload-pilot',compatibilityDate:'2026-12-10',compatibilityFlags:['nodejs_compat'],
   modules:[{type:'ESModule',path:'app.mjs',contents:bundled.outputFiles[0].text}],bindings,d1Databases:['DB'],
   r2Buckets:['DRAFTS','PUBLISHED_HTML','PUBLIC_ASSETS'],outboundService:'blocked-egress',
   serviceBindings:{FIXTURE_CONFIG(){return Response.json(configuration)}}},
  {name:'blocked-egress',compatibilityDate:'2026-12-10',modules:true,script:'export default {fetch(r,e){return e.RECORD.fetch(r)}}',
   serviceBindings:{RECORD(r){egress.push(new URL(r.url).hostname);return new Response(null,{status:502})}}}
 ]}));t.after(async()=>{await mf.dispose();assert.deepEqual(egress,[])});
 const db=await mf.getD1Database('DB','upload-pilot'),drafts=await mf.getR2Bucket('DRAFTS','upload-pilot');
 const published=await mf.getR2Bucket('PUBLISHED_HTML','upload-pilot'),assets=await mf.getR2Bucket('PUBLIC_ASSETS','upload-pilot');
 for(const migration of ['0001_auth.sql','0002_invitations.sql','0003_payments.sql','0004_publication.sql']){
  const sql=(await readFile(new URL('../workers/application/migrations/'+migration,import.meta.url),'utf8')).replace(/^\s*--.*$/gm,'');
  await db.batch(sql.split(';').map(s=>s.trim()).filter(Boolean).map(s=>db.prepare(s)));
 }
 const request=(path,{cookie,method='GET',json,image,mode,requestOrigin=origin}={})=>mf.dispatchFetch(new URL(path,origin),{method,redirect:'manual',
  headers:{...(cookie?{cookie}:{}),...(['GET','HEAD'].includes(method)?{}:{origin:requestOrigin}),...(mode?{'x-fixture-pilot-mode':mode}:{}),
   ...(json?{'content-type':'application/json'}:{}),...(image?{'content-type':'image/png'}:{})},
  ...(json?{body:JSON.stringify(json)}:image?{body:image}:{})});
 const result=async(r,status)=>{const body=await r.json();assert.equal(r.status,status,JSON.stringify(body));return body};
 const post=(cookie,path,json)=>request(path,{method:'POST',cookie,json});
 async function account(label){
  const email=label+'@example.invalid',password='Fictional local passphrase '+randomBytes(12).toString('hex');
  const reg=await result(await post(null,'/api/auth/sign-up/email',{name:label,email,password}),200);
  const queued=await db.prepare("SELECT * FROM auth_email_outbox WHERE purpose='verify' AND ciphertext IS NOT NULL").all();
  let matched=false;for(const q of queued.results){const mail=await readAuthEmail(bindings,q);if(mail.email!==email)continue;
   const r=await request(mail.url);assert.ok([302,303].includes(r.status));matched=true;break;}assert.ok(matched);
  const r=await post(null,'/api/auth/sign-in/email',{email,password}),cookie=r.headers.getSetCookie().find(v=>v.startsWith('__Secure-better-auth.session_token='));
  await result(r,200);assert.ok(cookie);
  return {id:reg.user.id,cookie:cookie.split(';')[0]};
 }
 const owner=await account('pilot-owner'),team=await account('pilot-team'),other=await account('pilot-other');
 const create=async who=>result(await post(who.cookie,'/api/invitations',{templateId:'classic-ivory'}),201);
 const owned=await create(owner),teamed=await create(team),unrelated=await create(other);
 const path=row=>'/api/invitations/'+row.id,upload=(r,who,mode='production')=>request(path(r)+'/uploads',{cookie:who?.cookie,method:'POST',image:png,mode});
 const noWrite=async()=>({
  drafts:(await db.prepare('SELECT id,draft,draft_version FROM invitations ORDER BY id').all()).results,
  media:(await db.prepare('SELECT * FROM media ORDER BY id').all()).results,
  keys:(await drafts.list()).objects.map(o=>o.key).sort(),
 });
 const before=await noWrite();
 // No production auth provider is configured, but an actual prior verified
 // Better Auth secure session is resolved by the same native session reader.
 const session=await result(await request('/api/auth/get-session',{cookie:owner.cookie,mode:'production'}),200);
 assert.equal(session.user.id,owner.id);assert.equal(session.user.emailVerified,true);
 const roster=JSON.stringify([owner.id,team.id]),enabled={PRIVATE_DRAFT_UPLOAD_PILOT_ENABLED:'true',PRIVATE_DRAFT_UPLOAD_PILOT_SUBJECTS:roster};
 for(const setting of [{},{PRIVATE_DRAFT_UPLOAD_PILOT_ENABLED:'true'},{...enabled,MAX_UPLOAD_BYTES:'0'},
  {...enabled,PRIVATE_DRAFT_UPLOAD_PILOT_SUBJECTS:'["*"]'},{...enabled,PRIVATE_DRAFT_UPLOAD_PILOT_SUBJECTS:JSON.stringify([other.id])}]){
  configuration=setting;
  assert.equal((await upload(owned,owner)).status,503);assert.deepEqual(await noWrite(),before);
 }
 configuration=enabled;
 assert.equal((await upload(unrelated,other)).status,503);
 assert.equal((await upload(owned,team)).status,404); // allowlist cannot bypass ownership
 assert.equal((await upload(owned,null)).status,401);
 assert.equal((await upload(owned,null,'fake-adapter')).status,503); // no injected production identity
 assert.equal((await request(path(owned)+'/uploads',{cookie:owner.cookie,method:'POST',image:png,mode:'production',requestOrigin:'https://wrong.invalid'})).status,403);
 assert.deepEqual(await noWrite(),before);
 // Native production branch accepts both explicitly selected owners, only for
 // their own draft. Upload itself does not save/repoint any invitation.
 const receipt=await result(await upload(owned,owner),201),second=await result(await upload(teamed,team),201);
 assert.notEqual(receipt.id,second.id);assert.deepEqual((await noWrite()).drafts,before.drafts);
 const stored=await db.prepare('SELECT storage_key FROM media WHERE invitation_id=? AND id=?').bind(owned.id,receipt.id).first('storage_key');
 assert.match(stored,new RegExp('^owned/'+owned.id+'/'));
 assert.deepEqual(Buffer.from(await (await drafts.get(stored)).arrayBuffer()),png);
 const saved=await result(await request(path(owned),{cookie:owner.cookie,method:'PUT',mode:'production',json:{version:owned.version,draft:{...owned.draft,title:'Fictional private cover',coverImageAssetId:receipt.id}}}),200);
 assert.equal(saved.draft.coverImageAssetId,receipt.id);assert.equal(saved.version,owned.version+1);
 const preview=await request('/preview/'+owned.id+'/',{cookie:owner.cookie,mode:'production'});
 assert.equal(preview.status,200);assert.ok((await preview.text()).includes(receipt.url));
 for(const who of [team,other])assert.equal((await request(receipt.url,{cookie:who.cookie,mode:'production'})).status,404);
 assert.equal((await request(receipt.url,{mode:'production'})).status,401);
 // Disable only new writes again. Existing owner-private readback stays put.
 configuration={};const after=await noWrite();assert.equal((await upload(owned,owner)).status,503);
 const read=await request(receipt.url,{cookie:owner.cookie,mode:'production'});assert.equal(read.status,200);
 assert.match(read.headers.get('cache-control'),/private, no-store/);assert.deepEqual(Buffer.from(await read.arrayBuffer()),png);
 assert.deepEqual(await noWrite(),after);
 // Existing local development fixture still admits an ordinary verified
 // owner with the preexisting policy, not the production roster.
 assert.equal((await upload(unrelated,other,null)).status,201);
 assert.equal((await published.list()).objects.length,0);assert.equal((await assets.list()).objects.length,0);
 for(const table of ['preview_grants','payment_orders','publication_jobs'])assert.equal(await db.prepare('SELECT count(*) AS n FROM '+table).first('n'),0,table);
});
