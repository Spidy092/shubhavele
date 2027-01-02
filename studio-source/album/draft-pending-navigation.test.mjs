import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

// Only the ordinary working-draft presentation guard is evaluated: no editor
// mount, project media, approval, actual storage, external calls or export.
const source=readFileSync(new URL('./index.js',import.meta.url),'utf8');
const take=(start,end)=>{
 const i=source.indexOf(start),j=source.indexOf(end,i);
 assert.ok(i>=0&&j>i,start);return source.slice(i,j);
};
function fixture(){
 const pending=[],notes=[],confirms=[],reviews=[],focus=[];
 const state={spreads:[{title:'Fictional layout'}]};
 let allowReview=true,allowDiscard=false;
 const deps={
  remember(){},clone:structuredClone,state,
  saveCurrent(snapshot){
   let resolve,reject;
   const promise=new Promise((yes,no)=>{resolve=yes;reject=no});
   pending.push({snapshot,promise,resolve,reject});return promise;
  },
  conflictCode:'ALBUM_LOCAL_SAVE_CONFLICT',
  note(message){notes.push(message)},
  busy:false,reviewPending:false,layoutReading:false,
  window:{confirm(message){confirms.push(message);return allowDiscard}},
  mayLeaveReview(destination){reviews.push(destination);return allowReview},
  reviewInput(){return {value:'Fictional unsaved review',focus(){focus.push(true)}}}
 };
 const guard=new Function('deps',`
 const {remember,clone,state,saveCurrent,conflictCode,window,mayLeaveReview,reviewInput}=deps;
 let {busy,reviewPending,layoutReading}=deps,gone=false,msg='',expected=JSON.stringify(null),conflicted=false;
 const identity=JSON.stringify;
 const note=message=>{msg=message;deps.note(message)};
 `+take(' let pendingSave=Promise.resolve()',' async function saveCurrent')+
 take(' function persist()',' async function discardUnrecordedProof')+
 take(' function mayLeaveWorktable(',' function closeInspection')+
 `return {persist,reopenSavedAlbum,mayLeaveWorktable};`)(deps);
 return {...guard,state,pending,notes,confirms,reviews,focus,denyReview(){allowReview=false},allowDiscard(){allowDiscard=true}};
}
const leaveWait='Wait for the current album action to finish before leaving the album.';

test('pending ordinary working-draft save blocks navigation and reopen until successful receipt',async()=>{
 const f=fixture(),result=f.persist();
 assert.equal(result,f.pending[0].promise,'retain exact save promise');
 assert.equal(f.mayLeaveWorktable('Projects'),false);
 assert.equal(f.notes.at(-1),leaveWait);
 await assert.rejects(f.reopenSavedAlbum(),/Wait for this album action to finish before reopening/);
 assert.deepEqual(f.confirms,[]);assert.deepEqual(f.reviews,[]);
 f.pending[0].resolve();await result;
 assert.equal(f.mayLeaveWorktable('Projects'),true);
 await f.reopenSavedAlbum();assert.equal(f.confirms.length,1,'existing confirmation remains after settling');
 assert.deepEqual(f.reviews,['Projects']);assert.equal(f.pending.length,1);
});

test('overlapping saves remain guarded until both settle, preserving exact snapshots and failure feedback',async()=>{
 const f=fixture(),first=f.persist();
 f.state.spreads[0].title='Fictional corrected layout';
 const second=f.persist();
 assert.equal(first,f.pending[0].promise);assert.equal(second,f.pending[1].promise);
 assert.deepEqual(f.pending.map(x=>x.snapshot.spreads[0].title),['Fictional layout','Fictional corrected layout']);
 f.pending[0].resolve();await first;
 assert.equal(f.mayLeaveWorktable('Gallery'),false);
 await assert.rejects(f.reopenSavedAlbum(),/Wait for this album action to finish before reopening/);
 f.pending[1].reject(Error('fictional write failure'));
 await assert.rejects(second,/fictional write failure/);
 assert.equal(f.notes.at(-1),'Could not save this album. Keep this tab open and retry.');
 assert.equal(f.mayLeaveWorktable('Gallery'),false,'failed draft requires explicit discard');
 f.allowDiscard();assert.equal(f.mayLeaveWorktable('Gallery'),true);assert.equal(f.pending.length,2);
 f.denyReview();assert.equal(f.mayLeaveWorktable('Gallery'),false);assert.equal(f.focus.length,1);
});

test('conflict rejection retains existing precise note and releases the pending count',async()=>{
 const f=fixture(),result=f.persist();
 assert.equal(f.mayLeaveWorktable('Projects'),false);
 const error=Object.assign(Error('Fictional newer draft remains saved.'),{code:'ALBUM_LOCAL_SAVE_CONFLICT'});
 f.pending[0].reject(error);await assert.rejects(result,{code:error.code});
 assert.equal(f.notes.at(-1),error.message);
 assert.equal(f.mayLeaveWorktable('Projects'),false,'conflict failure requires explicit discard');
 f.allowDiscard();assert.equal(f.mayLeaveWorktable('Projects'),true);
 assert.equal(f.pending.length,1);
});
