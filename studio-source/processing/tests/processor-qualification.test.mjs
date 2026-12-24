import test from 'node:test';
import assert from 'node:assert/strict';
import {processorDossierDigest,examineProviderQualification,collectQualifiedFixtureProvider} from '../processor-qualification.mjs';
const sha=i=>i.toString(16).padStart(64,'0');
const makeDossier=(over={})=>({provider:'fixture-local-adapter',profile:'fixture-onnx-profile',purpose:'event-private-discovery',syntheticOnly:true,mode:'local',
 codeSha256:sha(1),runtimeSha256:sha(2),detectorSha256:sha(3),embedderSha256:sha(4),preprocessSha256:sha(5),configSha256:sha(6),dimensions:3,metric:'fixture-class',...over});
const approve=(d,over={})=>({record:d.syntheticOnly?'fixture-review-1':'review-1',state:'approved',dossierSha256:processorDossierDigest(d),syntheticOnly:d.syntheticOnly,purpose:'event-private-discovery',validFrom:500,validUntil:1500,evidence:Object.fromEntries(['codeLicense','detectorWeightLicense','embedderWeightLicense','detectorTrainingRights','embedderTrainingRights','dependencyReview','modelSecurity','accuracyCalibration','privacyRetention','spendApproval','operationalReview'].map((k,i)=>[k,sha(i+10)])),...over});
const getStamp=(over={})=>({purpose:'event-private-discovery',permittedAdult:true,syntheticOnly:true,subject:'fixture-person',notice:'fixture-notice',consentRevision:'fixture-consent',indexRevision:'fixture-index',profile:'fixture-onnx-profile',scope:{workspace:'fixture-workspace',project:'fixture-project',event:'fixture-event'},mode:'local',generation:1,...over});
const testIds=['fixture-a','fixture-b','fixture-c'];
const held=x=>{assert.equal(x.state,'manual-only');assert.equal(Object.hasOwn(x,'candidateIds'),false);};
function setup(){
 const dossier=makeDossier(),manifest={stamp:getStamp(),assetIds:testIds.slice()};let approval=approve(dossier),gate=structuredClone(manifest.stamp),at=1000,calls=0;
 let page=()=>({stamp:structuredClone(manifest.stamp),rows:testIds.map((asset,i)=>({asset,candidate:i===0})),next:null});
 return {input:{enabled:true,dossier,manifest,readApproval:()=>structuredClone(approval),readGate:()=>structuredClone(gate),now:()=>at,readPage:async cursor=>{calls++;return page(cursor)}},setApproval:x=>approval=x,setGate:x=>gate=x,setTime:x=>at=x,setPage:x=>page=x,calls:()=>calls};
}
test('default-off and real dispatch never call provider; complete real dossier is still held',async()=>{
 const f=setup();held(await collectQualifiedFixtureProvider({...f.input,enabled:false}));assert.equal(f.calls(),0);
 const d=makeDossier({provider:'prospective-onnx',profile:'prospective-model',syntheticOnly:false,metric:'cosine',dimensions:128});
 assert.deepEqual(examineProviderQualification({dossier:d,approval:approve(d),at:1000}),{state:'manual-only',reason:'real-processing-disabled'});
 held(await collectQualifiedFixtureProvider({...f.input,dossier:d}));assert.equal(f.calls(),0);
});
test('separate code, detector/recognizer weight, training rights and other approvals cannot be missing',async()=>{
 const f=setup(),d=f.input.dossier;
 for(const field of Object.keys(approve(d).evidence)){
  const a=approve(d);delete a.evidence[field];f.setApproval(a);held(await collectQualifiedFixtureProvider(f.input));
 }
 assert.equal(f.calls(),0);
});
test('dossier hash binds exact config, weights, runtime, preprocessing, execution mode and version',()=>{
 const d=makeDossier(),a=approve(d);
 for(const [field,value] of Object.entries({codeSha256:sha(99),runtimeSha256:sha(99),detectorSha256:sha(99),embedderSha256:sha(99),preprocessSha256:sha(99),configSha256:sha(99),dimensions:4,mode:'hybrid',profile:'fixture-new'})){
  held(examineProviderQualification({dossier:{...d,[field]:value},approval:a,at:1000}));
 }
 assert.equal(examineProviderQualification({dossier:d,approval:a,at:1000}).state,'fixture-provider-qualified');
});
test('expired, not-yet-valid, revoked and authority-failure approvals never invoke provider',async()=>{
 for(const over of [{validUntil:1000},{validFrom:1001},{state:'revoked'},{purpose:'different'}]){
  const f=setup();f.setApproval(approve(f.input.dossier,over));held(await collectQualifiedFixtureProvider(f.input));assert.equal(f.calls(),0);
 }
 const f=setup();held(await collectQualifiedFixtureProvider({...f.input,readApproval:()=>{throw Error('private')}}));assert.equal(f.calls(),0);
});
test('candidate-only output is not release; a complete no-match remains candidate-only empty',async()=>{
 const f=setup();let r=await collectQualifiedFixtureProvider(f.input);assert.equal(r.state,'candidate-review-only');assert.deepEqual(r.candidateIds,['fixture-a']);assert.equal(r.examined,3);
 assert.equal(Object.hasOwn(r,'release'),false);
 f.setPage(()=>({stamp:f.input.manifest.stamp,rows:testIds.map(asset=>({asset,candidate:false})),next:null}));
 r=await collectQualifiedFixtureProvider(f.input);assert.equal(r.state,'candidate-review-only');assert.deepEqual(r.candidateIds,[]);assert.equal(r.examined,3);
});
test('foreign event, wrong generation, revoked consent or another profile holds prior to provider reading',async()=>{
 for(const over of [{scope:{workspace:'fixture-other',project:'fixture-project',event:'fixture-event'}},{scope:{workspace:'fixture-workspace',project:'fixture-project',event:'fixture-foreign'}},{generation:2},{consentRevision:'fixture-revoked'},{profile:'fixture-other'}]){
  const f=setup();f.setGate(getStamp(over));held(await collectQualifiedFixtureProvider(f.input));assert.equal(f.calls(),0);
 }
});
test('late results after withdrawal or qualification revision are discarded, no partial IDs',async()=>{
 for(const mutate of [f=>f.setGate(null),f=>f.setApproval(approve(f.input.dossier,{record:'fixture-review-2'})),f=>f.setTime(1500),f=>{let a=approve(f.input.dossier);a.evidence.detectorWeightLicense=sha(99);f.setApproval(a)}]){
  const f=setup();f.setPage(()=>{mutate(f);return {stamp:f.input.manifest.stamp,rows:testIds.map(asset=>({asset,candidate:true})),next:null}});
  held(await collectQualifiedFixtureProvider(f.input));assert.equal(f.calls(),1);
 }
});
test('incomplete coverage, foreign IDs, a wrong event response and raw payload are held',async()=>{
 for(const change of [p=>({...p,rows:p.rows.slice(0,2)}),p=>({...p,rows:p.rows.map((x,i)=>i===0?{...x,asset:'fixture-foreign'}:x)}),p=>({...p,stamp:getStamp({scope:{workspace:'fixture-other',project:'fixture-project',event:'fixture-event'}})}),p=>({...p,rows:p.rows.map(x=>({...x,embedding:[0.1]}))})]){
  const f=setup();f.setPage(()=>change({stamp:f.input.manifest.stamp,rows:testIds.map(asset=>({asset,candidate:true})),next:null}));held(await collectQualifiedFixtureProvider(f.input));
 }
});
test('review changes between asynchronous authority reads hold before provider',async()=>{
 const f=setup();held(await collectQualifiedFixtureProvider({...f.input,readGate:async()=>{f.setApproval(null);return f.input.manifest.stamp}}));assert.equal(f.calls(),0);
});
