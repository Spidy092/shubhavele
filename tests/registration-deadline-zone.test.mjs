import test from 'node:test';
import assert from 'node:assert/strict';
import {REGISTRATION_DEADLINE_ZONE_CONTRACT as CONTRACT,inspectRegistrationDeadlineZone as inspect,
 resolveRegistrationDeadlineZone as resolve,projectRegistrationDeadlineInZone as project,
 inspectStoredRegistrationDeadlineZone as stored,isRegistrationDeadlineTimeZone as named} from '../workers/shared/registration-deadline-zone.mjs';
const at=v=>Date.parse(v),invalid={status:'invalid'};

test('constant selected-offset resolution and explicit instant projection preserve local zone, minute offset and exact milliseconds',t=>{
 const localDateTime='2030-06-17T18:30:12.345',timeZone='Asia/Kolkata',offsetMinutes=330;
 const ms=at('2030-06-17T13:00:12.345Z');
 const deadline={contract:CONTRACT,localDateTime,timeZone,offsetMinutes,registrationDeadlineMs:ms};
 const start=performance.now();
 assert.deepEqual(resolve({localDateTime,timeZone,offsetMinutes}),{status:'resolved',deadline});
 t.diagnostic('one explicit validation elapsed '+(performance.now()-start).toFixed(3)+'ms (includes first Intl use; no Worker CPU claim)');
 assert.deepEqual(project({registrationDeadlineMs:ms,timeZone}),{status:'resolved',deadline});
 assert.deepEqual(resolve({localDateTime,timeZone,offsetMinutes:0}),invalid);
 assert.equal(named('UTC'),true);assert.equal(named('Asia/Kolkata'),true);
 for(const z of ['+05:30','PST',' Asia/Kolkata','Unknown/Zone'])assert.equal(named(z),false);
 assert.equal(resolve({localDateTime:'2030-06-17T18:30',timeZone,offsetMinutes}).deadline.localDateTime,'2030-06-17T18:30:00.000');
});

test('deliberate inspect finds both exact fold offsets, requires choice, and rejects a spring gap',t=>{
 const timeZone='America/New_York',localDateTime='2030-11-03T01:30:00.123';
 const start=performance.now(),i=inspect({localDateTime,timeZone});
 t.diagnostic('one deliberate full offset inspection elapsed '+(performance.now()-start).toFixed(3)+'ms locally (not server write lane)');
 assert.deepEqual(i,{status:'ambiguous',localDateTime,timeZone,candidates:[
  {offsetMinutes:-240,registrationDeadlineMs:at('2030-11-03T05:30:00.123Z')},
  {offsetMinutes:-300,registrationDeadlineMs:at('2030-11-03T06:30:00.123Z')},
 ]});
 assert.deepEqual(resolve({localDateTime,timeZone,offsetMinutes:null}),i);
 for(const c of i.candidates)assert.equal(resolve({localDateTime,timeZone,offsetMinutes:c.offsetMinutes}).deadline.registrationDeadlineMs,c.registrationDeadlineMs);
 const skipped={localDateTime:'2030-03-10T02:30',timeZone};
 assert.deepEqual(inspect(skipped),{status:'gap'});
 assert.deepEqual(resolve({...skipped,offsetMinutes:-240}),invalid);
 assert.deepEqual(resolve({...skipped,offsetMinutes:-300}),invalid);
});

test('stored receipts retain exact epoch and offset, unknown or changed zone rules never rebase; numeric UTC stays legacy',()=>{
 const registrationDeadlineMs=at('2030-11-03T06:30:00.123Z');
 const right=resolve({localDateTime:'2030-11-03T01:30:00.123',timeZone:'America/New_York',offsetMinutes:-300}).deadline;
 assert.deepEqual(stored({registrationDeadlineMs,deadlineZone:null}),{status:'legacy-utc',registrationDeadlineMs,deadlineZone:null});
 assert.deepEqual(stored({registrationDeadlineMs,deadlineZone:right}),{status:'stored',registrationDeadlineMs,deadlineZone:right});
 const changed={...right,timeZone:'Asia/Kolkata'};
 assert.deepEqual(stored({registrationDeadlineMs,deadlineZone:changed}),{status:'rules-changed',registrationDeadlineMs,deadlineZone:changed});
 assert.deepEqual(stored({registrationDeadlineMs,deadlineZone:{...right,timeZone:'Fictional/NoCurrentRules'}}),{status:'rules-changed',registrationDeadlineMs,deadlineZone:{...right,timeZone:'Fictional/NoCurrentRules'}});
 assert.deepEqual(stored({registrationDeadlineMs,deadlineZone:{...right,offsetMinutes:-240}}),invalid);
 assert.deepEqual(stored({registrationDeadlineMs:registrationDeadlineMs+1,deadlineZone:right}),invalid);
 for(const localDateTime of ['2030-02-30T00:00','2030-01-01T24:00','2030-01-01T12:00Z','2030-01-01T12:00:00.1234'])
  assert.deepEqual(resolve({localDateTime,timeZone:'UTC',offsetMinutes:0}),invalid);
 let read=0;const malformed={timeZone:'UTC',offsetMinutes:0,get localDateTime(){read++;throw Error('getter')}};
 assert.deepEqual(resolve(malformed),invalid);assert.equal(read,0);
});
