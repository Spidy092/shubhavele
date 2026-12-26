import test from 'node:test';
import assert from 'node:assert/strict';
import {inspectRegistrationDeadlineZone as inspect,resolveRegistrationDeadlineZone as resolve,projectRegistrationDeadlineInZone as project,inspectStoredRegistrationDeadlineZone as stored} from '../workers/shared/registration-deadline-zone.mjs';

// Independent fixed fictional cases; expected UTC values are literal, not
// derived by the implementation or host time-zone conversion.
const utc = s => Date.parse(s);
const specimen=(localDateTime,timeZone)=>({localDateTime,timeZone});
const choices = r => r.candidates.map(c=>[c.offsetMinutes,c.registrationDeadlineMs]).sort((a,b)=>a[1]-b[1]);
const pick=(localDateTime,timeZone,offsetMinutes)=>resolve({localDateTime,timeZone,offsetMinutes});
const verify=(localDateTime,canonical,timeZone,offsetMinutes,iso)=>{
 const expected=utc(iso),r=pick(localDateTime,timeZone,offsetMinutes);
 assert.equal(r.status,'resolved');
 assert.deepEqual(r.deadline,{contract:'registration-deadline-zone/v1',localDateTime:canonical,timeZone,offsetMinutes,registrationDeadlineMs:expected});
 return r.deadline;
};

test('fractional named offsets and a UTC date change are explicit, roundtrip exactly',()=>{
 const rows=[
 ['2030-01-02T00:10','2030-01-02T00:10:00.000','Asia/Kolkata',330,'2030-01-01T18:40:00.000Z'],
 ['2030-01-02T00:10:03.4','2030-01-02T00:10:03.400','Asia/Kathmandu',345,'2030-01-01T18:25:03.400Z'],
 ['2028-02-29T23:59:59.123','2028-02-29T23:59:59.123','UTC',0,'2028-02-29T23:59:59.123Z']
 ];
 for(const [local,canonical,zone,offset,iso] of rows){
  const r=inspect(specimen(local,zone));assert.equal(r.status,'unique');assert.deepEqual(choices(r),[[offset,utc(iso)]]);
  const resolved=verify(local,canonical,zone,offset,iso);
  assert.deepEqual(project({registrationDeadlineMs:utc(iso),timeZone:zone}),{status:'resolved',deadline:resolved});
  assert.equal(pick(local,zone,offset+1).status,'invalid');
 }
});

test('New York full-hour spring gap and fall fold require an exact explicit UTC choice',()=>{
 const zone='America/New_York';
 const gap='2030-03-10T02:30';
 assert.equal(inspect(specimen(gap,zone)).status,'gap');
 for(const offset of [-300,-240])assert.equal(pick(gap,zone,offset).status,'invalid');
 const fold='2030-11-03T01:30',r=inspect(specimen(fold,zone));
 assert.equal(r.status,'ambiguous');
 assert.deepEqual(choices(r),[[-240,utc('2030-11-03T05:30:00Z')],[-300,utc('2030-11-03T06:30:00Z')]]);
 for(const [offset,iso] of [[-240,'2030-11-03T05:30:00Z'],[-300,'2030-11-03T06:30:00Z']])verify(fold,'2030-11-03T01:30:00.000',zone,offset,iso);
 assert.equal(pick(fold,zone,-270).status,'invalid');
 const noChoice=pick(fold,zone,null);assert.equal(noChoice.status,'ambiguous');assert.equal(noChoice.deadline,undefined);
});

test('Lord Howe half-hour fold and gap cannot be handled by a fixed one-hour assumption',()=>{
 const zone='Australia/Lord_Howe',fold='2030-04-07T01:45',gap='2030-10-06T02:15';
 const r=inspect(specimen(fold,zone));assert.equal(r.status,'ambiguous');
 assert.deepEqual(choices(r),[[660,utc('2030-04-06T14:45:00Z')],[630,utc('2030-04-06T15:15:00Z')]]);
 verify(fold,'2030-04-07T01:45:00.000',zone,660,'2030-04-06T14:45:00Z');
 verify(fold,'2030-04-07T01:45:00.000',zone,630,'2030-04-06T15:15:00Z');
 assert.equal(inspect(specimen(gap,zone)).status,'gap');
 for(const offset of [630,660])assert.equal(pick(gap,zone,offset).status,'invalid');
});

test('malformed dates, offsets and absent/numeric zones fail closed',()=>{
 for(const local of ['2030-02-29T12:30','2030-04-31T12:30','2030-01-01T24:00','2030-01-01T09:60','2030-01-01T09:00:60','2030-01-01T09:00Z','2030-01-01','2030-01-01T09:00:00.1234']){
  assert.equal(inspect(specimen(local,'UTC')).status,'invalid',local);assert.equal(pick(local,'UTC',0).status,'invalid',local);
 }
 for(const zone of [undefined,'','+05:30','Asia/NotAZone',' UTC','UTC+5'])assert.equal(pick('2030-01-01T09:00',zone,0).status,'invalid',String(zone));
 for(const offset of ['0',0.5,NaN,Infinity,1441])assert.equal(pick('2030-01-01T09:00','UTC',offset).status,'invalid',String(offset));
});

test('stored UTC remains canonical; historical legacy has no inferred zone and saved explicit choice never silently changes',()=>{
 const ms=utc('2030-11-03T06:30:00.000Z'),legacy={registrationDeadlineMs:ms,deadlineZone:null};
 assert.deepEqual(stored(legacy),{status:'legacy-utc',...legacy});
 const deadline=verify('2030-11-03T01:30','2030-11-03T01:30:00.000','America/New_York',-300,'2030-11-03T06:30:00.000Z');
 const input={registrationDeadlineMs:ms,deadlineZone:deadline},before=JSON.stringify(input);
 const observed=stored(input);assert.equal(observed.status,'stored');assert.equal(observed.registrationDeadlineMs,ms);assert.deepEqual(observed.deadlineZone,deadline);
 const explicitOther=project({registrationDeadlineMs:ms,timeZone:'Asia/Kathmandu'});
 assert.equal(explicitOther.status,'resolved');assert.equal(explicitOther.deadline.registrationDeadlineMs,ms);
 assert.equal(explicitOther.deadline.localDateTime,'2030-11-03T12:15:00.000');
 assert.equal(JSON.stringify(input),before);assert.deepEqual(stored(input),observed);
 assert.equal(stored({...input,registrationDeadlineMs:ms+60000}).status,'invalid');
 assert.equal(stored({...input,deadlineZone:{...deadline,registrationDeadlineMs:ms+60000}}).status,'invalid');
 assert.equal(stored({...input,deadlineZone:{...deadline,offsetMinutes:-240}}).status,'invalid');
 // Synthetic internally consistent historical observation conflicting with current
 // zone rules; not evidence of a real tzdb change or trustworthy receipt.
 const historical={...deadline,timeZone:'UTC'};
 const changed=stored({...input,deadlineZone:historical});assert.equal(changed.status,'rules-changed');
 assert.equal(changed.registrationDeadlineMs,ms);assert.deepEqual(changed.deadlineZone,historical);
});

test('explicit server offset path does bounded Intl work and missing offset is not inferred',()=>{
 const descriptor=Object.getOwnPropertyDescriptor(Intl.DateTimeFormat.prototype,'formatToParts');
 let calls=0;
 Object.defineProperty(Intl.DateTimeFormat.prototype,'formatToParts',{...descriptor,value:function(...args){calls++;return descriptor.value.apply(this,args)}});
 try{
  const x=specimen('2030-01-01T09:00','Asia/Kolkata');
  assert.equal(resolve(x).status,'invalid');assert.equal(calls,0);
  assert.equal(pick(x.localDateTime,x.timeZone,330).status,'resolved');assert.ok(calls<=2);
  calls=0;assert.equal(pick(x.localDateTime,x.timeZone,331).status,'invalid');assert.ok(calls<=2);
 }finally{Object.defineProperty(Intl.DateTimeFormat.prototype,'formatToParts',descriptor);}
 const x=specimen('2030-01-01T09:00','Asia/Kolkata');assert.deepEqual(resolve({...x,offsetMinutes:null}),pick(x.localDateTime,x.timeZone,330));
 const legacySubMinute=utc('1971-01-01T10:00:00Z');
 assert.equal(project({registrationDeadlineMs:legacySubMinute,timeZone:'Africa/Monrovia'}).status,'invalid');
 assert.equal(stored({registrationDeadlineMs:legacySubMinute,deadlineZone:null}).registrationDeadlineMs,legacySubMinute);
});
