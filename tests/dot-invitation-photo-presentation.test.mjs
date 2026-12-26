import test from 'node:test';
import assert from 'node:assert/strict';
import { beginPhotoPresentation, stagePhotoPresentation, applyPhotoPresentation, cancelPhotoPresentation } from '../src/lib/invitation-photo-presentation.mjs';

const frozen = value => Object.freeze(value);
const id = 'synthetic-design';
const manifest = frozen({ templateId: id, complete: true, modes: frozen(['template-frame','free-aspect']), frameRatio: 4/3 });
const locked = frozen({
  sourceId: 'synthetic-source-a', sourceWidth: 400, sourceHeight: 300, mode: 'template-frame',
  crop: frozen({ left: .1, top: .1, right: .9, bottom: .9 }),
  focus: frozen({ x: 0, y: 1 }), caption: 'Fictional caption A', alt: 'Fictional alternative A',
});
const replacement = frozen({
  sourceId: 'synthetic-source-b', sourceWidth: 800, sourceHeight: 600, mode: 'template-frame',
  crop: frozen({ left: .2, top: .2, right: .8, bottom: .8 }),
  focus: frozen({ x: .6, y: .3 }), caption: 'Fictional caption B', alt: 'Fictional alternative B',
});
const start = (settings=locked, policy=manifest) => beginPhotoPresentation({ templateId:id, manifest:policy, settings });
const ready = result => { assert.equal(result.status,'ready'); return result.session; };
const snapshot = value => JSON.stringify(value);

test('begin and stage a fictional replacement without changing source metadata; cancel restores all original fields',()=>{
  const before=snapshot(locked), nextBefore=snapshot(replacement), policyBefore=snapshot(manifest);
  const initial=ready(start());
  assert.equal(initial.templateId,id);
  assert.deepEqual(initial.manifest,manifest);
  assert.deepEqual(initial.original,locked);
  assert.deepEqual(initial.draft,locked);
  const staged=ready(stagePhotoPresentation(initial,replacement));
  assert.deepEqual(staged.original,locked);
  assert.deepEqual(staged.draft,replacement);
  assert.deepEqual(initial.draft,locked);
  const restored=cancelPhotoPresentation(staged);
  assert.equal(restored.status,'ready');
  assert.deepEqual(restored.settings,locked);
  assert.equal(snapshot(locked),before);
  assert.equal(snapshot(replacement),nextBefore);
  assert.equal(snapshot(manifest),policyBefore);
});

test('apply exposes staged independent settings, including distinct caption and alt, without modifying original',()=>{
  const initial=ready(start());
  const staged=ready(stagePhotoPresentation(initial,replacement));
  const applied=applyPhotoPresentation(staged);
  assert.equal(applied.status,'ready');
  assert.deepEqual(applied.settings,replacement);
  assert.notEqual(applied.settings,locked);
  assert.notEqual(applied.settings.crop,locked.crop);
  assert.notEqual(applied.settings.focus,locked.focus);
  assert.notEqual(applied.settings.caption,applied.settings.alt);
  assert.deepEqual(initial.original,locked);
  assert.deepEqual(initial.draft,locked);
  assert.deepEqual(staged.original,locked);
});

test('free-aspect and template-frame remain distinct and require explicit support',()=>{
  const free=frozen({...locked,mode:'free-aspect',crop:frozen({left:.1,top:.2,right:.9,bottom:.8})});
  const freeOnly=frozen({templateId:id,complete:true,modes:frozen(['free-aspect'])});
  const frameOnly=frozen({...manifest,modes:frozen(['template-frame'])});
  assert.deepEqual(ready(start(free)).draft,free);
  assert.deepEqual(ready(start(free,freeOnly)).draft,free);
  assert.equal(start(locked,freeOnly).status,'invalid');
  assert.equal(start(free,frameOnly).status,'invalid');
  assert.equal(start({...free,mode:'template-frame'}).status,'invalid');
  for(const policy of [null,frozen({...manifest,complete:false}),frozen({...manifest,templateId:'other-synthetic-design'})])
   assert.equal(start(locked,policy).status,'unknown');
  assert.equal(beginPhotoPresentation({templateId:id,settings:locked}).status,'unknown');
  assert.equal(beginPhotoPresentation(Object.assign(Object.create({manifest}),{templateId:id,settings:locked})).status,'unknown');
  for(const modes of [[],['template-frame','template-frame'],['unknown'],Array(1)])
   assert.equal(start(locked,frozen({...manifest,modes})).status,'invalid');
  for(const ratio of [undefined,0,-1,NaN,Infinity])
   assert.equal(start(locked,frozen({...manifest,frameRatio:ratio})).status,'invalid');
});

test('failed staged settings preserve the last valid replacement and all original fields',()=>{
  const staged=ready(stagePhotoPresentation(ready(start()),replacement));
  const before=snapshot(staged);
  for(const invalid of [
    {...replacement,sourceWidth:0},
    {...replacement,sourceHeight:-1},
    {...replacement,sourceWidth:1.5},
    {...replacement,sourceWidth:Number.MAX_SAFE_INTEGER+1},
    {...replacement,sourceHeight:Infinity},
    {...replacement,mode:'unsupported'},
    {...replacement,crop:{...replacement.crop,left:-.1}},
    {...replacement,crop:{...replacement.crop,right:1.1}},
    {...replacement,crop:{...replacement.crop,left:.8}},
    {...replacement,crop:{...replacement.crop,top:.9}},
    {...replacement,crop:{...replacement.crop,top:NaN}},
    {...replacement,focus:{x:1.1,y:.5}},
    {...replacement,focus:{x:.5,y:Infinity}},
    {...replacement,caption:123},
    {...replacement,alt:null},
  ]){
   const failure=stagePhotoPresentation(staged,invalid);
   assert.equal(failure.status,'invalid');
   assert.deepEqual(failure.session,staged);
   assert.equal(snapshot(staged),before);
  }
  assert.deepEqual(cancelPhotoPresentation(staged).settings,locked);
  assert.deepEqual(applyPhotoPresentation(staged).settings,replacement);
});

test('normalized full edges and focal points outside crop remain valid without an inferred containment rule',()=>{
  const full=frozen({...locked,crop:frozen({left:0,top:0,right:1,bottom:1}),focus:frozen({x:1,y:0})});
  assert.deepEqual(ready(start(full)).draft,full);
  assert.deepEqual(ready(start()).draft.focus,{x:0,y:1});
});

test('locked pixel aspect uses supplied ratio tolerance and normalized metadata stays identical across repeated projections',()=>{
  const near=frozen({...locked,crop:frozen({...locked.crop,bottom:.9000000001})});
  const beyond=frozen({...locked,crop:frozen({...locked.crop,bottom:.900001})});
  assert.deepEqual(ready(start(near)).draft,near);
  assert.equal(start(beyond).status,'invalid');
  const first=applyPhotoPresentation(ready(start()));
  const second=applyPhotoPresentation(ready(start()));
  assert.equal(first.status,'ready');
  assert.equal(second.status,'ready');
  assert.deepEqual(first.settings.crop,locked.crop);
  assert.deepEqual(second.settings,first.settings);
});

test('a template square requires a square measured in source pixels, not normalized coordinates',()=>{
  const squarePolicy={...manifest,frameRatio:1};
  const square={...locked,sourceWidth:1600,sourceHeight:1200,crop:{left:.125,top:0,right:.875,bottom:1}};
  assert.deepEqual(ready(start(square,squarePolicy)).draft,square);
  assert.equal(start({...square,crop:{left:0,top:0,right:1,bottom:1}},squarePolicy).status,'invalid');
  assert.equal(start({...square,mode:'free-aspect',crop:{left:0,top:0,right:1,bottom:Number.MIN_VALUE}},squarePolicy).status,'invalid');
});

test('snapshots detach caller-owned nested data and preserve separate caption and alt',()=>{
  const mutablePolicy={...manifest,modes:[...manifest.modes]};
  const mutable={...locked,crop:{...locked.crop},focus:{...locked.focus}};
  const initial=ready(start(mutable,mutablePolicy));
  mutable.crop.left=.4;
  mutable.focus.x=.2;
  mutable.caption='Changed caller object';
  mutablePolicy.modes.length=0;
  assert.deepEqual(initial.original,locked);
  assert.deepEqual(initial.manifest,manifest);
  const changed={...replacement,crop:{...replacement.crop},focus:{...replacement.focus},caption:'Updated caption',alt:locked.alt};
  const staged=ready(stagePhotoPresentation(initial,changed));
  changed.focus.x=.1;
  changed.caption='Changed caller draft';
  const applied=applyPhotoPresentation(staged);
  assert.equal(applied.settings.caption,'Updated caption');
  assert.equal(applied.settings.alt,locked.alt);
  assert.equal(applied.settings.focus.x,.6);
  for(const value of [initial,initial.original,initial.original.crop,initial.original.focus,initial.manifest,initial.manifest.modes,staged,staged.draft,applied.settings,applied.settings.crop,applied.settings.focus]) assert.ok(Object.isFrozen(value));
  assert.deepEqual(cancelPhotoPresentation(staged).settings,locked);
});

test('unexpected metadata is rejected instead of being silently lost during cancellation',()=>{
 const initial=ready(start());
 for(const unknown of [
  {...locked,rotation:90},
  {...locked,crop:{...locked.crop,rotation:12}},
  {...locked,focus:{...locked.focus,tracking:'unknown'}},
  {...locked,[Symbol('unknown')]:1},
  Object.defineProperty({...locked},'unknown',{value:1,enumerable:false}),
  Object.assign(Object.create({rotation:90}),locked),
 ]){
  assert.equal(start(unknown).status,'invalid');
  const failed=stagePhotoPresentation(initial,unknown);
  assert.equal(failed.status,'invalid');
  assert.deepEqual(failed.session,initial);
 }
 assert.equal(start(locked,{...manifest,version:'unreviewed-version'}).status,'invalid');
 assert.equal(start(locked,{...manifest,modes:Object.assign([...manifest.modes],{extra:'unknown'})}).status,'invalid');
 const inheritedModes=Object.setPrototypeOf([...manifest.modes],Object.assign(Object.create(Array.prototype),{unknown:'extra'}));
 assert.equal(start(locked,{...manifest,modes:inheritedModes}).status,'invalid');
 assert.deepEqual(cancelPhotoPresentation(initial).settings,locked);
});
