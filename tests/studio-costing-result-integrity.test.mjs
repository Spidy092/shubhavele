import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const source=readFileSync(new URL('../studio-source/service/costing-pilot.mjs',import.meta.url),'utf8');
const categoryDeclaration=source.match(/const rateFields = \{[\s\S]*?\n};/)?.[0];
const retain=source.match(/  function retentionValidity\(event,validUntil\)\{[\s\S]*?\n  \}/)?.[0];
const render=source.match(/  function render\(result\)\{[\s\S]*?\n  \}/)?.[0];
const decimal=source.match(/  function decimal\(micros\)\{[^\n]+\}/)?.[0];
assert.ok(categoryDeclaration&&retain&&render&&decimal);
const categories=Function(categoryDeclaration+'\nreturn rateFields;')();
const at=Date.now(),day=86400000;
const resultWith=(costs,totalMicros)=>({validFrom:at-day,validUntil:at+3*day,source:'Fictional dated rate sheet',overage:'Not authorized',
 spendAuthorized:false,totalMicros,currency:'INR',costs,units:Object.fromEntries(Object.keys(categories).map(k=>[k,1]))});
const eachCost=n=>Object.fromEntries(Object.keys(categories).map(k=>[k,n]));
function fixture(){
 const output={children:[{text:'Calculating current estimate…'}],replaceChildren(){this.children=[]}};
 const eventsData=[{start:at,end:at+1000,retentionDays:1}];
 const events={children:eventsData,querySelectorAll(){return eventsData.map(e=>({value:new Date(e.end).toISOString().slice(0,-1)}));}};
 const el=(parent,tag,text,klass)=>{
  const n={tag,text,klass,children:[],setAttribute(){},focus(){}};parent.children.push(n);return n;
 };
 let cleared=0,scheduled=0;
 const run=result=>Function('output','events','el','read','empty','setTimeout','result',
  categoryDeclaration+'\n'+retain+'\n'+decimal+'\n'+render+'\nlet expiryTimer;render(result);')(
   output,events,el,x=>x,()=>{cleared++},()=>{scheduled++;return 1},result);
 return {output,run,untouched:()=>{assert.deepEqual(output.children,[{text:'Calculating current estimate…'}]);assert.equal(cleared,0);assert.equal(scheduled,0);}};
}
test('actual result renderer displays exact safe sum across the ten known categories',()=>{
 const f=fixture(),costs=eachCost(100);
 assert.equal(Object.keys(costs).length,10);
 f.run(resultWith(costs,1000));
 assert.equal(f.output.children.find(n=>n.klass==='total').text,'Estimated total INR 0.001000');
 assert.equal(f.output.children.find(n=>n.klass==='breakdown'&&n.tag==='ul').children.length,10);
});
test('zero is a valid exact total, not unavailable',()=>{
 const f=fixture();f.run(resultWith(eachCost(0),0));
 assert.equal(f.output.children.find(n=>n.klass==='total').text,'Estimated total INR 0.000000');
});
test('valid-shaped high or low total mismatch is rejected before rendering any estimate',()=>{
 for(const incorrect of [1,1001]){
  const f=fixture();
  assert.throws(()=>f.run(resultWith(eachCost(100),incorrect)),/Estimate response could not be verified/);
  f.untouched();
 }
});
test('individually safe category values whose sum exceeds max safe total are rejected exactly',()=>{
 const f=fixture(),costs=eachCost(0),keys=Object.keys(costs);
 costs[keys[0]]=Number.MAX_SAFE_INTEGER;costs[keys[1]]=1;
 assert.throws(()=>f.run(resultWith(costs,Number.MAX_SAFE_INTEGER)),/Estimate response could not be verified/);
 f.untouched();
 // The exact safe boundary remains representable and may be displayed.
 costs[keys[1]]=0;
 f.run(resultWith(costs,Number.MAX_SAFE_INTEGER));
 assert.ok(f.output.children.some(n=>n.klass==='total'));
});
test('existing invalid category shape checks remain first, including absent or fractional cost',()=>{
 for(const kind of ['missing','fractional','negative']){
  const f=fixture(),costs=eachCost(0),key=Object.keys(costs)[0];
  if(kind==='missing')delete costs[key];else costs[key]=kind==='fractional'?0.5:-1;
  assert.throws(()=>f.run(resultWith(costs,0)),/Estimate response could not be verified/);
  f.untouched();
 }
});
