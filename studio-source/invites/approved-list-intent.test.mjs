import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

// Evaluate only the existing ordinary list display branch with deferred empty
// fictional results. No actual photo, approval read, selection, decode or save.
const source=readFileSync(new URL('./index.js',import.meta.url),'utf8');
const start=source.indexOf(" if(act==='approved'){"),end=source.indexOf(' if(b.dataset.out&&!busy)',start);
assert.ok(start>=0&&end>start);
const branch=source.slice(start,end);
const switchStart=source.match(/if\(b\.dataset\.mode\)\{\n\s*((?:approvedListIntent\+\+;)?mode=b\.dataset\.mode;)/)?.[1];
assert.ok(switchStart,'existing edition selection prefix');
const unavailable='The approved list could not be opened.';
const empty='No couple-approved photos in this project yet. You can upload a portrait instead.';
function fixture(){
 const make=new Function(
  "let mode='invitation',alive=true,approvedListIntent=0;"+
  "const notes=[],deferred=[],clears=[];"+
  "const area={replaceChildren(){clears.push(mode)}};"+
  "const ctx={getApprovedPhotos:()=>new Promise((resolve,reject)=>deferred.push({resolve,reject}))};"+
  "const note=message=>{if(alive)notes.push(message)},$=()=>area;"+
  "async function click(){const act='approved';"+branch+"}"+
  "function switchEdition(id){const b={dataset:{mode:id}};"+switchStart+"}"+
  "return {click,switchEdition,notes,deferred,clears};");
 return make();
}
test('obsolete failed list cannot announce after an edition switch',async()=>{
 const f=fixture(),first=f.click();f.switchEdition('date');f.deferred[0].reject(Error('fictional old failure'));await first;
 assert.deepEqual(f.notes,[]);assert.deepEqual(f.clears,[]);assert.equal(f.deferred.length,1);
});
test('switching away and back invalidates an earlier empty list',async()=>{
 const f=fixture(),first=f.click();f.switchEdition('date');f.switchEdition('invitation');f.deferred[0].resolve([]);await first;
 assert.deepEqual(f.notes,[]);assert.deepEqual(f.clears,[]);assert.equal(f.deferred.length,1);
});
test('newest empty list wins over an older rejected request',async()=>{
 const f=fixture(),first=f.click(),second=f.click();f.deferred[1].resolve([]);await second;
 f.deferred[0].reject(Error('fictional old failure'));await first;
 assert.deepEqual(f.notes,[empty]);assert.deepEqual(f.clears,['invitation']);assert.equal(f.deferred.length,2);
});
test('newest failure wins over an older empty list',async()=>{
 const f=fixture(),first=f.click(),second=f.click();f.deferred[1].reject(Error('fictional current failure'));await second;
 f.deferred[0].resolve([]);await first;
 assert.deepEqual(f.notes,[unavailable]);assert.deepEqual(f.clears,[]);assert.equal(f.deferred.length,2);
});
test('current failure retains ordinary error and current empty list retains ordinary notice',async()=>{
 const failed=fixture(),p=failed.click();failed.deferred[0].reject(Error('fictional current failure'));await p;
 assert.deepEqual(failed.notes,[unavailable]);assert.deepEqual(failed.clears,[]);assert.equal(failed.deferred.length,1);
 const blank=fixture(),q=blank.click();blank.deferred[0].resolve([]);await q;
 assert.deepEqual(blank.notes,[empty]);assert.deepEqual(blank.clears,['invitation']);assert.equal(blank.deferred.length,1);
});
