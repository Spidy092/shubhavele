import test from 'node:test';
import assert from 'node:assert/strict';
import { decide } from './model.mjs';

const create = { action:'create', id:'X', key:'one', before:0 };
const assign = { action:'assign', id:'X', key:'two', before:1, target:'A' };
const read = { action:'read', id:'X' };
const span = { start:1, end:200, revoked:false };
function fixture() {
  return {
    id:'X', customer:'U', managed:true, eligible:true, status:'open', now:100,
    revision:0, history:[], reads:[], assignment:null, auditReady:true, writeReady:true,
    owner:'F', active:true, superAdmin:true, epoch:7, bindings:{ A:7, B:7 },
    session:{ ...span, verified:true, subject:'F', id:'session-F', epoch:7 },
    scope:{ ...span, subject:'F', action:'create', caseId:'X', intake:'IX', handoff:'HX', epoch:7 },
    proof:{ ...span, start:2, subject:'F', factor:true, epoch:7, session:'session-F' }
  };
}
function commit(w, cmd) {
  const r = decide(w, cmd);
  assert.equal(r.outcome, 'committed');
  assert.equal(r.world.history.length, w.history.length + 1);
  assert.deepEqual(r.data,{caseId:'X'});
  return r.world;
}
function ready(target='A') {
  const w = commit(fixture(), create);
  return { ...w, scope:{ ...w.scope, action:'assign', target, binding:7 } };
}
function reader(w = commit(ready(), assign), subject='A') {
  return { ...w, proof:null, active:false, superAdmin:false,
    session:{ ...w.session, subject, id:'session-' + subject },
    scope:{ ...span, start:100, action:'read', subject, caseId:'X', intake:'IX',
      handoff:'HX', generation:w.revision, epoch:7 },
    assignment:{ ...span, start:100, subject, id:'X', generation:w.revision } };
}
function denied(w, cmd) {
  const snapshot = structuredClone(w);
  const r = decide(w, cmd);
  assert.deepEqual(r, { world:snapshot, outcome:'denied', data:null });
  assert.deepEqual(w, snapshot);
}

test('separate creator, assigner action and audited minimal assigned read', () => {
  const w = fixture();
  denied(w, assign);
  const created = commit(w, create);
  assert.equal(decide(created, create).outcome, 'replay');
  denied(created, assign);
  const r = reader();
  const result = decide(r, read);
  assert.deepEqual(result.data, {caseId:'X', status:'assigned'});
  assert.deepEqual(result.world.reads, [{id:'X', action:'read', actor:'A', at:100, before:2}]);
  assert.equal(result.world.revision, 2);
  assert.equal(r.reads.length, 0);
  denied(reader(created), read);
  denied(reader(r,'F'), read);
});

for (const [field, patch] of [
  ['session',{ verified:false }], ['session',{ end:100 }], ['session',{ revoked:true }],
  ['session',{ epoch:6 }], ['proof',{ start:101 }], ['proof',{ end:100 }],
  ['proof',{ end:300003 }], ['proof',{ factor:false }], ['proof',{ epoch:6 }],
  ['proof',{ session:'session-B' }], ['scope',{ epoch:6 }], ['scope',{ start:3 }],
  ['scope',{ revoked:true }], ['scope',{ action:'dashboard.read' }],
  ['scope',{ action:'case.read' }], ['scope',{ intake:'IY' }], ['scope',{ handoff:'HY' }]
]) test('founder denies ' + field + JSON.stringify(patch), () => {
  for (const [w,cmd] of [[fixture(),create],[ready(),assign]]) {
    Object.assign(w[field],patch);
    denied(w,cmd);
  }
});

test('missing evidence, non-founder and stale target deny without partial writes', () => {
  for (const patch of [{session:null},{proof:null},{scope:null},{active:false},{superAdmin:false},
    {owner:'A'},{bindings:{A:8}},{eligible:false},{managed:false},{epoch:8},{now:NaN},
    {auditReady:false},{writeReady:false},{customer:'V'}]) denied({...ready(),...patch},assign);
  const w = ready();
  w.session.subject = w.scope.subject = w.proof.subject = 'B';
  w.session.id = w.proof.session = 'session-B';
  denied(w,assign);
  denied(ready(),{...assign,target:'F'});
  denied({...fixture(),auditReady:false},create);
  denied({...fixture(),writeReady:false},create);
});

test('serialize both orders at revision one, preserve exactly one assignment and retry safely', () => {
  for (const [first,second] of [['A','B'],['B','A']]) {
    const cmd = {...assign,target:first};
    const w = commit(ready(first), cmd);
    const retry = decide(w,cmd);
    assert.equal(retry.outcome,'replay');
    assert.deepEqual(retry.world,w);
    denied({...w,epoch:8},cmd);
    denied(w,{...cmd,key:'three'});
    const loser = {...w,scope:ready(second).scope};
    for (const key of ['two','three']) denied(loser,{...cmd,key,target:second});
    assert.equal(decide(reader(w,first),read).outcome,'allowed');
    denied(reader(w,second),read);
  }
});

test('assignment and read scope each expire or revoke at the decision boundary', () => {
  for (const field of ['assignment','scope','session']) {
    for (const patch of [{revoked:true},{end:100},{start:101}]) {
      const w = reader();
      assert.equal(decide(w,read).outcome,'allowed');
      Object.assign(w[field],patch);
      denied(w,read);
    }
    denied({...reader(),[field]:null},read);
  }
});

test('external replacement blocks old designer and A-B-A generation replay', () => {
  const old = reader();
  const w = structuredClone(old);
  for (const target of ['B','A']) {
    w.history.push({id:'X',actor:'external-fact',action:'replacement',before:w.revision++,
      at:100,target,binding:7});
    denied(w,read);
    const current = reader(w,target);
    assert.equal(decide(current,read).outcome,'allowed');
    denied({...current,scope:old.scope},read);
  }
});

test('no implicit lifecycle powers or terminal access', () => {
  for (const action of ['revoke','remove','replace','close','cancel','view','list','export']) {
    const w = ready();
    w.scope.action = action;
    denied(w,{...assign,action});
  }
  for (const status of ['closed','cancelled',null,'unknown']) {
    denied({...reader(),status},read);
    denied({...ready(),status},assign);
  }
});

test('customer, case, role, history and projection isolation', () => {
  for (const subject of ['U','V','support','dashboard','team','B']) denied(reader(undefined,subject),read);
  for (const patch of [{customer:'V'},{managed:false},{eligible:false},{bindings:{A:8}},
    {auditReady:false},{history:[]},{revision:3},{epoch:8}]) denied({...reader(),...patch},read);
  for (const field of ['assignment','scope']) {
    const w = reader();
    w[field][field === 'scope' ? 'caseId' : 'id'] = 'Y';
    denied(w,read);
  }
  const broken = reader();
  broken.history[1].before = 0;
  denied(broken,read);
  denied(reader(),{...read,id:'Y'});
  const privateFields = ['contact','photo','event','rsvp','payment','support','project','brief'];
  const w = {...reader(), privateFields:Object.fromEntries(privateFields.map(k=>[k,'SECRET-'+k]))};
  for (const field of privateFields) denied(w,{...read,field});
  assert.deepEqual(decide(w,read).data,{caseId:'X',status:'assigned'});
  assert.doesNotMatch(JSON.stringify(decide(w,read).world.reads),/SECRET/);
});
