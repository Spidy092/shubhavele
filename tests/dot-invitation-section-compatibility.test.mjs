import test from 'node:test';
import assert from 'node:assert/strict';
import { projectSectionCompatibility } from '../src/lib/invitation-section-compatibility.mjs';

const frozen = value => Object.freeze(value);
const A = frozen({ templateId: 'synthetic-a', complete: true, sectionTypes: frozen(['text', 'schedule']) });
const B = frozen({ templateId: 'synthetic-b', complete: true, sectionTypes: frozen(['text', 'note']) });
const section = (id, type, enabled) => frozen({ id, type, enabled, title: 'Fictional heading ' + id, text: 'Fictional copy ' + id });
const sections = frozen([section('first','text',true), section('second','schedule',true), section('third','note',false)]);
const run = (templateId, manifest, input=sections) => projectSectionCompatibility({ templateId, sections: input, manifest });
const indices = input => Array.from({length:input.length}, (_,i)=>i);
const checkInvalid = (result, input) => {
  assert.equal(result.status,'invalid');
  assert.deepEqual(result.retainedIndices,indices(input));
  assert.deepEqual(result.visibleIndices,[]);
  assert.deepEqual(result.rows,[]);
  assert.deepEqual(result.addableTypes,[]);
  assert.equal(result.remainingGlobalSlots,null);
};

test('known synthetic designs project only supported enabled sections and restore on return',()=>{
 const snapshot=JSON.stringify(sections);
 const a=run(A.templateId,A);
 assert.equal(a.status,'ready');
 assert.deepEqual(a.retainedIndices,[0,1,2]);
 assert.deepEqual(a.visibleIndices,[0,1]);
 assert.deepEqual(a.addableTypes,A.sectionTypes);
 assert.equal(a.remainingGlobalSlots,29);
 assert.deepEqual(a.rows,[
  {index:0,id:'first',type:'text',enabled:true,support:'supported',visible:true},
  {index:1,id:'second',type:'schedule',enabled:true,support:'supported',visible:true},
  {index:2,id:'third',type:'note',enabled:false,support:'incompatible',visible:false},
 ]);
 const b=run(B.templateId,B);
 assert.equal(b.status,'ready');
 assert.deepEqual(b.retainedIndices,[0,1,2]);
 assert.deepEqual(b.visibleIndices,[0]);
 assert.deepEqual(b.addableTypes,B.sectionTypes);
 assert.deepEqual(b.rows,[
  {index:0,id:'first',type:'text',enabled:true,support:'supported',visible:true},
  {index:1,id:'second',type:'schedule',enabled:true,support:'incompatible',visible:false},
  {index:2,id:'third',type:'note',enabled:false,support:'supported',visible:false},
 ]);
 assert.deepEqual(run(A.templateId,A),a);
 assert.equal(JSON.stringify(sections),snapshot);
});

test('missing, incomplete or mismatched capability evidence retains records without guessing compatibility',()=>{
 const snapshot=JSON.stringify(sections);
 for(const manifest of [undefined,null,frozen({...A,complete:false}), B]){
  const result=run(A.templateId,manifest);
  assert.equal(result.status,'unknown');
  assert.deepEqual(result.retainedIndices,[0,1,2]);
  assert.deepEqual(result.visibleIndices,[]);
  assert.deepEqual(result.addableTypes,[]);
  assert.deepEqual(result.rows,sections.map(({id,type,enabled},index)=>({index,id,type,enabled,support:'unknown',visible:false})));
  assert.equal(result.remainingGlobalSlots,29);
 }
 assert.equal(JSON.stringify(sections),snapshot);
});

test('explicit complete empty capability list differs from unknown',()=>{
 const result=run(A.templateId,frozen({...A,sectionTypes:frozen([])}));
 assert.equal(result.status,'ready');
 assert.deepEqual(result.retainedIndices,[0,1,2]);
 assert.deepEqual(result.visibleIndices,[]);
 assert.deepEqual(result.addableTypes,[]);
 assert.equal(result.remainingGlobalSlots,29);
 assert.deepEqual(result.rows,sections.map(({id,type,enabled},index)=>({index,id,type,enabled,support:'incompatible',visible:false})));
});

test('malformed complete matching capability evidence offers no additions',()=>{
 for(const sectionTypes of [undefined,'text',frozen(['text','unsupported']),frozen(['text','text']),frozen(Array(1))])
  checkInvalid(run(A.templateId,frozen({...A,sectionTypes})),sections);
});

test('global limit counts hidden and incompatible retained records without per-type caps',()=>{
 const make = count=>frozen(Array.from({length:count},(_,i)=>section('s-'+i,i%2?'note':'text',false)));
 for(const count of [31,32]) {
  const input=make(count), snapshot=JSON.stringify(input), result=run(A.templateId,A,input);
  assert.equal(result.status,'ready');
  assert.deepEqual(result.retainedIndices,indices(input));
  assert.deepEqual(result.visibleIndices,[]);
  assert.equal(result.remainingGlobalSlots,32-count);
  assert.deepEqual(result.addableTypes,count===32?[]:A.sectionTypes);
  assert.equal(JSON.stringify(input),snapshot);
 }
 const excessive=make(33), snapshot=JSON.stringify(excessive);
 checkInvalid(run(A.templateId,A,excessive),excessive);
 assert.equal(JSON.stringify(excessive),snapshot);
});

test('malformed and duplicate section rows fail without discarding input positions',()=>{
 for(const input of [
  frozen([sections[0],section('first','schedule',false)]),
  frozen([sections[0],section('bad','unsupported',false)]),
  frozen([sections[0],section('bad','text','false')]),
  frozen([sections[0],section('','text',false)]),
  frozen([sections[0],section('bad\n','text',true)]),
  frozen([sections[0],null]),
  frozen(Array(2)),
 ]){
  const snapshot=JSON.stringify(input);
  checkInvalid(run(A.templateId,A,input),input);
  assert.equal(JSON.stringify(input),snapshot);
 }
 assert.deepEqual(projectSectionCompatibility({templateId:A.templateId,manifest:A,sections:null}),{
  status:'invalid',retainedIndices:[],visibleIndices:[],rows:[],addableTypes:[],remainingGlobalSlots:null,
 });
});
