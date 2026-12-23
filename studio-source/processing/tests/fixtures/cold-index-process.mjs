// Fictional row transfer between TWO separately started OS processes on one
// machine, not two physical devices. Only invoked by portable-index tests.
import {openPortableSyntheticIndex} from '../../portable-synthetic-index.mjs';
const [path,command,mode]=process.argv.slice(2);
if(!['hybrid','cloud'].includes(mode))throw Error('fixture mode');
const scope={workspace:'fixture-office',project:'fixture-wedding',event:'fixture-evening'};
const t={scope,mode,generation:1,profile:'fixture-glyph-model',indexRevision:'fixture-first'};
const assets=Array.from({length:143},(_,i)=>'fixture-scan-'+i);
const rows=assets.map((asset,i)=>({asset,tags:[...(i%2?[]:['fixture-first-subject']),...(i<121?['fixture-late-visitor']:[])]}));
const known=assets.filter((_,i)=>!(i%2)),late=assets.slice(0,121);
const challenge={id:'fixture-probe-a',expectedAssetIds:known};
const grant={...t,purpose:'event-private-discovery',permittedAdult:true,syntheticOnly:true,
  subject:'fixture-late-visitor',notice:'fixture-notice',consentRevision:'fixture-c1'};
const target=command==='disabled'?{...t,mode:'disabled'}:command==='changed-profile'?{...t,profile:'fixture-other'}:t;
const db=openPortableSyntheticIndex(path,{readImportGrant:()=>t,readCurrentRoute:()=>({...target,probeId:challenge.id}),
  readProbeGrant:()=>({target:t,subject:'fixture-first-subject',challenge})});
try {
  if(command==='partial') {
    console.log(JSON.stringify([db.begin(t,assets),db.stage(t,rows.slice(0,75)),db.seal(t)]));
  } else if(command==='complete') {
    console.log(JSON.stringify([db.begin(t,assets),db.stage(t,rows.slice(75)),db.seal(t)]));
  } else if(command==='probe') {
    console.log(JSON.stringify(db.probe(t)));
  } else {
    const r=await db.query({stamp:grant,assetIds:assets},()=>grant,37);
    console.log(JSON.stringify({state:r.state,reason:r.reason,count:r.candidateIds?.length,
      matchedFreshSet:JSON.stringify(r.candidateIds)===JSON.stringify(late)}));
  }
} finally {db.close()}
