import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

// Evaluate only the ordinary history-read prefix with fictional return values.
// No real Worker, authorization, storage, edit form, action or network runs.
const source=readFileSync(new URL('../desk.mjs',import.meta.url),'utf8');
const start=source.indexOf('    async function historyFor(id,force=false) {');
const end=source.indexOf('      const list = node("section", "");',start);
assert.ok(start>=0&&end>start,'existing history editor prefix');
const prefix=source.slice(start,end)+'\n}';
const unavailable='Booking history could not be confirmed. Refresh the calendar and try again.';
const previous={title:'Fictional previous editor'};
function fixture(response,{allow=true,error=null}={}){
 const reads=[],edits=[];let editor=previous,leaveChecks=0;
 const historyFor=Function('api','base','mayLeaveBooking','edit',prefix+'\nreturn historyFor;')(
  async path=>{reads.push(path);if(error)throw error;return response;},
  '/fictional/',()=>{leaveChecks++;return allow;},
  row=>{edits.push(row);editor=row;});
 return {historyFor,reads,edits,editor:()=>editor,leaveChecks:()=>leaveChecks};
}
const path='/fictional/bookings/fictional-existing';
test('empty successful history cannot replace the current editor with a new ceremony',async()=>{
 const f=fixture([]);
 await assert.rejects(f.historyFor('fictional-existing'),{message:unavailable});
 assert.deepEqual(f.reads,[path]);assert.deepEqual(f.edits,[]);assert.equal(f.editor(),previous);
});
test('non-array and missing or unusable first record return ordinary unavailable feedback',async()=>{
 for(const response of [null,{}, {0:{id:'fictional-existing'}},[null],[false],[1],[[]]]){
  const f=fixture(response);
  await assert.rejects(f.historyFor('fictional-existing'),{message:unavailable});
  assert.deepEqual(f.reads,[path]);assert.deepEqual(f.edits,[]);assert.equal(f.editor(),previous);
 }
});
test('missing, blank or mismatched first booking ID cannot replace the known editor',async()=>{
 for(const response of [[{}],[{id:''}],[{id:'   '}],[{id:42}],[{id:'fictional-other'}]]){
  const f=fixture(response);
  await assert.rejects(f.historyFor('fictional-existing'),{message:unavailable});
  assert.deepEqual(f.reads,[path]);assert.deepEqual(f.edits,[]);assert.equal(f.editor(),previous);
 }
});
test('ordinary valid history passes the exact existing first record to the editor',async()=>{
 const first={id:'fictional-existing',revision:2,details:{ceremony:'Fictional latest'}},older={id:'fictional-existing',revision:1};
 const f=fixture([first,older]);await f.historyFor('fictional-existing');
 assert.deepEqual(f.reads,[path]);assert.deepEqual(f.edits,[first]);assert.equal(f.editor(),first);assert.equal(f.leaveChecks(),1);
});
test('declining the existing leave warning keeps the editor without another read',async()=>{
 const f=fixture([],{allow:false});
 assert.equal(await f.historyFor('fictional-existing'),'Unsaved booking kept.');
 assert.deepEqual(f.reads,[]);assert.deepEqual(f.edits,[]);assert.equal(f.editor(),previous);assert.equal(f.leaveChecks(),1);
});
test('existing forced read and transport failure behavior remain unchanged',async()=>{
 const first={id:'fictional-existing',revision:2};
 const forced=fixture([first],{allow:false});await forced.historyFor('fictional-existing',true);
 assert.deepEqual(forced.reads,[path]);assert.deepEqual(forced.edits,[first]);assert.equal(forced.leaveChecks(),0);
 const error=Error('Fictional transport unavailable'),failed=fixture(null,{error});
 await assert.rejects(failed.historyFor('fictional-existing'),error);
 assert.deepEqual(failed.reads,[path]);assert.deepEqual(failed.edits,[]);assert.equal(failed.editor(),previous);
});
