import test from 'node:test';
import assert from 'node:assert/strict';
import { projectSectionDuplicationEligibility } from '../src/lib/invitation-section-duplication-eligibility.mjs';

const frozen = value => Object.freeze(value);
const A = frozen({templateId:'synthetic-a',complete:true,sectionTypes:frozen(['text','note','schedule'])});
const B = frozen({templateId:'synthetic-b',complete:true,sectionTypes:frozen(['text','image','text-image','gallery','note','schedule'])});
const section = (id,type,enabled) => frozen({id,type,enabled,title:'Fictional title '+id,text:'Fictional copy '+id});
const sections = frozen([
  section('first','text',false), section('second','image',true),
  section('third','text-image',true), section('fourth','gallery',false),
  section('fifth','note',true), section('sixth','schedule',true),
]);
const run = (templateId,manifest,input=sections) => projectSectionDuplicationEligibility({templateId,manifest,sections:input});
const indices = input => Array.from({length:input.length},(_,i)=>i);
const rows = (input, eligibility) => input.map(({id,type,enabled},index)=>({index,id,type,enabled,support:eligibility[index][0],eligible:eligibility[index][1],reason:eligibility[index][2]}));
const eligible=['supported',true,null];
const incompatible=['incompatible',false,'incompatible'];
const notOffered=['supported',false,'copy-control-not-observed'];
const unknown=['unknown',false,'compatibility-unknown'];
const cap=['supported',false,'global-capacity'];
function shape(result) {
  assert.deepEqual(Object.keys(result).sort(), ['eligibleIndices','remainingGlobalSlots','retainedIndices','rows','status']);
}
function noEligibility(result,input) {
  shape(result);
  assert.equal(result.status,'invalid');
  assert.deepEqual(result.retainedIndices,indices(input));
  assert.deepEqual(result.eligibleIndices,[]);
  assert.deepEqual(result.rows,[]);
  assert.equal(result.remainingGlobalSlots,null);
}

test('selected synthetic capability evidence changes eligibility reversibly and retains hidden positions',()=>{
 const before=JSON.stringify(sections);
 const a=run(A.templateId,A);
 shape(a);
 assert.equal(a.status,'ready');
 assert.deepEqual(a.retainedIndices,indices(sections));
 assert.deepEqual(a.eligibleIndices,[0]);
 assert.equal(a.remainingGlobalSlots,26);
 assert.deepEqual(a.rows,rows(sections,[eligible,incompatible,incompatible,incompatible,notOffered,notOffered]));
 const b=run(B.templateId,B);
 shape(b);
 assert.equal(b.status,'ready');
 assert.deepEqual(b.retainedIndices,indices(sections));
 assert.deepEqual(b.eligibleIndices,[0,1,2,3]);
 assert.equal(b.remainingGlobalSlots,26);
 assert.deepEqual(b.rows,rows(sections,[eligible,eligible,eligible,eligible,notOffered,notOffered]));
 assert.deepEqual(run(A.templateId,A),a);
 assert.equal(JSON.stringify(sections),before);
});

test('only the four existing copyable types are offered even when all common types are compatible',()=>{
 const common=['text','image','text-image','schedule','story','dress-code','travel','gallery','note'];
 const manifest=frozen({templateId:A.templateId,complete:true,sectionTypes:frozen(common)});
 const input=frozen(common.map((type,i)=>section('item-'+i,type,i%2===0)));
 const result=run(A.templateId,manifest,input);
 assert.equal(result.status,'ready');
 assert.deepEqual(result.eligibleIndices,[0,1,2,7]);
 assert.deepEqual(result.rows,rows(input,[eligible,eligible,eligible,notOffered,notOffered,notOffered,notOffered,eligible,notOffered]));
 assert.deepEqual(result.retainedIndices,indices(input));
 assert.equal(result.remainingGlobalSlots,23);
});

test('missing, incomplete or mismatched selected evidence never offers duplication',()=>{
 for(const manifest of [undefined,null,frozen({...A,complete:false}),B]){
  const result=run(A.templateId,manifest);
  shape(result);
  assert.equal(result.status,'unknown');
  assert.deepEqual(result.retainedIndices,indices(sections));
  assert.deepEqual(result.eligibleIndices,[]);
  assert.equal(result.remainingGlobalSlots,26);
  assert.deepEqual(result.rows,rows(sections,Array(sections.length).fill(unknown)));
 }
});

test('a complete empty manifest is incompatible, not unknown or eligible',()=>{
 const result=run(A.templateId,frozen({...A,sectionTypes:frozen([])}));
 assert.equal(result.status,'ready');
 assert.deepEqual(result.retainedIndices,indices(sections));
 assert.deepEqual(result.eligibleIndices,[]);
 assert.deepEqual(result.rows,rows(sections,Array(sections.length).fill(incompatible)));
});

test('global capacity counts every retained row, including hidden and incompatible',()=>{
 const make=count=>frozen(Array.from({length:count},(_,i)=>section('s-'+i,i===0?'text':i===1?'note':'image',false)));
 for(const count of [31,32]){
  const input=make(count), before=JSON.stringify(input), result=run(A.templateId,A,input);
  assert.equal(result.status,'ready');
  assert.deepEqual(result.retainedIndices,indices(input));
  assert.deepEqual(result.eligibleIndices,count===31?[0]:[]);
  assert.equal(result.remainingGlobalSlots,32-count);
  assert.deepEqual(result.rows,rows(input,[count===31?eligible:cap,notOffered,...Array(count-2).fill(incompatible)]));
  assert.equal(JSON.stringify(input),before);
 }
 const excessive=make(33);
 noEligibility(run(A.templateId,A,excessive),excessive);
});

test('malformed evidence or duplicate section identities produce no eligible row',()=>{
 for(const [manifest,input] of [
  [frozen({...A,sectionTypes:frozen(['text','unsupported'])}),sections],
  [A,frozen([sections[0],section('first','text',true)])],
  [A,frozen([sections[0],section('bad','image','false')])],
 ]){
  const before=JSON.stringify(input), result=run(A.templateId,manifest,input);
  noEligibility(result,input);
  assert.equal(JSON.stringify(input),before);
 }
});
