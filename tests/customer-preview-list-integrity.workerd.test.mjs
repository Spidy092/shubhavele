import assert from 'node:assert/strict';
import {randomBytes,randomUUID} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {test} from 'node:test';
import {build} from 'esbuild';
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
import {readAuthEmail} from '../workers/application/auth-email.mjs';

const origin='https://localhost:8788';
const root=fileURLToPath(new URL('..',import.meta.url));
// Verification-only fault adapter: the actual native owner-scoped query always
// runs; only its successful D1 result is replaced in these fictional preview inventory reads.
// It is not a product endpoint or an identity bypass.
const wrapper=`import app from './workers/application/index.mjs';
export default {fetch(request,env,ctx){
 const mode=request.headers.get('x-fixture-read-fault');
 if(!mode||request.method!=='GET'||!/^\\/api\\/invitations\\/[a-f0-9-]+\\/previews$/.test(new URL(request.url).pathname))return app.fetch(request,env,ctx);
 const actual=env.DB;
 const DB={
  prepare(sql){
   const prepared=actual.prepare(sql);
   if(!sql.startsWith('SELECT id,request_key,recipients,issued_at,expires_at,revoked_at FROM preview_grants WHERE invitation_id=? AND owner_id=?'))return prepared;
   return {bind(...args){
    const bound=prepared.bind(...args);
    return {async all(){
     const result=await bound.all();
     if(result.success!==true||!Array.isArray(result.results))throw Error('fixture native read did not succeed');
     if(mode==='unsuccessful-empty')return {success:false,results:[]};
     if(mode==='unsuccessful-present')return {success:false,results:result.results};
     if(mode==='missing-success')return {results:[]};
     if(mode==='malformed-results')return {success:true,results:{}};
     if(mode==='missing-results')return {success:true};
     if(mode==='transport')throw Error('fictional storage read interruption');
     throw Error('unknown fictional test mode');
    }};
   }};
  },
  batch(...args){return actual.batch(...args)},
  exec(...args){return actual.exec(...args)},
  dump(...args){return actual.dump(...args)},
 };
 return app.fetch(request,{...env,DB},ctx);
}};`;

test('native existing owner preview inventory distinguishes true empty from failed result', {timeout:120_000}, async t=>{
 const {outputFiles}=await build({stdin:{contents:wrapper,resolveDir:root},bundle:true,write:false,
  platform:'browser',format:'esm',conditions:['workerd','worker','module'],external:['node:*','cloudflare:*']});
 const bindings={APP_ORIGIN:origin,APP_ENV:'development',AUTH_LOCAL_DEV:'true',AUTH_EMAIL_MODE:'capture',
  BETTER_AUTH_SECRET:randomBytes(36).toString('hex'),AUTH_EMAIL_OUTBOX_KEY:randomBytes(36).toString('hex')};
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
 const worker=await runtime.getWorker('app-fixture'),db=await runtime.getD1Database('DB','app-fixture');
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
  let mail;for(const row of results){const m=await readAuthEmail(bindings,row);if(m?.email===email){mail=m;break;}}
  assert.ok(mail);const verify=await worker.fetch(mail.url,{redirect:'manual'});
  assert.ok([302,303].includes(verify.status));await verify.body?.cancel();
  const signed=await post('/api/auth/sign-in/email',{email,password});
  const cookie=signed.headers.getSetCookie().find(h=>h.startsWith('__Secure-better-auth.session_token=')).split(';')[0];
  await json(signed,200);
  const identity=(await json(await worker.fetch(origin+'/api/auth/get-session',{headers:{cookie}}),200)).user;
  assert.equal(identity.emailVerified,true);return {cookie,id:identity.id};
 }
 const a=await owner('fictional-preview-a@example.invalid'),b=await owner('fictional-preview-b@example.invalid');
 const invite=await json(await post('/api/invitations',{templateId:'classic-ivory'},a.cookie),201);
 const otherInvite=await json(await post('/api/invitations',{templateId:'classic-ivory'},a.cookie),201);
 const bInvite=await json(await post('/api/invitations',{templateId:'classic-ivory'},b.cookie),201);
 const get=(owner,id,fault)=>worker.fetch(origin+'/api/invitations/'+id+'/previews',{
  headers:{cookie:owner.cookie,...(fault?{'x-fixture-read-fault':fault}:{})}});
 assert.deepEqual(await json(await get(a,invite.id),200),{previews:[]});
 // Seed existing fictional receipts directly; do not create/share an actual link
 // or exercise issuance policy. No public delivery or R2 object is produced.
 const now=Date.now()-1000;
 async function revision(inv){
  const id=randomUUID();
  await db.prepare('INSERT INTO revisions (id,invitation_id,draft_version,snapshot,created_at) VALUES (?,?,?,?,?)')
   .bind(id,inv.id,inv.version,JSON.stringify(inv.draft),now).run();
  return id;
 }
 const r1=await revision(invite),r2=await revision(otherInvite),r3=await revision(bInvite);
 async function receipt(owner,inv,revision,slot,{pilot=false,issued=now,revoked=null}={}){
  const id=randomUUID(),requestKey=(pilot?'pilot-v1:':'')+randomUUID();
  const recipient='fictional-preview-b@example.invalid',recipients=pilot?[{v:1,subject:b.id,email:recipient}]:[recipient];
  await db.prepare('INSERT INTO preview_grants (id,owner_id,invitation_id,revision_id,request_key,fingerprint,slot,recipients,issued_at,expires_at,revoked_at,html_key) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)')
   .bind(id,owner.id,inv.id,revision,requestKey,JSON.stringify([inv.id,recipients]),slot,JSON.stringify(recipients),issued,issued+3600000,revoked,'fictional/'+id).run();
  return {id,url:'/share-preview/'+id+'/',expiresAt:issued+3600000,issuedAt:issued,revokedAt:revoked,recipients:[recipient]};
 }
 const legacy=await receipt(a,invite,r1,1,{issued:now-100});
 const pilot=await receipt(a,invite,r1,2,{pilot:true,issued:now,revoked:now+1});
 const other=await receipt(a,otherInvite,r2,3);
 const separate=await receipt(b,bInvite,r3,1);
 const expected={previews:[pilot,legacy]};
 assert.deepEqual(await json(await get(a,invite.id),200),expected);
 assert.deepEqual(await json(await get(a,otherInvite.id),200),{previews:[other]});
 assert.deepEqual(await json(await get(b,bInvite.id),200),{previews:[separate]});
 assert.equal((await get(b,invite.id)).status,404);
 const before=(await db.prepare('SELECT * FROM preview_grants ORDER BY id').all()).results;
 for(const fault of ['unsuccessful-empty','unsuccessful-present','missing-success','malformed-results','missing-results','transport']){
  const response=await get(a,invite.id,fault);const status=response.status,body=await response.json();
  assert.equal(status,503,fault+' must not look like no preview receipts');
  assert.deepEqual(body,{error:fault==='transport'?'temporary_failure':'preview_temporarily_unavailable'});
  assert.equal(response.headers.get('cache-control'),'no-store');
 }
 assert.equal((await get(b,invite.id,'unsuccessful-empty')).status,404);
 assert.deepEqual(await json(await get(a,invite.id),200),expected);
 assert.deepEqual((await db.prepare('SELECT * FROM preview_grants ORDER BY id').all()).results,before);
 console.log('real empty and existing legacy/pilot receipts, exact other invitation/owner isolation, six failed-result modes, restored read, no mutation or issuance');
});
