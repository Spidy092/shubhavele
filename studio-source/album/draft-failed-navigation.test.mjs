import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

// Existing ordinary draft/save navigation expressions only. No actual editor,
// storage, proof, media, export, network, or user confirmation.
const source=readFileSync(new URL('./index.js',import.meta.url),'utf8');
const take=(start,end)=>{
 const i=source.indexOf(start),j=source.indexOf(end,i);
 assert.ok(i>=0&&j>i,start);return source.slice(i,j);
};
function fixture(){
 const pending=[],notes=[],confirms=[],reviews=[],draws=[];
 let allowConfirm=false,allowReview=true,readResult=null,reloads=0;
 const deps={
  initial:{version:1,title:'Fictional unsaved draft',spreads:[{title:'Fictional spread'}],proofs:[]},
  remember(){},clone:structuredClone,
  saveCurrent(snapshot){
   let resolve,reject;
   const promise=new Promise((yes,no)=>{resolve=yes;reject=no});
   pending.push({snapshot,promise,resolve,reject});return promise;
  },
  conflictCode:'ALBUM_LOCAL_SAVE_CONFLICT',
  note(message){notes.push(message)},
  confirm(message){confirms.push(message);return allowConfirm},
  review(destination){reviews.push(destination);return allowReview},
  reload(){reloads++;if(readResult instanceof Error)throw readResult;return readResult},
  draw(){draws.push(true)}
 };
 const guard=new Function('deps',`
 const {remember,clone,saveCurrent,conflictCode}=deps;
 let state=clone(deps.initial),msg='',gone=false,busy=false,reviewPending=false,layoutReading=false;
 let latestDraft='',expected='',conflicted=false,renderedReview=null,cur=0,tab='edit',rev='';
 const past=[],future=[];
 const working=()=>JSON.stringify({title:state.title,spreads:state.spreads});
 const identity=JSON.stringify;
 const validAlbum=a=>a?.version===1&&Array.isArray(a.spreads)&&a.spreads.length&&Array.isArray(a.proofs);
 const note=message=>{msg=message;deps.note(message)};
 const window={confirm:deps.confirm},mayLeaveReview=deps.review,reviewInput=()=>null,ctx={reload:deps.reload};
 const draw=deps.draw,shown=()=>null;
 `+take(' let pendingSave=Promise.resolve()',' async function saveCurrent')+
 take(' function persist()',' async function discardUnrecordedProof')+
 take(' function mayLeaveWorktable(',' function closeInspection')+
 `return {persist,reopenSavedAlbum,mayLeaveWorktable,
  title:()=>state.title,editTitle:title=>{state.title=title},dispose:()=>{gone=true}};`)(deps);
 return {...guard,pending,notes,confirms,reviews,draws,
  confirm(value){allowConfirm=value},review(value){allowReview=value},
  saved(value){readResult=value},reloads:()=>reloads};
}
const errorNotice='Could not save this album. Keep this tab open and retry.';
const discardNotice='Open Projects without saving these album draft changes? Your latest save failed.';
const fail=async(f,i,message='fictional failed save')=>{
 const error=Error(message);f.pending[i].reject(error);await assert.rejects(f.pending[i].promise,{message});
};

test('failed latest working draft stays open unless the user explicitly discards it',async()=>{
 const f=fixture(),result=f.persist();assert.equal(result,f.pending[0].promise);
 await fail(f,0);assert.equal(f.notes.at(-1),errorNotice);
 assert.equal(f.mayLeaveWorktable('Projects'),false);
 assert.deepEqual(f.confirms,[discardNotice]);assert.deepEqual(f.reviews,[]);
 assert.equal(f.title(),'Fictional unsaved draft');assert.equal(f.pending.length,1);
 f.confirm(true);f.review(false);assert.equal(f.mayLeaveWorktable('Projects'),false);
 f.confirm(false);f.review(true);assert.equal(f.mayLeaveWorktable('Projects'),false,'discard consent cannot survive cancelled navigation');
 f.confirm(true);assert.equal(f.mayLeaveWorktable('Projects'),true);
 assert.equal(f.pending.length,1,'navigation must not retry a save');assert.equal(f.title(),'Fictional unsaved draft');
});

test('latest successful retry clears a previous failed-draft warning without adding writes',async()=>{
 const f=fixture();f.persist();await fail(f,0);
 assert.equal(f.mayLeaveWorktable('Projects'),false);
 f.editTitle('Fictional corrected title');const result=f.persist();f.pending[1].resolve();await result;
 assert.equal(f.notes.at(-1),'Album draft saved.');
 assert.equal(f.mayLeaveWorktable('Projects'),true);assert.equal(f.confirms.length,1);
 assert.deepEqual(f.pending.map(p=>p.snapshot.title),['Fictional unsaved draft','Fictional corrected title']);
});

test('overlapping receipts only let the newest settled draft decide failure, preserving pending guard',async()=>{
 const f=fixture();f.persist();f.editTitle('Fictional latest');const second=f.persist();
 f.pending[1].resolve();await second;
 assert.equal(f.mayLeaveWorktable('Projects'),false,'older pending save still gates leaving');
 await fail(f,0);assert.ok(!f.notes.includes(errorNotice),'old rejected receipt cannot announce as newest failure');
 assert.equal(f.mayLeaveWorktable('Projects'),true);assert.deepEqual(f.confirms,[]);
 const g=fixture(),first=g.persist();g.editTitle('Fictional latest failed');g.persist();
 await fail(g,1);g.pending[0].resolve();await first;
 assert.equal(g.notes.at(-1),errorNotice);
 assert.equal(g.mayLeaveWorktable('Projects'),false,'old successful receipt cannot clear newest failure');
 assert.deepEqual(g.confirms,[discardNotice]);assert.equal(g.pending.length,2);
});

test('conflict failure remains protected through cancelled and unavailable reopen; valid confirmed replacement clears it',async()=>{
 const f=fixture(),result=f.persist(),conflict=Object.assign(Error('Fictional newer album is saved.'),{code:'ALBUM_LOCAL_SAVE_CONFLICT'});
 f.pending[0].reject(conflict);await assert.rejects(result,{code:conflict.code});
 assert.equal(f.notes.at(-1),conflict.message);
 await f.reopenSavedAlbum();assert.equal(f.reloads(),0);
 assert.equal(f.mayLeaveWorktable('Projects'),false);
 f.confirm(true);f.saved(null);await assert.rejects(f.reopenSavedAlbum(),/saved album is no longer available/);
 assert.equal(f.title(),'Fictional unsaved draft');
 f.confirm(false);assert.equal(f.mayLeaveWorktable('Projects'),false);
 f.confirm(true);f.saved({version:1,title:'Fictional saved copy',spreads:[{}],proofs:[]});await f.reopenSavedAlbum();
 assert.equal(f.title(),'Fictional saved copy');assert.equal(f.reloads(),2);assert.equal(f.draws.length,1);
 assert.equal(f.notes.at(-1),'Reopened the latest saved album.');
 f.confirm(false);assert.equal(f.mayLeaveWorktable('Projects'),true);assert.equal(f.pending.length,1);
});

test('forced unmount cannot announce a delayed local draft error',async()=>{
 const f=fixture();f.persist();f.dispose();await fail(f,0);
 assert.deepEqual(f.notes,[]);assert.equal(f.pending.length,1);
});
