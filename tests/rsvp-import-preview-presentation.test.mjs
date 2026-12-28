import assert from 'node:assert/strict';
import {test} from 'node:test';
import {presentRsvpImportPreview as present} from '../src/studio/rsvp-import-preview-presentation.mjs';

const ready = rows => ({state:'ready',snapshot:'available',rows});
function noRows(result, state) {
  assert.equal(result.state,state);
  assert.equal(result.counts,null);
  assert.deepEqual(result.rows,[]);
  assert.match(result.notice,/Nothing is imported or saved/);
}

test('not run is distinct from a successful preview and unavailable',()=>{
  noRows(present({state:'not-run'}),'not-run');
  noRows(present(undefined),'unavailable');
  noRows(present({state:'unknown'}),'unavailable');
});
test('whole-file failures have fixed distinct messages, not partial rows or counts',()=>{
  const codes=['invalid_file','too_many_records','invalid_quotes','invalid_mapping','empty_file'];
  const messages=codes.map(code=>{
    const result=present({state:'failed',code});noRows(result,'file-needs-correction');return result.message;
  });
  assert.equal(new Set(messages).size,codes.length);
  assert.match(messages[2],/quotation marks/);
  assert.match(messages[3],/four distinct matching columns/);
  assert.match(messages[4],/no records after the header/);
});
test('missing/invalid snapshot is not an empty prior sample or file error',()=>{
  for(const input of [{state:'failed',code:'invalid_snapshot'},{state:'ready',snapshot:'unavailable',rows:[{row:2,status:'new'}]},{state:'ready',rows:[{row:2,status:'new'}]}]){
    noRows(present(input),'unavailable');
  }
  assert.match(present({state:'failed',code:'invalid_snapshot'}).message,/prior fictional snapshot/);
  assert.match(present({state:'ready',snapshot:'unavailable',rows:[]}).message,/prior fictional snapshot/);
  assert.match(present({state:'ready',rows:[]}).message,/prior fictional snapshot/);
});
test('known result rows project only logical record number, fixed status and label',()=>{
  const original=[{row:2,status:'new'},{row:3,status:'duplicate'},{row:4,status:'conflict'},{row:5,status:'grant_limit'},{row:6,status:'invalid',field:'name'}];
  const result=present(ready(original));
  assert.equal(result.state,'ready');
  assert.deepEqual(result.counts,{new:1,duplicate:1,conflict:1,grant_limit:1,invalid:1});
  assert.deepEqual(result.rows,[
    {record:2,status:'new',label:'New to this sample snapshot'},
    {record:3,status:'duplicate',label:'Already present or repeated'},
    {record:4,status:'conflict',label:'Conflicting entry — review the sample'},
    {record:5,status:'grant_limit',label:'Household/event group exceeds the sample member limit'},
    {record:6,status:'invalid',label:'Invalid: Name'},
  ]);
  assert.match(result.message,/logical CSV records.*not physical lines/);
  assert.match(result.notice,/Nothing is imported or saved/);
  assert.equal(original[4].field,'name');
});
test('successful nonempty result has exact zero for unobserved statuses',()=>{
  const result=present(ready([{row:2,status:'duplicate'}]));
  assert.deepEqual(result.counts,{new:0,duplicate:1,conflict:0,grant_limit:0,invalid:0});
});
test('invalid field labels are fixed and untrusted diagnostic strings are never echoed',()=>{
  const names=['columns','householdId','eventId','id','name'];
  const result=present(ready(names.map((field,i)=>({row:i+2,status:'invalid',field}))));
  assert.deepEqual(result.rows.map(row=>row.label),['Invalid: Columns','Invalid: Household','Invalid: Event','Invalid: Member ID','Invalid: Name']);
  for(const input of [{state:'failed',code:'fictional-unexpected-message'},ready([{row:2,status:'invalid',field:'fictional-unexpected-message'}]),ready([{row:2,status:'new',name:'fictional-unexpected-message'}]),{...ready([{row:2,status:'new'}]),csv:'fictional-unexpected-message'}]){
    const result=present(input);noRows(result,'unavailable');assert.ok(!JSON.stringify(result).includes('fictional-unexpected-message'));
  }
});
test('unknown or malformed result fails the entire projection, never keeps earlier rows',()=>{
  const bad=[null,{row:3,status:'unknown'},{row:2,status:'duplicate'},{row:4,status:'new'},{row:3,status:'invalid'},{row:3,status:'new',field:'name'},{row:'3',status:'new'}];
  for(const record of bad) noRows(present(ready([{row:2,status:'new'},record])),'unavailable');
  noRows(present(ready([])),'unavailable');
  noRows(present(ready(null)),'unavailable');
});
