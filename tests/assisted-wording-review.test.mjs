import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {initialReview,reviewAction,mountReview} from './fixtures/assisted-wording/review.mjs';
const HTML=readFileSync(new URL('./fixtures/assisted-wording/index.html',import.meta.url),'utf8');
const step=(state,type,value)=>reviewAction(state,{type,value});
test('showing a fixed fictional suggestion preserves draft until explicit accept',()=>{
  const s=initialReview('Original');const offered=step(s,'offer');
  assert.equal(offered.draft,'Original');assert.notEqual(offered.proposal.text,'Original');
  const accepted=step(offered,'accept');assert.equal(accepted.draft,offered.proposal.text);assert.equal(accepted.proposal,null);
  assert.equal(step(accepted,'edit','Manual revision').draft,'Manual revision');
});
test('rejection, repeat acceptance and unavailable leave exact manual wording intact',()=>{
  const s=initialReview('Manual invitation');const offered=step(s,'offer');
  const rejected=step(offered,'reject');assert.equal(rejected.draft,s.draft);
  assert.strictEqual(step(rejected,'accept'),rejected);
  const failed=step(offered,'unavailable');assert.equal(failed.draft,s.draft);assert.equal(failed.proposal,null);
});
test('pending proposal invalidated by edit cannot overwrite newer draft',()=>{
  const s=step(initialReview(),'offer');const changed=step(s,'edit','New wording');
  assert.equal(changed.proposal,null);assert.strictEqual(step(changed,'accept'),changed);
  assert.equal(step(step(changed,'offer'),'accept').draft,s.proposal.text);
  const fakeStale={...s,draft:'Newer revision'};assert.strictEqual(step(fakeStale,'accept'),fakeStale);
});
test('fixture labels and native controls are explicit, non-submitting, no external resources',()=>{
  assert.match(HTML,/<label for="draft">/);
  assert.match(HTML,/<section id="review" hidden aria-labelledby="review-heading">/);
  for(const id of ['offer','unavailable','accept','reject'])assert.match(HTML,new RegExp('<button id="'+id+'" type="button">'));
  assert.match(HTML,/role="status" aria-live="polite"/);
  assert.doesNotMatch(HTML,/(?:src|href)="https?:|<form\b/);
  assert.match(HTML,/No AI service is connected/);
});
test('mounted controls perform explicit review and restore focus; text is plain content',()=>{
  const root={activeElement:null};
  class Control extends EventTarget {value='';textContent='';hidden=false;disabled=false;focus(){root.activeElement=this}}
  const controls=Object.fromEntries(['draft','offer','unavailable','review','proposal','accept','reject','status'].map(id=>[id,new Control()]));
  root.querySelector=s=>controls[s.slice(1)];controls.review.contains=e=>[controls.accept,controls.reject].includes(e);
  controls.draft.value='Exact manual copy';
  const get=mountReview(root), click=id=>controls[id].dispatchEvent(new Event('click'));
  assert.equal(controls.review.hidden,true);assert.equal(controls.accept.disabled,true);
  click('offer');assert.equal(controls.draft.value,'Exact manual copy');assert.equal(controls.review.hidden,false);
  assert.equal(controls.proposal.textContent,get().proposal.text);
  click('reject');assert.equal(controls.draft.value,'Exact manual copy');assert.equal(root.activeElement,controls.draft);
  click('offer');controls.draft.value='New manual copy';controls.draft.dispatchEvent(new Event('input'));
  assert.equal(controls.review.hidden,true);click('accept');assert.equal(controls.draft.value,'New manual copy');
  click('offer');controls.accept.focus();click('unavailable');assert.equal(root.activeElement,controls.draft);
  assert.equal(controls.draft.value,'New manual copy');assert.match(controls.status.textContent,/unavailable/);
  click('offer');click('accept');assert.equal(root.activeElement,controls.draft);assert.equal(get().proposal,null);
  assert.match(controls.status.textContent,/editable draft/);
});
