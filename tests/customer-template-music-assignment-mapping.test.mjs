import test from 'node:test';
import assert from 'node:assert/strict';
import {resolveInvitationMusicAssignment as resolve,evaluateAssignedOpeningMusicIntent as intent} from '../src/lib/invitation-music-assignment.mjs';
import {resolveOpeningMusicPreference,evaluateOpeningMusicIntent} from '../src/lib/invitation-music-preference.mjs';

// Pure fabricated technical metadata. No real track, rights, URL or media.
const expectedPins={templateId:'fictional-template',schema:101,template:123,renderer:123};
const old={...expectedPins,assignmentRevision:4,trackRef:'fictional-opaque-track-a',dependencyRevision:7,enabled:true};
const newer={...old,assignmentRevision:5,trackRef:'fictional-opaque-track-b',dependencyRevision:8};
const receipt=(assignment,overrides={})=>({...assignment,decisionRevision:9,observedAt:1002,allowed:true,...overrides});
const input=(overrides={})=>({mode:'new',expectedPins,configuredAssignment:old,storedAssignment:undefined,
  rights:receipt(old),requestReceivedAt:1000,now:1003,ownerChoice:undefined,...overrides});
function unavailable(value){
  const r=resolve(value);assert.equal(r.capability,false);assert.equal(r.assignment,null);
  assert.equal(r.preference.available,false);
  const o=intent(value,'open',true,false);assert.equal(o.requestOnOpen,false);assert.equal(o.assignment,null);
}

test('one exact new configured assignment + matching current rights receipt delegates absent/off/on to existing #242',()=>{
  for(const ownerChoice of [undefined,false,true,null,'on']){
    const i=input({ownerChoice}),r=resolve(i);
    assert.equal(r.capability,true);assert.deepEqual(r.assignment,old);assert.notEqual(r.assignment,old);
    assert.ok(Object.isFrozen(r.assignment));
    assert.deepEqual(r.preference,resolveOpeningMusicPreference(true,ownerChoice));
    const result=intent(i,'open',true,false),prior=evaluateOpeningMusicIntent(true,ownerChoice,'open',true,false);
    assert.deepEqual(result.preference,prior.preference);assert.equal(result.requestOnOpen,prior.requestOnOpen);
    assert.equal(result.nextAttempted,prior.nextAttempted);assert.equal(result.reason,prior.reason);
    assert.deepEqual(result.assignment,prior.requestOnOpen?old:null);
  }
});

test('stored assignment never falls forward on config changes or absent historical assignment',()=>{
  const historical=input({mode:'stored',storedAssignment:old,configuredAssignment:newer});
  assert.deepEqual(resolve(historical).assignment,old);
  assert.deepEqual(intent(historical,'open',true,false).assignment,old);
  const retreat={...historical,configuredAssignment:{...newer,enabled:false}};
  assert.deepEqual(resolve(retreat).assignment,old); // separate exact old rights receipt still required
  unavailable({...historical,rights:receipt(newer)});
  unavailable({...historical,storedAssignment:undefined,rights:receipt(newer)});
  unavailable({...historical,storedAssignment:null});
  unavailable({...historical,storedAssignment:{...old,enabled:false},rights:receipt({...old,enabled:false})});
  unavailable(input({storedAssignment:old,configuredAssignment:newer,rights:receipt(newer)}));
  assert.deepEqual(old,{...expectedPins,assignmentRevision:4,trackRef:'fictional-opaque-track-a',dependencyRevision:7,enabled:true});
});

test('unknown, disabled, mismatched, stale or withheld rights never disclose or request an assignment',()=>{
  for(const rights of [undefined,null,{},receipt(old,{allowed:false}),receipt(old,{allowed:'true'}),
    receipt(old,{decisionRevision:0}),receipt(old,{observedAt:999}),receipt(old,{observedAt:1004}),
    receipt(old,{trackRef:'fictional-other'}),receipt(old,{dependencyRevision:8}),receipt(old,{assignmentRevision:5}),
    receipt(old,{template:'123'}),receipt(old,{templateId:'fictional-other-template'}),
    {...receipt(old),url:'https://fixture.invalid/not-a-track'},receipt(newer)])
    unavailable(input({rights}));
  for(const a of [undefined,null,[],{}, {...old,enabled:false},{...old,enabled:'true'},{...old,assignmentRevision:0},
    {...old,trackRef:'https://fixture.invalid/not-a-track'}, {...old,trackRef:'../not-a-track'},
    {...old,dependencyRevision:1.5},{...old,extra:'forbidden'}, {...old,renderer:124}])
    unavailable(input({configuredAssignment:a,rights:receipt(a??{})}));
  for(const p of [null,{}, {...expectedPins,schema:0}, {...expectedPins,template:124}, {...expectedPins,renderer:'123'},
    {...expectedPins,templateId:'fictional-other-template'}])
    unavailable(input({expectedPins:p}));
  unavailable(input({requestReceivedAt:1004}));
  unavailable(input({now:1001}));
  unavailable(input({mode:'unknown'}));
});

test('explicit one-shot deliberate Open eligibility follows the existing contract; passive/Skip/replay/direct/manual never automatic',()=>{
  const i=input();
  for(const kind of ['passive','skip','replay','direct','manual','open'])for(const activated of [true,false,null])for(const attempted of [true,false,null]){
    const a=intent(i,kind,activated,attempted),b=evaluateOpeningMusicIntent(true,undefined,kind,activated,attempted);
    assert.equal(a.requestOnOpen,b.requestOnOpen);assert.equal(a.nextAttempted,b.nextAttempted);
    assert.equal(a.reason,b.reason);assert.deepEqual(a.preference,b.preference);
    assert.deepEqual(a.assignment,b.requestOnOpen?old:null);
  }
  const first=intent(i,'open',true,false);
  assert.equal(first.requestOnOpen,true);assert.equal(first.nextAttempted,true);
  const second=intent(i,'open',true,first.nextAttempted);
  assert.equal(second.requestOnOpen,false);assert.equal(second.assignment,null);
});

test('reject accessor, symbolic and inherited input metadata before reading owner choice or assignment',()=>{
  let accessed=0;
  for(const field of ['ownerChoice','configuredAssignment','rights']){
    const v=input();Object.defineProperty(v,field,{get(){accessed++;throw Error('accessor executed');}});
    unavailable(v);
  }
  unavailable({...input(),[Symbol('unknown')]:true});
  unavailable(Object.create(input()));
  assert.equal(accessed,0);
});
