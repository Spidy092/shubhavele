import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';

// Extract only exact pure arithmetic and retention-specific declarations.
// Do not import service modules, execute the planner client, or call any route.
const commercial=readFileSync(new URL('../studio-source/service/commercial-review.mjs',import.meta.url),'utf8');
const ui=readFileSync(new URL('../studio-source/service/costing-pilot.mjs',import.meta.url),'utf8');
const helpers=commercial.slice(commercial.indexOf('const check ='),commercial.indexOf('const keys ='));
const arithmetic=commercial.slice(commercial.indexOf('export function eventEstimate'),commercial.indexOf('// reviewTransfer')).replace('export function','function');
const eventEstimate=runInNewContext(helpers+'\n'+arithmetic+'\neventEstimate',Object.create(null));
const keys=['originalGBMonth','derivedGBMonth','downloadGB','writes','reads','processingMinutes','inferences','supportMinutes','extraGBMonth','gatewaySlots'];
const rate=(amounts={})=>({currency:'INR',source:'Fictional local rate-sheet test',overage:'Not a charge',validFrom:1,validUntil:1000,micros:{...Object.fromEntries(keys.map(k=>[k,0])),...amounts}});
const event=(retention={months:1},extra={})=>({start:10,end:20,photos:1,originalBytes:1_000_000_000,derivedBytes:0,downloadBytes:0,writes:0,reads:0,processingMinutes:0,inferences:0,supportMinutes:0,extraGBMonth:0,...retention,...extra});
const normalized=x=>JSON.parse(JSON.stringify(x));
const calc=(events,r=rate({originalGBMonth:1_395_000}))=>normalized(eventEstimate(events,r,5));

test('legacy whole-month results and delivery/gateway units remain exact',()=>{
  const r=rate({originalGBMonth:1_395_000,derivedGBMonth:500_000,downloadGB:5,writes:7,gatewaySlots:1_000});
  const result=calc([event({months:2},{derivedBytes:500_000_000,downloadBytes:1_000_000_000,writes:3})],r);
  assert.equal(result.units.originalGBMonth,2);
  assert.equal(result.units.derivedGBMonth,1);
  assert.equal(result.units.downloadGB,1);
  assert.equal(result.units.gatewaySlots,1);
  assert.equal(result.totalMicros,2_790_000+500_000+5+21+1_000);
  assert.equal(result.spendAuthorized,false);
});

test('seven explicit days use the 30-day planning basis and exact microcurrency, not one month',()=>{
  const result=calc([event({retentionDays:7})]);
  assert.equal(result.costs.originalGBMonth,325_500); // historical synthetic scenario, not a proposed rate
  assert.equal(result.totalMicros,325_500);
  assert.ok(Math.abs(result.units.originalGBMonth-7/30)<1e-12);
  assert.equal(result.spendAuthorized,false);
});

test('exactly 30 days equals legacy one month for the same usage and rates',()=>{
  const extra={photos:3,originalBytes:123456789,derivedBytes:23456789,downloadBytes:17,writes:2,extraGBMonth:1};
  const r=rate({originalGBMonth:999_999,derivedGBMonth:111_111,downloadGB:1,writes:2,extraGBMonth:3});
  assert.deepEqual(calc([event({retentionDays:30},extra)],r),calc([event({months:1},extra)],r));
});

test('mixed day/month events sum exact byte-days and round once per dimension; download unchanged',()=>{
  const tiny={originalBytes:1,derivedBytes:1,downloadBytes:1};
  const r=rate({originalGBMonth:1,derivedGBMonth:1,downloadGB:1,gatewaySlots:1});
  const result=calc([event({months:1},tiny),event({retentionDays:7},tiny)],r);
  assert.equal(result.costs.originalGBMonth,1);
  assert.equal(result.costs.derivedGBMonth,1);
  assert.equal(result.costs.downloadGB,1);
  assert.equal(result.units.gatewaySlots,2);
  assert.equal(result.totalMicros,5);
  assert.ok(Math.abs(result.units.originalGBMonth-37/30e9)<1e-20);
});

test('exactly one positive safe-integer retention unit must be provided',()=>{
  for(const input of [{},{months:1,retentionDays:7},{months:1,retentionDays:undefined},{months:null,retentionDays:7}])
    assert.throws(()=>calc([event(input)]));
  for(const key of ['months','retentionDays'])for(const value of [0,-1,1.5,'7',null,undefined,true,NaN,Infinity,Number.MAX_SAFE_INTEGER+1])
    assert.throws(()=>calc([event({[key]:value})]));
});

test('large exact usage or rate overflow is rejected; safe historical whole-month amount retained',()=>{
  const max=Number.MAX_SAFE_INTEGER;
  for(const retention of [{months:max},{retentionDays:max}])assert.throws(()=>calc([event(retention,{photos:max,originalBytes:max})]));
  assert.throws(()=>calc([event({retentionDays:30},{originalBytes:max})],rate({originalGBMonth:max})));
  const result=calc([event({months:1},{originalBytes:max})],rate({originalGBMonth:1}));
  assert.equal(result.costs.originalGBMonth,Number((BigInt(max)+999999999n)/1000000000n));
  assert.equal(result.units.originalGBMonth,max/1e9);
  // Floating display rounds max + a tiny day fraction down to max; exact bound must reject.
  assert.throws(()=>calc([event({months:1},{photos:max}),event({retentionDays:1},{originalBytes:1})],rate()));
});

// Minimal local data DOM stand-in for exact retention-only field construction.
// No application client initialization, auth/session requests, or API behaviors.
function fixture(){
  const fields=ui.match(/const eventFields = \{[\s\S]*?\n\};/)[0];
  const start=ui.indexOf('  function retentionField(');
  const end=ui.indexOf('  function addEvent(',start);
  assert.ok(start>=0 && end>start,'existing planner retention selector must exist');
  const retention=ui.slice(start,end);
  const read=ui.slice(ui.indexOf('  function read(block)'),ui.indexOf('  function error(message,code)'));
  const harness=`
    let formDirty=false,invalidated=0,focused=false;
    function el(parent,tag,text){const n={tag,children:[],parentElement:parent,textContent:text??'',value:'',setAttribute(){},removeAttribute(){},
      querySelector(t){return this.children.find(c=>c.tag===t)},
      querySelectorAll(t){return this.children.flatMap(c=>[...(c.tag===t?[c]:[]),...c.querySelectorAll(t)])}};
      if(parent)parent.children.push(n);return n;
    }
    function field(parent,name,label,type,{min}){const wrapper=el(parent,'label');el(wrapper,'span',label);const input=el(wrapper,'input');input.name=name;input.type=type;input.min=min;
      Object.defineProperty(input,'valueAsNumber',{get(){return input.value===''?NaN:Number(input.value)}});
      input.focus=()=>{focused=true};return input;}
    function invalidate(){invalidated++} function say(){}
    const root=el(null,'div');const input=retentionField(root);const select=root.querySelectorAll('select')[0];
    ({root,input,select,read,getState:()=>({formDirty,invalidated,focused})})
  `;
  return runInNewContext(fields+'\n'+retention+'\n'+read+'\n'+harness,Object.create(null));
}

test('existing planner selector preserves month default, clears on explicit change and serializes one distinct unit',()=>{
  const x=fixture();
  assert.equal(x.input.min,1);
  x.input.value='2';
  assert.deepEqual(normalized(x.read(x.root)),{months:2});
  x.select.value='retentionDays';x.select.onchange();
  assert.equal(x.input.value,'');
  assert.equal(x.input.parentElement.querySelector('span').textContent,'Retention (days)');
  assert.equal(x.select.children[1].textContent,'Days (30-day planning month)');
  assert.ok(x.getState().formDirty && x.getState().focused && x.getState().invalidated===1);
  x.input.value='7';
  assert.deepEqual(normalized(x.read(x.root)),{retentionDays:7});
  assert.equal(calc([event(x.read(x.root))]).costs.originalGBMonth,325_500);
  x.select.value='months';x.select.onchange();
  assert.equal(x.input.value,'');
  assert.equal(x.input.parentElement.querySelector('span').textContent,'Retention (whole months)');
  x.input.value='1';
  assert.deepEqual(normalized(x.read(x.root)),{months:1});
  assert.equal(calc([event(x.read(x.root))]).costs.originalGBMonth,1_395_000);
});

test('actual planner event construction and explanatory copy include explicit 30-day planning conversion',()=>{
  assert.ok(ui.includes('if(key==="months")retentionField(grid)'), 'existing event construction must call retention selector');
  const copy=ui.match(/id="event-cost-basis">([^<]+)/)?.[1]??'';
  assert.match(copy,/30-day planning month approximation, not calendar-month billing/);
  assert.match(copy,/switching clears that amount rather than converting it/);
  assert.match(copy,/7-day engineering pilot remains a separate draft, not an actual allowance/);
  assert.match(copy,/only entered usage and dated rates/);
});
