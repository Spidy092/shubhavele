// Local Workerd rehearsal only. No deploy config, public route, credentials,
// deletion, guest releases, cloud processor or real photographs.
const sk=['workspace','project','event'],ids=[...sk,'device','function','source'];
const fields=[...ids,'state','hash','bytes','object','version','reservation'];
const clean=x=>typeof x==='string'&&x.length>0&&x.length<=256&&x===x.trim()&&!x.includes('\0');
const hex=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
const positive=x=>Number.isSafeInteger(x)&&x>0;
const token=x=>typeof x==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(x);
const pick=(o,k)=>Object.freeze(Object.fromEntries(k.map(f=>[f,o?.[f]])));
const same=(a,b,k)=>!!a&&!!b&&k.every(f=>a[f]===b[f]);
const exact=(o,k)=>!!o&&typeof o==='object'&&Object.keys(o).length===k.length&&k.every(f=>Object.hasOwn(o,f));
const h=async b=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',b))).map(x=>x.toString(16).padStart(2,'0')).join('');
const txt=s=>new TextEncoder().encode(s);
const digest=(r,k)=>h(txt(JSON.stringify(k.map(f=>r[f]))));
const held=status=>({status,localAction:'keep-original',guestReleaseAuthorized:false});
export function createFixtureR2OriginalSink({bucket,authorize,readApprovedReceipt,maxBytes}){
 if(typeof bucket?.get!=='function'||typeof bucket?.put!=='function'||![authorize,readApprovedReceipt].every(f=>typeof f==='function')||!positive(maxBytes)||maxBytes>32*1024*1024)throw TypeError('explicit fixture binding, authority and byte budget required');
 async function allowed(a,r,op){try{return ids.every(k=>clean(r?.[k]))&&await authorize(a,r,op)===true}catch{return false}}
 async function authority(a,r,op){
   if(!await allowed(a,r,op))return null;
   try{const s=await readApprovedReceipt(a,r);
    if(!exact(s,fields)||!same(s,r,ids)||s.state!=='committed'||!positive(s.bytes)||s.bytes>maxBytes||!hex(s.hash)||!hex(s.object)||!clean(s.version)||!token(s.reservation))return null;
    return s.object===await h(txt(JSON.stringify([...sk.map(f=>s[f]),s.reservation])))?pick(s,fields):null;
   }catch{return null}
 }
 async function binding(r){
   const scoped=await digest(r,sk),source=await digest(r,ids),revision=await h(txt(r.version));
   // No path is supplied by the source or guest. Version/fingerprint/receipt
   // conflicts cannot create another key for the same source+logical version.
   return {key:'private-original-fixture/v1/'+scoped+'/'+source+'/'+revision,meta:{
    schema:'local-gateway-fixture-v1',scope:scoped,source,localObject:r.object,localVersion:r.version,receipt:r.reservation,sha:r.hash}};
 }
 async function inspect(r,b){
  try{
    const obj=await bucket.get(b.key);
    if(!obj)return {state:'absent'};
    if(obj.key!==b.key||!clean(obj.version)||obj.size!==r.bytes||obj.httpMetadata?.contentType!=='application/octet-stream'||
      obj.httpMetadata?.cacheControl!=='private, no-store'||!exact(obj.customMetadata,Object.keys(b.meta))||!same(obj.customMetadata,b.meta,Object.keys(b.meta))){
      await obj.body?.cancel();return {state:'conflict'};
    }
    const bytes=new Uint8Array(await obj.arrayBuffer());
    if(bytes.byteLength!==r.bytes||await h(bytes)!==r.hash)return {state:'conflict'};
    return {state:'verified',version:obj.version};
  }catch{return {state:'unavailable'}}
 }
 const result=(r,b,version)=>({...held('verified-fixture-original'),objectId:b.key,objectVersion:version,sha:r.hash,byteSize:r.bytes,localObject:r.object,localVersion:r.version});
 async function run(actor,ref,bytes){
   const r=pick(ref,ids),receipt=await authority(actor,r,'original-sink');
   if(!receipt)return held('not-available');
   const b=await binding(receipt),match=await inspect(receipt,b);
   if(!same(receipt,await authority(actor,r,'original-sink'),fields))return held('not-available');
   if(match.state==='verified')return result(receipt,b,match.version);
   if(match.state==='conflict')return held('immutable-conflict');
   if(match.state!=='absent')return held('unconfirmed');
   if(!(bytes instanceof Uint8Array)||bytes.byteLength!==receipt.bytes||bytes.byteLength>maxBytes)return held('source-not-confirmed');
   // Immutable local copy is pinned to the committed receipt before write;
   // R2's native SHA option adds the independent upload-integrity condition.
   const value=bytes.slice();
   if(await h(value)!==receipt.hash||!same(receipt,await authority(actor,r,'original-sink'),fields))return held('source-not-confirmed');
   try{await bucket.put(b.key,value,{onlyIf:{etagDoesNotMatch:'*'},sha256:receipt.hash,
      customMetadata:b.meta,httpMetadata:{contentType:'application/octet-stream',cacheControl:'private, no-store'}});}
   catch{} // lost/failed responses are allowed only to trigger independent readback, never a new key
   const after=await inspect(receipt,b);
   if(!same(receipt,await authority(actor,r,'original-sink'),fields))return held('not-available');
   return after.state==='verified'?result(receipt,b,after.version):held(after.state==='conflict'?'immutable-conflict':'unconfirmed');
 }
 return {transfer:run};
}
