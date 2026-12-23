// Internal local fixture adapter: actual previously reviewed entry, consent, one-use probe,
// CPU ONNX bridge and paged cache. No user input/model path or production route.
import {collectSyntheticCandidates as scan,isSyntheticManifest} from '../../candidate-scan.mjs';
import {execFile} from 'node:child_process';import {promisify} from 'node:util';import {fileURLToPath} from 'node:url';
const exec=promisify(execFile),worker=fileURLToPath(new URL('./onnx-glyph-bridge.py',import.meta.url));
const env={PATH:process.env.PATH,LANG:'C.UTF-8',OPENBLAS_NUM_THREADS:'1',OMP_NUM_THREADS:'1',MKL_NUM_THREADS:'1'};
const fixtureIds=Object.freeze(Array.from({length:12},(_,i)=>'fixture-glyph-'+i));
const stampMatches=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const synced=(a,b)=>!!a&&!!b&&['tenant','project','event','guest','grantId','grantEpoch','sessionHash'].every(k=>a[k]===b[k]);
const sha='867c19212a22d5bb24f704fba06f956c88abd079661a79175c8446703f7ff2cb';
const hold=modelExecuted=>({state:'manual-only',modelExecuted});
function validReceipt(r){
 return r?.status==='fixture-inference-only'&&r.fixtureOnly===true&&r.profile==='fixture-onnx-glyph-4x4-v1'&&
 r.manifestSha256===sha&&r.models?.detector==='b29540efe5ead825e87bfa87e421ef6622760d207b0781ec59abe379fa85359c'&&
 r.models?.embedder==='c1b3792f7443cc62c1b6e4b9c1a2c80c73962bdcdec4474d9edd3d484a24ca8f'&&r.evidence?.samples===fixtureIds.length&&r.evidence.released===0&&
 Array.isArray(r.fixtureCandidates)&&r.fixtureCandidates.length===fixtureIds.length&&
 r.fixtureCandidates.every((x,i)=>x&&Object.keys(x).sort().join(',')==='asset,label'&&x.asset===fixtureIds[i]&&[null,0,1,2].includes(x.label));
}
export async function executeAuthorizedGlyphSearch({entry,consent,peer,sessionToken,nonce,manifest,now,readFixtureQuery}){
 let attempted=false;
 try{
  if(!isSyntheticManifest(manifest)||!stampMatches(manifest.assetIds,fixtureIds)||!['local'].includes(manifest.stamp.mode)||
    manifest.stamp.profile!=='fixture-onnx-glyph-4x4-v1'||typeof now!=='function'||typeof readFixtureQuery!=='function')return hold(false);
  const m=structuredClone(manifest),stamp=m.stamp,identity=entry.deliveryContext(peer,sessionToken);
  if(!identity||stamp.scope.workspace!=='fixture-'+identity.tenant||stamp.scope.project!=='fixture-'+identity.project||
    stamp.scope.event!=='fixture-'+identity.event||stamp.subject!=='fixture-'+identity.guest)return hold(false);
  const query=readFixtureQuery(Object.freeze({...identity}),structuredClone(stamp));
  // A private fixture controller must assert the current generated target and provenance. No browser input/photo.
  if(query?.syntheticOnly!==true||query.sourceAssessment!=='fixture-observed-fresh'||query.sessionHash!==identity.sessionHash||
     ![0,1,2].includes(query.label))return hold(false);
  const label=query.label;
  const current=()=>{
   const live=readFixtureQuery(Object.freeze({...identity}),structuredClone(stamp));
   return live?.syntheticOnly===true&&live.label===label&&live.sourceAssessment==='fixture-observed-fresh'&&live.sessionHash===identity.sessionHash&&
     synced(entry.deliveryContext(peer,sessionToken),identity)&&stampMatches(consent.gate(stamp),stamp);
  };
  if(!current()||consent.consumeProbe(stamp,'fixture-session-'+identity.sessionHash,nonce,now(),query.sourceAssessment)!=='candidate-evaluation-only'||!current())return hold(false);
  attempted=true;
  const {stdout}=await exec(process.env.PYTHON_BIN||'python',['-I','-B',worker],{env,timeout:30000,maxBuffer:32768});
  const r=JSON.parse(stdout);if(!validReceipt(r)||!current())return hold(true);
  const found=await scan({enabled:true,manifest:m,readGate:()=>current()?stamp:null,
    readPage:cursor=>{
      const i=cursor==='fixture-more'?6:0;
      return {stamp,rows:r.fixtureCandidates.slice(i,i+6).map(x=>({asset:x.asset,candidate:x.label===label})),next:i===0?'fixture-more':null};
    }});
  if(found.state!=='candidate-review-only'||!current()||!['recorded-for-review','replayed'].includes(consent.commitCandidates(found)))return hold(true);
  return {...found,modelExecuted:true,fixtureModel:{manifestSha256:r.manifestSha256,models:r.models,evidence:r.evidence}};
 }catch{return hold(attempted)}
}
