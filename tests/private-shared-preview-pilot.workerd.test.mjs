import assert from 'node:assert/strict';
import test from 'node:test';
import {randomBytes} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {build} from 'esbuild';
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
import {readAuthEmail} from '../workers/application/auth-email.mjs';
const origin='https://localhost:8788',root=fileURLToPath(new URL('..',import.meta.url));
const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGOQy9sHAAISeeFJAAAAAElFTkSuQmCC','base64');
// Use the exact existing tiny PNG fixture.
const image=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGOQy9sHAAH4AUsjwV/pAAAAAElFTkSuQmCC','base64');
const policy={scope:'account',recipientVerification:'verified-email',ownerCounts:false,pendingReserves:true,replacements:false,clock:'issuance',replenish:false};
const entry=String.raw`
import app,{createApp} from './workers/application/index.mjs';
const realNow=Date.now.bind(Date);let clock;Date.now=()=>clock??realNow();
export default {async fetch(request,env,ctx){
 const mode=request.headers.get('x-fixture-mode'),headers=new Headers(request.headers);headers.delete('x-fixture-mode');
 const req=new Request(request,{headers});
 const {fixtureClock,fixtureTarget,...approved}=await (await env.FIXTURE_CONFIG.fetch('https://fixture.invalid/current')).json();
 clock=fixtureClock;
 if(!mode)return app.fetch(req,env,ctx);
 const prod={...env,APP_ENV:'production',AUTH_LOCAL_DEV:'false',AUTH_PRODUCTION_APPROVED:'true',SHARED_PREVIEW_POLICY:undefined,...approved};
 if(mode==='fake'){
  const id=JSON.parse(approved.PRIVATE_SHARED_PREVIEW_PILOT_ISSUER_IDS)[0];
  return createApp({getIdentity:async()=>({id,email:'pilot-owner@example.invalid',emailVerified:true,membershipEmailVerified:true})}).fetch(req,prod,ctx);
 }
 if(['atomic-recipient','atomic-session','lost-commit'].includes(mode)){
  const real=env.DB;
  prod.DB={batch:real.batch.bind(real),exec:real.exec.bind(real),prepare(sql){
    const st=real.prepare(sql);
    if(!sql.includes('INSERT INTO preview_grants')||!sql.includes('?14'))return st;
    return {bind(...args){const bound=st.bind(...args);return {async run(){
      if(mode==='atomic-recipient')await real.prepare('UPDATE user SET emailVerified=0 WHERE id=?').bind(fixtureTarget).run();
      if(mode==='atomic-session')await real.prepare('DELETE FROM session WHERE userId=?').bind(fixtureTarget).run();
      const result=await bound.run();
      if(mode==='lost-commit')throw Error('fictional lost committed response');
      return result;
    }}}};
  }};
 }
 return app.fetch(req,prod,ctx);
}};
`;
test('actual native restricted production shared preview: immutable roster, dual replay, atomic slot/session/subject, exact expiry and rollback', {timeout:180000},async t=>{
 let config={};const egress=[];
 const bindings={APP_ORIGIN:origin,APP_ENV:'development',AUTH_LOCAL_DEV:'true',AUTH_EMAIL_MODE:'capture',
  AUTH_EMAIL_OUTBOX_KEY:randomBytes(36).toString('hex'),BETTER_AUTH_SECRET:randomBytes(36).toString('hex'),
  SHARED_PREVIEW_POLICY:JSON.stringify(policy),MAX_UPLOAD_BYTES:'2000000',MAX_IMAGE_DIMENSION:'3000',MAX_IMAGES_PER_INVITATION:'10'};
 const bundled=await build({stdin:{contents:entry,resolveDir:root},bundle:true,write:false,platform:'browser',format:'esm',conditions:['workerd','worker','module'],external:['node:*','cloudflare:*']});
 const mf=new Miniflare(convertV4MiniflareOptions({cf:false,workers:[
  {name:'preview-pilot',compatibilityDate:'2026-12-10',compatibilityFlags:['nodejs_compat'],
   modules:[{type:'ESModule',path:'app.mjs',contents:bundled.outputFiles[0].text}],bindings,d1Databases:['DB'],
   r2Buckets:['DRAFTS','PUBLISHED_HTML','PUBLIC_ASSETS'],outboundService:'blocked-egress',serviceBindings:{FIXTURE_CONFIG(){return Response.json(config)}}},
  {name:'blocked-egress',compatibilityDate:'2026-12-10',modules:true,script:'export default {fetch(r,e){return e.RECORD.fetch(r)}}',
   serviceBindings:{RECORD(r){egress.push(new URL(r.url).hostname);return new Response(null,{status:502})}}}
 ]}));t.after(async()=>{await mf.dispose();assert.deepEqual(egress,[])});
 const db=await mf.getD1Database('DB','preview-pilot'),drafts=await mf.getR2Bucket('DRAFTS','preview-pilot');
 const published=await mf.getR2Bucket('PUBLISHED_HTML','preview-pilot'),assets=await mf.getR2Bucket('PUBLIC_ASSETS','preview-pilot');
 for(const migration of ['0001_auth.sql','0002_invitations.sql','0003_payments.sql','0004_publication.sql']){
  const sql=(await readFile(new URL('../workers/application/migrations/'+migration,import.meta.url),'utf8')).replace(/^\s*--.*$/gm,'');
  await db.batch(sql.split(';').map(s=>s.trim()).filter(Boolean).map(s=>db.prepare(s)));
 }
 const req=(path,{cookie,method='GET',json,photo,mode,requestOrigin=origin}={})=>mf.dispatchFetch(new URL(path,origin),{method,redirect:'manual',
  headers:{...(cookie?{cookie}:{}),...(['GET','HEAD'].includes(method)?{}:{origin:requestOrigin}),...(mode?{'x-fixture-mode':mode}:{}),
   ...(json?{'content-type':'application/json'}:{}),...(photo?{'content-type':'image/png'}:{})},...(json?{body:JSON.stringify(json)}:photo?{body:photo}:{})});
 const body=async(r,status)=>{const x=await r;assert.equal(x.status,status,await x.clone().text());return x.json()};
 const post=(who,path,json,mode)=>req(path,{cookie:who?.cookie,method:'POST',json,mode});
 const login=async who=>{const r=await post(null,'/api/auth/sign-in/email',{email:who.email,password:who.password});const token=r.headers.getSetCookie().find(v=>v.startsWith('__Secure-better-auth.session_token='));await body(r,200);assert.ok(token);who.cookie=token.split(';')[0];};
 async function account(label){
  const email=label+'@example.invalid',password='Fictional local passphrase '+randomBytes(12).toString('hex');
  const reg=await body(post(null,'/api/auth/sign-up/email',{name:label,email,password}),200);
  const queued=await db.prepare("SELECT * FROM auth_email_outbox WHERE purpose='verify' AND ciphertext IS NOT NULL").all();
  let matched=false;for(const q of queued.results){const mail=await readAuthEmail(bindings,q);if(mail.email!==email)continue;
   assert.ok([302,303].includes((await req(mail.url)).status));matched=true;break;}assert.ok(matched);
  const who={id:reg.user.id,email,password};await login(who);return who;
 }
 const owner=await account('pilot-owner'),other=await account('pilot-other'),a=await account('pilot-recipient-a'),b=await account('pilot-recipient-b'),c=await account('pilot-recipient-c'),d=await account('pilot-recipient-d');
 const path=x=>'/api/invitations/'+x.id;
 async function invite(who,title,withPhoto=false){
  const row=await body(post(who,'/api/invitations',{templateId:'classic-ivory'}),201);
  let media=null;if(withPhoto)media=await body(req(path(row)+'/uploads',{cookie:who.cookie,method:'POST',photo:image}),201);
  const saved=await body(req(path(row),{cookie:who.cookie,method:'PUT',json:{version:row.version,draft:{...row.draft,title,...(media?{coverImageAssetId:media.id}:{})}}}),200);
  return {...saved,media};
 }
 const first=await invite(owner,'Fictional frozen pilot',true),second=await invite(owner,'Fictional second'),third=await invite(owner,'Fictional third'),foreign=await invite(other,'Fictional atomic target');
 const issue=(who,row,key,emails,mode='production')=>post(who,path(row)+'/previews',{idempotencyKey:key,memberEmails:emails},mode);
 const count=async who=>(await db.prepare('SELECT count(*) AS n FROM preview_grants WHERE owner_id=?').bind(who.id).first()).n;
 const keys=async()=>(await drafts.list({prefix:'previews/'})).objects.map(x=>x.key).sort();
 const mode='production',cap=async who=>(await body(req('/api/templates',{cookie:who?.cookie,mode}),200)).sharedPreviewsEnabled;
 const approved={PRIVATE_SHARED_PREVIEW_PILOT_ENABLED:'true',PRIVATE_SHARED_PREVIEW_PILOT_ISSUER_IDS:JSON.stringify([owner.id,other.id]),
  PRIVATE_SHARED_PREVIEW_PILOT_RECIPIENTS:JSON.stringify([a,b,c,d].map(x=>({subject:x.id,email:x.email}))),PRIVATE_SHARED_PREVIEW_PILOT_POLICY:JSON.stringify(policy)};
 assert.equal(await cap(owner),false);assert.equal((await issue(owner,first,'default-off-key',[a.email])).status,503);assert.equal(await count(owner),0);
 const legacy=await body(issue(owner,first,'legacy-key-0001',[a.email],null),201);
 config=approved;
 assert.equal(await cap(owner),true);assert.equal(await cap(other),true);assert.equal(await cap(a),false);assert.equal(await cap(null),false);
 assert.equal((await issue(a,first,'unrelated-key',[a.email])).status,404);
 assert.equal((await issue(null,first,'anonymous-key',[a.email])).status,401);
 assert.equal((await issue(null,first,'fake-actor-key',[a.email],'fake')).status,404);
 assert.equal((await req(path(first)+'/previews',{mode,cookie:owner.cookie,method:'POST',json:{idempotencyKey:'bad-origin-key',memberEmails:[a.email]},requestOrigin:'https://wrong.invalid'})).status,403);
 assert.equal((await issue(owner,first,'bad-member-key',['unlisted@example.invalid'])).status,503);
 const legacyReplay=await body(issue(owner,first,'legacy-key-0001',[a.email]),201);assert.deepEqual(legacyReplay,legacy);
 assert.equal(await count(owner),1);
 assert.equal((await issue(owner,second,'legacy-key-0001',[a.email])).status,409);
 const pair=await Promise.all([issue(owner,first,'pilot-key-0001',[a.email,b.email,c.email]),issue(owner,first,'pilot-key-0001',[c.email,b.email,a.email])]);
 const x=await body(pair[0],201),y=await body(pair[1],201);assert.deepEqual(x,y);
 assert.equal(await count(owner),2);assert.deepEqual(x.recipients,[a.email,b.email,c.email]);assert.equal(x.expiresAt-x.issuedAt,3600000);
 const row=await db.prepare('SELECT * FROM preview_grants WHERE id=?').bind(x.id).first();
 assert.equal(row.request_key,'pilot-v1:pilot-key-0001');assert.deepEqual(JSON.parse(row.recipients),[a,b,c].map(p=>({v:1,subject:p.id,email:p.email})));
 assert.equal((await issue(owner,first,'pilot-key-0001',[a.email])).status,409);
 assert.equal((await issue(owner,second,'account-union-key',[d.email])).status,409);assert.equal(await count(owner),2);
 const competing=await Promise.all([issue(owner,second,'last-slot-key-1',[a.email]),issue(owner,third,'last-slot-key-2',[b.email])]);
 assert.deepEqual(competing.map(r=>r.status).sort(),[201,409]);assert.equal(await count(owner),3);
 const listed=await body(req(path(first)+'/previews',{cookie:owner.cookie,mode}),200);
 assert.deepEqual(listed.previews.find(p=>p.id===x.id).recipients,x.recipients);assert.equal(JSON.stringify(listed).includes(a.id),false);
 assert.equal((await issue(owner,third,'fourth-slot-key',[a.email])).status,409);
 assert.equal((await keys()).length,3);
 const media=x.url+'media/'+first.media.id;
 const open=async(who,url=x.url)=>req(url,{cookie:who?.cookie,mode});
 for(const who of [owner,a,b,c]){
  const r=await open(who);assert.equal(r.status,200);assert.match(await r.text(),/Fictional frozen pilot/);
  const m=await open(who,media);assert.equal(m.status,200);assert.deepEqual(Buffer.from(await m.arrayBuffer()),image);
 }
 for(const who of [other,d]){assert.equal((await open(who)).status,404);assert.equal((await open(who,media)).status,404)}
 const anonymous=await open(null);assert.equal(anonymous.status,200);assert.doesNotMatch(await anonymous.text(),/Fictional frozen pilot/);assert.equal((await open(null,media)).status,404);
 config={...approved,PRIVATE_SHARED_PREVIEW_PILOT_ENABLED:'false'};
 assert.equal(await cap(owner),false);assert.equal((await issue(owner,third,'off-new-key',[a.email])).status,503);assert.equal((await open(a)).status,200);
 config={...approved,PRIVATE_SHARED_PREVIEW_PILOT_RECIPIENTS:JSON.stringify([b,c,d].map(p=>({subject:p.id,email:p.email})))};
 assert.equal((await open(a)).status,404);assert.equal((await open(b)).status,404);assert.equal((await open(a,legacy.url)).status,200);
 config={...approved,fixtureClock:x.expiresAt-1};assert.equal((await open(a)).status,200);
 config={...approved,fixtureClock:x.expiresAt};assert.equal((await open(a)).status,404);assert.equal((await open(a,media)).status,404);
 config=approved;
 await db.prepare('UPDATE user SET email=? WHERE id=?').bind('retired-a@example.invalid',a.id).run();
 await db.prepare('UPDATE user SET email=? WHERE id=?').bind(a.email,d.id).run();
 assert.equal((await open(a)).status,404);assert.equal((await open(d)).status,404);
 await db.prepare('UPDATE user SET email=? WHERE id=?').bind(d.email,d.id).run();
 await db.prepare('UPDATE user SET email=? WHERE id=?').bind(a.email,a.id).run();
 assert.equal((await open(a)).status,200);
 // New legacy issuance cannot downgrade a production account with marked
 // receipts, even if a later explicit global legacy policy appears.
 config={PRIVATE_SHARED_PREVIEW_PILOT_ENABLED:'false',SHARED_PREVIEW_POLICY:JSON.stringify(policy)};
 assert.equal((await issue(owner,third,'legacy-downgrade-key',[a.email])).status,503);
 assert.equal((await open(a,legacy.url)).status,200);
 config=approved;
 const revoke=await body(req(path(first)+'/previews/'+x.id,{method:'DELETE',cookie:owner.cookie,mode}),200);assert.equal(revoke.revoked,true);
 assert.equal((await open(a)).status,404);assert.equal((await open(a,media)).status,404);assert.equal((await open(a,legacy.url)).status,200);
 assert.equal(await count(owner),3);
 // Atomic mutation after preflight, immediately before actual INSERT.
 const oldKeys=await keys();
 config={...approved,fixtureTarget:d.id};
 assert.equal((await issue(other,foreign,'atomic-recipient-key',[d.email],'atomic-recipient')).status,503);
 assert.equal(await count(other),0);assert.deepEqual(await keys(),oldKeys);
 await db.prepare('UPDATE user SET emailVerified=1 WHERE id=?').bind(d.id).run();
 config={...approved,fixtureTarget:other.id};
 assert.equal((await issue(other,foreign,'atomic-session-key',[d.email],'atomic-session')).status,401);
 assert.equal(await count(other),0);assert.deepEqual(await keys(),oldKeys);await login(other);
 // Ambiguous transport response after durable insert: don't remove object,
 // same raw key reopens exact receipt with no new slot or expiry.
 config=approved;
 assert.equal((await issue(other,foreign,'lost-commit-key',[d.email],'lost-commit')).status,503);
 assert.equal(await count(other),1);const captured=await db.prepare('SELECT * FROM preview_grants WHERE owner_id=?').bind(other.id).first();
 const recovered=await body(issue(other,foreign,'lost-commit-key',[d.email]),201);
 assert.equal(recovered.id,captured.id);assert.equal(recovered.expiresAt,captured.expires_at);assert.equal(await count(other),1);
 assert.equal((await open(d,recovered.url)).status,200);
 assert.equal((await published.list()).objects.length,0);assert.equal((await assets.list()).objects.length,0);
 for(const table of ['payment_orders','entitlements','publication_jobs','publication_live'])assert.equal(await db.prepare('SELECT count(*) AS n FROM '+table).first('n'),0,table);
});
