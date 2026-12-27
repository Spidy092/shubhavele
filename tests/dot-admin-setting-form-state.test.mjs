import test from 'node:test';
import assert from 'node:assert/strict';
import {createLocalFormField,editLocalFormField,cancelLocalFormField,reportLocalFormOutcome} from '../src/lib/admin-setting-form-state.mjs';

test('supplied simple values distinguish false, zero, blank and missing',()=>{
 for(const [kind,value] of [['boolean',false],['number',0],['text','']]){
  const state=createLocalFormField(kind,value);
  assert.equal(state.source,value);assert.equal(state.draft,value);
  assert.equal(state.sourceStatus,'matching-kind');assert.equal(state.validation,'none');
  assert.equal(state.dirty,false);assert.ok(Object.isFrozen(state));
 }
 const missing=createLocalFormField('text');
 assert.equal(missing.source,undefined);assert.equal(missing.sourceStatus,'missing');
 assert.equal(missing.validation,'missing');
 const blank=editLocalFormField(missing,'');
 assert.equal(blank.validation,'none');assert.equal(blank.dirty,true);
 assert.equal(cancelLocalFormField(blank).draft,undefined);
});

test('only local field kind is checked; wrong primitive draft remains visible',()=>{
 const start=createLocalFormField('number',0),wrong=editLocalFormField(start,'abc');
 assert.equal(wrong.draft,'abc');assert.equal(wrong.validation,'expected-number');assert.equal(wrong.dirty,true);
 const rejected=editLocalFormField(wrong,{text:'not a primitive'});
 assert.equal(rejected.draft,'abc');assert.equal(rejected.validation,'unsupported-draft');
 assert.equal(createLocalFormField('number','abc').sourceStatus,'wrong-kind');
 assert.equal(createLocalFormField('number','abc').validation,'expected-number');
 for(const invalid of [null,{},[],NaN,Infinity]){
  const state=createLocalFormField('number',invalid);
  assert.equal(state.sourceStatus,'unsupported');assert.equal(state.source,undefined);
  assert.equal(state.validation,'unsupported-source');
 }
 assert.throws(()=>createLocalFormField('unsupported',0),RangeError);
});

test('dirty tracking, reset and separate frozen fields do not mutate inputs',()=>{
 const start=createLocalFormField('number',0),other=createLocalFormField('boolean',false);
 const edit=editLocalFormField(start,10),back=editLocalFormField(edit,0),cancel=cancelLocalFormField(edit);
 assert.equal(edit.dirty,true);assert.equal(back.dirty,false);assert.equal(cancel.dirty,false);
 assert.equal(cancel.draft,0);assert.equal(cancel.validation,'none');
 assert.equal(start.draft,0);assert.equal(start.dirty,false);assert.equal(other.draft,false);
 assert.ok([start,other,edit,back,cancel].every(Object.isFrozen));
 assert.equal(editLocalFormField(start,-0).dirty,true);
});

test('externally reported failure and conflict keep entered text; clear does not save',()=>{
 const original=createLocalFormField('text','previous'),draft=editLocalFormField(original,'entered');
 const failure=reportLocalFormOutcome(draft,'failure'),conflict=reportLocalFormOutcome(failure,'conflict');
 assert.equal(failure.notice,'failure');assert.equal(conflict.notice,'conflict');
 for(const state of [failure,conflict]){
  assert.equal(state.draft,'entered');assert.equal(state.source,'previous');assert.equal(state.dirty,true);
  assert.ok(Object.isFrozen(state));
 }
 const corrected=editLocalFormField(conflict,'revised');
 assert.equal(corrected.notice,'conflict');
 const clear=reportLocalFormOutcome(conflict,'clear');
 assert.equal(clear.notice,'none');assert.equal(clear.draft,'entered');assert.equal(clear.dirty,true);
 const cancel=cancelLocalFormField(conflict);
 assert.equal(cancel.draft,'previous');assert.equal(cancel.notice,'none');assert.equal(cancel.dirty,false);
 assert.throws(()=>reportLocalFormOutcome(draft,'success'),RangeError);
 assert.equal(original.draft,'previous');
});
