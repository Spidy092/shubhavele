// NONSHIPPING C07 local reader compatibility observation only.
// No actual deployment authority, prod token, network, writes, or route change.
// Two matching R2 inventories plus explicitly controlled synthetic writer
// quiescence are necessary local evidence, never a production release proof.
const idPattern=/^[a-zA-Z0-9_-]{16,96}$/;
const keyPattern=/^live\/([a-zA-Z0-9_-]{16,96})\/index\.html$/;
const calendarKind='calendar-first-live-v1',maxBytes=512*1024;
const encoder=new TextEncoder();
const digest=async text=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',encoder.encode(text))),b=>b.toString(16).padStart(2,'0')).join('');
const positive=v=>Number.isSafeInteger(v)&&v>0;
const esc=v=>encodeURIComponent(v).replaceAll('-','%2D');
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const unavailable=(reason,extra={})=>({status:'blocked',reason,productionEligible:false,...extra});
const fail=code=>{throw Object.assign(new Error(code),{code})};
const stamp=o=>o?.uploaded?.getTime();
async function identify(listed,object){
 const publicId=listed.key.match(keyPattern)?.[1];
 // Node Miniflare R2 proxy exposes body as a one-use accessor; do not
 // claim it before the single text() read. Native object identity is checked below.
 if(!idPattern.test(publicId||'')||!object||typeof object.text!=='function')fail('inventory-key-or-object-invalid');
 try{
  if(object.key!==listed.key||object.version!==listed.version||object.etag!==listed.etag||
    object.size!==listed.size||stamp(object)!==stamp(listed))fail('inventory-object-changed');
  const m=object.customMetadata,generation=Number(m?.generation),uploaded=stamp(object);
  if(!m||m.publicId!==publicId||!positive(generation)||m.generation!==String(generation)||
    !positive(uploaded)||typeof object.version!=='string'||!object.version||
    typeof object.httpEtag!=='string'||!object.httpEtag||!Number.isSafeInteger(object.size)||object.size<1||object.size>maxBytes||
    !/^[a-f0-9]{64}$/.test(m.sha256||''))fail('inventory-object-invalid');
  let marker,expiresAt=null,revisionId=m.revisionId||null;
  if(m.kind===calendarKind){
   const keys=['calendar','generation','kind','months','publicId','revisionId','sha256'];
   if(Object.keys(m).sort().join(',')!==keys.join(',')||generation!==1||m.months!=='12'||m.calendar!=='Asia/Kolkata'||
     typeof revisionId!=='string'||!(/^[A-Za-z0-9_.:-]{1,128}$/.test(revisionId)))fail('inventory-calendar-marker-invalid');
   marker=`<!doctype html>\n<!-- sv:calendar-first:v1:${esc(publicId)}:1:${esc(revisionId)}:12:Asia/Kolkata -->\n`;
  }else if(m.kind==='live'||m.kind==='tombstone'){
   if(m.kind==='live'?!revisionId:!!revisionId||m.expiresAt!=null)fail('inventory-legacy-identity-invalid');
   if(m.expiresAt!=null){
    expiresAt=Number(m.expiresAt);
    if(!positive(expiresAt)||m.expiresAt!==String(expiresAt))fail('inventory-legacy-expiry-invalid');
   }
   marker=`<!doctype html>\n<!-- sv:1:${esc(publicId)}:${generation}:${m.kind}:${esc(revisionId||'')}:${expiresAt??''} -->\n`;
  }else fail('inventory-unknown-kind');
  const html=await object.text();
  if(encoder.encode(html).byteLength!==object.size||!html.startsWith(marker)||await digest(html)!==m.sha256)fail('inventory-artifact-mismatch');
  return {key:listed.key,kind:m.kind,generation,revisionId,expiresAt,uploaded,version:object.version,etag:object.httpEtag,sha256:m.sha256};
 }finally{if(!object.bodyUsed)await object.body?.cancel().catch(()=>{});}
}
async function scan(bucket,pageSize){
 const seen=new Set(),pages=new Set(),entries=[];
 let cursor;
 for(let page=0;page<512;page++){
  const list=await bucket.list({prefix:'live/',limit:pageSize,...(cursor?{cursor}:{})});
  if(!Array.isArray(list?.objects)||typeof list.truncated!=='boolean')fail('inventory-incomplete-list');
  for(const listed of list.objects){
   if(typeof listed?.key!=='string'||seen.has(listed.key)||seen.size>=512)fail('inventory-incomplete-list');
   seen.add(listed.key);
   entries.push(await identify(listed,await bucket.get(listed.key)));
  }
  if(!list.truncated){
   entries.sort((a,b)=>a.key<b.key?-1:a.key>b.key?1:0);
   return {entries,inventoryDigest:await digest(JSON.stringify(entries)),pages:page+1};
  }
  if(typeof list.cursor!=='string'||!list.cursor||pages.has(list.cursor))fail('inventory-incomplete-list');
  pages.add(list.cursor);cursor=list.cursor;
 }
 fail('inventory-incomplete-list');
}
const snapshotFence=f=>f&&f.scope==='synthetic-local-only'&&f.state==='closed'&&positive(f.epoch)?{scope:f.scope,state:f.state,epoch:f.epoch}:null;
// Explicit fixture-only fence callback is not a production authorization
// mechanism. Production must actually inhibit every marker producer until an
// independently verified compatible reader/rollback transition is complete.
export async function assessLocalReaderCompatibility(bucket,{readWriterFence,pageSize=100,target='old-or-default-off-v1'}={}){
 if(target!=='old-or-default-off-v1'||!Number.isSafeInteger(pageSize)||pageSize<1||pageSize>100)return unavailable('compatibility-scope-unavailable');
 if(typeof readWriterFence!=='function')return unavailable('writer-quiescence-unconfirmed');
 try{
  const before=snapshotFence(await readWriterFence());
  if(!before)return unavailable('writer-quiescence-unconfirmed');
  const a=await scan(bucket,pageSize),b=await scan(bucket,pageSize),after=snapshotFence(await readWriterFence());
  if(!after||!same(before,after))return unavailable('writer-quiescence-changed');
  if(a.inventoryDigest!==b.inventoryDigest||!same(a.entries,b.entries))return unavailable('inventory-changed');
  const special=b.entries.filter(x=>x.kind===calendarKind);
  const proof={count:b.entries.length,inventoryDigest:b.inventoryDigest,pages:b.pages,writerEpoch:after.epoch,
   firstMarkers:special.map(x=>({key:x.key,generation:x.generation,version:x.version,etag:x.etag,uploaded:x.uploaded}))};
  // Even an expired special marker remains incompatible/unresolved for this
  // old-reader snapshot; only an exact bridge or separately authorized denial
  // can remove the special carrier. Never infer a term or mutate an object.
  if(special.length)return unavailable('calendar-first-markers-unresolved',proof);
  return {status:'compatible-local-snapshot',target,productionEligible:false,requiresContinuedWriterFence:true,...proof};
 }catch(error){return unavailable(error.code||'inventory-unavailable');}
}
