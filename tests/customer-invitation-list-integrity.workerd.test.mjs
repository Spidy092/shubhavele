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
// runs; only its successful D1 result is replaced in these fictional reads.
// It is not a product endpoint or an identity bypass.
const wrapper=`import app from './workers/application/index.mjs';
export default {fetch(request,env,ctx){
 const mode=request.headers.get('x-fixture-read-fault');
 if(!mode||request.method!=='GET'||new URL(request.url).pathname!=='/api/invitations')return app.fetch(request,env,ctx);
 const actual=env.DB;
 const DB={
  prepare(sql){
   const prepared=actual.prepare(sql);
   if(!sql.startsWith('SELECT * FROM invitations WHERE owner_id=?')||!sql.includes(' ORDER BY updated_at DESC'))return prepared;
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

test('native customer list distinguishes valid empty and failed storage result while preserving owner paging', {timeout:120_000}, async t=>{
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
 const a=await owner('fictional-list-a@example.invalid'),b=await owner('fictional-list-b@example.invalid');
 const get=(owner,scoped=true,{before,fault,context}={})=>{
  const url=new URL('/api/invitations',origin);if(before!==undefined)url.searchParams.set('before',before);
  return worker.fetch(url,{headers:{cookie:owner.cookie,...(scoped?{'x-invitation-context':context??encodeURIComponent(owner.id)}:{}),...(fault?{'x-fixture-read-fault':fault}:{})}});
 };
 // A successful native empty result is not a failure.
 assert.deepEqual(await json(await get(a,false),200),{invitations:[]});
 assert.deepEqual(await json(await get(a),200),{ownerId:a.id,invitations:[],pageCursor:null,nextCursor:null});
 const original=await json(await post('/api/invitations',{templateId:'classic-ivory'},a.cookie),201);
 const separate=await json(await post('/api/invitations',{templateId:'classic-ivory'},b.cookie),201);
 const ids=[original.id],time=Date.now()-10000;
 const seed=[];
 for(let i=0;i<100;i++){
  const id=randomUUID();ids.push(id);
  seed.push(db.prepare('INSERT INTO invitations (id,owner_id,public_id,template_id,draft,created_at,updated_at) VALUES (?,?,?,?,?,?,?)')
   .bind(id,a.id,randomUUID(),'classic-ivory',JSON.stringify({...original.draft,title:'Fictional saved draft '+i}),time,time));
 }
 await db.batch(seed);
 const legacy=await json(await get(a,false),200);
 assert.deepEqual(Object.keys(legacy),['invitations']);assert.equal(legacy.invitations.length,100);
 assert.ok(legacy.invitations.every(r=>ids.includes(r.id)));
 const first=await json(await get(a),200);
 assert.deepEqual(Object.keys(first).sort(),['invitations','nextCursor','ownerId','pageCursor']);
 assert.equal(first.ownerId,a.id);assert.equal(first.pageCursor,null);assert.equal(first.invitations.length,100);
 assert.ok(first.nextCursor);assert.equal(first.invitations[0].id,original.id);
 const second=await json(await get(a,true,{before:first.nextCursor}),200);
 assert.equal(second.ownerId,a.id);assert.equal(second.pageCursor,first.nextCursor);assert.equal(second.nextCursor,null);
 assert.equal(second.invitations.length,1);
 const combined=[...first.invitations,...second.invitations].map(x=>x.id);
 assert.deepEqual(new Set(combined),new Set(ids));assert.equal(new Set(combined).size,101);
 const other=await json(await get(b),200);
 assert.deepEqual(other.invitations.map(x=>x.id),[separate.id]);assert.equal(other.nextCursor,null);
 const beforeRows=await db.prepare('SELECT count(*) AS n FROM invitations').first('n');
 for(const fault of ['unsuccessful-empty','unsuccessful-present','missing-success','malformed-results','missing-results','transport']){
  for(const [scoped,before] of [[false,undefined],[true,undefined],[true,first.nextCursor]]){
   const response=await get(a,scoped,{before,fault});
   const status=response.status,body=await response.json();
   assert.equal(status,503,fault+' must not look like a successful empty/partial list');
   assert.deepEqual(body,{error:'temporary_failure'});
   assert.equal(response.headers.get('cache-control'),'no-store');
  }
 }
 // Wrong context/cursor remain independently denied before list output.
 assert.equal((await get(a,true,{fault:'unsuccessful-empty',context:encodeURIComponent(b.id)})).status,409);
 assert.equal((await get(a,true,{before:'malformed',fault:'unsuccessful-empty'})).status,400);
 assert.deepEqual(await json(await get(a),200),first);
 assert.deepEqual(await json(await get(a,true,{before:first.nextCursor}),200),second);
 assert.equal(await db.prepare('SELECT count(*) AS n FROM invitations').first('n'),beforeRows);
 console.log('valid empty/legacy/scoped 101 with stable cursor, separate owner, six failed-result modes across all three reads, no mutation');
});
