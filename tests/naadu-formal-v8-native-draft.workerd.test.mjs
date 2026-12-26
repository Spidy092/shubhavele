import test from 'node:test';
import assert from 'node:assert/strict';
import {randomBytes,randomUUID} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {resolve} from 'node:path';
import {build} from 'esbuild';
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
import {readAuthEmail} from '../workers/application/auth-email.mjs';
import {emptyInvitation} from '../workers/shared/invitations.mjs';
import {NAADU_FORMAL_V8_PINS,NAADU_FORMAL_V8_MANIFEST,emptyNaaduFormalV8Draft,copyNaaduFormalV8Binding} from '../workers/shared/naadu-formal-v8.mjs';
import {formalNaaduLocalReleaseEnabled,currentTemplatePins,compatibleRevisionPins,resolveTemplateVersion} from '../workers/application/template-version.mjs';
import {checkedRevisionDraft,checkedCurrentNaaduFormalDraft,isFormalV8DraftReference} from '../workers/application/pinned-revision.mjs';

const root=fileURLToPath(new URL('../',import.meta.url));
const origin='https://localhost:8788';
const release=JSON.stringify({version:8,approvalRef:'fixture-formal-only',effectiveAt:1,templates:['naadu']});
const env={APP_ENV:'development',APP_ORIGIN:origin,AUTH_LOCAL_DEV:'true',INVITATION_FORMAL_NAADU_RELEASE:release};
const req=new Request(origin+'/api/invitations');
const text=(id,enabled=true)=>({id,type:'text',enabled,title:'Fictional formal title',text:'Fictional wording',imageAssetId:'',imageAlt:'',images:[]});
const ceremony={id:'function-one',enabled:true,title:'Fictional ceremony',date:'2028-02-29',time:'11:10',timeZone:'Asia/Kolkata',venue:'Fictional hall'};
const binding=id=>({kind:'formal-invitation',version:1,sectionId:id,parties:[{name:'Fictional inviting person',role:'Host',honorific:''}],functionIds:['function-one']});

test('proposed formal registry is exact Naadu only and technical local gate is strict; default and old frozen readers remain unchanged',()=>{
 assert.deepEqual(currentTemplatePins('naadu'),{schema:1,template:1,renderer:1});
 assert.deepEqual(resolveTemplateVersion('naadu',8),NAADU_FORMAL_V8_PINS);
 assert.equal(resolveTemplateVersion('classic-ivory',8),null);
 assert.equal(compatibleRevisionPins(emptyNaaduFormalV8Draft()),true);
 assert.equal(compatibleRevisionPins({...emptyNaaduFormalV8Draft(),_versions:{...NAADU_FORMAL_V8_PINS,extra:1}}),false);
 assert.equal(formalNaaduLocalReleaseEnabled(env,req,2,3),true);
 for(const [modified,request,created,at] of [
  [{...env,APP_ENV:'production'},req,2,3],
  [{...env,AUTH_LOCAL_DEV:'false'},req,2,3],
  [{...env,INVITATION_FORMAL_NAADU_RELEASE:undefined},req,2,3],
  [{...env,INVITATION_FORMAL_NAADU_RELEASE:'{}'},req,2,3],
  [{...env,INVITATION_FORMAL_NAADU_RELEASE:JSON.stringify({version:8,approvalRef:'fixture',effectiveAt:4,templates:['naadu']})},req,2,3],
  [{...env,INVITATION_FORMAL_NAADU_RELEASE:JSON.stringify({version:8,approvalRef:'fixture',effectiveAt:1,templates:['naadu','classic-ivory']})},req,2,3],
  [{...env,APP_ORIGIN:origin+'/'},req,2,3],
  [{...env,APP_ORIGIN:'http://localhost:8788'},new Request('http://localhost:8788/'),2,3],
  [{...env,APP_ORIGIN:'https://example.invalid'},new Request('https://example.invalid/'),2,3],
  [env,new Request('https://127.0.0.1:8788/'),2,3],[env,req,4,3]
 ])assert.equal(formalNaaduLocalReleaseEnabled(modified,request,created,at),false);
 for(const version of [1,4]){
  const old={...emptyInvitation('naadu'),_versions:{schema:1,template:version,renderer:version}};
  assert.deepEqual(checkedRevisionDraft(JSON.stringify(old),'naadu'),old);
 }
 const v8=emptyNaaduFormalV8Draft();
 assert.deepEqual(checkedCurrentNaaduFormalDraft(JSON.stringify(v8),'naadu','fictional-project'),v8);
 assert.throws(()=>checkedRevisionDraft(JSON.stringify(v8),'naadu'),/revision_requires_compatible_renderer/);
 assert.throws(()=>checkedRevisionDraft(JSON.stringify({...v8,_versions:{schema:1,template:8,renderer:1}}),'naadu'),/revision_requires_compatible_renderer/);
 assert.throws(()=>checkedCurrentNaaduFormalDraft(JSON.stringify(v8,null,2),'naadu','fictional-project'),/revision_requires_compatible_renderer/);
});

test('actual native own Customer create/claim/current read/CAS formal candidate, explicit gate and legacy preserved; local private preview available only under exact gate',{timeout:150000},async t=>{
 const common={APP_ORIGIN:origin,APP_ENV:'development',AUTH_LOCAL_DEV:'true',AUTH_EMAIL_MODE:'capture',
  BETTER_AUTH_SECRET:randomBytes(36).toString('hex'),AUTH_EMAIL_OUTBOX_KEY:randomBytes(36).toString('hex'),
  INVITATION_NAVIGATION_RELEASE:JSON.stringify({version:4,approvalRef:'fixture-navigation-only',effectiveAt:1,templates:['classic-ivory']})};
 const {outputFiles}=await build({entryPoints:[resolve(root,'workers/application/index.mjs')],bundle:true,write:false,
  platform:'browser',format:'esm',conditions:['workerd','worker','module'],external:['node:*','cloudflare:*']});
 const outbound=[];
 const appSpec=(name,bindings)=>({name,compatibilityDate:'2026-12-10',compatibilityFlags:['nodejs_compat'],
  modules:[{type:'ESModule',path:'application.mjs',contents:outputFiles[0].text}],bindings,d1Databases:{DB:'formal-fixture-db'},
  r2Buckets:{DRAFTS:'formal-owned',PUBLISHED_HTML:'formal-live',PUBLIC_ASSETS:'formal-assets'},outboundService:'no-egress'});
 const runtime=new Miniflare(convertV4MiniflareOptions({workers:[
  appSpec('formal-on',{...common,INVITATION_FORMAL_NAADU_RELEASE:release}),appSpec('formal-off',common),
  {name:'no-egress',compatibilityDate:'2026-12-10',modules:true,
   script:'export default { fetch(request, env) { return env.RECORD.fetch(request); } }',
   serviceBindings:{RECORD(request){outbound.push(new URL(request.url).hostname);return new Response(null,{status:502});}}}
 ]}));
 t.after(async()=>{await runtime.dispose();assert.deepEqual(outbound,[])});
 const on=await runtime.getWorker('formal-on'),off=await runtime.getWorker('formal-off'),db=await runtime.getD1Database('DB','formal-on');
 for(const name of ['0001_auth.sql','0002_invitations.sql','0003_payments.sql','0004_publication.sql']){
  const sql=await readFile(resolve(root,'workers/application/migrations',name),'utf8');
  await db.batch(sql.replace(/^\s*--.*$/gm,'').split(';').map(s=>s.trim()).filter(Boolean).map(s=>db.prepare(s)));
 }
 const json=async(response,status)=>{assert.equal(response.status,status,await response.clone().text());return response.json();};
 let cookie;
 const send=(worker,path,method='GET',data)=>worker.fetch(origin+path,{method,redirect:'manual',
  headers:{origin,...(cookie?{cookie}:{}),...(data===undefined?{}:{'content-type':'application/json'})},...(data===undefined?{}:{body:JSON.stringify(data)})});
 const post=(worker,path,data)=>send(worker,path,'POST',data);
 const email='fictional-formal-customer@example.invalid',password='Fictional-'+randomBytes(20).toString('hex');
 await json(await post(on,'/api/auth/sign-up/email',{name:'Fictional formal owner',email,password}),200);
 const captured=await db.prepare("SELECT * FROM auth_email_outbox WHERE purpose='verify'").first();
 const verification=await readAuthEmail(common,captured);assert.equal(verification.email,email);assert.equal(new URL(verification.url).origin,origin);
 const verified=await on.fetch(verification.url,{redirect:'manual'});assert.ok([302,303].includes(verified.status));await verified.body?.cancel();
 const signed=await post(on,'/api/auth/sign-in/email',{email,password});
 cookie=signed.headers.getSetCookie().find(h=>h.startsWith('__Secure-better-auth.session_token=')).split(';')[0];await json(signed,200);
 const owner=(await json(await send(on,'/api/auth/get-session'),200)).user;assert.equal(owner.emailVerified,true);assert.ok(owner.id);
 const api=id=>'/api/invitations/'+id;
 const get=async(worker,id)=>json(await send(worker,api(id)),200);
 const dbDraft=id=>db.prepare('SELECT draft,draft_version FROM invitations WHERE id=? AND owner_id=?').bind(id,owner.id).first();
 const same=async(id,draft,version)=>{
  const got=await get(on,id),stored=await dbDraft(id);
  assert.deepEqual(got.draft,draft);assert.equal(got.version,version);
  assert.equal(stored.draft,JSON.stringify(draft));assert.equal(stored.draft_version,version);
 };
 const old=await json(await post(off,'/api/invitations',{templateId:'naadu'}),201);
 assert.deepEqual(old.draft,emptyInvitation('naadu'));
 const oldRead=await get(on,old.id);assert.equal(oldRead.formalManifest,undefined);
 const oldAttempt=await json(await send(on,api(old.id),'PUT',{version:old.version,draft:{...old.draft,title:'Fictional legacy retained',_versions:NAADU_FORMAL_V8_PINS,formalBindings:[]}}),200);
 assert.equal(oldAttempt.draft._versions,undefined);assert.equal(oldAttempt.draft.formalBindings,undefined);
 const v4=await json(await post(on,'/api/invitations',{templateId:'classic-ivory'}),201);
 assert.deepEqual(v4.draft._versions,{schema:1,template:4,renderer:4});assert.equal(v4.draft.formalBindings,undefined);
 const v4save=await json(await send(on,api(v4.id),'PUT',{version:v4.version,draft:{...v4.draft,title:'Fictional V4 retained',_versions:NAADU_FORMAL_V8_PINS}}),200);
 assert.deepEqual(v4save.draft._versions,v4.draft._versions);assert.equal((await get(on,v4.id)).formalManifest,undefined);

 const direct=await json(await post(on,'/api/invitations',{templateId:'naadu'}),201);
 assert.deepEqual(direct.draft,emptyNaaduFormalV8Draft());
 const intent={templateId:'naadu',expectedOwnerId:owner.id,createIntentId:randomUUID()};
 const created=await json(await post(on,'/api/invitations/create-intent',intent),201);
 assert.deepEqual(created.draft,emptyNaaduFormalV8Draft());assert.equal(created.createIntentId,intent.createIntentId);
 const replay=await json(await post(off,'/api/invitations/create-intent',intent),200);
 assert.deepEqual(replay,created);
 const localDraftId=randomUUID();
 const claimed=await json(await post(on,'/api/invitations/claim-local',{expectedOwnerId:owner.id,localDraftId,templateId:'naadu',
  draft:{...emptyInvitation('naadu'),title:'Fictional imported ordinary draft',_versions:{schema:1,template:1,renderer:1}}}),201);
 assert.deepEqual(claimed.draft,{...emptyNaaduFormalV8Draft(),title:'Fictional imported ordinary draft'});
 const claimedReplay=await json(await post(off,'/api/invitations/claim-local',{expectedOwnerId:owner.id,localDraftId,templateId:'naadu',
  draft:{...emptyInvitation('naadu'),title:'Fictional stale import'}}),200);
 assert.deepEqual(claimedReplay,claimed);

 const id=created.id;
 let v=created.version,draft=created.draft;
 const detail=await get(on,id);assert.deepEqual(detail.formalManifest,NAADU_FORMAL_V8_MANIFEST);
 assert.deepEqual((await get(off,id)).draft,draft);assert.equal((await get(off,id)).formalManifest,undefined);
 const put=async(next,status=200,worker=on,version=v)=>json(await send(worker,api(id),'PUT',{version,draft:next}),status);
 await put({...draft,title:'Fictional gate off must not persist'},409,off);
 await same(id,draft,v);
 for(const bad of [{...draft,_versions:{schema:1,template:4,renderer:4}},
   {...draft,_formalReview:{receiptId:'fictional-not-authority'}},{...draft,formalBindings:undefined}]){
  await put(bad,400);await same(id,draft,v);
 }
 const save=async next=>{const saved=await put(next);assert.equal(saved.version,++v);draft=saved.draft;await same(id,draft,v);return saved;};
 await save({...draft,title:'Fictional current formal invitation',sections:[text('formal-one')],ceremonies:[ceremony],formalBindings:[binding('formal-one')]});
 const copied=copyNaaduFormalV8Binding(draft.formalBindings[0],'formal-two',{projectId:id});
 await save({...draft,sections:[...draft.sections,text('formal-two',false)],formalBindings:[...draft.formalBindings,copied]});
 assert.equal(draft.sections[1].enabled,false);assert.deepEqual(draft.formalBindings.map(b=>b.sectionId),['formal-one','formal-two']);
 await save({...draft,formalBindings:draft.formalBindings.map(b=>b.sectionId==='formal-two'?{...b,parties:[{name:'Fictional separate copy',role:'',honorific:''}]}:b)});
 assert.equal(draft.formalBindings[0].parties[0].name,'Fictional inviting person');
 const noPair={...draft,formalBindings:draft.formalBindings.filter(b=>b.sectionId!=='formal-two')};
 await put(noPair,400);await same(id,draft,v);
 const stale=await put({...draft,title:'Fictional stale overwrite'},409,on,v-1);
 assert.equal(stale.error,'version_conflict');assert.equal(stale.version,v);assert.deepEqual(stale.draft,draft);
 await same(id,draft,v);
 await save({...draft,sections:draft.sections.filter(s=>s.id!=='formal-two'),formalBindings:draft.formalBindings.filter(b=>b.sectionId!=='formal-two')});
 await save({...draft,ceremonies:[]});assert.deepEqual(draft.formalBindings[0].functionIds,['function-one']);
 await put({...draft,formalBindings:[{...draft.formalBindings[0],functionIds:['never-existing-fictional-id']}]},400);
 await same(id,draft,v);
 await save({...draft,formalBindings:[{...draft.formalBindings[0],functionIds:[]}]});
 // Phase 3 adds only the ordinary gated own private renderer. The phase1
 // pre-mount 409 receipt remains separate; off-gate must still withhold.
 const preview=await send(on,'/preview/'+id+'/');
 assert.equal(preview.status,200);
 const rendered=await preview.text();
 assert.match(rendered,/Invitation preview · Formal review not established/);
 assert.match(rendered,/id="guest-section-formal-one"/);
 assert.match(rendered,/Fictional wording/);assert.match(rendered,/Fictional inviting person/);
 const blocked=await send(off,'/preview/'+id+'/');
 assert.equal(blocked.status,409);assert.doesNotMatch(await blocked.text(),/Fictional wording/);
 assert.equal((await db.prepare('SELECT count(*) AS n FROM revisions WHERE invitation_id=?').bind(id).first()).n,0);
 assert.equal((await db.prepare('SELECT count(*) AS n FROM payment_orders').first()).n,0);
 assert.equal((await db.prepare('SELECT count(*) AS n FROM publication_jobs').first()).n,0);
 assert.deepEqual(outbound,[]);
 t.diagnostic('Actual native local V1/V4/V8 create, gated exact manifest, stable create/claim replay, six paired CAS edits and stale/invalid denial; gated exact private renderer available, off-gate withheld, no revisions or payment/publication jobs.');
});


// Defensive stored-data consistency only. No customer can be inferred to
// create these malformed records; ordinary legacy save strips unknown input.
test('formal reference detection holds malformed legacy-shaped proof and mixed/string pins without legacy fallback',()=>{
 const plain=emptyInvitation('naadu');
 const v1={...plain,_versions:{schema:1,template:1,renderer:1}};
 const v4={...plain,_versions:{schema:1,template:4,renderer:4}};
 for(const legacy of [plain,v1,v4])assert.equal(isFormalV8DraftReference(legacy),false);
 assert.deepEqual(checkedRevisionDraft(JSON.stringify(v1),'naadu'),v1);
 assert.deepEqual(checkedRevisionDraft(JSON.stringify(v4),'naadu'),v4);
 for(const malformed of [
  {...plain,_formalReview:{}}, {...v1,_formalReview:{}}, {...v4,_formalReview:null},
  {...v1,formalBindings:[]}, {...plain,_versions:{schema:'2',template:1,renderer:1}},
  {...v1,_versions:{schema:1,template:'8',renderer:1}}, {...v4,_versions:{schema:1,template:4,renderer:'8'}},
  {...emptyInvitation('classic-ivory'),_versions:{schema:2,template:1,renderer:1}},
  {...plain,_versions:{schema:2,template:8,renderer:1}}
 ]){
  assert.equal(isFormalV8DraftReference(malformed),true);
  assert.throws(()=>checkedRevisionDraft(JSON.stringify(malformed),malformed.templateId),/revision_requires_compatible_renderer/);
  assert.throws(()=>checkedCurrentNaaduFormalDraft(JSON.stringify(malformed),malformed.templateId,'fictional-project'),/revision_requires_compatible_renderer/);
 }
});
