// Offline calculator. Inputs are measured, pre-authorized observations for
// one local stream, not journal-page counts, plan limits or a quota reservation.
const keys=['pendingBytes','uploadBitsPerSecond','incomingBitsPerSecond'];
const fail=field=>{throw Object.assign(new Error('INVALID_LOCAL_TRANSFER_OBSERVATION'),{code:'INVALID_LOCAL_TRANSFER_OBSERVATION',field});};
function exact(value,field){
 if(value===null)return null; // Explicitly unknown, never assumed zero.
 if(typeof value==='number'&&Number.isSafeInteger(value)&&value>=0)return BigInt(value);
 if(typeof value==='string'&&/^(0|[1-9][0-9]*)$/.test(value))return BigInt(value);
 return fail(field);
}
const seconds=(bits,bps)=>(bits+bps-1n)/bps; // Display an estimate rounded up to whole seconds.
const decimal=value=>value===null?null:String(value);

export function estimateLocalTransferDrain(observation){
 if(!observation||typeof observation!=='object'||Array.isArray(observation))fail('observation');
 for(const key of keys){if(!Object.hasOwn(observation,key))fail(key);}
 const pending=exact(observation.pendingBytes,'pendingBytes');
 const upload=exact(observation.uploadBitsPerSecond,'uploadBitsPerSecond');
 const incoming=exact(observation.incomingBitsPerSecond,'incomingBitsPerSecond');
 const ideal=pending!==null&&upload!==null&&upload>0n?seconds(8n*pending,upload):null;
 const spare=upload!==null&&incoming!==null?upload-incoming:null;

 let state='unknown',drain=null;
 if(pending===0n)state='empty-snapshot';
 else if(pending!==null&&spare!==null){
  if(spare<=0n)state='not-draining-at-observed-rates';
  else{
   state='estimated-at-observed-rates';
   drain=seconds(8n*pending,spare);
  }
 }
 return {
  kind:'local-transfer-drain-estimate',state,
  pendingBytes:decimal(pending),uploadBitsPerSecond:decimal(upload),incomingBitsPerSecond:decimal(incoming),
  spareBitsPerSecond:decimal(spare),idealTransferSeconds:decimal(ideal),estimatedDrainSeconds:decimal(drain),
 };
}
