import {test} from 'node:test';import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';import {tmpdir} from 'node:os';import {join} from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {openFixtureConsentBoundReview} from '../fixture-consent-ledger.mjs';import {collectSyntheticCandidates as scan} from '../candidate-scan.mjs';
import {openSyntheticReviewStore} from '../synthetic-review-store.mjs';import {openManualPhotoDesk} from '../manual-photo-desk.mjs';
const scope={workspace:'fixture-w',project:'fixture-p',event:'fixture-e'},other={...scope,event:'fixture-other'},a='fixture-adult-a',b='fixture-adult-b',c='fixture-child',pic='fixture-image',p2='fixture-alone';
const notice='fixture-notice-a',purpose='event-private-discovery',staff={};const same=(x,y)=>JSON.stringify(x)===JSON.stringify(y);
const id=n=>'00000000-0000-4000-b000-'+String(n).padStart(12,'0');
function rig(t){
 const dir=mkdtempSync(join(tmpdir(),'consent-rehearsal-')),control=join(dir,'control.db'),cache=join(dir,'cache.db'),handles=[],choices=new Map(),rosters=new Map(),adults=new Set([a,b]);let serial=0;
 const actorA={},actorB={},actorC={},foreign={};
 const actors=new Map([[actorA,a],[actorB,b],[actorC,c]]);
 const current={revision:'fixture-policy-a',notice,noticeDigest:'a'.repeat(64),until:1500,reviewed:true,syntheticOnly:true,realBiometrics:false,purpose,now:1000};
 const rt={control,cache,authorizeSubject:(actor,s,sub,op)=>actors.get(actor)===sub&&[scope,other].some(x=>same(x,s))&&['notice','status','decide','withdraw'].includes(op),
 readPolicy:s=>({...current,scope:s}),readAdultStatus:(s,sub)=>({scope:s,subject:sub,syntheticOnly:true,approvedAdult:adults.has(sub)}),
 readNoticeDecision:(_,s,subject,ref)=>choices.get(ref),
 readParticipants:(s,k,i)=>rosters.get(JSON.stringify([s,k,i])),
 authorizeMaintenance:actor=>actor===staff,now:()=>current.now};
 const open=(o={})=>{const x=openFixtureConsentBoundReview({...rt,...o});handles.push(x);return x};
 const svc=open();
 function draft(s,subject,choice,extra={}){
   const ref='fixture-choice-'+(++serial);choices.set(ref,{ref,scope:s,subject,choice,syntheticOnly:true,explicit:true,notice:current.notice,noticeDigest:current.noticeDigest,policy:current.revision,purpose,...extra});return ref;
 }
 function decide(actor,s,subject,choice,extra={}){return svc.decide(actor,s,subject,draft(s,subject,choice,extra))}
 const manifest=(subject,consentRevision,s=scope,assetIds=[pic],indexRevision='fixture-i1')=>({stamp:{scope:s,subject,purpose,notice:current.notice,consentRevision,indexRevision,profile:'fixture-m',mode:'local',generation:0,permittedAdult:true,syntheticOnly:true},assetIds});
 function roster(s,k,subjects,extra={},indexRevision='fixture-i1'){rosters.set(JSON.stringify([s,k,indexRevision]),{scope:s,asset:k,indexRevision,subjects,complete:true,syntheticOnly:true,...extra})}
 t.after(()=>{for(const h of handles.reverse())h.close();rmSync(dir,{recursive:true,force:true})});
 return {svc,open,rt,actors,actorA,actorB,actorC,foreign,current,adults,draft,decide,manifest,roster,choices,dir,control,cache};
}
const collect=(svc,m)=>scan({enabled:true,manifest:m,readGate:()=>svc.gate(m.stamp),readPage:()=>({stamp:m.stamp,rows:m.assetIds.map(asset=>({asset,candidate:true})),next:null})});
test('notice must be separately approved, exact and synthetic; opening it or accepting an unrelated grant creates no consent',t=>{
 const r=rig(t),s=r.svc;
 assert.equal(s.notice(r.actorA,scope,a).notice,notice);assert.equal(s.status(r.actorA,scope,a).state,'not-requested');
 assert.equal(s.status(r.foreign,scope,a).state,'manual-only');
 for(const extra of [{explicit:false},{noticeDigest:'b'.repeat(64)},{purpose:'marketing'},{syntheticOnly:false},{subject:b}]){
  assert.equal(r.decide(r.actorA,scope,a,'affirmed',extra).state,'manual-only');assert.equal(s.status(r.actorA,scope,a).state,'not-requested');
 }
 r.current.realBiometrics=true;assert.equal(s.notice(r.actorA,scope,a).state,'manual-only');assert.equal(r.decide(r.actorA,scope,a,'affirmed').state,'manual-only');
 r.current.realBiometrics=false;r.current.reviewed=false;assert.equal(r.decide(r.actorA,scope,a,'affirmed').state,'manual-only');
 r.current.reviewed=true;const ref=r.draft(scope,a,'affirmed');
 const got=s.decide(r.actorA,scope,a,ref);assert.equal(got.state,'affirmed');assert.deepEqual(s.decide(r.actorA,scope,a,ref),got);
 r.adults.delete(a);assert.equal(s.decide(r.actorA,scope,a,ref).state,'manual-only');assert.equal(s.status(r.actorA,scope,a).state,'manual-only');
});
test('refusal is never auto-enrollment and keeps the actual separate authorized manual-request service usable',t=>{
 const r=rig(t),s=r.svc,declined=r.decide(r.actorB,scope,b,'declined');assert.equal(declined.state,'declined');
 assert.equal(s.putManifest(null,r.manifest(b,declined.revision)),'manual-only');
 const manual=openManualPhotoDesk(join(r.dir,'manual.db'),{authorize:(peer,action)=>peer===r.actorB&&['guest:request-manual','guest:read-manual'].includes(action)?{tenant:id(1),event:id(2),subject:id(3),grantId:id(4),action}:null,
   guestGrantActive:()=>true});
 try{assert.deepEqual(manual.request(r.actorB),{state:'queued'});s.withdraw(r.actorB,scope,b);assert.deepEqual(manual.status(r.actorB),{state:'queued'});assert.throws(()=>manual.status(r.foreign),{code:'not_available'})}finally{manual.close()}
});
test('children, bystanders, unapproved or ambiguous roster members block the entire fictional asset batch before candidate work',t=>{
 const r=rig(t),s=r.svc,A=r.decide(r.actorA,scope,a,'affirmed'),B=r.decide(r.actorB,scope,b,'affirmed'),m=r.manifest(a,A.revision);
 assert.equal(r.decide(r.actorC,scope,c,'affirmed').state,'manual-only');
 assert.equal(s.putManifest(null,m),'manual-only');
 for(const [subjects,extra] of [[[a,c],{}],[[a,'fixture-unknown'],{}],[[a,b],{complete:false}],[[a],{scope:other}],[[a,a],{}],[[],{}]]){
  r.roster(scope,pic,subjects,extra);assert.equal(s.putManifest(null,m),'manual-only');
 }
 r.roster(scope,pic,[a,b]);assert.equal(B.state,'affirmed');assert.equal(s.putManifest(null,m),'current');assert.equal(s.gate(m.stamp).subject,a);
});
test('other subject withdrawal while scanning blocks work before any cleanup; returning later cannot restore pending or cached results',async t=>{
 const r=rig(t),s=r.svc,A=r.decide(r.actorA,scope,a,'affirmed'),B=r.decide(r.actorB,scope,b,'affirmed'),m=r.manifest(a,A.revision);r.roster(scope,pic,[a,b]);s.putManifest(null,m);
 const done=await collect(s,m);assert.equal(s.commitCandidates(done),'recorded-for-review');assert.deepEqual(s.readPrivateCandidates(m.stamp),[pic]);
 const peer=r.open(),after=await scan({enabled:true,manifest:m,readGate:()=>s.gate(m.stamp),readPage:()=>{
  const receipt=peer.withdraw(r.actorB,scope,b);assert.deepEqual(receipt,{state:'withdrawn',manual:'separate-authorization',fixtureCleanup:'pending'});
  return {stamp:m.stamp,rows:[{asset:pic,candidate:true}],next:null};
 }});
 assert.equal(after.state,'manual-only');assert.equal(s.commitCandidates(done),'manual-only');assert.equal(s.readPrivateCandidates(m.stamp),undefined);
 assert.equal(r.open().status(r.actorB,scope,b).fixtureCleanup,'pending');assert.equal(s.settleCleanup(r.foreign,scope).state,'manual-only');
 const raw=openSyntheticReviewStore(r.cache);try{
  // Actual synthetic persisted candidates exist until the separately scheduled cleanup runs; not exposed by gated adapter.
  assert.deepEqual(raw.readPrivateCandidates(m.stamp),[pic]);
  assert.deepEqual(peer.settleCleanup(staff,scope),{state:'fixture-cleanup-checked',completed:1});assert.equal(raw.readPrivateCandidates(m.stamp),undefined);
 }finally{raw.close()}
 assert.equal(s.status(r.actorB,scope,b).fixtureCleanup,'settled');assert.equal(s.putManifest(null,m),'manual-only');assert.equal(s.commitCandidates(done),'manual-only');
});
test('withdrawing in one event does not alter a consented separate event; policy loss and changed notice fail closed without denying withdrawal',async t=>{
 const r=rig(t),s=r.svc,A=r.decide(r.actorA,scope,a,'affirmed'),B=r.decide(r.actorA,other,a,'affirmed');
 const m=r.manifest(a,A.revision),n=r.manifest(a,B.revision,other,[p2]);r.roster(scope,pic,[a]);r.roster(other,p2,[a]);
 for(const x of [m,n]){assert.equal(s.putManifest(null,x),'current');s.commitCandidates(await collect(s,x))}
 s.withdraw(r.actorA,scope,a);s.settleCleanup(staff,scope);assert.equal(s.readPrivateCandidates(m.stamp),undefined);assert.deepEqual(s.readPrivateCandidates(n.stamp),[p2]);
 r.current.notice='fixture-notice-changed';assert.equal(s.readPrivateCandidates(n.stamp),undefined);
 r.current.reviewed=false;const peer=r.open({readPolicy:()=>{throw Error('offline')}});assert.equal(peer.withdraw(r.actorA,other,a).state,'withdrawn');assert.equal(peer.settleCleanup(staff,other).completed,1);
});

test('unapproved roster and expired policy never call the page adapter; durable notice receipt is only an opaque fictional record',async t=>{
 const r=rig(t),s=r.svc,A=r.decide(r.actorA,scope,a,'affirmed'),m=r.manifest(a,A.revision);
 r.roster(scope,pic,[a,'fixture-bystander']);assert.equal(s.putManifest(null,m),'manual-only');
 let opens=0;
 const process=()=>scan({enabled:true,manifest:m,readGate:()=>s.gate(m.stamp),readPage:()=>{opens++;return {stamp:m.stamp,rows:[{asset:pic,candidate:true}],next:null}}});
 assert.equal((await process()).state,'manual-only');assert.equal(opens,0);
 r.roster(scope,pic,[a]);assert.equal(s.putManifest(null,m),'current');r.current.now=1500;
 assert.equal((await process()).state,'manual-only');assert.equal(opens,0);
 const db=new DatabaseSync(r.control);try{const receipt=db.prepare('SELECT * FROM demo_subject_choice').get();
 assert.equal(receipt.state,'affirmed');assert.equal(receipt.notice,notice);assert.equal(receipt.notice_digest,'a'.repeat(64));assert.equal(receipt.policy,'fixture-policy-a');
 assert.deepEqual(Object.keys(receipt).sort(),['scope','subject','state','revision','notice','notice_digest','policy','decision_ref','recorded_at'].sort());
 }finally{db.close()}
});
