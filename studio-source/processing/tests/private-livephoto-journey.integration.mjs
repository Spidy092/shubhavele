// Optional DEV-22, LIVE-06/07/08/10/05/11 + DEV-24 actual local integration.
// No external inputs, personal photos, model files from outside this repo, provider services or routes.
import {test} from 'node:test';import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';import {tmpdir} from 'node:os';import {join} from 'node:path';
import {createHash} from 'node:crypto';import {execFile} from 'node:child_process';import {promisify} from 'node:util';import {fileURLToPath} from 'node:url';
import {openFixtureEventEntry} from '../fixture-event-entry.mjs';import {openManualPhotoDesk} from '../manual-photo-desk.mjs';
import {openFixtureConsentBoundReview} from '../fixture-consent-ledger.mjs';
import {openFixtureVersionRelease} from '../fixture-version-release.mjs';import {openFixtureVariantDelivery} from '../fixture-variant-delivery.mjs';
import {fixtures} from './fixtures/guest-entry-authority.mjs';
import {executeAuthorizedGlyphSearch} from './fixtures/authorized-glyph-search.mjs';
const exec=promisify(execFile),worker=fileURLToPath(new URL('./fixtures/onnx-glyph-bridge.py',import.meta.url));
const env={PATH:process.env.PATH,LANG:'C.UTF-8',OPENBLAS_NUM_THREADS:'1',OMP_NUM_THREADS:'1',MKL_NUM_THREADS:'1'};
const modelDigest='867c19212a22d5bb24f704fba06f956c88abd079661a79175c8446703f7ff2cb',purpose='event-private-discovery';
const hash=b=>createHash('sha256').update(b).digest('hex'),same=(x,y)=>JSON.stringify(x)===JSON.stringify(y);
const scoped=a=>({workspace:'fixture-'+a.tenant,project:'fixture-'+a.project,event:'fixture-'+a.event}),subject=a=>'fixture-'+a.guest;
const ids=Array.from({length:12},(_,i)=>'fixture-glyph-'+i),notice='fixture-notice-a',policyRevision='fixture-reviewed-policy',noticeDigest='b'.repeat(64);

test('actual separate guest admission, refusal/manual, affirmative notice, one-use ONNX scan, explicit release+thumbnail, and dependent withdrawal',async t=>{
 const dir=mkdtempSync(join(tmpdir(),'shv-private-full-')),handles=[];
 const keep=x=>{handles.push(x);return x};
 t.after(()=>{for(const h of handles.reverse())h.close();rmSync(dir,{recursive:true,force:true})});
 const e=fixtures(join(dir,'entry.db')),entry=keep(openFixtureEventEntry(e.rt));
 assert.deepEqual(entry.landing('fixture-print'),entry.landing('fixture-forwarded'));
 assert.deepEqual(entry.admit('b','fixture-print','fixture-pass'),{state:'not_available'});
 const token=entry.admit('a','fixture-print','fixture-pass').session,otherToken=entry.admit('a','fixture-second-print','fixture-second').session;
 const aCtx=entry.deliveryContext('a',token),bCtx=entry.deliveryContext('a',otherToken);
 const aScope=scoped(aCtx),bScope=scoped(bCtx),aSubject=subject(aCtx),bSubject=subject(bCtx);
 assert.notEqual(aScope.project,bScope.project);
 // Separate participant authority for a fictional person represented in the fixture's asset inventory,
 // not a membership inferred from the querying guest or a camera image.
 const participant='fixture-other-permitted-participant',participantActor={},aActor={},bActor={},operator={},unknown={};
 const forActor=actor=>actor===aActor?entry.deliveryContext('a',token):actor===bActor?entry.deliveryContext('a',otherToken):null;
 const authorized=(actor,s,sub)=>{
   if(actor===participantActor)return same(s,aScope)&&sub===participant;
   const a=forActor(actor);return a&&same(s,scoped(a))&&sub===subject(a);
 };
 const choices=new Map(),base={control:join(dir,'consent.db'),cache:join(dir,'candidates.db'),
   now:()=>e.state.at,authorizeSubject:authorized,
   readPolicy:s=>({scope:s,reviewed:true,syntheticOnly:true,realBiometrics:false,purpose,notice,noticeDigest,revision:policyRevision,until:1700}),
   readAdultStatus:(s,sub)=>({scope:s,subject:sub,syntheticOnly:true,approvedAdult:same(s,aScope)?[aSubject,participant].includes(sub):same(s,bScope)&&sub===bSubject}),
   readNoticeDecision:(_actor,_s,_sub,ref)=>choices.get(ref),authorizeMaintenance:o=>o===operator,
   readParticipants:(s,asset,indexRevision)=>same(s,aScope)&&ids.includes(asset)?{scope:s,asset,indexRevision,syntheticOnly:true,complete:true,subjects:[aSubject,participant]}:null};
 const consent=keep(openFixtureConsentBoundReview(base));
 function choose(actor,s,sub,pick,ref){
   const shown=consent.notice(actor,s,sub);assert.equal(shown.state,'reviewed-fictional-notice');
   choices.set(ref,{ref,scope:s,subject:sub,syntheticOnly:true,explicit:true,notice:shown.notice,noticeDigest:shown.noticeDigest,policy:shown.policy,purpose:shown.purpose,choice:pick});
   return consent.decide(actor,s,sub,ref);
 }
 // A separate authorized request remains usable before/after refusal. Its receipt comes from the actual manual desk.
 const bManual=entry.manualScope('a',otherToken,'guest:request-manual');
 const desk=keep(openManualPhotoDesk(join(dir,'manual.db'),{authorize:(actor,action)=>{
   if(actor===operator&&['studio:read-manual','studio:ack-manual'].includes(action))return {...bManual,action};
   if(actor===aActor||actor===bActor)return entry.manualScope('a',actor===aActor?token:otherToken,action);
   return null;
 },guestGrantActive:entry.manualGrantActive}));
 assert.deepEqual(desk.status(bActor),{state:'not_requested'});
 assert.equal(choose(bActor,bScope,bSubject,'declined','fixture-refusal').state,'declined');
 assert.deepEqual(desk.request(bActor),{state:'queued'});assert.deepEqual(desk.status(aActor),{state:'not_requested'});
 assert.deepEqual(desk.acknowledge(operator,desk.next(operator).receipt),{state:'acknowledged'});
 assert.deepEqual(desk.status(bActor),{state:'acknowledged'});
 assert.throws(()=>desk.status(unknown),{code:'not_available'});
 let invocations=0;
 const agreed=choose(aActor,aScope,aSubject,'affirmed','fixture-opt-in');
 const stamp={scope:aScope,subject:aSubject,purpose,permittedAdult:true,syntheticOnly:true,notice,consentRevision:agreed.revision,
              mode:'local',generation:0,profile:'fixture-onnx-glyph-4x4-v1',indexRevision:'fixture-cohort-v1'};
 const manifest={stamp,assetIds:ids};
 assert.equal(consent.putManifest(null,manifest),'manual-only'); // participant permission still unresolved
 assert.equal(invocations,0);
 assert.equal(choose(participantActor,aScope,participant,'affirmed','fixture-participant-opt-in').state,'affirmed');
 assert.equal(consent.putManifest(null,manifest),'current');
 const session='fixture-session-'+aCtx.sessionHash;
 const probePolicy={validFor:20,window:100,max:3},now=()=>e.state.at;
 // A probe burns exactly once, and can never be replayed from the other event/session or a forwarded browser.
 const grant=consent.issueProbe(stamp,session,now(),probePolicy);assert.ok(grant);
 assert.equal(consent.consumeProbe(stamp,'fixture-session-other',grant,now(),'fixture-observed-fresh'),'manual-review');
 assert.equal(entry.deliveryContext('b',token),null);
 assert.equal(consent.consumeProbe(stamp,session,grant,now(),'fixture-observed-fresh'),'candidate-evaluation-only');
 assert.equal(consent.consumeProbe(stamp,session,grant,now(),'fixture-observed-fresh'),'manual-review');
 // First proof was consumed above; replay cannot call the actual ONNX process.
 const query=({sessionHash})=>({syntheticOnly:true,sessionHash,label:0,sourceAssessment:'fixture-observed-fresh'});
 const request={entry,consent,peer:'a',sessionToken:token,nonce:grant,manifest,now,readFixtureQuery:query};
 const replay=await executeAuthorizedGlyphSearch(request);assert.deepEqual(replay,{state:'manual-only',modelExecuted:false});
 const fresh=consent.issueProbe(stamp,session,now(),probePolicy);assert.ok(fresh);
 const search={...request,nonce:fresh};
 assert.deepEqual(await executeAuthorizedGlyphSearch({...search,peer:'b'}),{state:'manual-only',modelExecuted:false});
 assert.deepEqual(await executeAuthorizedGlyphSearch({...search,sessionToken:otherToken}),{state:'manual-only',modelExecuted:false});
 const found=await executeAuthorizedGlyphSearch(search);assert.equal(found.state,'candidate-review-only');assert.equal(found.examined,12);
 if(found.modelExecuted)invocations++;
 assert.equal(found.fixtureModel.manifestSha256,modelDigest);assert.equal(found.fixtureModel.evidence.released,0);
 assert.deepEqual(found.candidateIds,['fixture-glyph-3','fixture-glyph-8','fixture-glyph-10']);
 assert.deepEqual(consent.readPrivateCandidates(stamp),[...found.candidateIds].sort());
 assert.deepEqual(await executeAuthorizedGlyphSearch(search),{state:'manual-only',modelExecuted:false});
 // Independent fixture ground truth: only glyph-10 is one of these three predicted candidates belonging to class 0.
 // This deliberate wrong-candidate test does not teach a real similarity threshold or release automatically.
 const selected='fixture-glyph-10',version='fixture-v1',pixels=Uint8Array.from([12,34,56,78]),fingerprint=hash(pixels);
 const approvals=new Map(),variants=new Map(),manifests=new Map(),sourcePackets=new Map();
 const release=keep(openFixtureVersionRelease({file:join(dir,'releases.db'),
  authorizeStaff:(who,s,op)=>who===operator&&same(s,aScope)&&['read','approve','suppress'].includes(op),
  readDecision:(_who,_s,ref)=>approvals.get(ref),
  readPrivateVersion:(s,ref)=>same(s,aScope)&&ref.asset===selected&&ref.version===version?{scope:s,asset:selected,version,state:'ready',pixels}:null,
  guestMayView:()=>false}));
 const service=keep(openFixtureVariantDelivery({file:join(dir,'variants.db'),resolveSession:entry.deliveryContext,
  readRelease:(ctx,asset)=>release.deliveryEvidence(operator,scoped(ctx),asset),
  // Explicit fixture policy for this particular AI-derived grant: losing any dependent consent holds this link.
  // This does not imply that independent manual delivery or all other release rules are tied to biometric consent.
  readDecision:(ref,_ctx)=>consent.gate(stamp)?variants.get(ref):null,
  readManifest:(_ctx,d)=>manifests.get(d.ref),readPrivatePacket:d=>sourcePackets.get(d.ref),now:()=>e.state.at}));
 for(const asset of found.candidateIds){assert.equal(release.deliveryEvidence(operator,aScope,asset).status,'held');assert.equal(service.issue('a',token,asset).state,'not_available')}
 assert.equal(service.deliver('a',token,selected).status,404);
 // Independent human-simulation review explicitly authorizes only the known-good fictional version/fingerprint.
 approvals.set('fixture-reviewed-only',{ref:'fixture-reviewed-only',scope:aScope,asset:selected,version,generation:0,fingerprint,current:true,op:'approve'});
 assert.equal(release.approve(operator,aScope,{asset:selected,version,expectedGeneration:0,decision:'fixture-reviewed-only'}).status,'fixture-approved');
 assert.equal(service.issue('a',token,'fixture-only-thumbnail').state,'not_available'); // release alone insufficient
 const packet=Buffer.from('fixture-packet/thumbnail/'+selected+'/'+version+'/PRIVATE');
 const independentDecision={...aCtx,ref:'fixture-only-thumbnail',asset:selected,version,generation:1,fingerprint,
   variant:'thumbnail',purpose:'view',sha256:hash(packet),byteCount:packet.length,policyRevision:'fixture-photo-rights',until:1100,current:true};
 variants.set(independentDecision.ref,independentDecision);manifests.set(independentDecision.ref,{...independentDecision,ready:true});sourcePackets.set(independentDecision.ref,packet);
 const link=service.issue('a',token,independentDecision.ref).token;assert.ok(link);
 const reply=service.deliver('a',token,link);assert.equal(reply.status,200);assert.match(reply.headers.get('Cache-Control'),/no-store/);assert.equal(await reply.text(),packet.toString());
 assert.equal(service.deliver('a',otherToken,link).status,404);assert.equal(service.deliver('b',token,link).status,404);
 assert.equal(service.issue('a',token,'fixture-no-original-permission').state,'not_available');
 for(const wrong of ['fixture-glyph-3','fixture-glyph-8'])assert.equal(release.deliveryEvidence(operator,aScope,wrong).status,'held');
 // A represented participant withdraws, not merely the querying guest. No late result or new challenge can restore processing.
 const lateNonce=consent.issueProbe(stamp,session,now(),probePolicy);assert.ok(lateNonce);
 let gateReads=0;
 const late=await executeAuthorizedGlyphSearch({...search,nonce:lateNonce,
   readFixtureQuery:ctx=>{
    // Deterministically simulate independent participant withdrawal on the actual CPU child's first post-return check.
    if(++gateReads===4)assert.equal(consent.withdraw(participantActor,aScope,participant).state,'withdrawn');
    return query(ctx);
   }});
 assert.deepEqual(late,{state:'manual-only',modelExecuted:true});assert.equal(gateReads,4);invocations++;
 assert.equal(consent.readPrivateCandidates(stamp),undefined);assert.equal(consent.commitCandidates(found),'manual-only');
 assert.deepEqual(await executeAuthorizedGlyphSearch({...search,nonce:lateNonce}),{state:'manual-only',modelExecuted:false});
 assert.equal(consent.issueProbe(stamp,session,now(),probePolicy),undefined);
 assert.equal(service.deliver('a',token,link).status,404);assert.equal(invocations,2);
 assert.equal(consent.settleCleanup(operator,aScope).completed,1);
 assert.equal(consent.status(participantActor,aScope,participant).fixtureCleanup,'settled');
 // An independent studio suppression is a separate decision; neither withdrawal nor a candidate list invents one.
 approvals.set('fixture-suppress',{ref:'fixture-suppress',scope:aScope,asset:selected,version:null,generation:1,fingerprint:null,current:true,op:'suppress'});
 assert.equal(release.suppress(operator,aScope,{asset:selected,expectedGeneration:1,decision:'fixture-suppress'}).status,'suppressed');
 entry.end('a',token);assert.equal(service.deliver('a',token,link).status,404);
 assert.deepEqual(desk.status(bActor),{state:'acknowledged'});
 t.diagnostic('Actual ONNX classes from 12 synthetic glyphs, one wrong-admission/replay fence and explicit variant release only; one toy text packet before suppression, zero real photos');
});
test('ONNX child refuses externally supplied arguments rather than accepting any user media or model path',async()=>{
 await assert.rejects(exec(process.env.PYTHON_BIN||'python',['-I','-B',worker,'forbidden-path'],{env,timeout:30000}),/fixture accepts no arguments/);
});
