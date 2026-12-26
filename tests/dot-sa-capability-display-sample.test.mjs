import test from 'node:test';
import assert from 'node:assert/strict';
import {renderCapabilityDisplaySample} from '../tools/admin-preview/capability-display-sample.mjs';

const keys=['planning.seating_enabled','planning.accommodation_enabled','planning.tasks_enabled','planning.budgets_enabled','ai.wording_enabled','ai.translation_enabled','ai.design_enabled'];
const fixture=states=>({kind:'fictional-capability-display-sample/v1',states});
const statuses=html=>[...html.matchAll(/<li class="card"><h3>[^<]+<\/h3><code>([^<]+)<\/code><p class="status">([^<]+)<\/p><\/li>/g)].map(m=>[m[1],m[2]]);
const unknown=keys.map(key=>[key,'Illustration: unknown']);

test('each explicitly supplied fictional state changes only its own displayed card',()=>{
 const states={[keys[0]]:'available',[keys[1]]:'unavailable',[keys[4]]:'unknown',[keys[6]]:'available'};
 const before=renderCapabilityDisplaySample(fixture(states));
 assert.deepEqual(statuses(before),keys.map(key=>[key,({available:'Illustration: available',unavailable:'Illustration: unavailable'}[states[key]]??'Illustration: unknown')]));
 const after=renderCapabilityDisplaySample(fixture({...states,[keys[0]]:'unavailable'}));
 assert.deepEqual(statuses(after),statuses(before).map(row=>row[0]===keys[0]?[row[0],'Illustration: unavailable']:row));
 assert.equal(states[keys[0]],'available');
 assert.equal(renderCapabilityDisplaySample(fixture(states)),before);
});

test('missing or invalid fictional status is unknown without accepting real Boolean rows',()=>{
 for(const input of [null,{},false,{states:{[keys[0]]:'available'}},{kind:'other',states:{[keys[0]]:'available'}},fixture(null),fixture([]),fixture({[keys[0]]:true,[keys[1]]:false,[keys[2]]:'enabled',[keys[3]]:1,[keys[4]]:'<script>bad</script>'}),fixture(Object.create({[keys[0]]:'available'}))])assert.deepEqual(statuses(renderCapabilityDisplaySample(input)),unknown);
 const withGetter={};Object.defineProperty(withGetter,keys[0],{get(){assert.fail('state getter executed')}});
 assert.deepEqual(statuses(renderCapabilityDisplaySample(fixture(withGetter))),unknown);
 const sampleGetter={};Object.defineProperty(sampleGetter,'kind',{get(){assert.fail('sample getter executed')}});
 assert.deepEqual(statuses(renderCapabilityDisplaySample(sampleGetter)),unknown);
 const extra=renderCapabilityDisplaySample(fixture({other:'available'}));
 assert.deepEqual(statuses(extra),unknown);assert.doesNotMatch(extra,/<code>other<\/code>/);
});

test('state-dependent sample is always explicitly unconnected and noninteractive',()=>{
 const html=renderCapabilityDisplaySample(fixture(Object.fromEntries(keys.map(key=>[key,'available']))));
 assert.match(html,/Illustration \/ Not connected/);
 assert.match(html,/<h2 id="current-heading">Current configuration<\/h2><p class="status">Unverified<\/p>/);
 assert.match(html,/does not read or change configuration, grant access, or establish current customer availability/);
 assert.equal(statuses(html).length,7);
 assert.ok(statuses(html).every(([,state])=>state==='Illustration: available'));
 assert.doesNotMatch(html,/<(?:a|button|input|form|select|textarea|script|iframe|img|audio|video|link)\b|\b(?:href|src|action|tabindex|on\w+)\s*=|https?:\/\/|@import|url\s*\(|localStorage|sessionStorage/i);
 assert.equal((html.match(/<main>/g)||[]).length,1);
 assert.equal((html.match(/<h1>/g)||[]).length,1);
 const ids=[...html.matchAll(/\bid="([^"]+)"/g)].map(m=>m[1]);
 const references=[...html.matchAll(/aria-labelledby="([^"]+)"/g)].map(m=>m[1]);
 assert.equal(new Set(ids).size,ids.length);assert.ok(references.every(id=>ids.includes(id)));
});

test('relative text and responsive wrapping remain in the static scaffold',()=>{
 const html=renderCapabilityDisplaySample();
 assert.match(html,/font:100%\/1\.5 system-ui/);
 assert.match(html,/grid-template-columns:repeat\(auto-fit,minmax\(min\(100%,15rem\),1fr\)\)/);
 assert.match(html,/h1,h2,h3,p,code\{overflow-wrap:anywhere\}/);
 assert.match(html,/@media\(max-width:30rem\)\{main\{padding-inline:8px\}/);
 assert.match(html,/name="viewport" content="width=device-width,initial-scale=1"/);
 assert.deepEqual(statuses(html),unknown);
});
