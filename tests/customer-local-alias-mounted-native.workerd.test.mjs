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
const wrapper="export {default} from './workers/application/index.mjs';";
test('actual mounted local Customer alias GET returns only current verified synthetic reservation text',{timeout:120000},async t=>{
 const bindings={APP_ORIGIN:origin,APP_ENV:'development',AUTH_LOCAL_DEV:'true',AUTH_EMAIL_MODE:'capture',
  BETTER_AUTH_SECRET:randomBytes(36).toString('hex'),AUTH_EMAIL_OUTBOX_KEY:randomBytes(36).toString('hex'),
  TEST_CUSTOMER_ALIAS_READBACK_LOCAL:'local-v1',TEST_PLATFORM_SUBDOMAIN_RESERVATION_D1:'enabled',
  TEST_PLATFORM_SUBDOMAIN_BASE_HOST:base,TEST_PLATFORM_SUBDOMAIN_POLICY_VERSION:version};
 const {outputFiles}=await build({stdin:{contents:wrapper,resolveDir:root},bundle:true,write:false,platform:'browser',format:'esm',
  conditions:['workerd','worker','module'],external:['node:*','cloudflare:*']});
 const outgoing=[];let runtime;
 runtime=new Miniflare(convertV4MiniflareOptions({cf:false,workers:[
  {name:'alias-app',compatibilityDate:'2026-12-10',compatibilityFlags:['nodejs_compat'],modules:[{type:'ESModule',path:'app.mjs',contents:outputFiles[0].text}],
   bindings,d1Databases:{DB:'fictional-customer-alias'},r2Buckets:{DRAFTS:'private',PUBLISHED_HTML:'live',PUBLIC_ASSETS:'assets'},
   outboundService:'deny'},
  {name:'alias-app-off',compatibilityDate:'2026-12-10',compatibilityFlags:['nodejs_compat'],modules:[{type:'ESModule',path:'app.mjs',contents:outputFiles[0].text}],
   bindings:{...bindings,TEST_CUSTOMER_ALIAS_READBACK_LOCAL:''},d1Databases:{DB:'fictional-customer-alias'},r2Buckets:{DRAFTS:'private',PUBLISHED_HTML:'live',PUBLIC_ASSETS:'assets'},
   outboundService:'deny'},
  {name:'alias-app-no-namespace',compatibilityDate:'2026-12-10',compatibilityFlags:['nodejs_compat'],modules:[{type:'ESModule',path:'app.mjs',contents:outputFiles[0].text}],
   bindings:{...bindings,TEST_PLATFORM_SUBDOMAIN_BASE_HOST:'unavailable.example.invalid'},d1Databases:{DB:'fictional-customer-alias'},r2Buckets:{DRAFTS:'private',PUBLISHED_HTML:'live',PUBLIC_ASSETS:'assets'},
   outboundService:'deny'},
  {name:'deny',compatibilityDate:'2026-12-10',modules:true,script:'export default {fetch(r,e){return e.RECORD.fetch(r)}}',
   serviceBindings:{RECORD(r){outgoing.push(new URL(r.url).hostname);return new Response(null,{status:502})}}}
 ]}));t.after(async()=>{await runtime.dispose();assert.deepEqual(outgoing,[]);});
 const db=await runtime.getD1Database('DB','alias-app'),app=await runtime.getWorker('alias-app'),off=await runtime.getWorker('alias-app-off'),noNamespace=await runtime.getWorker('alias-app-no-namespace'),bucket=await runtime.getR2Bucket('PUBLISHED_HTML','alias-app');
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

 const sendRead=(id=A.id,who=owner,opts={})=>(opts.worker??app).fetch(origin+'/api/invitations/'+id+'/alias-readback'+(opts.query||''),{
  method:opts.method||'GET',headers:{...(who?.cookie?{cookie:who.cookie}:{}),...(opts.context!==false&&who?{'x-invitation-context':encodeURIComponent(who.id)}:{}),...(opts.headers??{})},
  ...(opts.method==='POST'?{body:'{}'}:{})});
 const read=(id=A.id,who=owner,opts={})=>json(sendRead(id,who,opts));
 const failHttp=async(response,status,code)=>{const value=await json(response,status);assert.equal(value.error,code);};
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

 const receiptResponse=await sendRead();assert.equal(receiptResponse.status,200);
 assert.equal(receiptResponse.headers.get('cache-control'),'no-store');
 assert.equal(receiptResponse.headers.get('x-content-type-options'),'nosniff');
 assert.deepEqual(await receiptResponse.json(),expected);
 assert.deepEqual(await read(A.id,other),unavailable);
 await failHttp(sendRead(A.id,null),401,'sign_in_required');
 await failHttp(sendRead(A.id,owner,{worker:off}),404,'not_found');
 assert.deepEqual(await read(A.id,owner,{worker:noNamespace}),unavailable);
 await failHttp(sendRead(A.id,owner,{context:false}),409,'invitation_account_changed');
 await failHttp(sendRead(A.id,owner,{headers:{'x-invitation-context':encodeURIComponent(other.id)}}),409,'invitation_account_changed');
 await failHttp(sendRead(A.id,owner,{headers:{'sec-fetch-site':'cross-site'}}),404,'not_found');
 const foreignOrigin=await sendRead(A.id,owner,{headers:{origin:'https://foreign.invalid'}});
 if(foreignOrigin.status===403)assert.equal(await foreignOrigin.text(),'Invalid Origin header');
 else await failHttp(foreignOrigin,404,'not_found');
 await failHttp(sendRead(A.id,owner,{query:'?hostname='+encodeURIComponent(hostname)}),404,'not_found');
 await failHttp(sendRead(A.id,owner,{method:'POST',headers:{origin,'content-type':'application/json'}}),404,'not_found');
 // Ordinary owned detail continues to advertise no alias or guest authority.
 const detail=await json(app.fetch(origin+'/api/invitations/'+A.id,{headers:{cookie:owner.cookie,'x-invitation-context':encodeURIComponent(owner.id)}}));
 assert.equal(Object.hasOwn(detail,'aliasReadback'),false);assert.equal(Object.hasOwn(detail,'aliasReservation'),false);
 assert.deepEqual(await snapshot(),afterClaim);assert.deepEqual((await bucket.list()).objects,[]);
 // Existing synthetic fixture explicitly retires the reserved name. No
 // Customer mutation endpoint; fresh mounted local readback is text-only.
 const stop=await retireLocalPlatformSubdomain(ledgerEnv,owner.id,{invitationId:A.id,bindingId:op,expectedMappingVersion:1,operationId:crypto.randomUUID()});
 assert.equal(stop.status,'recorded');
 const afterRetire=await snapshot(),retired={...expected,state:'retired',mappingVersion:2};
 assert.deepEqual(await read(),retired);assert.deepEqual(await read(A.id,other),unavailable);assert.deepEqual(await read(B.id,other),unavailable);
 assert.deepEqual(afterRetire.slice(0,-1),afterClaim.slice(0,-1));assert.equal(afterRetire.at(-1).length,2);
 assert.deepEqual(await snapshot(),afterRetire);assert.deepEqual((await bucket.list()).objects,[]);assert.deepEqual(outgoing,[]);
 for(const result of [expected,retired])for(const forbidden of ['url','publicId','bindingId','ownerId','entitled','active','payment','canShare','canRename'])assert.equal(Object.hasOwn(result,forbidden),false);
 t.diagnostic('Actual mounted native owner .test reservation GET only; default-off, foreign/private context, cross-site/origin and method/query denial, no guest URL or Customer mutation; existing synthetic retire readback preserves all other state.');
});