import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {randomBytes} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {resolve} from 'node:path';
import {build} from 'esbuild';
import {readAuthEmail} from '../workers/application/auth-email.mjs';
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
import {emptyNaaduFormalV8Draft,normalizeNaaduFormalV8Draft} from '../workers/shared/naadu-formal-v8.mjs';
import {recordNaaduFormalReview,prepareReviewedNaaduFormalSnapshot,validateFrozenNaaduFormalReview} from '../workers/application/formal-invitation-review.mjs';
import {commitReviewedNaaduFormalRevision} from '../workers/application/formal-invitation-freeze.mjs';

const owner='fictional-owner',other='fictional-other',trusted={localReviewEnabled:true};
const unavailable={state:'review-unavailable'};
const request=(id,expectedDraftVersion=1,actorId=owner)=>({actorId,invitationId:id,expectedDraftVersion});
const run=(db,q,...args)=>db.prepare(q).bind(...args).run();
const first=(db,q,...args)=>db.prepare(q).bind(...args).first();
const count=async db=>(await first(db,'SELECT count(*) AS n FROM revisions')).n;
const draftFor=id=>normalizeNaaduFormalV8Draft({...emptyNaaduFormalV8Draft(),title:'Fictional review and freeze',
 sections:[{id:'formal-section',type:'text',enabled:true,title:'Fictional hosts',text:'Our fictional invitation'}],
 ceremonies:[{id:'function-one',enabled:true,title:'Fictional ceremony',date:'2026-12-29',time:'12:00',timeZone:'Asia/Kolkata',venue:'First fictional venue'}],
 formalBindings:[{kind:'formal-invitation',version:1,sectionId:'formal-section',parties:[{name:'Fictional host',role:'Host',honorific:''}],functionIds:['function-one']}]
 },{projectId:id});

async function fixture(t){
 const outgoing=[],mf=new Miniflare(convertV4MiniflareOptions({workers:[
  {name:'formal-freeze',compatibilityDate:'2026-12-10',modules:true,script:'export default {fetch(){return new Response(null,{status:404})}}',d1Databases:['DB'],outboundService:'deny'},
  {name:'deny',compatibilityDate:'2026-12-10',modules:true,script:'export default {fetch(request,env){return env.RECORD.fetch(request)}}',serviceBindings:{RECORD(request){outgoing.push(new URL(request.url).hostname);return new Response(null,{status:502})}}}
 ]}));t.after(async()=>{await mf.dispose();assert.deepEqual(outgoing,[])});
 const db=await mf.getD1Database('DB','formal-freeze');
 for(const path of ['0001_auth.sql','0002_invitations.sql']){
  const sql=await readFile(new URL('../workers/application/migrations/'+path,import.meta.url),'utf8');
  await db.batch(sql.replace(/^\s*--.*$/gm,'').split(';').map(s=>s.trim()).filter(Boolean).map(s=>db.prepare(s)));
 }
 const sql=await readFile(new URL('../workers/application/optional-migrations/formal-invitation-review/0001.sql',import.meta.url),'utf8');
 await db.batch(sql.split(/^-- @statement\s*$/m).slice(1).map(s=>s.replace(/^\s*--.*$/gm,'').trim()).filter(Boolean).map(s=>db.prepare(s)));
 const now=Date.now()-1000;
 for(const id of [owner,other])await run(db,'INSERT INTO user(id,name,email,emailVerified,createdAt,updatedAt) VALUES(?,?,?,?,?,?)',id,'Fictional host',id+'@example.invalid',1,now,now);
 const env={APP_ENV:'development',AUTH_LOCAL_DEV:'true',APP_ORIGIN:'https://localhost:8788',DB:db};
 const seed=async(id,draft=draftFor(id))=>{
  await run(db,'INSERT INTO invitations(id,owner_id,public_id,template_id,draft,created_at,updated_at) VALUES(?,?,?,?,?,?,?)',id,owner,'public-'+id,'naadu',JSON.stringify(draft),now,now);
  return draft;
 };
 const save=async(id,draft,previous=1)=>{
  assert.equal((await run(db,'UPDATE invitations SET draft=?,draft_version=draft_version+1,updated_at=? WHERE id=? AND owner_id=? AND draft_version=?',JSON.stringify(draft),Date.now(),id,owner,previous)).meta.changes,1);
 };
 const prepare=async(id,version=1)=>{
  const req=request(id,version),result=await prepareReviewedNaaduFormalSnapshot(env,req,trusted);
  assert.ok(['reviewed','not-required'].includes(result.state),result.state);
  return {...req,expectedSnapshotJson:JSON.stringify(result.snapshot)};
 };
 const review=async(id,version=1)=>{
  assert.equal((await recordNaaduFormalReview(env,request(id,version),trusted)).state,'review-recorded');
  return prepare(id,version);
 };
 return {db,env,seed,save,prepare,review};
}
function raceStore(db,{before,after}){
 let raced=false;
 return {prepare(sql){const p=db.prepare(sql);return {bind(...params){const b=p.bind(...params);return {
  first:()=>b.first(),
  async run(){
   if(raced||!sql.startsWith('INSERT INTO revisions'))return b.run();
   raced=true;if(before)await before();const result=await b.run();if(after)await after();return result;
  }
 }}}}};
}

test('exact private reviewed version freezes once; any edit requires new review and old historical bytes remain immutable',async t=>{
 const f=await fixture(t),id='formal-freeze-one',draft=await f.seed(id),r=request(id);
 assert.deepEqual(await commitReviewedNaaduFormalRevision(f.env,{...r,expectedSnapshotJson:'{}'},trusted),{state:'needs-review'});
 assert.equal(await count(f.db),0);
 const preflight=await f.review(id);
 for(const [env,req,flag] of [
  [f.env,preflight,undefined],[f.env,preflight,{localReviewEnabled:false}],
  [{...f.env,APP_ENV:'production'},preflight,trusted],[{...f.env,APP_ORIGIN:'http://localhost:8788'},preflight,trusted],
  [f.env,{...preflight,actorId:other},trusted],[f.env,{...preflight,expectedDraftVersion:2},trusted],
  [f.env,{...preflight,expectedSnapshotJson:'{}'},trusted],[f.env,{...preflight,actor:'client-supplied-extra'},trusted],
 ])assert.deepEqual(await commitReviewedNaaduFormalRevision(env,req,flag),unavailable);
 assert.equal(await count(f.db),0);
 const frozen=await commitReviewedNaaduFormalRevision(f.env,preflight,trusted);
 assert.equal(frozen.state,'frozen');assert.equal(frozen.replayed,false);
 assert.equal(frozen.revision.invitation_id,id);assert.equal(frozen.revision.draft_version,1);
 assert.equal(frozen.revision.snapshot,preflight.expectedSnapshotJson);
 assert.equal((await validateFrozenNaaduFormalReview(JSON.parse(frozen.revision.snapshot),{projectId:id,draftVersion:1})).state,'reviewed');
 assert.deepEqual(await commitReviewedNaaduFormalRevision(f.env,preflight,trusted),{...frozen,replayed:true});
 const changed={...draft,ceremonies:draft.ceremonies.map(c=>({...c,venue:'Second fictional venue'}))};
 await f.save(id,changed);
 assert.deepEqual(await commitReviewedNaaduFormalRevision(f.env,preflight,trusted),unavailable);
 assert.deepEqual(await commitReviewedNaaduFormalRevision(f.env,{...request(id,2),expectedSnapshotJson:'{}'},trusted),{state:'needs-review'});
 const next=await f.review(id,2),nextFrozen=await commitReviewedNaaduFormalRevision(f.env,next,trusted);
 assert.equal(nextFrozen.state,'frozen');assert.notEqual(nextFrozen.revision.id,frozen.revision.id);
 assert.equal(nextFrozen.revision.draft_version,2);
 assert.deepEqual(await first(f.db,'SELECT * FROM revisions WHERE id=?',frozen.revision.id),frozen.revision);
 assert.equal((await validateFrozenNaaduFormalReview(JSON.parse(frozen.revision.snapshot),{projectId:id,draftVersion:1})).state,'reviewed');
 assert.equal(await count(f.db),2);
});

test('optional hidden/absent formal freezes with no proof; incomplete and wrong historic pin or conflicting revision hold',async t=>{
 const f=await fixture(t),hiddenId='formal-hidden-freeze',d=draftFor(hiddenId),hidden={...d,sections:d.sections.map(s=>({...s,enabled:false}))};
 await f.seed(hiddenId,hidden);
 const hiddenInput=await f.prepare(hiddenId),hiddenFrozen=await commitReviewedNaaduFormalRevision(f.env,hiddenInput,trusted);
 assert.equal(hiddenFrozen.state,'frozen');assert.ok(!Object.hasOwn(JSON.parse(hiddenFrozen.revision.snapshot),'_formalReview'));
 assert.equal((await validateFrozenNaaduFormalReview(JSON.parse(hiddenFrozen.revision.snapshot),{projectId:hiddenId,draftVersion:1})).state,'not-required');
 assert.equal((await first(f.db,'SELECT count(*) n FROM formal_invitation_reviews WHERE invitation_id=?',hiddenId)).n,0);
 const absentId='formal-absent-freeze';await f.seed(absentId,{...emptyNaaduFormalV8Draft(),title:'Ordinary fictional Naadu'});
 assert.equal((await commitReviewedNaaduFormalRevision(f.env,await f.prepare(absentId),trusted)).state,'frozen');
 const incompleteId='formal-incomplete-freeze',incomplete={...draftFor(incompleteId),ceremonies:[]};
 await f.seed(incompleteId,incomplete);
 assert.deepEqual(await commitReviewedNaaduFormalRevision(f.env,{...request(incompleteId),expectedSnapshotJson:'{}'},trusted),{state:'needs-edit'});
 const wrongPinId='formal-wrong-history';const wrongPin=draftFor(wrongPinId);await f.seed(wrongPinId,wrongPin);await f.save(wrongPinId,wrongPin);
 await run(f.db,'INSERT INTO revisions(id,invitation_id,draft_version,snapshot,created_at) VALUES(?,?,?,?,?)','fictional-revision-v1',wrongPinId,1,JSON.stringify({...wrongPin,_versions:{schema:1,template:1,renderer:1}}),Date.now());
 assert.deepEqual(await commitReviewedNaaduFormalRevision(f.env,await f.review(wrongPinId,2),trusted),unavailable);
 const conflictId='formal-conflicting-revision';const conflictDraft=await f.seed(conflictId),conflictInput=await f.review(conflictId);
 await run(f.db,'INSERT INTO revisions(id,invitation_id,draft_version,snapshot,created_at) VALUES(?,?,?,?,?)','fictional-conflict-revision',conflictId,1,JSON.stringify(conflictDraft),Date.now());
 assert.deepEqual(await commitReviewedNaaduFormalRevision(f.env,conflictInput,trusted),unavailable);
 assert.equal((await first(f.db,'SELECT snapshot FROM revisions WHERE id=?','fictional-conflict-revision')).snapshot,JSON.stringify(conflictDraft));
 assert.equal(await count(f.db),4);
});

test('atomic freeze rechecks exact current owner, raw bytes, version, current verification and receipt immediately before insert',async t=>{
 const f=await fixture(t);
 const cases=[
  ['formal-freeze-race-version',async(id,draft)=>f.save(id,{...draft,description:'Competing fictional draft'})],
  ['formal-freeze-race-bytes',async(id,draft)=>run(f.db,'UPDATE invitations SET draft=? WHERE id=?',JSON.stringify({...draft,description:'Changed raw bytes without CAS, defensive fixture'}),id)],
  ['formal-freeze-race-owner',async(id)=>run(f.db,'UPDATE invitations SET owner_id=? WHERE id=?',other,id)],
  ['formal-freeze-race-verification',async()=>run(f.db,'UPDATE user SET emailVerified=0 WHERE id=?',owner)],
  ['formal-freeze-race-receipt',async(id)=>run(f.db,'DELETE FROM formal_invitation_reviews WHERE invitation_id=?',id)]
 ];
 for(const [id,change] of cases){
  // Restore fictional verification only to initialize the next independent
  // case; no real role or retention operation.
  await run(f.db,'UPDATE user SET emailVerified=1 WHERE id=?',owner);
  const draft=await f.seed(id),preflight=await f.review(id);let raced=0;
  const env={...f.env,DB:raceStore(f.db,{before:async()=>{raced++;await change(id,draft)}})};
  assert.deepEqual(await commitReviewedNaaduFormalRevision(env,preflight,trusted),unavailable);
  assert.equal(raced,1);assert.equal(await count(f.db),0);
 }
 // Optional no-review branch also requires no conflicting old receipt for
 // that exact version, even defensive same-version content corruption.
 const hiddenId='formal-freeze-hidden-conflict',d=await f.seed(hiddenId);await f.review(hiddenId);
 const hidden={...d,sections:d.sections.map(s=>({...s,enabled:false}))};
 await run(f.db,'UPDATE invitations SET draft=? WHERE id=?',JSON.stringify(hidden),hiddenId);
 assert.deepEqual(await commitReviewedNaaduFormalRevision(f.env,await f.prepare(hiddenId),trusted),unavailable);
 assert.equal(await count(f.db),0);
});

test('concurrent identical preflights create one revision; edit after insertion does not certify stale current result',async t=>{
 const f=await fixture(t),id='formal-freeze-concurrent';await f.seed(id);
 const preflight=await f.review(id),results=await Promise.all([commitReviewedNaaduFormalRevision(f.env,preflight,trusted),commitReviewedNaaduFormalRevision(f.env,preflight,trusted)]);
 assert.ok(results.every(r=>r.state==='frozen'));
 assert.deepEqual(results.map(r=>r.replayed).sort(),[false,true]);
 assert.equal(new Set(results.map(r=>r.revision.id)).size,1);assert.equal(await count(f.db),1);
 const lateId='formal-freeze-late-save',draft=await f.seed(lateId),late=await f.review(lateId);
 let raced=0;
 const env={...f.env,DB:raceStore(f.db,{after:async()=>{raced++;await f.save(lateId,{...draft,description:'Later accepted fictional save'})}})};
 assert.deepEqual(await commitReviewedNaaduFormalRevision(env,late,trusted),unavailable);
 assert.equal(raced,1);assert.equal(await count(f.db),2);
 const prior=await first(f.db,'SELECT * FROM revisions WHERE invitation_id=?',lateId);
 assert.equal(prior.snapshot,late.expectedSnapshotJson);
 assert.equal((await validateFrozenNaaduFormalReview(JSON.parse(prior.snapshot),{projectId:lateId,draftVersion:1})).state,'reviewed');
 assert.deepEqual(await commitReviewedNaaduFormalRevision(f.env,{...request(lateId,2),expectedSnapshotJson:'{}'},trusted),{state:'needs-review'});
 assert.deepEqual(await (await f.db.prepare('PRAGMA foreign_key_check').all()).results,[]);
});


// Actual ordinary verified-owner session and canonical V8 save/review routes.
// Every account and draft is invented, and the independent no-egress fixture
// rejects all outbound; external create/order/publication calls are negative
// only and must never create a grant, order, job or private revision.
test('actual local verified host reviews exact saved V8 version, stale/current status and external action holds',{timeout:150000},async t=>{
 const root=fileURLToPath(new URL('../',import.meta.url)),origin='https://localhost:8788';
 const common={APP_ORIGIN:origin,APP_ENV:'development',AUTH_LOCAL_DEV:'true',AUTH_EMAIL_MODE:'capture',
  BETTER_AUTH_SECRET:randomBytes(36).toString('hex'),AUTH_EMAIL_OUTBOX_KEY:randomBytes(36).toString('hex')};
 const release=JSON.stringify({version:8,approvalRef:'fictional-review-local-only',effectiveAt:1,templates:['naadu']});
 // Native route fixture only: when explicitly armed from the direct test,
 // interpose one accepted ordinary same-session CAS save at the receipt-read
 // boundary. Every auth and save still runs the actual existing app on D1.
 const fixtureSource=`
 import {createApp} from './workers/application/index.mjs';
 const app=createApp();let pending=null;
 export default {async fetch(req,env,ctx){
  const path=new URL(req.url).pathname;
  if(path==='/__fixture/review-read-race'&&req.method==='POST'){
   pending=await req.json();return Response.json({armed:true});
  }
  if(!pending||req.method!=='GET'||path!=='/api/invitations/'+pending.id+'/formal-review')
   return app.fetch(req,env,ctx);
  const db=new Proxy(env.DB,{get(target,key){
   if(key!=='prepare'){const value=Reflect.get(target,key,target);return typeof value==='function'?value.bind(target):value;}
   return sql=>{
    const p=target.prepare(sql);
    if(!sql.startsWith('SELECT q.* FROM formal_invitation_reviews q'))return p;
    return {bind(...args){
     const b=p.bind(...args);
     return {async first(...opts){
      if(pending){
       const change=pending;pending=null;
       const saved=await app.fetch(new Request(env.APP_ORIGIN+'/api/invitations/'+change.id,{
        method:'PUT',headers:{Cookie:req.headers.get('cookie')||'',Origin:env.APP_ORIGIN,'Content-Type':'application/json'},
        body:JSON.stringify({version:change.version,draft:change.draft})
       }),env,ctx);
       if(saved.status!==200)throw Error('fictional concurrent ordinary CAS failed');
       await saved.text();
      }
      return b.first(...opts);
     }};
    }};
   };
  }});
  return app.fetch(req,{...env,DB:db},ctx);
 }};`;
 const {outputFiles}=await build({stdin:{contents:fixtureSource,resolveDir:root},bundle:true,write:false,platform:'browser',format:'esm',conditions:['workerd','worker','module'],external:['node:*','cloudflare:*']});
 const outbound=[];
 const spec=(name,bindings)=>({name,compatibilityDate:'2026-12-10',compatibilityFlags:['nodejs_compat'],
  modules:[{type:'ESModule',path:'application.mjs',contents:outputFiles[0].text}],bindings,d1Databases:{DB:'formal-review-native'},
  r2Buckets:{DRAFTS:'formal-review-owned',PUBLISHED_HTML:'formal-review-live',PUBLIC_ASSETS:'formal-review-assets'},outboundService:'no-egress'});
 const mf=new Miniflare(convertV4MiniflareOptions({workers:[
  spec('formal-review-on',{...common,INVITATION_FORMAL_NAADU_RELEASE:release}),spec('formal-review-off',common),
  {name:'no-egress',compatibilityDate:'2026-12-10',modules:true,script:'export default {fetch(request,env){return env.DENY.fetch(request)}}',
   serviceBindings:{DENY(request){outbound.push(new URL(request.url).hostname);return new Response(null,{status:502})}}}
 ]}));t.after(async()=>{await mf.dispose();assert.deepEqual(outbound,[])});
 const on=await mf.getWorker('formal-review-on'),off=await mf.getWorker('formal-review-off'),db=await mf.getD1Database('DB','formal-review-on');
 for(const file of ['0001_auth.sql','0002_invitations.sql','0003_payments.sql','0004_publication.sql']){
  const sql=await readFile(resolve(root,'workers/application/migrations',file),'utf8');
  await db.batch(sql.replace(/^\s*--.*$/gm,'').split(';').map(x=>x.trim()).filter(Boolean).map(x=>db.prepare(x)));
 }
 const migration=await readFile(resolve(root,'workers/application/optional-migrations/formal-invitation-review/0001.sql'),'utf8');
 await db.batch(migration.split(/^-- @statement\s*$/m).slice(1).map(x=>x.replace(/^\s*--.*$/gm,'').trim()).filter(Boolean).map(x=>db.prepare(x)));
 let cookie='';
 const send=(worker,path,method='GET',data,options={})=>worker.fetch((options.requestOrigin??origin)+path,{method,redirect:'manual',
  headers:{Origin:options.headerOrigin??origin,...((options.cookie??cookie)?{Cookie:options.cookie??cookie}:{}),...(data===undefined?{}:{'Content-Type':'application/json'})},...(data===undefined?{}:{body:JSON.stringify(data)})});
 const json=async(response,status)=>{assert.equal(response.status,status,await response.clone().text());return response.json()};
 const account=async tag=>{
  cookie='';const email='fictional-formal-review-'+tag+'@example.invalid',password='Fictional-'+randomBytes(20).toString('hex');
  await json(await send(on,'/api/auth/sign-up/email','POST',{name:'Fictional review host '+tag,email,password}),200);
  const outbox=await db.prepare("SELECT * FROM auth_email_outbox WHERE purpose='verify' ORDER BY created_at DESC LIMIT 1").first();
  const mail=await readAuthEmail(common,outbox);assert.equal(mail.email,email);assert.equal(new URL(mail.url).origin,origin);
  const verified=await on.fetch(mail.url,{redirect:'manual'});assert.ok([302,303].includes(verified.status));await verified.body?.cancel();
  const signed=await send(on,'/api/auth/sign-in/email','POST',{email,password});
  cookie=signed.headers.getSetCookie().find(x=>x.startsWith('__Secure-better-auth.session_token=')).split(';')[0];
  await json(signed,200);
  const identity=(await json(await send(on,'/api/auth/get-session'),200)).user;assert.equal(identity.emailVerified,true);
  return {cookie,id:identity.id};
 };
 const host=await account('host');
 const route=id=>'/api/invitations/'+id,reviewRoute=id=>route(id)+'/formal-review';
 const old=await json(await send(off,'/api/invitations','POST',{templateId:'naadu'}),201);
 assert.equal((await send(on,reviewRoute(old.id)+'?draftVersion='+old.version)).status,404);
 const created=await json(await send(on,'/api/invitations','POST',{templateId:'naadu'}),201);
 assert.deepEqual(created.draft,emptyNaaduFormalV8Draft());
 const path=reviewRoute(created.id);
 const status=async(v,state,worker=on)=>{const r=await send(worker,path+'?draftVersion='+v);assert.match(r.headers.get('Cache-Control'),/no-store/);assert.deepEqual(await json(r,200),{state,draftVersion:v})};
 const review=async(v)=>json(await send(on,path,'POST',{draftVersion:v}),200);
 const saveDraft=async(v,draft)=>json(await send(on,route(created.id),'PUT',{version:v,draft}),200);
 await status(created.version,'not-required');assert.deepEqual(await review(created.version),{state:'not-required',draftVersion:created.version});
 assert.equal(await (await db.prepare('SELECT count(*) n FROM formal_invitation_reviews').first()).n,0);
 const draft=draftFor(created.id),saved=await saveDraft(created.version,draft);assert.equal(saved.version,created.version+1);
 assert.deepEqual(saved.draft,draft);await status(saved.version,'needs-review');
 // Disabled, malformed, stale, wrong-origin and signed-out requests are not
 // a review. Test mutation Origin remains same even on wrong actual URL.
 assert.equal((await send(off,path+'?draftVersion='+saved.version)).status,404);
 assert.equal((await send(off,path,'POST',{draftVersion:saved.version})).status,404);
 assert.equal((await send(on,path+'?draftVersion='+saved.version+'&extra=1')).status,400);
 assert.equal((await send(on,path+'?draftVersion='+saved.version+'&draftVersion='+saved.version)).status,400);
 assert.equal((await send(on,path+'?draftVersion=00')).status,400);
 assert.equal((await send(on,path,'POST',{draftVersion:saved.version,marker:'0'.repeat(64)})).status,400);
 assert.equal((await send(on,path,'POST',{draftVersion:saved.version,actorId:host.id})).status,400);
 assert.equal((await send(on,path+'?extra=1','POST',{draftVersion:saved.version})).status,400);
 assert.equal((await send(on,path+'?draftVersion='+created.version)).status,409);
 assert.equal((await send(on,path,'POST',{draftVersion:created.version})).status,409);
 assert.equal((await send(on,path,'POST',{draftVersion:saved.version},{headerOrigin:'https://fictional-wrong.invalid'})).status,403);
 const wrong=await send(on,path,'POST',{draftVersion:saved.version},{requestOrigin:'https://localhost:8790'});
 assert.ok([401,404].includes(wrong.status));await wrong.body?.cancel();
 assert.equal((await send(on,path,'POST',{draftVersion:saved.version},{cookie:''})).status,401);
 assert.equal(await (await db.prepare('SELECT count(*) n FROM formal_invitation_reviews').first()).n,0);
 const received=await review(saved.version);
 assert.equal(received.state,'review-recorded');assert.equal(received.draftVersion,saved.version);assert.equal(received.replayed,false);
 assert.deepEqual(Object.keys(received).sort(),['draftVersion','receiptId','replayed','state']);
 assert.match(received.receiptId,/^[a-f0-9-]{36}$/);
 assert.deepEqual(await review(saved.version),{...received,replayed:true});await status(saved.version,'reviewed');
 const stored=await first(db,'SELECT * FROM formal_invitation_reviews WHERE receipt_id=?',received.receiptId);
 assert.equal(stored.owner_id,host.id);assert.equal(stored.invitation_id,created.id);assert.equal(stored.draft_version,saved.version);
 assert.ok(stored.markers_json);
 // An actual ordinary canonical venue CAS is accepted between computing
 // the old review markers and reading its receipt. The response must not
 // certify the old version as current. The new version still needs review.
 const changed={...saved.draft,ceremonies:saved.draft.ceremonies.map(c=>({...c,venue:'Second fictional venue'}))};
 assert.deepEqual(await json(await send(on,'/__fixture/review-read-race','POST',{id:created.id,version:saved.version,draft:changed}),200),{armed:true});
 const racing=await send(on,path+'?draftVersion='+saved.version);
 assert.equal(racing.status,409,await racing.clone().text());
 const saved2=await json(await send(on,route(created.id)),200);
 assert.equal(saved2.version,saved.version+1);assert.deepEqual(saved2.draft,changed);
 assert.equal((await send(on,path+'?draftVersion='+saved.version)).status,409);
 assert.equal((await first(db,'SELECT count(*) n FROM formal_invitation_reviews')).n,1);
 await status(saved2.version,'needs-review');
 const next=await review(saved2.version);assert.equal(next.state,'review-recorded');assert.notEqual(next.receiptId,received.receiptId);
 assert.deepEqual(await first(db,'SELECT * FROM formal_invitation_reviews WHERE receipt_id=?',received.receiptId),stored);
 await status(saved2.version,'reviewed');
 const hidden=await saveDraft(saved2.version,{...saved2.draft,sections:saved2.draft.sections.map(s=>({...s,enabled:false}))});
 await status(hidden.version,'not-required');assert.deepEqual(await review(hidden.version),{state:'not-required',draftVersion:hidden.version});
 const incomplete=await saveDraft(hidden.version,{...hidden.draft,sections:hidden.draft.sections.map(s=>({...s,enabled:true,text:''}))});
 await status(incomplete.version,'needs-edit');assert.deepEqual(await review(incomplete.version),{state:'needs-edit',draftVersion:incomplete.version});
 assert.equal((await first(db,'SELECT count(*) n FROM formal_invitation_reviews')).n,2);
 const foreign=await account('other');assert.notEqual(foreign.id,host.id);
 assert.equal((await send(on,path+'?draftVersion='+incomplete.version)).status,404);
 assert.equal((await send(on,path,'POST',{draftVersion:incomplete.version})).status,404);
 cookie=host.cookie;
 // Actual external POST paths remain explicitly held in this local phase,
 // with no actual checkout, share grant, publish or retry action.
 for(const action of ['previews','orders','publish','publication']){
  const res=await send(on,route(created.id)+'/'+action,'POST',{});
  assert.equal(res.status,409);await res.body?.cancel();
 }
 for(const table of ['preview_grants','payment_orders','publication_jobs','publication_live','revisions']){
  assert.equal((await first(db,'SELECT count(*) n FROM '+table)).n,0,table);
 }
 assert.equal((await first(db,'SELECT count(*) n FROM formal_invitation_reviews')).n,2);
 assert.deepEqual(await (await db.prepare('PRAGMA foreign_key_check').all()).results,[]);assert.deepEqual(outbound,[]);
});
