// Store rendered proof pixels per revision. Reloading the original gallery is not
// sufficient to prove what a couple saw, even when a file name stays the same.
const DB='shubhavele.album.proof.media.1';
function open(){return new Promise((yes,no)=>{const r=indexedDB.open(DB,1);r.onupgradeneeded=()=>r.result.createObjectStore('proof');r.onsuccess=()=>yes(r.result);r.onerror=()=>no(r.error);});}
async function imageBlob(url) {
 const img=new Image();img.crossOrigin='anonymous';img.src=url;await img.decode();
 const scale=Math.min(1,1400/Math.max(img.naturalWidth,img.naturalHeight)),c=document.createElement('canvas');c.width=Math.max(1,Math.round(img.naturalWidth*scale));c.height=Math.max(1,Math.round(img.naturalHeight*scale));
 const g=c.getContext('2d');g.fillStyle='#fff';g.fillRect(0,0,c.width,c.height);g.drawImage(img,0,0,c.width,c.height);
 return new Promise((ok,bad)=>c.toBlob(b=>b?ok(b):bad(Error('Could not capture proof pixels.')),'image/jpeg',.88));
}
export async function saveProofPixels(project,proof,photos) {
 const dict=new Map(photos.map(p=>[p.id,p]));const db=await open();
 try {
  // Resize sequentially to keep image decode memory bounded on small phones.
  const rows=[];for(const id of Object.keys(proof.assets)){const p=dict.get(id);if(!p?.src)throw Error('Photo unavailable for proof: '+(p?.name||id));rows.push([id,await imageBlob(p.src)]);}
  await new Promise((ok,bad)=>{const t=db.transaction('proof','readwrite');t.oncomplete=ok;t.onerror=()=>bad(t.error);t.onabort=()=>bad(t.error||Error('Proof storage interrupted.'));for(const [id,b] of rows)t.objectStore('proof').put(b,[project,proof.id,id]);});
 } finally {db.close();}
}
export async function loadProofPixels(project,proof){const db=await open();try {const t=db.transaction('proof','readonly'),store=t.objectStore('proof');return new Map(await Promise.all(Object.keys(proof.assets).map(id=>new Promise((ok,bad)=>{const r=store.get([project,proof.id,id]);r.onerror=()=>bad(r.error);r.onsuccess=()=>ok([id,r.result||null]);}))));}finally{db.close();}}
// Remove only a newly attempted proof whose archive entry never committed.
export async function discardProofPixels(project,proof){
 const db=await open();
 try{
  await new Promise((resolve,reject)=>{
   const tx=db.transaction('proof','readwrite'),store=tx.objectStore('proof');
   tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error);
   for(const id of Object.keys(proof.assets))store.delete([project,proof.id,id]);
  });
 }finally{db.close();}
}
export async function deleteAlbumAssets(projectId){const db=await open();try{await new Promise((ok,bad)=>{const t=db.transaction('proof','readwrite');t.objectStore('proof').delete(IDBKeyRange.bound([String(projectId)],[String(projectId),[]]));t.oncomplete=ok;t.onerror=()=>bad(t.error);t.onabort=()=>bad(t.error);});}finally{db.close();}}

// Renderers can observe an old localStorage mirror after another tab releases
// its Web Lock. Compare archive digests inside one IndexedDB writer transaction.
// Only browser contexts with synchronous local mirrors opt in to this adapter.
export async function guardArchive(key,before,after,apply,read,conflict,restore) {
 const sum=async text=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(text)))).join('.');
 const [previous,next]=await Promise.all([sum(before),sum(after)]);
 const db=await new Promise((ok,bad)=>{
  const open=indexedDB.open('shubhavele.album.archive-heads.v1',1);
  open.onupgradeneeded=()=>open.result.createObjectStore('heads');
  open.onsuccess=()=>ok(open.result);
  open.onerror=()=>bad(open.error);
 });
 try{
  await new Promise((ok,bad)=>{
   const tx=db.transaction('heads','readwrite'),store=tx.objectStore('heads'),req=store.get(key);
   let failure,applied=false;
   req.onsuccess=()=>{
    try{
     if((req.result!==undefined&&req.result!==previous)||read()!==before)throw conflict();
     try{apply()}catch(e){
      // A mirror write can commit even when acknowledgement is lost.
      if(read()!==after)throw e;
      failure=e;
     }
     applied=true;store.put(next,key);
    }catch(e){failure=e;tx.abort()}
   };
   tx.oncomplete=()=>failure?bad(failure):ok();
   tx.onabort=()=>{
    // The mirror is synchronous, but the digest transaction may still abort.
    // Never undo a later writer or a different project.
    if(applied){
     try{if(read()===after)restore()}catch{bad(conflict());return}
    }
    bad(failure||tx.error||Error('Album archive transaction interrupted'))
   };
  });
 }finally{db.close()}
}
