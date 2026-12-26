import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {renderInvitationHtml,emptyInvitation} from '../workers/shared/invitations.mjs';
import {emptyNaaduFormalV8Draft,normalizeNaaduFormalV8Draft,NAADU_FORMAL_V8_MANIFEST} from '../workers/shared/naadu-formal-v8.mjs';
import {recordNaaduFormalReview,prepareReviewedNaaduFormalSnapshot} from '../workers/application/formal-invitation-review.mjs';
import {prepareInvitationRender,hasNaaduFormalRenderIntent} from '../workers/application/naadu-formal-render-dispatch.mjs';

const projectId='fictional-dispatch-project', owner='fictional-dispatch-owner';
const trusted={projectId,formalEnabled:true,formalManifest:NAADU_FORMAL_V8_MANIFEST};
const privateContext={...trusted,mode:'private'};
const frozenContext={...trusted,mode:'frozen',draftVersion:1};
const wrong={status:409,code:'formal_renderer_unavailable'};
const unreviewed={status:409,code:'formal_review_required'};
const draftFor=()=>normalizeNaaduFormalV8Draft({...emptyNaaduFormalV8Draft(),title:'Fictional original invitation',coverImageAssetId:'fictional-cover-asset',coverImageAlt:'Fictional cover',
 sections:[{id:'formal-a',type:'text',enabled:true,title:'Entered formal words',text:'Fictional approved content'},
  {id:'hidden-a',type:'text',enabled:false,title:'Hidden wording',text:'Hidden fictional text'},
  {id:'note-a',type:'text',enabled:true,title:'Existing note',text:'Existing unrelated wording'}],
 ceremonies:[{id:'function-a',enabled:true,title:'Fictional function',date:'2028-02-29',time:'00:30',timeZone:'Asia/Kolkata',venue:'Original fictional venue'}],
 formalBindings:[
  {kind:'formal-invitation',version:1,sectionId:'formal-a',parties:[{name:'Fictional host',role:'Entered role',honorific:'Entered honorific'}],functionIds:['function-a']},
  {kind:'formal-invitation',version:1,sectionId:'hidden-a',parties:[{name:'Hidden fictional person'}],functionIds:[]}
 ]},{projectId});
const fixture=(t,draft)=>{
 const db=new DatabaseSync(':memory:');t.after(()=>db.close());db.exec('PRAGMA foreign_keys=ON;');
 for(const name of ['migrations/0001_auth.sql','migrations/0002_invitations.sql','optional-migrations/formal-invitation-review/0001.sql']){
  db.exec(readFileSync(new URL('../workers/application/'+name,import.meta.url),'utf8'));
 }
 const now=Date.now()-5000;
 db.prepare('INSERT INTO user(id,name,email,emailVerified,createdAt,updatedAt) VALUES(?,?,?,?,?,?)').run(owner,'Fictional owner',owner+'@example.invalid',1,now,now);
 db.prepare('INSERT INTO invitations(id,owner_id,public_id,template_id,draft,created_at,updated_at) VALUES(?,?,?,?,?,?,?)').run(projectId,owner,'fictional-public-id','naadu',JSON.stringify(draft),now,now);
 // Disposable SQLite executes the actual J SQL; D1-shaped adapter only,
 // no Worker/API/actual login/provider/publication or real approval.
 const env={APP_ENV:'development',AUTH_LOCAL_DEV:'true',APP_ORIGIN:'https://localhost:8788',DB:{prepare(sql){const p=db.prepare(sql);return {bind(...args){return {
  async first(){return p.get(...args)??null;},async run(){const result=p.run(...args);return {success:true,meta:{changes:Number(result.changes)}};}
 };}};}}};
 return {db,env};
};
test('old V1/V4 and intentionally unpinned comparison keep exact existing renderer bytes and options',async()=>{
 for(const versions of [{schema:1,template:1,renderer:1},{schema:1,template:4,renderer:4},undefined]){
  const snapshot={...emptyInvitation('naadu'),title:'Legacy fixture',sections:[{id:'note-a',type:'text',title:'Old Note',text:'Old body',enabled:true}],_versions:versions};
  assert.equal(hasNaaduFormalRenderIntent(snapshot),false);
  for(const mode of ['private','frozen']){
   const plan=await prepareInvitationRender(snapshot,{mode});
   const options={preview:mode==='private',expiresAt:1800000000000};
   assert.equal(await plan.render(options),renderInvitationHtml(snapshot,options));
  }
 }
 const comparison={...emptyInvitation('classic-ivory'),title:'Legacy comparison'};
 const options={preview:true,ownerComparison:{active:true,href:'/preview/00000000-0000-4000-8000-000000000001/',targetName:'Classic Ivory',retainedSections:[],sourceOnlyCeremonies:0}};
 assert.equal(await (await prepareInvitationRender(comparison,{mode:'private'})).render(options),renderInvitationHtml(comparison,options));
});

test('formal gate, exact manifest/pins and canonical owned input fail closed without a legacy fallback',async()=>{
 const draft=draftFor();
 for(const [snapshot,context] of [
  [draft,{...privateContext,formalEnabled:false}],[draft,{...privateContext,formalEnabled:'true'}],
  [draft,{...privateContext,formalManifest:undefined}],[draft,{...privateContext,formalManifest:{...NAADU_FORMAL_V8_MANIFEST,manifestVersion:99}}],
  [{...draft,_versions:{schema:1,template:8,renderer:8}},privateContext],
  [{...draft,_versions:{schema:2,template:4,renderer:4}},privateContext],
  [{...draft,_versions:{schema:'2',template:'8',renderer:'8'}},privateContext],
  [{...draft,templateId:'classic-ivory'},privateContext],
  [{...emptyInvitation('naadu'),_versions:{schema:1,template:4,renderer:4},formalBindings:[]},privateContext],
  [{...emptyInvitation('naadu'),_formalReview:{}},privateContext],
  [{...draft,_formalReview:{}},privateContext],
  [{...draft,title:draft.title+' '},privateContext],
  [draft,{...privateContext,projectId:undefined}],[draft,{...privateContext,mode:undefined}]
 ])await assert.rejects(prepareInvitationRender(snapshot,context),wrong);
 assert.equal(hasNaaduFormalRenderIntent({_versions:{renderer:'8'}}),true);
});

test('owned canonical private draft exposes truthful private preview, no proof/compare and shape immutable',async()=>{
 const draft=draftFor(),plan=await prepareInvitationRender(draft,privateContext);
 assert.ok(Object.isFrozen(plan.draft)&&Object.isFrozen(plan.draft.sections)&&Object.isFrozen(plan.draft.formalBindings[0].parties[0]));
 draft.title='Mutated input after preparation';draft.formalBindings[0].parties[0].name='Mutated person';
 const html=await plan.render({preview:false});
 assert.match(html,/Invitation preview · Formal review not established/);
 assert.match(html,/Fictional original invitation/);assert.match(html,/id="guest-section-formal-a"/);
 assert.match(html,/Fictional host/);assert.match(html,/Original fictional venue/);
 assert.ok(!html.includes('Hidden fictional person')&&!html.includes('Mutated person')&&!html.includes('Mutated input'));
 await assert.rejects(plan.render({ownerComparison:{active:true}}),wrong);
 const incomplete=draftFor();incomplete.ceremonies=[];
 const bad=await (await prepareInvitationRender(incomplete,privateContext)).render();
 assert.match(bad,/Incomplete formal sections omitted/);assert.ok(!bad.includes('Fictional approved content'));
 assert.ok(!bad.includes('guest-section-formal-a'));assert.match(bad,/Existing unrelated wording/);
});

test('disposable exact reviewed frozen row produces immutable historical HTML and withholds mismatched proof before any resolver',async t=>{
 const draft=draftFor(),{db,env}=fixture(t,draft);
 const request={invitationId:projectId,expectedDraftVersion:1,actorId:owner},reviewGate={localReviewEnabled:true};
 await assert.rejects(prepareInvitationRender(draft,frozenContext),unreviewed);
 const recorded=await recordNaaduFormalReview(env,request,reviewGate);
 assert.equal(recorded.state,'review-recorded');assert.equal(recorded.draftVersion,1);
 const prepared=await prepareReviewedNaaduFormalSnapshot(env,request,reviewGate);
 assert.equal(prepared.state,'reviewed');assert.equal(prepared.snapshot._formalReview.receiptId,recorded.receiptId);
 // Actual immutable fixture row, not a browser marker or later current draft.
 const persisted=JSON.stringify(prepared.snapshot);
 db.prepare('INSERT INTO revisions(id,invitation_id,draft_version,snapshot,created_at) VALUES(?,?,?,?,?)').run('fictional-revision',projectId,1,persisted,Date.now());
 const stored=db.prepare('SELECT snapshot,draft_version FROM revisions WHERE id=? AND invitation_id=?').get('fictional-revision',projectId);
 const snapshot=JSON.parse(stored.snapshot),context={...frozenContext,draftVersion:stored.draft_version};
 const plan=await prepareInvitationRender(snapshot,context);
 assert.ok(Object.isFrozen(plan.draft)&&!Object.hasOwn(plan.draft,'_formalReview'));
 assert.throws(()=>{plan.draft.title='Cannot change exact reviewed plan';},TypeError);
 assert.throws(()=>{plan.draft.formalBindings[0].parties[0].name='Cannot mutate nested proof';},TypeError);
 const before=await plan.render();
 // A string-only local media resolver fixture establishes the rejected-path
 // callback assertion is meaningful. No object/request or image bytes exist.
 const resolved=[];
 const withSyntheticUrl=await plan.render({mediaUrl:id=>{resolved.push(id);return '/fictional/cover';}});
 assert.deepEqual(resolved,['fictional-cover-asset']);
 assert.match(withSyntheticUrl,/src="\/fictional\/cover" alt="Fictional cover"/);
 assert.match(before,/Fictional approved content/);assert.match(before,/Fictional host/);assert.match(before,/Original fictional venue/);
 assert.ok(!before.includes('Formal review not established')&&!before.includes(recorded.receiptId)&&!before.includes('Hidden fictional person'));
 // Later accepted canonical edit cannot alter an earlier stored revision.
 const updated=normalizeNaaduFormalV8Draft({...draft,title:'Later fictional draft',ceremonies:draft.ceremonies.map(c=>({...c,venue:'Changed fictional venue'}))},{projectId});
 db.prepare('UPDATE invitations SET draft=?,draft_version=2,updated_at=? WHERE id=?').run(JSON.stringify(updated),Date.now(),projectId);
 assert.equal((await prepareReviewedNaaduFormalSnapshot(env,{...request,expectedDraftVersion:2},reviewGate)).state,'needs-review');
 assert.equal(await plan.render(),before);
 const readback=db.prepare('SELECT snapshot,draft_version FROM revisions WHERE id=? AND invitation_id=?').get('fictional-revision',projectId);
 assert.equal(readback.snapshot,persisted);assert.equal(await (await prepareInvitationRender(JSON.parse(readback.snapshot),context)).render(),before);
 let resolverCalls=0;
 for(const [bad,ctx] of [
  [snapshot,{...context,draftVersion:2}],[snapshot,{...context,projectId:'different-project'}],
  [{...snapshot,title:'Tampered unrelated title'},context],
  [{...snapshot,_formalReview:{...snapshot._formalReview,snapshotSha256:'0'.repeat(64)}},context],
  [{...snapshot,_formalReview:{...snapshot._formalReview,markers:[]}},context],
  [updated,{...context,draftVersion:2}]
 ]){
  await assert.rejects(async()=>{const unusable=await prepareInvitationRender(bad,ctx);await unusable.render({mediaUrl:()=>{resolverCalls++;return '/fictional';}});},unreviewed);
 }
 assert.equal(resolverCalls,0);
});

test('hidden-only optional binding needs no receipt, exact guest HTML and no private hidden data',async()=>{
 const source=draftFor(),draft=normalizeNaaduFormalV8Draft({...source,sections:source.sections.map(s=>s.id==='formal-a'?{...s,enabled:false}:s)},{projectId});
 const plan=await prepareInvitationRender(draft,frozenContext),html=await plan.render();
 const {formalBindings,_versions,...base}=draft;
 assert.equal(html,renderInvitationHtml({...base,_versions:{schema:1,template:4,renderer:4}}));
 assert.ok(!html.includes('Fictional approved content')&&!html.includes('Hidden fictional person'));
});
