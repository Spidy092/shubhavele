import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const source=readFileSync(new URL('../studio-source/service/costing-pilot.mjs',import.meta.url),'utf8');
const conversion=source.match(/  function toMicros\(value,mode=unitMode\)\{[\s\S]*?\n  \}/)?.[0];
const decimal=source.match(/  function decimal\(micros\)\{[^\n]+\}/)?.[0];
const equivalents=source.match(/  function updateEquivalents\(\)\{[\s\S]*?\n  \}/)?.[0];
const toggle=source.match(/  \$\("mode"\)\.onclick=\(\)=>\{[\s\S]*?\n  \};/)?.[0];
assert.ok(conversion&&decimal&&equivalents&&toggle,'exact ordinary rate-entry UI helpers');
function fixture(entries,initialMode='micros'){
 const calls=[],messages=[],hints=new Map(),button={};
 const rateInputs=new Map(entries.map(([key,value,badInput=false])=>{
  // A native number control may expose an empty value while retaining invalid
  // typed text; assigning value clears that transient text. Model only this DOM behavior.
  let buffer=badInput,visible=value;
  const input={writes:[],focusCount:0,validity:{get badInput(){return buffer}},
   get value(){return visible},set value(next){this.writes.push(next);visible=next;buffer=false},
   focus(){this.focusCount++}};
  hints.set(key,{textContent:''});return [key,input];
 }));
 const $=id=>id==='mode'?button:hints.get(id.slice('rate-help-'.length));
 const rates={elements:{currency:{value:'INR'}}};
 const getMode=Function('$','rateInputs','rates','calls','messages','max','initialMode',
  'let unitMode=initialMode;const applyMode=next=>{calls.push(next);unitMode=next};const invalidate=()=>calls.push("invalidate");const say=(message,tone)=>messages.push([message,tone]);\n'+
   conversion+'\n'+decimal+'\n'+equivalents+'\n'+toggle+'\nupdateEquivalents();return ()=>unitMode;')($,rateInputs,rates,calls,messages,Number.MAX_SAFE_INTEGER,initialMode);
 return {rateInputs,hints,calls,messages,button,getMode};
}
test('an empty exposed value with badInput has invalid guidance, not the blank hint',()=>{
 const f=fixture([['draft','',true]]);
 assert.equal(f.hints.get('draft').textContent,'Enter a valid nonnegative rate.');
});
test('switching units does not overwrite a transient invalid number buffer or other entries',()=>{
 const f=fixture([['retained','1000000'],['draft','',true]]);
 f.button.onclick();
 assert.equal(f.getMode(),'micros');
 assert.deepEqual(f.calls,[]);
 assert.deepEqual(f.messages,[['Correct the invalid rate before switching units.','error']]);
 assert.equal(f.rateInputs.get('draft').validity.badInput,true);
 assert.equal(f.rateInputs.get('draft').focusCount,1);
 assert.deepEqual([...f.rateInputs.values()].map(input=>input.writes),[[],[]]);
 assert.equal(f.rateInputs.get('retained').value,'1000000');
});
test('genuinely blank numeric input retains its existing empty conversion behavior',()=>{
 const f=fixture([['blank','']]);
 assert.equal(f.hints.get('blank').textContent,'—');
 f.button.onclick();
 assert.equal(f.getMode(),'currency');
 assert.deepEqual(f.calls,['currency','invalidate']);
 assert.equal(f.rateInputs.get('blank').value,'');
 assert.equal(f.hints.get('blank').textContent,'—');
});
test('existing nonempty malformed numeric input preserves error, focus and unchanged units',()=>{
 const f=fixture([['malformed','1e2']]);
 assert.equal(f.hints.get('malformed').textContent,'Enter a valid nonnegative rate.');
 f.button.onclick();
 assert.equal(f.getMode(),'micros');
 assert.deepEqual(f.calls,[]);
 assert.equal(f.rateInputs.get('malformed').focusCount,1);
 assert.equal(f.rateInputs.get('malformed').value,'1e2');
 assert.deepEqual(f.messages,[['Correct the invalid rate before switching units.','error']]);
});
test('ordinary synthetic valid values still convert exactly and return to original units',()=>{
 const f=fixture([['zero','0'],['fraction','1234567']]);
 f.button.onclick();assert.equal(f.getMode(),'currency');
 assert.deepEqual([...f.rateInputs.values()].map(input=>input.value),['0.000000','1.234567']);
 f.button.onclick();assert.equal(f.getMode(),'micros');
 assert.deepEqual([...f.rateInputs.values()].map(input=>input.value),['0','1234567']);
 assert.deepEqual(f.calls,['currency','invalidate','micros','invalidate']);
});
