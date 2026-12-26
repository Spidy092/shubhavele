import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
import {emptyNaaduFormalV8Draft,normalizeNaaduFormalV8Draft,formalNaaduV8Review} from '../workers/shared/naadu-formal-v8.mjs';
import {recordNaaduFormalReview,prepareReviewedNaaduFormalSnapshot,validateFrozenNaaduFormalReview} from '../workers/application/formal-invitation-review.mjs';

const owner='fictional-owner',other='fictional-other',unverified='fictional-unverified';
const trusted={localReviewEnabled:true};
const unavailable={state:'review-unavailable'};
const hash=x=>createHash('sha256').update(x).digest('hex');
const draftFor=id=>normalizeNaaduFormalV8Draft({...emptyNaaduFormalV8Draft(),title:'Fictional Naadu',
 sections:[
  {id:'formal-one',type:'text',enabled:true,title:'Formal wording',text:'Fictional wording one'},
  {id:'formal-hidden',type:'text',enabled:false,title:'Hidden wording',text:'Private hidden copy'},
  {id:'formal-two',type:'text',enabled:true,title:'Second wording',text:'Fictional wording two'}
 ],
 ceremonies:[{id:'function-one',enabled:true,title:'Fictional ceremony',date:'2026-12-29',time:'12:00',timeZone:'Asia/Kolkata',venue:'Fictional venue'}],
 formalBindings:[
  {kind:'formal-invitation',version:1,sectionId:'formal-two',parties:[{name:'Fictional party 2',role:'Host',honorific:''}],functionIds:[]},
  {kind:'formal-invitation',version:1,sectionId:'formal-hidden',parties:[{name:'Hidden fictional name'}],functionIds:['function-one']},
  {kind:'formal-invitation',version:1,sectionId:'formal-one',parties:[{name:'Fictional party 1',role:'Host',honorific:'Dr'}],functionIds:['function-one']}
 ]},{projectId:id});
const run=(db,q,...args)=>db.prepare(q).bind(...args).run();
const first=(db,q,...args)=>db.prepare(q).bind(...args).first();
const count=async db=>(await first(db,'SELECT count(*) AS n FROM formal_invitation_reviews')).n;
const input=(id,expectedDraftVersion=1,actorId=owner)=>({invitationId:id,expectedDraftVersion,actorId});

async function fixture(t){
 const outbound=[],mf=new Miniflare(convertV4MiniflareOptions({workers:[
  {name:'formal',compatibilityDate:'2026-12-10',modules:true,script:'export default {fetch(){return new Response(null,{status:404})}}',d1Databases:['DB'],outboundService:'denied'},
  {name:'denied',compatibilityDate:'2026-12-10',modules:true,script:'export default {fetch(request,env){return env.RECORD.fetch(request)}}',serviceBindings:{RECORD(request){outbound.push(new URL(request.url).hostname);return new Response(null,{status:502})}}}
 ]}));t.after(async()=>{await mf.dispose();assert.deepEqual(outbound,[])});
 const db=await mf.getD1Database('DB','formal');
 for(const path of ['0001_auth.sql','0002_invitations.sql']){
  const sql=await readFile(new URL('../workers/application/migrations/'+path,import.meta.url),'utf8');
  await db.batch(sql.replace(/^\s*--.*$/gm,'').split(';').map(x=>x.trim()).filter(Boolean).map(x=>db.prepare(x)));
 }
 const sql=await readFile(new URL('../workers/application/optional-migrations/formal-invitation-review/0001.sql',import.meta.url),'utf8');
 await db.batch(sql.split(/^-- @statement\s*$/m).slice(1).map(x=>x.replace(/^\s*--.*$/gm,'').trim()).filter(Boolean).map(x=>db.prepare(x)));
 const now=Date.now()-1000;
 for(const u of [owner,other,unverified])await run(db,'INSERT INTO user(id,name,email,emailVerified,createdAt,updatedAt) VALUES(?,?,?,?,?,?)',u,'Fictional host',u+'@example.invalid',u===unverified?0:1,now,now);
 const env={APP_ENV:'development',AUTH_LOCAL_DEV:'true',APP_ORIGIN:'https://localhost:8788',DB:db};
 const seed=async(id,draft=draftFor(id),actor=owner)=>{
  await run(db,'INSERT INTO invitations(id,owner_id,public_id,template_id,draft,created_at,updated_at) VALUES(?,?,?,?,?,?,?)',id,actor,'public-'+id,'naadu',JSON.stringify(draft),now,now);
  return draft;
 };
 const save=async(id,draft,previous=1)=>{assert.equal((await run(db,'UPDATE invitations SET draft=?,draft_version=draft_version+1,updated_at=? WHERE id=? AND owner_id=? AND draft_version=?',JSON.stringify(draft),Date.now(),id,owner,previous)).meta.changes,1)};
 return {db,env,seed,save};
}
function raceStore(db,before){
 let raced=false;
 return {prepare(sql){const p=db.prepare(sql);return {bind(...params){const bound=p.bind(...params);return {
  first:()=>bound.first(),
  async run(){if(!raced&&sql.startsWith('INSERT INTO formal_invitation_reviews')){raced=true;await before();}return bound.run();}
 }}}}};
}

test('explicit local caller, exact verified owner/version/pin only; no browser marker or approval actor fields',async t=>{
 const f=await fixture(t),id='formal-gate';await f.seed(id);
 const r=input(id);
 for(const [env,req,options] of [
  [f.env,r,undefined],[f.env,r,{}],[{...f.env,APP_ENV:'production'},r,trusted],
  [{...f.env,AUTH_LOCAL_DEV:'false'},r,trusted],[{...f.env,APP_ORIGIN:'https://localhost:8788/'},r,trusted],
  [{...f.env,APP_ORIGIN:'http://localhost:8788'},r,trusted],[{...f.env,APP_ORIGIN:'https://example.invalid'},r,trusted],
  [f.env,input(id,1,other),trusted],[f.env,input(id,2),trusted],[f.env,{...r,marker:'0'.repeat(64)},trusted],
  [f.env,{...r,reviewedBy:owner},trusted],[f.env,{...r,actorId:owner+'\n'},trusted]
 ])assert.deepEqual(await recordNaaduFormalReview(env,req,options),unavailable);
 await f.seed('formal-unverified',draftFor('formal-unverified'),unverified);
 assert.deepEqual(await recordNaaduFormalReview(f.env,input('formal-unverified',1,unverified),trusted),unavailable);
 const legacy={...draftFor('formal-legacy'),_versions:{schema:1,template:4,renderer:4}};
 await f.seed('formal-legacy',legacy);
 assert.deepEqual(await recordNaaduFormalReview(f.env,input('formal-legacy'),trusted),unavailable);
 const injected={...draftFor('formal-browser-proof'),_formalReview:{marker:'0'.repeat(64)}};
 await f.seed('formal-browser-proof',injected);
 assert.deepEqual(await recordNaaduFormalReview(f.env,input('formal-browser-proof'),trusted),unavailable);
 const noncanonicalId='formal-noncanonical',noncanonical=draftFor(noncanonicalId);
 await f.seed(noncanonicalId,noncanonical);
 // Same data with formatting/order not produced by the future canonical save.
 await run(f.db,'UPDATE invitations SET draft=? WHERE id=?',JSON.stringify(noncanonical,null,2),noncanonicalId);
 assert.deepEqual(await recordNaaduFormalReview(f.env,input(noncanonicalId),trusted),unavailable);
 assert.deepEqual(await prepareReviewedNaaduFormalSnapshot(f.env,input(noncanonicalId),trusted),unavailable);

 assert.equal(await count(f.db),0);
 assert.deepEqual(await prepareReviewedNaaduFormalSnapshot(f.env,r,trusted),{state:'needs-review'});
});

test('server-derived exact review receipt, identical replay, immutable historical snapshot and any CAS edit stales current review',async t=>{
 const f=await fixture(t),id='formal-reviewed',initial=await f.seed(id),r=input(id);
 const expected=await formalNaaduV8Review(initial,{projectId:id});assert.equal(expected.status,'ready');
 assert.deepEqual(expected.markers.map(x=>x.sectionId),['formal-one','formal-two']);
 const result=await recordNaaduFormalReview(f.env,r,trusted);
 assert.equal(result.state,'review-recorded');assert.equal(result.replayed,false);assert.equal(result.draftVersion,1);
 const row=await first(f.db,'SELECT * FROM formal_invitation_reviews WHERE receipt_id=?',result.receiptId);
 const original=await first(f.db,'SELECT draft FROM invitations WHERE id=?',id);
 assert.equal(row.owner_id,owner);assert.equal(row.invitation_id,id);assert.equal(row.draft_version,1);
 assert.deepEqual([row.schema_version,row.template_version,row.renderer_version],[2,8,8]);
 assert.equal(row.draft_sha256,hash(original.draft));assert.equal(row.snapshot_sha256,hash(JSON.stringify(initial)));
 assert.deepEqual(JSON.parse(row.markers_json),expected.markers);assert.ok(row.reviewed_at>0);
 assert.deepEqual(await recordNaaduFormalReview(f.env,r,trusted),{...result,replayed:true});assert.equal(await count(f.db),1);
 await assert.rejects(run(f.db,"UPDATE formal_invitation_reviews SET owner_id=? WHERE receipt_id=?",other,result.receiptId),/immutable/);
 // Even direct conflicting SQLite REPLACE cannot silently replace immutable
 // evidence by tuple or by receipt ID; no retention DELETE veto is added.
 await run(f.db,`INSERT OR REPLACE INTO formal_invitation_reviews
  SELECT ?,invitation_id,?,draft_version,schema_version,template_version,renderer_version,draft_sha256,snapshot_sha256,markers_json,reviewed_at
  FROM formal_invitation_reviews WHERE receipt_id=?`,'00000000-0000-4000-8000-000000000001',other,result.receiptId);
 await run(f.db,`INSERT OR REPLACE INTO formal_invitation_reviews
  SELECT receipt_id,invitation_id,?,draft_version+99,schema_version,template_version,renderer_version,draft_sha256,snapshot_sha256,markers_json,reviewed_at
  FROM formal_invitation_reviews WHERE receipt_id=?`,other,result.receiptId);
 assert.equal(await count(f.db),1);assert.deepEqual(await first(f.db,'SELECT * FROM formal_invitation_reviews WHERE receipt_id=?',result.receiptId),row);

 const prepared=await prepareReviewedNaaduFormalSnapshot(f.env,r,trusted);
 assert.equal(prepared.state,'reviewed');assert.equal(prepared.observedDraftJson,original.draft);
 assert.deepEqual(prepared.snapshot._formalReview.markers,expected.markers);
 const frozen=JSON.parse(JSON.stringify(prepared.snapshot));
 assert.deepEqual(await validateFrozenNaaduFormalReview(frozen,{projectId:id,draftVersion:1}),{state:'reviewed',draft:initial,markers:expected.markers});
 // Even an unrelated accepted draft edit changes its exact whole-version
 // review, though the visible formal markers themselves stay unchanged.
 const edited={...initial,description:'Unrelated fictional draft edit'};
 await f.save(id,edited);
 assert.deepEqual(await formalNaaduV8Review(edited,{projectId:id}),expected);
 assert.deepEqual(await recordNaaduFormalReview(f.env,r,trusted),unavailable);
 assert.deepEqual(await prepareReviewedNaaduFormalSnapshot(f.env,r,trusted),unavailable);
 assert.deepEqual(await prepareReviewedNaaduFormalSnapshot(f.env,input(id,2),trusted),{state:'needs-review'});
 assert.deepEqual(await validateFrozenNaaduFormalReview(frozen,{projectId:id,draftVersion:1}),{state:'reviewed',draft:initial,markers:expected.markers});
 const second=await recordNaaduFormalReview(f.env,input(id,2),trusted);
 assert.equal(second.state,'review-recorded');assert.notEqual(second.receiptId,result.receiptId);assert.equal(await count(f.db),2);
 assert.deepEqual(await first(f.db,'SELECT * FROM formal_invitation_reviews WHERE receipt_id=?',result.receiptId),row);
 const changedFacts={...edited,formalBindings:edited.formalBindings.map(b=>b.sectionId==='formal-one'?{...b,parties:[{...b.parties[0],name:'Changed fictional host'}]}:b),ceremonies:edited.ceremonies.map(c=>({...c,venue:'Changed fictional venue'}))};
 await f.save(id,changedFacts,2);
 const changedMarkers=await formalNaaduV8Review(changedFacts,{projectId:id});
 assert.equal(changedMarkers.status,'ready');assert.notEqual(changedMarkers.markers[0].marker,expected.markers[0].marker);
 assert.equal(changedMarkers.markers[1].marker,expected.markers[1].marker);
 assert.deepEqual(await prepareReviewedNaaduFormalSnapshot(f.env,input(id,3),trusted),{state:'needs-review'});
 const third=await recordNaaduFormalReview(f.env,input(id,3),trusted);assert.equal(third.state,'review-recorded');assert.equal(await count(f.db),3);
 const latest=await prepareReviewedNaaduFormalSnapshot(f.env,input(id,3),trusted);
 assert.deepEqual(latest.snapshot._formalReview.markers,changedMarkers.markers);
 assert.deepEqual(await validateFrozenNaaduFormalReview(frozen,{projectId:id,draftVersion:1}),{state:'reviewed',draft:initial,markers:expected.markers});

 // Frozen proof checks are content consistency, not authorization; changing
 // the explicit version, project, content, digest or marker must hold.
 const context={projectId:id,draftVersion:1};
 for(const changed of [
  {...frozen,description:'Different frozen copy'},
  {...frozen,title:frozen.title+' '},
  {...frozen,_formalReview:{...frozen._formalReview,draftSha256:'0'.repeat(64)}},

  {...frozen,_formalReview:{...frozen._formalReview,snapshotSha256:'0'.repeat(64)}},
  {...frozen,_formalReview:{...frozen._formalReview,markers:[...frozen._formalReview.markers].reverse()}},
  {...frozen,_formalReview:{...frozen._formalReview,markers:[{sectionId:'formal-one',marker:'0'.repeat(64)},expected.markers[1]]}},
 ])assert.deepEqual(await validateFrozenNaaduFormalReview(changed,context),unavailable);
 assert.deepEqual(await validateFrozenNaaduFormalReview(frozen,{...context,draftVersion:2}),unavailable);
 assert.deepEqual(await validateFrozenNaaduFormalReview(frozen,{...context,projectId:'wrong-project'}),unavailable);
 const {_formalReview,...noProof}=frozen;
 assert.deepEqual(await validateFrozenNaaduFormalReview(noProof,context),unavailable);
});

test('atomic native statement rechecks version, exact raw bytes and current verified owner before receipt write',async t=>{
 const f=await fixture(t);
 const cases=[
  ['formal-race-version',async(id,draft)=>f.save(id,{...draft,description:'Competing fictional save'})],
  ['formal-race-bytes',async(id,draft)=>run(f.db,'UPDATE invitations SET draft=? WHERE id=?',JSON.stringify({...draft,description:'Changed bytes without version (defensive fixture)'}),id)],
  ['formal-race-owner',async(id)=>run(f.db,'UPDATE invitations SET owner_id=? WHERE id=?',other,id)],
  ['formal-race-verification',async()=>run(f.db,'UPDATE user SET emailVerified=0 WHERE id=?',owner)]
 ];
 for(const [id,change] of cases){
  const draft=await f.seed(id);let called=0;
  const env={...f.env,DB:raceStore(f.db,async()=>{called++;await change(id,draft)})};
  assert.deepEqual(await recordNaaduFormalReview(env,input(id),trusted),unavailable);
  assert.equal(called,1);assert.equal(await count(f.db),0);
 }
 await run(f.db,'UPDATE user SET emailVerified=1 WHERE id=?',owner);
 const fresh='formal-fresh-after-race';await f.seed(fresh);
 assert.equal((await recordNaaduFormalReview(f.env,input(fresh),trusted)).state,'review-recorded');
 assert.equal(await count(f.db),1);
 // No current old receipt read after verification is withdrawn, despite
 // immutable historical metadata. This fixture changes no actual account.
 await run(f.db,'UPDATE user SET emailVerified=0 WHERE id=?',owner);
 assert.deepEqual(await prepareReviewedNaaduFormalSnapshot(f.env,input(fresh),trusted),unavailable);
 assert.deepEqual(await recordNaaduFormalReview(f.env,input(fresh),trusted),unavailable);
 assert.equal(await count(f.db),1);
});

test('optional hidden/absent formal has no review or output proof; incomplete visible fields hold and can be reviewed after explicit save',async t=>{
 const f=await fixture(t);
 const hiddenId='formal-hidden-only',hidden={...draftFor(hiddenId),sections:draftFor(hiddenId).sections.map(s=>({...s,enabled:false}))};
 await f.seed(hiddenId,hidden);
 const hiddenReq=input(hiddenId);
 assert.deepEqual(await recordNaaduFormalReview(f.env,hiddenReq,trusted),{state:'not-required',draftVersion:1});
 const hiddenPrepared=await prepareReviewedNaaduFormalSnapshot(f.env,hiddenReq,trusted);
 assert.equal(hiddenPrepared.state,'not-required');assert.ok(!Object.hasOwn(hiddenPrepared.snapshot,'_formalReview'));
 assert.equal((await validateFrozenNaaduFormalReview(hiddenPrepared.snapshot,{projectId:hiddenId,draftVersion:1})).state,'not-required');
 assert.deepEqual(await validateFrozenNaaduFormalReview({...hiddenPrepared.snapshot,_formalReview:{}},{projectId:hiddenId,draftVersion:1}),unavailable);
 const emptyId='formal-absent';await f.seed(emptyId,{...emptyNaaduFormalV8Draft(),title:'Ordinary fictional Naadu'});
 assert.deepEqual(await recordNaaduFormalReview(f.env,input(emptyId),trusted),{state:'not-required',draftVersion:1});
 const incompleteId='formal-incomplete',complete=draftFor(incompleteId),incomplete={...complete,sections:complete.sections.map(s=>s.id==='formal-one'?{...s,text:''}:s)};
 await f.seed(incompleteId,incomplete);
 assert.deepEqual(await recordNaaduFormalReview(f.env,input(incompleteId),trusted),{state:'needs-edit',draftVersion:1});
 assert.deepEqual(await prepareReviewedNaaduFormalSnapshot(f.env,input(incompleteId),trusted),{state:'needs-edit'});
 const missingId='formal-formerly-selected-function',missing={...draftFor(missingId),ceremonies:[]};
 await f.seed(missingId,missing);
 assert.deepEqual(await recordNaaduFormalReview(f.env,input(missingId),trusted),{state:'needs-edit',draftVersion:1});
 assert.deepEqual(await prepareReviewedNaaduFormalSnapshot(f.env,input(missingId),trusted),{state:'needs-edit'});

 assert.equal(await count(f.db),0);
 await f.save(incompleteId,complete);
 assert.equal((await recordNaaduFormalReview(f.env,input(incompleteId,2),trusted)).state,'review-recorded');
 assert.equal(await count(f.db),1);
});

test('same-version bytes conflict cannot overwrite historical receipt; exact concurrent first confirmations replay one canonical receipt',async t=>{
 const f=await fixture(t),id='formal-double-review',draft=await f.seed(id),req=input(id);
 const results=await Promise.all([recordNaaduFormalReview(f.env,req,trusted),recordNaaduFormalReview(f.env,req,trusted)]);
 assert.ok(results.every(r=>r.state==='review-recorded'));assert.equal(new Set(results.map(r=>r.receiptId)).size,1);
 assert.deepEqual(results.map(r=>r.replayed).sort(),[false,true]);assert.equal(await count(f.db),1);
 const prior=await first(f.db,'SELECT * FROM formal_invitation_reviews WHERE invitation_id=?',id);
 // Deliberately bypass normal draft CAS only in disposable data to simulate
 // corrupt/stale stored bytes. A current review must not overwrite history.
 await run(f.db,'UPDATE invitations SET draft=? WHERE id=?',JSON.stringify({...draft,description:'Defensive changed bytes'}),id);
 assert.deepEqual(await recordNaaduFormalReview(f.env,req,trusted),unavailable);
 assert.deepEqual(await prepareReviewedNaaduFormalSnapshot(f.env,req,trusted),{state:'needs-review'});
 assert.deepEqual(await first(f.db,'SELECT * FROM formal_invitation_reviews WHERE invitation_id=?',id),prior);
 assert.deepEqual(await (await f.db.prepare('PRAGMA foreign_key_check').all()).results,[]);
});
