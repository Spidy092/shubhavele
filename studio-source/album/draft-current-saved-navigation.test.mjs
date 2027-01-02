import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

// Evaluate only ordinary navigation guard and inert layout-file presentation.
// No actual file, storage, photo, approval, proof, export or network.
const source=readFileSync(new URL('./index.js',import.meta.url),'utf8');
const take=(start,end)=>{const a=source.indexOf(start),b=source.indexOf(end,a);assert.ok(a>=0&&b>a,start);return source.slice(a,b)};
const guardSource=take(' function mayLeaveWorktable(',' function closeInspection');
const addSource=take(' async function addLayoutFile(f)',' const galleryVersion=');
// The actual existing shared save records the full successful snapshot identity.
assert.match(take(' async function saveCurrent(next)',' // Working layouts only.'),/expected=identity\(next\);/);
const initial={version:1,title:'Fictional unsaved draft',spreads:[{id:'first'}],proofs:[]};
const prior={...initial,title:'Fictional previous saved copy'};
const discard='Open Projects without saving these album draft changes? Your latest save failed.';
function fixture({same=false,conflict=false,failure=true,pending=0,allowConfirm=false,allowReview=true}={}){
 const confirms=[],reviews=[],notes=[],saved=[],focus=[];
 const deps={initial,prior:same?initial:prior,conflict,failure,pending,
  confirm(message){confirms.push(message);return allowConfirm},
  review(destination){reviews.push(destination);return allowReview},
  note(message){notes.push(message)},saved,focus};
 const make=new Function('deps',`
  const clone=structuredClone,identity=a=>JSON.stringify(a??null),conflictCode='ALBUM_LOCAL_SAVE_CONFLICT',LAYOUT_CARD_MAX_BYTES=1024;
  let state=clone(deps.initial),expected=identity(deps.prior),conflicted=deps.conflict,
    draftFailureNotice=deps.failure?'Fictional earlier failure':null,draftWritesPending=deps.pending;
  let gone=false,layoutReading=false,busy=false,reviewPending=false,tab='edit',cur=0;
  const window={confirm:deps.confirm},mayLeaveReview=deps.review,reviewInput=()=>null,note=deps.note;
  const host={inert:false,querySelector(){return {focus(){deps.focus.push(true)}}}};
  const newSpreadFromLayout=()=>({id:'second'}),remember=()=>{},browse=i=>{cur=i};
  // Inert successful receipt mirrors the existing saveCurrent full-snapshot expected assignment.
  async function saveCurrent(next){deps.saved.push(clone(next));expected=identity(next)}
  `+guardSource+addSource+`
  return {mayLeaveWorktable,addLayoutFile,matching:()=>identity(state)===expected};
 `)(deps);
 return {...make,confirms,reviews,notes,saved,focus};
}
test('an existing successful ordinary layout addition supersedes the old failed-draft discard warning',async()=>{
 const f=fixture();
 assert.equal(f.mayLeaveWorktable('Projects'),false);
 assert.deepEqual(f.confirms,[discard]);f.confirms.length=0;
 await f.addLayoutFile({size:10,text:async()=> 'fictional layout marker'});
 assert.equal(f.matching(),true);
 assert.deepEqual(f.saved,[{...initial,spreads:[{id:'first'},{id:'second'}]}]);
 assert.equal(f.notes.at(-1),'Added an empty spread. Choose this project’s photos for its frames.');
 assert.equal(f.mayLeaveWorktable('Projects'),true);
 assert.deepEqual(f.confirms,[]);assert.deepEqual(f.reviews,['Projects']);
});
test('a truly unsaved failed draft still requires explicit discard',()=>{
 const f=fixture();assert.equal(f.matching(),false);
 assert.equal(f.mayLeaveWorktable('Projects'),false);
 assert.deepEqual(f.confirms,[discard]);assert.deepEqual(f.reviews,[]);
});
test('conflict still requires explicit discard even if the local identity equals the prior receipt',()=>{
 const f=fixture({same:true,conflict:true});assert.equal(f.matching(),true);
 assert.equal(f.mayLeaveWorktable('Projects'),false);
 assert.deepEqual(f.confirms,[discard]);assert.deepEqual(f.reviews,[]);
});
test('pending actions still block leaving before stale-failure handling',()=>{
 const f=fixture({same:true,pending:1});assert.equal(f.mayLeaveWorktable('Projects'),false);
 assert.deepEqual(f.confirms,[]);assert.deepEqual(f.reviews,[]);
 assert.equal(f.notes.at(-1),'Wait for the current album action to finish before leaving the album.');
});
test('a current saved identity does not bypass the existing review-leave check',()=>{
 const f=fixture({same:true,allowReview:false});assert.equal(f.mayLeaveWorktable('Projects'),false);
 assert.deepEqual(f.confirms,[]);assert.deepEqual(f.reviews,['Projects']);
});
test('without a failed marker the ordinary existing leave behavior is unchanged',()=>{
 const f=fixture({failure:false});assert.equal(f.matching(),false);
 assert.equal(f.mayLeaveWorktable('Projects'),true);assert.deepEqual(f.confirms,[]);assert.deepEqual(f.reviews,['Projects']);
});
