// Generate comparable inventory rows from two explicitly measured local lists.
// No paths, provider access, backup/restore, or denial assertions.
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
import {restoreInventoryRoles} from './restore-preflight.mjs';

const ref=v=>typeof v==='string'&&/^[a-zA-Z0-9][a-zA-Z0-9._:-]{0,127}$/.test(v);
const sha=v=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
const bad=code=>Object.assign(new Error(code),{code});
const blocked=codes=>({status:'blocked',codes});

function measure(entries){
 if(!Array.isArray(entries))throw bad('inventory-entries-required');
 const keys=new Set(),rows=[];
 for(const item of entries){
  const {key,bytes,sha256}=item??{};
  if(typeof key!=='string'||!key.length||Buffer.byteLength(key,'utf8')>2048||
     !Number.isSafeInteger(bytes)||bytes<0||!sha(sha256))throw bad('invalid-inventory-entry');
  if(keys.has(key))throw bad('duplicate-inventory-key');
  keys.add(key);rows.push([key,bytes,sha256]);
 }
 // Raw names remain significant. No case folding, Unicode normalization,
 // trimming, filename guessing, or filesystem interpretation.
 rows.sort((a,b)=>a[0]<b[0]?-1:a[0]>b[0]?1:0);
 const value=['shubhavele.restore-inventory.v1',rows];
 return {count:rows.length,digest:createHash('sha256').update(JSON.stringify(value),'utf8').digest('hex')};
}

export function buildRestoreInventory(input){
 try{
  const {scope,source,target,bindings}=input??{},roles=restoreInventoryRoles(scope?.product);
  if(!roles.length||!ref(scope?.scopeRef)||!ref(source?.groupRef)||!ref(source?.snapshotRef)||
     !ref(target?.groupRef)||source.groupRef===target.groupRef||target.routing!=='isolated')
   return blocked(['invalid-inventory-scope']);
  if(!Array.isArray(bindings)||bindings.length!==roles.length)return blocked(['incomplete-inventory']);
  const found=new Map(bindings.map(row=>[row?.role,row]));
  if(found.size!==roles.length||roles.some(role=>!found.has(role)))return blocked(['incomplete-inventory']);
  const refs=bindings.flatMap(row=>[row?.sourceRef,row?.targetRef]);
  if(!refs.every(ref)||new Set(refs).size!==refs.length)return blocked(['bindings-not-distinct']);
  const mismatchRoles=[];
  const inventory=roles.map(role=>{
   const row=found.get(role),expected=measure(row.expected),observed=measure(row.observed);
   if(expected.count!==observed.count||expected.digest!==observed.digest)mismatchRoles.push(role);
   return {role,scope:{product:scope.product,scopeRef:scope.scopeRef},sourceGroupRef:source.groupRef,
    targetGroupRef:target.groupRef,snapshotRef:source.snapshotRef,sourceRef:row.sourceRef,targetRef:row.targetRef,
    expectedCount:expected.count,observedCount:observed.count,expectedDigest:expected.digest,observedDigest:observed.digest};
  });
  return {status:mismatchRoles.length?'inventory-mismatch':'inventory-matches',mismatchRoles,inventory};
 }catch(error){
  return blocked([error.code??'invalid-inventory-input']);
 }
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 let result;
 try{result=buildRestoreInventory(JSON.parse(readFileSync(0,'utf8')));}
 catch{result=blocked(['invalid-inventory-input']);}
 process.stdout.write(JSON.stringify(result)+'\n');
 if(result.status!=='inventory-matches')process.exitCode=1;
}
