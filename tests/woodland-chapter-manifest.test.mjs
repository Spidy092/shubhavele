import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { woodlandChapterManifest as M, validateChapterManifest, chapterSettings, defaultChapterSettings, chapterPlan } from '../src/studio/woodland-chapter-manifest.mjs';
import { freezeWoodlandStudyDraft, renderWoodlandStorybookStudy, freezeWoodlandChapterDraft, renderWoodlandChapterStudy } from '../src/studio/woodland-storybook-study.mjs';
import { currentTemplatePins, resolveTemplateVersion } from '../workers/application/template-version.mjs';
const record={templateId:'woodland-birthday',title:'Fictional birthday',sections:[{id:'first',type:'text',title:'Welcome',text:'At the gate.'}]};
const render=(d,s)=>renderWoodlandChapterStudy(freezeWoodlandChapterDraft(d,s));

test('old private v2 bytes and public v1 remain pinned; private 3 is not publishable',()=>{
  const v2=freezeWoodlandStudyDraft(record);
  assert.equal(createHash('sha256').update(renderWoodlandStorybookStudy(v2,{preview:true})).digest('hex'),'433362dfe1eeb43a95c70050e2db2bae64f9b99d4ec131862cafbd6ceb3a2d7d');
  assert.deepEqual(currentTemplatePins(record.templateId),{schema:1,template:1,renderer:1});
  assert.equal(resolveTemplateVersion(record.templateId,3),null);
  assert.throws(()=>renderWoodlandChapterStudy(v2));
  assert.throws(()=>renderWoodlandStorybookStudy(freezeWoodlandChapterDraft(record,defaultChapterSettings)));
});
test('manifest and choices reject invalid/duplicate fields, version pins and arbitrary values',()=>{
  for (const change of [
    m=>m.pins.renderer='3',m=>m.controls.push(m.controls[0]),m=>m.controls[0].options.push(m.controls[0].options[0]),
    m=>m.controls[0].initial='unknown',m=>m.sections[0].type='gallery',m=>m.sections[0].max=33,m=>m.sections[0].fields=['html'],m=>m.scripts=[],
  ]) {const m=structuredClone(M);change(m);assert.throws(()=>validateChapterManifest(m));}
  assert.ok(Object.isFrozen(M.controls[0].options[0]));
  for (const bad of [{},{contents:'yes',reading:'theme'},{contents:'on',reading:'theme',font:'anything'},null]) assert.throws(()=>chapterSettings(bad));
  assert.throws(()=>render({...record,templateId:'naadu'},defaultChapterSettings));
  assert.throws(()=>render({...record,sections:[{id:'photo',type:'gallery'}]},defaultChapterSettings));
});
test('generated chapter plan follows content order, ignores hidden and blank nodes, and encodes host text',()=>{
  const s=(id,title,text,enabled=true)=>({id,type:'text',title,text,enabled});
  const draft={...record,sections:[s('t','<Welcome>','& hello'),s('t-heading','','A second note'),s('private','Secret','Secret',false),s('blank','','')]};
  const compiled=render(draft,{contents:'on',reading:'large'});
  assert.match(compiled,/<nav class="contents"/);assert.match(compiled,/href="#chapter-t">&lt;Welcome&gt;<\/a>/);
  assert.doesNotMatch(compiled,/Secret|chapter-private|chapter-blank/);
  const withLinks=d=>[...render(d,{contents:'on',reading:'theme'}).matchAll(/href="#(chapter-[^"]+)"/g)].map(x=>x[1]);
  assert.deepEqual(withLinks(draft),['chapter-t','chapter-t-heading']);
  const changed={...draft,sections:[draft.sections[1],{...draft.sections[2],enabled:true}]};
  assert.deepEqual(withLinks(changed),['chapter-t-heading','chapter-private']);
  assert.doesNotMatch(render(draft,defaultChapterSettings),/<nav /);
  assert.doesNotMatch(render({...draft,sections:[]},{contents:'on',reading:'theme'}),/<nav /);
  assert.throws(()=>chapterPlan({...draft,sections:[draft.sections[0],draft.sections[0]]}));
  assert.equal(new Set([...compiled.matchAll(/\bid="([^"]+)"/g)].map(x=>x[1])).size,[...compiled.matchAll(/\bid="([^"]+)"/g)].length);
});