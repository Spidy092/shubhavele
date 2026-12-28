import test from 'node:test';
import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {build} from 'esbuild';
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
import {readAuthEmail} from '../workers/application/auth-email.mjs';

const root=fileURLToPath(new URL('..',import.meta.url));
const origin='https://127.0.0.1:48747';
const path='/api/project-association-requests';
const tuple={studioId:'fictional-studio',clientId:'fictional-client',projectId:'fictional-project',intentKey:'fictional-intent-one'};
async function bundle(entry){
 const {outputFiles}=await build({entryPoints:[root+entry],bundle:true,write:false,platform:'browser',
  format:'esm',conditions:['workerd','worker','module'],external:['node:*','cloudflare:*']});
 return outputFiles[0].text;
}
async function apply(db,path){
 const sql=await readFile(new URL('../'+path,import.meta.url),'utf8');
 let statement='',trigger=false;
 for(const line of sql.split(/\r?\n/)){
  const s=line.trim();if(!s||s.startsWith('--'))continue;
  statement+=line+'\n';if(/^CREATE TRIGGER\b/i.test(s))trigger=true;
  if(s.endsWith(';')&&(!trigger||/\bEND;$/i.test(s))){await db.prepare(statement).run();statement='';trigger=false;}
 }
 assert.equal(statement,'');
}
async function fixture(t,{studioEnabled=true,appEnabled=true,binding=true,associationSchema=true}={}){
 const appVars={APP_ORIGIN:origin,APP_ENV:'development',AUTH_LOCAL_DEV:'true',AUTH_EMAIL_MODE:'capture',
  AUTH_EMAIL_OUTBOX_KEY:randomBytes(36).toString('hex'),BETTER_AUTH_SECRET:randomBytes(36).toString('hex'),
  ...(appEnabled?{APP_PROJECT_ASSOCIATION_LOCAL:'enabled'}:{})};
 const [appBundle,studioBundle]=await Promise.all([bundle('workers/application/project-association-local-entry.mjs'),bundle('studio-source/service/project-association-local-entry.mjs')]);
 const outbound=[];
 const m=new Miniflare(convertV4MiniflareOptions({host:'127.0.0.1',workers:[
  {name:'app',compatibilityDate:'2026-12-10',compatibilityFlags:['nodejs_compat'],modules:[{type:'ESModule',path:'index.mjs',contents:appBundle}],
   bindings:appVars,d1Databases:['DB'],r2Buckets:['DRAFTS'],outboundService:'offline'},
  {name:'studio',compatibilityDate:'2026-12-10',compatibilityFlags:['nodejs_compat'],modules:[{type:'ESModule',path:'index.mjs',contents:studioBundle}],
   d1Databases:['DB'],outboundService:'offline',
   bindings:{AUTH_ORIGIN:origin,AUTH_LOCAL_DEV:'true',STUDIO_ENV:'isolated-local',...(studioEnabled?{STUDIO_PROJECT_ASSOCIATION_LOCAL:'enabled'}:{})},
   serviceBindings:{IDENTITY:'app',...(binding?{PROJECT_ASSOCIATION:{name:'app',entrypoint:'StudioProjectAssociationEntrypoint'}}:{})}},
  {name:'offline',compatibilityDate:'2026-12-10',modules:true,script:'export default {fetch(request,env){return env.RECORD.fetch(request)}}',
   serviceBindings:{RECORD(req){outbound.push(new URL(req.url).hostname);return new Response(null,{status:503});}}}
 ]}));
 t.after(async()=>{await m.dispose();assert.deepEqual(outbound,[]);});
 const appDB=await m.getD1Database('DB','app'),studioDB=await m.getD1Database('DB','studio');
 const app=await m.getWorker('app'),studio=await m.getWorker('studio');
 for(const file of ['migrations/0001_auth.sql','migrations/0002_invitations.sql',...(associationSchema?['optional-migrations/project-invitation-associations/0001.sql']:[])])
  await apply(appDB,'workers/application/'+file);
 // Actual inert core metadata only; no activation/role operation.
 const core=await readFile(new URL('../studio-source/service/migrations/0001_photo_studio.sql',import.meta.url),'utf8');
 for(const table of ['photo_studios','photo_studio_memberships','photo_clients','photo_projects']){
  const defs=[...core.matchAll(new RegExp('^CREATE TABLE '+table+' \\([\\s\\S]*?^\\);','gm'))];
  assert.equal(defs.length,1);await studioDB.prepare(defs[0][0]).run();
 }
 const review=await readFile(new URL('../studio-source/service/migrations/0002_private_review.sql',import.meta.url),'utf8');
 const operator=review.match(/^CREATE TABLE photo_team_operators \([^\n]+\);$/m);
 assert.ok(operator);await studioDB.prepare(operator[0]).run();
 function call(worker,url,{cookie,method='GET',data,headers={}}={}){
  const u=new URL(url,origin);assert.equal(u.origin,origin);
  return worker.fetch(u,{method,redirect:'manual',headers:{...(cookie?{cookie}:{}),...(['GET','HEAD'].includes(method)?{}:{origin}),
   ...(data?{'content-type':'application/json'}:{}),...headers},...(data?{body:JSON.stringify(data)}:{})});
 }
 const appCall=(url,opts)=>call(app,url,opts),studioCall=(url,opts)=>call(studio,url,opts);
 const json=async(response,status)=>{const value=await response.json();assert.equal(response.status,status,JSON.stringify(value));return value;};
 async function verifiedAccount(label){
  const email=label+'@example.invalid',password='Fictional passphrase '+randomBytes(12).toString('hex');
  const registered=await json(await appCall('/api/auth/sign-up/email',{method:'POST',data:{name:'Fictional '+label,email,password}}),200);
  const captured=await appDB.prepare("SELECT * FROM auth_email_outbox WHERE purpose='verify' AND ciphertext IS NOT NULL").all();
  const mail=(await Promise.all(captured.results.map(row=>readAuthEmail(appVars,row)))).find(row=>row.email===email);
  assert.ok(mail);assert.ok([302,303].includes((await appCall(mail.url)).status));
  const login=await appCall('/api/auth/sign-in/email',{method:'POST',data:{email,password}});
  const session=login.headers.getSetCookie().find(row=>/^(?:__Secure-)?better-auth\.session_token=/.test(row));
  assert.ok(session);await json(login,200);return {id:registered.user.id,cookie:session.split(';')[0]};
 }
 async function seed(owner){
  const stamp='2000-01-01T00:00:00Z',put=(sql,...args)=>studioDB.prepare(sql).bind(...args).run();
  await put('INSERT INTO photo_studios VALUES(?,?,?,?,?,?)',tuple.studioId,'Fictional Studio','inert-fixture-reference',owner,'fixture',stamp);
  await put('INSERT INTO photo_studio_memberships VALUES(?,?,?,?,?)',tuple.studioId,owner,1,'fixture',stamp);
  await put('INSERT INTO photo_clients VALUES(?,?,?,?)',tuple.clientId,tuple.studioId,'Fictional client',stamp);
  await put('INSERT INTO photo_clients VALUES(?,?,?,?)','fictional-other-client',tuple.studioId,'Fictional other',stamp);
  await put('INSERT INTO photo_projects VALUES(?,?,?,?,?)',tuple.projectId,tuple.studioId,tuple.clientId,'Fictional project',stamp);
 }
 const rows=async(db,table)=>(await db.prepare('SELECT * FROM '+table+' ORDER BY 1').all()).results;
 const requests=()=>rows(appDB,'project_invitation_requests'),events=()=>rows(appDB,'project_invitation_events');
 const studioRecords=()=>Promise.all(['photo_studios','photo_studio_memberships','photo_clients','photo_projects'].map(table=>rows(studioDB,table)));
 const request=(cookie,data=tuple,headers={})=>studioCall(path,{method:'POST',cookie,data,headers});
 return {appDB,appCall,studioCall,json,verifiedAccount,seed,requests,events,studioRecords,request};
}
test('verified existing local Studio session creates one unlinked request via genuine named private RPC',{timeout:120000},async t=>{
 const f=await fixture(t),owner=await f.verifiedAccount('request-owner'),other=await f.verifiedAccount('request-other');
 await f.seed(owner.id);const before=await f.studioRecords();
 assert.equal((await f.request(undefined)).status,401);
 assert.equal((await f.request(other.cookie)).status,404);
 assert.equal((await f.request(owner.cookie,{...tuple,clientId:'fictional-other-client'})).status,404);
 assert.equal((await f.request(owner.cookie,{...tuple,verifiedStudioSubject:owner.id})).status,400);
 assert.equal((await f.request(owner.cookie,tuple,{origin:'https://other.example.invalid'})).status,403);
 assert.equal((await f.studioCall(path,{cookie:owner.cookie})).status,404);
 assert.equal((await f.appCall(path,{method:'POST',cookie:owner.cookie,data:tuple})).status,404);
 assert.deepEqual(await f.requests(),[]);
 const firstResponse=await f.request(owner.cookie);
 assert.match(firstResponse.headers.get('cache-control')||'',/no-store/);
 const first=await f.json(firstResponse,201);
 assert.deepEqual(first,{requestId:first.requestId,state:'unlinked',replayed:false,createdAt:first.createdAt});
 assert.match(first.requestId,/^[A-Za-z0-9_-]{1,128}$/);assert.ok(Number.isSafeInteger(first.createdAt));
 assert.deepEqual(await f.json(await f.request(owner.cookie),200),{...first,replayed:true});
 const stored=await f.requests();assert.equal(stored.length,1);const row=stored[0];
 assert.equal(row.id,first.requestId);assert.equal(row.studio_id,tuple.studioId);assert.equal(row.client_id,tuple.clientId);
 assert.equal(row.project_id,tuple.projectId);assert.equal(row.requested_by,owner.id);assert.equal(row.intent_key,tuple.intentKey);
 assert.equal(row.created_at,first.createdAt);assert.ok(row.scope_observed_at<=row.created_at);
 assert.deepEqual(await f.events(),[]);assert.deepEqual(await f.studioRecords(),before);
 assert.equal((await f.appDB.prepare('SELECT count(*) AS n FROM invitations').first()).n,0);
});
test('local gates or named binding absent, no request stored',{timeout:120000},async t=>{
 for(const options of [{studioEnabled:false},{binding:false}]){
  const f=await fixture(t,options);assert.equal((await f.request(undefined)).status,404);assert.deepEqual(await f.requests(),[]);
 }
 const f=await fixture(t,{appEnabled:false}),owner=await f.verifiedAccount('request-off-owner');
 await f.seed(owner.id);assert.equal((await f.request(owner.cookie)).status,409);
 assert.deepEqual(await f.requests(),[]);assert.deepEqual(await f.events(),[]);
});

const capability=path+'/capability';
const search=new URLSearchParams({studioId:tuple.studioId,clientId:tuple.clientId,projectId:tuple.projectId});
const target=capability+'?'+search;
const ctx=owner=>({'x-studio-context':encodeURIComponent(owner.id)});
test('read-only capability reports only verified current tuple and actual local app gate',{timeout:120000},async t=>{
 const f=await fixture(t),owner=await f.verifiedAccount('capability-owner'),other=await f.verifiedAccount('capability-other');
 await f.seed(owner.id);const before=await f.studioRecords();
 const get=(url=target,cookie=owner.cookie,headers=ctx(owner))=>f.studioCall(url,{cookie,headers});
 const positive=await get();assert.equal(positive.status,200);assert.match(positive.headers.get('cache-control')||'',/no-store/);
 assert.deepEqual(await f.json(positive,200),{requestAvailable:true});
 assert.equal((await f.studioCall(target)).status,401);
 assert.equal((await get(target,other.cookie,ctx(other))).status,404);
 assert.equal((await get(target,owner.cookie,{})).status,404);
 assert.equal((await get(target,owner.cookie,ctx(other))).status,403);
 // Existing identity binding rejects an explicit conflicting Origin before the pilot.
 assert.equal((await get(target,owner.cookie,{...ctx(owner),origin:'https://other.example.invalid'})).status,403);
 assert.equal((await get(target+'&studioId='+tuple.studioId)).status,404);
 assert.equal((await get(target+'&actor='+owner.id)).status,404);
 assert.equal((await get(capability+'?studioId='+tuple.studioId+'&projectId='+tuple.projectId)).status,404);
 assert.equal((await get(capability+'?'+new URLSearchParams({...Object.fromEntries(search),clientId:'fictional-other-client'}))).status,404);
 assert.equal((await f.studioCall(target,{cookie:owner.cookie,headers:ctx(owner),method:'POST',data:tuple})).status,404);
 assert.equal((await f.appCall(target,{cookie:owner.cookie,headers:ctx(owner)})).status,404);
 assert.deepEqual(await f.requests(),[]);assert.deepEqual(await f.events(),[]);
 assert.deepEqual(await f.studioRecords(),before);
 assert.equal((await f.appDB.prepare('SELECT count(*) AS n FROM invitations').first()).n,0);
});
test('read-only capability fails closed when app gate, named binding or canonical request schema is absent',{timeout:120000},async t=>{
 for(const options of [{studioEnabled:false},{binding:false},{appEnabled:false},{associationSchema:false}]){
  const f=await fixture(t,options),owner=await f.verifiedAccount('capability-off-owner');await f.seed(owner.id);
  assert.equal((await f.studioCall(target,{cookie:owner.cookie,headers:ctx(owner)})).status,404);
  if(options.associationSchema!==false){assert.deepEqual(await f.requests(),[]);assert.deepEqual(await f.events(),[]);}
  assert.equal((await f.appDB.prepare('SELECT count(*) AS n FROM invitations').first()).n,0);
 }
});

const historicalPath=path+'/receipt';
const knownId='fictional-known-original-receipt';
const knownParams={studioId:tuple.studioId,clientId:tuple.clientId,projectId:tuple.projectId,requestId:knownId};
const historicalTarget=historicalPath+'?'+new URLSearchParams(knownParams);
async function seedOriginalReceipt(f,owner){
 // Pre-recorded fictional historical metadata; this is not a POST, customer
 // consent, current relationship, ownership transfer or permission operation.
 const createdAt=Date.now()-1000;
 await f.appDB.prepare(`INSERT INTO project_invitation_requests
  (id,studio_id,client_id,project_id,intent_key,requested_by,scope_observed_at,created_at)
  VALUES(?,?,?,?,?,?,?,?)`).bind(knownId,tuple.studioId,tuple.clientId,tuple.projectId,'fictional-historical-intent',owner.id,createdAt-1,createdAt).run();
 return createdAt;
}
test('known historical receipt read returns original acknowledgement only under fresh exact owner tuple',{timeout:120000},async t=>{
 const f=await fixture(t),owner=await f.verifiedAccount('receipt-read-owner'),other=await f.verifiedAccount('receipt-read-other');
 await f.seed(owner.id);const createdAt=await seedOriginalReceipt(f,owner);
 // Same exact currently owned tuple but a different original requester is
 // not the owner's historical receipt. Inert fictional pre-record only.
 const otherReceipt='fictional-different-original-requester';
 await f.appDB.prepare(`INSERT INTO project_invitation_requests
  (id,studio_id,client_id,project_id,intent_key,requested_by,scope_observed_at,created_at)
  VALUES(?,?,?,?,?,?,?,?)`).bind(otherReceipt,tuple.studioId,tuple.clientId,tuple.projectId,'fictional-other-historical-intent',other.id,createdAt-1,createdAt).run();
 const before={requests:await f.requests(),events:await f.events(),studio:await f.studioRecords()};
 const read=(target=historicalTarget,cookie=owner.cookie,headers=ctx(owner))=>f.studioCall(target,{cookie,headers});
 const first=await read();assert.equal(first.status,200);assert.match(first.headers.get('cache-control')||'',/no-store/);
 assert.deepEqual(await f.json(first,200),{receipt:{requestId:knownId,initialState:'unlinked',createdAt}});
 assert.deepEqual(await f.json(await read(),200),{receipt:{requestId:knownId,initialState:'unlinked',createdAt}});
 assert.equal((await f.studioCall(historicalTarget)).status,401);
 assert.equal((await read(historicalTarget,other.cookie,ctx(other))).status,404);
 assert.equal((await read(historicalTarget,owner.cookie,{})).status,404);
 assert.equal((await read(historicalTarget,owner.cookie,ctx(other))).status,403);
 assert.equal((await read(historicalTarget,owner.cookie,{...ctx(owner),origin:'https://other.example.invalid'})).status,403);
 for(const params of [{...knownParams,requestId:otherReceipt},{...knownParams,requestId:'unknown-reference'},{...knownParams,clientId:'fictional-other-client'},
   {...knownParams,requestId:'invalid reference'},{studioId:tuple.studioId,clientId:tuple.clientId,projectId:tuple.projectId}]){
  assert.equal((await read(historicalPath+'?'+new URLSearchParams(params))).status,404);
 }
 assert.equal((await read(historicalTarget+'&requestId='+knownId)).status,404);
 assert.equal((await read(historicalTarget+'&actor='+owner.id)).status,404);
 assert.equal((await f.studioCall(historicalTarget,{cookie:owner.cookie,headers:ctx(owner),method:'POST',data:knownParams})).status,404);
 assert.equal((await f.appCall(historicalTarget,{cookie:owner.cookie,headers:ctx(owner)})).status,404);
 assert.deepEqual({requests:await f.requests(),events:await f.events(),studio:await f.studioRecords()},before);
 assert.equal((await f.appDB.prepare('SELECT count(*) AS n FROM invitations').first()).n,0);
});
test('known historical receipt read fails closed with gate/binding/schema absent',{timeout:120000},async t=>{
 for(const options of [{studioEnabled:false},{binding:false},{appEnabled:false},{associationSchema:false}]){
  const f=await fixture(t,options),owner=await f.verifiedAccount('receipt-read-off-owner');await f.seed(owner.id);
  if(options.associationSchema!==false)await seedOriginalReceipt(f,owner);
  const before=options.associationSchema===false?null:{requests:await f.requests(),events:await f.events()};
  assert.equal((await f.studioCall(historicalTarget,{cookie:owner.cookie,headers:ctx(owner)})).status,404);
  if(before)assert.deepEqual({requests:await f.requests(),events:await f.events()},before);
  assert.equal((await f.appDB.prepare('SELECT count(*) AS n FROM invitations').first()).n,0);
 }
});
