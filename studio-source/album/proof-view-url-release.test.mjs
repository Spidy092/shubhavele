import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

// Only evaluate existing ordinary proof-view URL lifecycle and direct Layout desk navigation.
// No real URL creation, image decode, IndexedDB, upload, proof mutation or approval.
const source=readFileSync(new URL('./index.js',import.meta.url),'utf8');
const piece=(start,end)=>{const a=source.indexOf(start),b=source.indexOf(end,a);assert.ok(a>=0&&b>a,start);return source.slice(a,b)};
const lifecycle=piece('function release()',' const sourceText=');
const navigation=piece("else if(act==='edit')"," else if(act==='prev'||act==='next')");
const makeFixture=new Function(`return function fixture(){
 let tab='proofs',rev='',missingRevision='',gen=0,gone=false,urls=[],proofPhotos=new Map(),proofBlobs=new Map();
 const state={proofs:[{id:'fictional-r1',assets:{a:{id:'a'}}}]},pid='fictional-project';
 const created=[],revoked=[],draws=[],notes=[];
 let allow=true,pending;
 const URL={
  createObjectURL(blob){if(!(blob instanceof Blob))throw Error('synthetic Blob only');const url='blob:fictional-'+(created.length+1);created.push(url);return url},
  revokeObjectURL(url){revoked.push(url)}
 };
 const loadProofPixels=()=>pending;
 const note=message=>notes.push(message),draw=()=>draws.push(tab);
 const mayLeaveReview=()=>allow;
 ${lifecycle}
 async function navigate(act){const p=state.proofs.find(v=>v.id===rev);if(false){} ${navigation}}
 return {navigate,prepare(promise){pending=promise;},read(promise){pending=promise;return getRevision('fictional-r1')},allowLeave(value){allow=value},
  view:()=>({tab,rev,gen,urls:[...urls],photos:proofPhotos.size,blobs:proofBlobs.size,created:[...created],revoked:[...revoked],draws:[...draws],notes:[...notes]})};
}`)();
const pixels=()=>new Map([['a',new Blob(['fictional non-image bytes'])]]);
const deferred=()=>{let resolve;const promise=new Promise(r=>resolve=r);return {promise,resolve};};

test('leaving a loaded proof view releases its local URL and buffers, reopening reloads',async()=>{
 const f=makeFixture();await f.read(Promise.resolve(pixels()));
 assert.equal(f.view().photos,1);
 await f.navigate('edit');
 const left=f.view();assert.equal(left.tab,'edit');assert.deepEqual(left.revoked,['blob:fictional-1']);
 assert.deepEqual(left.urls,[]);assert.equal(left.photos,0);assert.equal(left.blobs,0);
 f.prepare(Promise.resolve(pixels()));await f.navigate('proofs');
 const reopened=f.view();assert.equal(reopened.tab,'proofs');assert.deepEqual(reopened.urls,['blob:fictional-2']);assert.equal(reopened.photos,1);
});

test('leaving while a proof-view read is pending ignores the late pixels and avoids a redraw',async()=>{
 const f=makeFixture(),d=deferred(),loading=f.read(d.promise);
 await f.navigate('edit');const before=f.view();
 d.resolve(pixels());await loading;
 const after=f.view();assert.equal(after.tab,'edit');assert.equal(after.photos,0);assert.equal(after.blobs,0);
 assert.deepEqual(after.created,[]);assert.deepEqual(after.revoked,[]);assert.deepEqual(after.draws,before.draws);
});

test('cancelling leave preserves the pending current proof-view read',async()=>{
 const f=makeFixture(),d=deferred(),loading=f.read(d.promise);f.allowLeave(false);
 await f.navigate('edit');assert.equal(f.view().tab,'proofs');
 d.resolve(pixels());await loading;
 assert.equal(f.view().photos,1);assert.deepEqual(f.view().urls,['blob:fictional-1']);assert.deepEqual(f.view().revoked,[]);
});
