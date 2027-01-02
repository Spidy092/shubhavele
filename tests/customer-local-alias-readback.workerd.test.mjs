import test from 'node:test';
import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import {readFile,readdir} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {resolve} from 'node:path';
import {build} from 'esbuild';
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
import {readAuthEmail} from '../workers/application/auth-email.mjs';
import {configureAliasNamespace} from '../workers/application/hosting-alias-ledger.mjs';
import {platformSubdomainRehearsalNamespace,reserveLocalPlatformSubdomain,retireLocalPlatformSubdomain} from '../tools/rehearsal/platform-subdomain-reservation.mjs';

const root=fileURLToPath(new URL('../',import.meta.url)),origin='https://localhost:8788',base='fictional-platform.test',version='fictional-owner-readback-v1';
const namespace=platformSubdomainRehearsalNamespace(base),unavailable={state:'unavailable'};
const wrapper=String.raw`
import {createApp} from './workers/application/index.mjs';
import {readLocalCustomerAliasStatus} from './workers/application/customer-alias-readback.mjs';
const app=createApp();
export default {async fetch(req,env,ctx){
 const u=new URL(req.url);
 if(u.origin!==env.APP_ORIGIN)return new Response(null,{status:404});
 const m=u.pathname.match(/^\/__fixture\/alias-(read|off|hold)\/([a-f0-9-]+)$/);
 if(m){
  let local=m[1]==='off'?{...env,TEST_CUSTOMER_ALIAS_READBACK_LOCAL:''}:env;
  if(m[1]==='hold'){
   const db=env.DB;
   // Only hold the existing rehearsal helper's actual native first-primary
   // receipt read after it returns. Real final D1 owner/session/ledger check is unchanged.
   local={...env,DB:new Proxy(db,{get(target,key){
    if(key==='withSession')return mode=>{
     const session=target.withSession(mode);
     return new Proxy(session,{get(native,k){
      if(k==='prepare')return sql=>{
       const stmt=native.prepare(sql);
       if(!sql.includes('SELECT e.site_id,e.revision,e.verb,claim.slug AS claim_slug,e.request_id')&&
          !sql.includes('SELECT e.site_id,e.revision,e.verb,claim.slug AS claim_slug,claim.request_id'))return stmt;
       return {bind(...args){const bound=stmt.bind(...args);return {async first(){
        const row=await bound.first();
        if(row){const held=await env.ALIAS_FENCE.fetch('https://alias-fence.fixture.invalid/read',{method:'POST'});
         if(held.status!==204)throw Error('fixture fence failed');}
        return row;
       }}}};
      };
      const v=native[k];return typeof v==='function'?v.bind(native):v;
     }});
    };
    const val=target[key];return typeof val==='function'?val.bind(target):val;
   }})};
  }
  return Response.json(await readLocalCustomerAliasStatus(req,local,ctx,m[2]));
 }
 if(!(u.pathname.startsWith('/api/auth/')||u.pathname==='/api/invitations'||/^\/api\/invitations\/[a-f0-9-]+$/.test(u.pathname)))return new Response(null,{status:404});
 return app.fetch(req,env,ctx);
}};`;
test('actual verified local Customer sees only current synthetic reservation text; stale scope/retirement never becomes a link or grant',{timeout:120000},async t=>{
 const bindings={APP_ORIGIN:origin,APP_ENV:'development',AUTH_LOCAL_DEV:'true',AUTH_EMAIL_MODE:'capture',
  BETTER_AUTH_SECRET:randomBytes(36).toString('hex'),AUTH_EMAIL_OUTBOX_KEY:randomBytes(36).toString('hex'),
  TEST_CUSTOMER_ALIAS_READBACK_LOCAL:'local-v1',TEST_PLATFORM_SUBDOMAIN_RESERVATION_D1:'enabled',
  TEST_PLATFORM_SUBDOMAIN_BASE_HOST:base,TEST_PLATFORM_SUBDOMAIN_POLICY_VERSION:version};
 const {outputFiles}=await build({stdin:{contents:wrapper,resolveDir:root},bundle:true,write:false,platform:'browser',format:'esm',
  conditions:['workerd','worker','module'],external:['node:*','cloudflare:*']});
 const deferred=()=>{let resolve;const promise=new Promise(r=>resolve=r);return {promise,resolve};};
 const outgoing=[];let fence=null,runtime;
 const service=async req=>{
  if(req.method!=='POST'||new URL(req.url).pathname!=='/read'||!fence||fence.taken)return new Response(null,{status:404});
  const h=fence;h.taken=true;h.ready.resolve();await h.release.promise;return new Response(null,{status:204});
 };
 runtime=new Miniflare(convertV4MiniflareOptions({cf:false,workers:[
  {name:'alias-app',compatibilityDate:'2026-12-10',compatibilityFlags:['nodejs_compat'],modules:[{type:'ESModule',path:'app.mjs',contents:outputFiles[0].text}],
   bindings,d1Databases:{DB:'fictional-customer-alias'},r2Buckets:{DRAFTS:'private',PUBLISHED_HTML:'live',PUBLIC_ASSETS:'assets'},
   serviceBindings:{ALIAS_FENCE:service},outboundService:'deny'},
  {name:'deny',compatibilityDate:'2026-12-10',modules:true,script:'export default {fetch(r,e){return e.RECORD.fetch(r)}}',
   serviceBindings:{RECORD(r){outgoing.push(new URL(r.url).hostname);return new Response(null,{status:502})}}}
 ]}));t.after(async()=>{fence?.release.resolve();await runtime.dispose();assert.deepEqual(outgoing,[]);});
 const db=await runtime.getD1Database('DB','alias-app'),app=await runtime.getWorker('alias-app'),bucket=await runtime.getR2Bucket('PUBLISHED_HTML','alias-app');
 for(const name of (await readdir(resolve(root,'workers/application/migrations'))).filter(f=>f.endsWith('.sql')).sort()){
  const sql=await readFile(resolve(root,'workers/application/migrations',name),'utf8');
  await db.batch(sql.replace(/^\s*--.*$/gm,'').split(/;(?=\s*(?:CREATE|INSERT|ALTER|$))/).map(x=>x.trim()).filter(Boolean).map(x=>db.prepare(x)));
 }
 const ledgerSql=(await readFile(resolve(root,'tools/rehearsal/hosting-alias.sql'),'utf8')).replace(/^\s*--.*$/gm,'');
 await db.batch(ledgerSql.split(';').map(s=>s.trim()).filter(Boolean).map(s=>db.prepare(s)));
 const policy={namespace,version,syntax:'lowercase-ascii-label',retirement:'hold-no-reuse',rename:'disabled',
  minLength:3,maxLength:63,reserved:['fixture-admin','fixture-app','fixture-www','fixture-api']};
 assert.deepEqual(await configureAliasNamespace(db,policy),{status:'configured'});
 const json=async(response,status=200)=>{const r=await response;assert.equal(r.status,status,await r.clone().text());return r.json();};
 const post=(path,data,cookie)=>app.fetch(origin+path,{method:'POST',redirect:'manual',headers:{origin,'content-type':'application/json',...(cookie?{cookie}:{})},body:JSON.stringify(data)});
 async function signIn(email,password){
  const signed=await post('/api/auth/sign-in/email',{email,password});
  const cookie=signed.headers.getSetCookie().find(x=>/^(?:__Secure-)?better-auth\.session_token=/.test(x)).split(';')[0];await json(signed,200);
  const native=await json(app.fetch(origin+'/api/auth/get-session?disableCookieCache=true',{headers:{cookie}}));
  assert.equal(native.user.emailVerified,true);assert.equal(native.session.userId,native.user.id);
  return {id:native.user.id,sessionId:native.session.id,email,password,cookie};
 }
 async function account(label){
  const email='fictional-alias-'+label+'@example.invalid',password='Fictional-'+randomBytes(20).toString('hex');
  const previous=new Set((await db.prepare("SELECT id FROM auth_email_outbox WHERE purpose='verify'").all()).results.map(x=>x.id));
  await json(post('/api/auth/sign-up/email',{name:'Fictional '+label,email,password}));
  const rows=(await db.prepare("SELECT * FROM auth_email_outbox WHERE purpose='verify'").all()).results.filter(x=>!previous.has(x.id));assert.equal(rows.length,1);
  const mail=await readAuthEmail(bindings,rows[0]);assert.equal(mail.email,email);
  const verify=await app.fetch(mail.url,{redirect:'manual'});assert.ok([302,303].includes(verify.status));await verify.body?.cancel();
  return signIn(email,password);
 }
 let owner=await account('owner');const other=await account('other');
 const A=await json(post('/api/invitations',{templateId:'naadu'},owner.cookie),201),B=await json(post('/api/invitations',{templateId:'naadu'},other.cookie),201);
 const original=await db.prepare('SELECT * FROM invitations WHERE id=?').bind(A.id).first();
 const sendRead=(id=A.id,who=owner,mode='read',opts={})=>app.fetch(origin+'/__fixture/alias-'+mode+'/'+id+(opts.query||''),{
  method:opts.method||'GET',headers:{...(who?.cookie?{cookie:who.cookie}:{}),...(opts.context!==false&&who?{'x-invitation-context':encodeURIComponent(who.id)}:{}),...(opts.headers??{})}});
 const read=(id=A.id,who=owner,mode='read',opts={})=>json(sendRead(id,who,mode,opts));
 const snapshot=async()=>Promise.all(['invitations','revisions','media','payment_orders','payment_captures','entitlements','preview_grants','publication_jobs','publication_live','rehearsal_alias_policy','rehearsal_alias_event'].map(table=>db.prepare('SELECT * FROM '+table+' ORDER BY rowid').all().then(x=>x.results)));
 assert.deepEqual(await read(),unavailable);assert.deepEqual(await read(B.id),unavailable);
 const ledgerEnv={...bindings,DB:db};
 // Existing trusted synthetic fixture only. This readback has no claim,
 // rename or retirement endpoint. No customer state outside isolated D1.
 const op=crypto.randomUUID(),hostname='fictional-celebration.'+base;
 const claim=await reserveLocalPlatformSubdomain(ledgerEnv,owner.id,{invitationId:A.id,hostname,operationId:op});
 assert.equal(claim.status,'recorded');assert.equal(claim.receipt.publicId,original.public_id);
 const expected={contract:'local-customer-alias-readback/v1',state:'reserved',hostname,mappingVersion:1};
 const afterClaim=await snapshot();
 assert.deepEqual(await read(),expected);
 assert.deepEqual(await read(A.id,other),unavailable);assert.deepEqual(await read(A.id,null),unavailable);
 assert.deepEqual(await read(A.id,owner,'off'),unavailable);assert.deepEqual(await read(A.id,owner,'read',{context:false}),unavailable);
 assert.deepEqual(await read(A.id,owner,'read',{headers:{'x-invitation-context':encodeURIComponent(other.id)}}),unavailable);
 assert.deepEqual(await read(A.id,owner,'read',{headers:{'sec-fetch-site':'cross-site'}}),unavailable);
 const foreignOrigin=await sendRead(A.id,owner,'read',{headers:{origin:'https://foreign.invalid'}});
 if(foreignOrigin.status===403)assert.equal(await foreignOrigin.text(),'Invalid Origin header');
 else assert.deepEqual(await json(foreignOrigin,200),unavailable);
 assert.deepEqual(await read(A.id,owner,'read',{query:'?hostname='+encodeURIComponent(hostname)}),unavailable);
 assert.deepEqual(await read(A.id,owner,'read',{method:'POST'}),unavailable);
 assert.deepEqual(await snapshot(),afterClaim);assert.deepEqual((await bucket.list()).objects,[]);
 // Hold only the actual existing current reservation row between its native
 // read and the final exact owner/session/current mapping fence. Session
 // expiry must suppress the marker, not render last-known private alias.
 async function held(change){
  const h={ready:deferred(),release:deferred(),taken:false};assert.equal(fence,null);fence=h;
  const pending=read(A.id,owner,'hold');
  let timer;const timeout=new Promise(resolve=>{timer=setTimeout(()=>resolve({ready:false,timeout:true}),15000);});
  try{const result=await Promise.race([h.ready.promise.then(()=>({ready:true})),pending.then(value=>({ready:false,value})),timeout]);
   assert.equal(result.ready,true,'native receipt hold not reached: '+JSON.stringify(result));await change();
  }finally{clearTimeout(timer);h.release.resolve();fence=null;}
  assert.deepEqual(await pending,unavailable);
 }
 const oldSession=owner.sessionId;
 await held(async()=>{assert.equal((await db.prepare('UPDATE session SET expiresAt=? WHERE id=? AND userId=?').bind('2000-01-01T00:00:00.000Z',owner.sessionId,owner.id).run()).meta.changes,1);});
 assert.deepEqual(await snapshot(),afterClaim);
 owner=await signIn(owner.email,owner.password);assert.notEqual(owner.sessionId,oldSession);assert.deepEqual(await read(),expected);
 // A disposable native owner row changes after the old owner's actual
 // reservation read. The old scope must be denied. Restore the exact
 // fictional row only after denial; this is not a custody-transfer operation.
 try{await held(async()=>{
  assert.equal((await db.prepare('UPDATE invitations SET owner_id=? WHERE id=? AND owner_id=?').bind(other.id,A.id,owner.id).run()).meta.changes,1);
 });}finally{
  assert.equal((await db.prepare('UPDATE invitations SET owner_id=? WHERE id=? AND owner_id=?').bind(owner.id,A.id,other.id).run()).meta.changes,1);
 }
 assert.deepEqual(await snapshot(),afterClaim);assert.deepEqual(await read(),expected);
 // Retirement by the already-existing fictional fixture occurs during the
 // held old reservation read. The old claim is NOT current; fresh exact read
 // returns retired text only. No new write/route/real domain in this adapter.
 const retireOp=crypto.randomUUID();
 await held(async()=>{const retired=await retireLocalPlatformSubdomain(ledgerEnv,owner.id,{invitationId:A.id,bindingId:op,expectedMappingVersion:1,operationId:retireOp});
  assert.equal(retired.status,'recorded');});
 const afterRetire=await snapshot(),retired={...expected,state:'retired',mappingVersion:2};
 assert.deepEqual(await read(),retired);assert.deepEqual(await read(A.id,other),unavailable);assert.deepEqual(await read(B.id,other),unavailable);
 assert.deepEqual(afterRetire.slice(0,-1),afterClaim.slice(0,-1));assert.equal(afterRetire.at(-1).length,2);
 assert.deepEqual(await snapshot(),afterRetire);
 assert.deepEqual((await bucket.list()).objects,[]);assert.deepEqual(outgoing,[]);
 for(const result of [expected,retired])for(const forbidden of ['url','publicId','bindingId','ownerId','entitled','active','payment','canShare','canRename'])assert.equal(Object.hasOwn(result,forbidden),false);
 t.diagnostic('Actual native owner and current synthetic .test reservation readback only; stale session/retire held native read, no claim from Customer route, no guest URL, no delivery/payment or production.');
});