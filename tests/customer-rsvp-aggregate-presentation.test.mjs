import test from 'node:test';
import assert from 'node:assert/strict';
import {projectCustomerRsvpAggregate as project} from '../public/app/customer-rsvp-aggregate.js';

const counts={submittedHouseholds:4,attendingHouseholds:2,declinedHouseholds:1,cancelledHouseholds:1,attendingHeadcount:3,reservedHeadcount:11};
const labels=['Responded households','Attending households','Declined households','Cancelled households','Attending people','Reserved places'];
const keys=Object.keys(counts);
const dto=(patch={})=>({state:'available',eventId:'main',eventVersion:2,counts:{...counts},visits:'off',...patch});
const unavailable={state:'unavailable'};

test('Customer RSVP aggregate projection keeps exact six ordinary figures and permits explicit zero',()=>{
 const value=project(dto(),'main');
 assert.deepEqual(value,{state:'available',eventVersion:2,rows:keys.map((key,i)=>({key,label:labels[i],value:counts[key]}))});
 assert.ok(Object.isFrozen(value));assert.ok(Object.isFrozen(value.rows));assert.ok(value.rows.every(Object.isFrozen));
 const zero=Object.fromEntries(keys.map(k=>[k,0]));
 const empty=project(dto({counts:zero}),'main');
 assert.equal(empty.state,'available');assert.deepEqual(empty.rows.map(x=>x.value),[0,0,0,0,0,0]);
 assert.deepEqual(project({state:'unavailable',visits:'off'},'main'),unavailable);
});
test('Customer RSVP aggregate projection fails closed without a valid exact current event DTO',()=>{
 for(const [name,input,expected='main'] of [
  ['null',null],['array',[]],['unknown state',dto({state:'unknown'})],
  ['unknown event',dto({eventId:'elsewhere'})],['missing expected event',dto(),null],['malformed expected event',dto(),'main?x=1'],
  ['zero event version',dto({eventVersion:0})],['unsafe event version',dto({eventVersion:Number.MAX_SAFE_INTEGER+1})],['string version',dto({eventVersion:'2'})],
  ['visits on',dto({visits:'on'})],['private field',dto({households:[]})],['extra nested field',dto({counts:{...counts,guestIds:['fixture']}})],
  ['missing count',dto({counts:Object.fromEntries(Object.entries(counts).filter(([k])=>k!=='reservedHeadcount'))})],
  ['negative count',dto({counts:{...counts,attendingHeadcount:-1}})],['fractional count',dto({counts:{...counts,reservedHeadcount:11.2}})],
  ['unsafe count',dto({counts:{...counts,reservedHeadcount:Number.MAX_SAFE_INTEGER+1}})],['string count',dto({counts:{...counts,reservedHeadcount:'11'}})],
  ['inconsistent household total',dto({counts:{...counts,submittedHouseholds:5}})],
  ['fewer people than attending households',dto({counts:{...counts,attendingHeadcount:1}})],
  ['fewer reserved places than attending people',dto({counts:{...counts,reservedHeadcount:2}})]
 ]){
  const value=project(input,expected);
  assert.deepEqual(value,unavailable,name);assert.ok(Object.isFrozen(value),name);
 }
});

