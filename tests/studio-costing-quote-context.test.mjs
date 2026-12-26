import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const source=readFileSync(new URL('../studio-source/service/costing-pilot.mjs',import.meta.url),'utf8');
const handler=source.match(/  form\.addEventListener\("submit",async event=>\{[\s\S]*?\n  \}\);/)?.[0];
const declaration=source.match(/const rateFields = \{[\s\S]*?\n};/)?.[0];
assert.ok(handler&&declaration,'exact existing submit and rate declarations required');
const now=Date.now(),day=86400000;
const expected={currency:'INR',source:'Fictional dated review',overage:'No extra spend',validFrom:now-day,validUntil:now+day};
const fields=Function(declaration+'\nreturn rateFields;')();
const complete=Object.fromEntries(Object.keys(fields).map(key=>[key,10]));
const response=overrides=>({...expected,spendAuthorized:false,totalMicros:100,costs:complete,
 units:Object.fromEntries(Object.keys(fields).map(key=>[key,1])),...overrides});
async function invoke(overrides={},stale=false){
 // Execute the exact existing submit callback with an inert synthetic response
 // and render spy; no fetch, Worker/API, real actor or estimate operation.
 const state={rendered:[],messages:[],clears:[],locks:[],calls:[],released:0};
 await Function('state','expected','result','stale',declaration+`
  let sequence=0,busy=false,actor='fictional-owner',selected='fictional-studio';
  const workspace={value:selected},calc={disabled:false,textContent:''},
    rates={},eventBlock={querySelector:()=>({value:'2026-12-27T10:00',focus(){}})},
    events={children:[eventBlock]};
  eventBlock.querySelector=selector=>({value:selector.includes('end')?'2026-12-27T11:00':'2026-12-27T10:00',focus(){}});
  const rateInputs=new Map(Object.keys(rateFields).map(key=>[key,{value:'1',setAttribute(){},removeAttribute(){},focus(){}}]));
  const form={addEventListener(name,fn){state.submit=fn},setAttribute(){}};
  const read=block=>block===rates?{...expected}:{start:Date.UTC(2026,11,27,10),end:Date.UTC(2026,11,27,11),retentionDays:1};
  const toMicros=Number;
  const invalidate=message=>{sequence++;state.clears.push(message)};
  const say=(message,tone)=>state.messages.push({message,tone});
  const empty=message=>state.clears.push(message);
  const lock=message=>state.locks.push(message);
  const release=()=>{state.released++;busy=false};
  const render=value=>state.rendered.push(value);
  const json=async(path,payload,subject)=>{state.calls.push({path,payload,subject});if(stale)sequence++;return result};
  `+handler+`\nreturn state.submit({preventDefault(){}});`)(state,expected,response(overrides),stale);
 return state;
}
test('matching exact five rate context echoes render the estimate once and preserve original submit body',async()=>{
 const state=await invoke();
 assert.equal(state.calls.length,1);
 assert.deepEqual(state.calls[0].payload.rate,{...expected,micros:Object.fromEntries(Object.keys(fields).map(key=>[key,1]))});
 assert.equal(state.rendered.length,1);assert.equal(state.released,1);assert.deepEqual(state.locks,[]);
 assert.equal(state.messages.at(-1).message,'Planning estimate only. No spend authorized.');
});
test('each valid-shaped mismatched currency, source, overage and date is unavailable before display',async()=>{
 for(const override of [{currency:'USD'},{source:'Other dated sheet'},{overage:'Different treatment'},
  {validFrom:now-2*day},{validUntil:now+2*day}]){
  const state=await invoke(override);
  assert.deepEqual(state.rendered,[],'do not display different entered rate context: '+JSON.stringify(override));
  assert.equal(state.clears.at(-1),'Estimate not available. Your inputs are retained.');
  assert.equal(state.messages.at(-1).tone,'error');assert.equal(state.released,1);assert.deepEqual(state.locks,[]);
 }
});
test('incomplete or noncanonical echoes also fail without presenting a result',async()=>{
 for(const override of [{source:undefined},{validUntil:String(expected.validUntil)}]){
  const state=await invoke(override);
  assert.deepEqual(state.rendered,[]);assert.equal(state.clears.at(-1),'Estimate not available. Your inputs are retained.');
 }
});
test('existing stale sequence protection still discards late response before rendering',async()=>{
 const state=await invoke({currency:'USD'},true);
 assert.deepEqual(state.rendered,[]);assert.deepEqual(state.locks,[]);
 assert.equal(state.messages.at(-1).message,'Calculating…');
});
