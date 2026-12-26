import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync} from 'node:fs';
const source=readFileSync(new URL('../studio-source/service/costing-pilot.mjs',import.meta.url),'utf8');
const declaration=source.match(/    function peakWindowDetails\(inputEvents,reportedPeak\)\{[\s\S]*?\n    \}/)?.[0];
const evaluate=(events,peak)=>{
 assert.ok(declaration,'existing renderer must define peak window details');
 return Function(declaration+'\nreturn peakWindowDetails;')()(events,peak);
};
const t=Date.UTC(2026,11,26),h=3600000;
const event=(start,end)=>({start:t+start*h,end:t+end*h});
const window=(start,end,ordinals)=>({...event(start,end),ordinals});
test('overlapping windows show exact UTC intervals and original input ordinals',()=>{
 assert.deepEqual(evaluate([event(2,5),event(0,4),event(3,6)],3),[window(3,4,[1,2,3])]);
 assert.deepEqual(evaluate([event(2,5),event(0,4)],2),[window(2,4,[1,2])]);
});
test('touching windows never overlap; same-time starts and ends preserve membership changes',()=>{
 assert.deepEqual(evaluate([event(0,1),event(1,2)],1),[window(0,1,[1]),window(1,2,[2])]);
 assert.deepEqual(evaluate([event(0,2),event(0,1),event(1,2)],2),
  [window(0,1,[1,2]),window(1,2,[1,3])]);
});
test('multiple disjoint peaks are preserved; nested and nonpeak windows omitted',()=>{
 assert.deepEqual(evaluate([event(0,3),event(1,2),event(4,7),event(5,6)],2),
  [window(1,2,[1,2]),window(5,6,[3,4])]);
});
test('invalid or inconsistent reported peak is unavailable rather than invented',()=>{
 for(const [events,peak] of [[[],0],[[event(0,1)],2],[[event(0,1)],0],[[event(0,0)],1],
  [[{start:NaN,end:t}],1],[[{start:t,end:8640000000000001}],1],[[event(0,1)],1.5],
  [Array.from({length:21},()=>event(0,1)),21]]){
  assert.equal(evaluate(events,peak),null);
 }
});
test('existing renderer displays matching peak interval and input labels, preserves estimate, mismatch unavailable',()=>{
 const retain=source.match(/  function retentionValidity\(event,validUntil\)\{[\s\S]*?\n  \}/)?.[0];
 const render=source.match(/  function render\(result\)\{[\s\S]*?\n  \}/)?.[0];
 assert.ok(declaration&&retain&&render);
 const at=Date.now(),start=at+24*h,end=start+2*h;
 const make=reportedPeak=>{
  const output={children:[],replaceChildren(){this.children=[]}};
  const eventsData=[{start,end,retentionDays:1},{start:start+h,end:end+h,months:1}];
  const events={children:eventsData,querySelectorAll(){return eventsData.map(e=>({value:new Date(e.end).toISOString().slice(0,-1)}))}};
  const el=(parent,tag,text,klass)=>{const item={tag,text,klass,children:[],setAttribute(){},focus(){}};parent.children.push(item);return item;};
  const result={validFrom:at-h,validUntil:at+40*24*h,source:'Fictional dated quote',overage:'No additional charge authorized',
   spendAuthorized:false,totalMicros:123,currency:'INR',units:{gatewaySlots:reportedPeak},costs:{gatewaySlots:123}};
  Function('output','events','el','read','rateFields','decimal','empty','setTimeout','result',
   declaration+'\n'+retain+'\n'+render+'\nlet expiryTimer; render(result);')(
   output,events,el,x=>x,{gatewaySlots:'Gateway slots'},String,()=>{},()=>0,result);
  const flatten=x=>[x.text,...x.children.flatMap(flatten)].filter(Boolean);
  return flatten(output);
 };
 const shown=make(2);
 assert.ok(shown.some(v=>v.includes('Event 1, Event 2')&&v.includes(new Date(start+h).toISOString())&&v.includes(new Date(end).toISOString())));
 assert.ok(shown.some(v=>v.includes('Planning windows only')));
 assert.ok(shown.includes('Estimated total INR 123'));
 const unavailable=make(1);
 assert.ok(unavailable.includes('Peak window details unavailable for this estimate.'));
 assert.ok(!unavailable.some(v=>v.includes('Event 1, Event 2')));
});
