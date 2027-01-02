import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {isRegistrationDraftCapability as current} from '../public/app/customer-registration-presentation.js';

// Exact prior controller check, retained only for an older cached small
// presentation module. Compare its static source declarations with this
// pure copy, never dynamically execute a source file.
const exact=(v,keys)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k));
const nn=n=>Number.isSafeInteger(n)&&n>=0;
const pos=n=>nn(n)&&n>0;
const ref=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
const limitKeys=['currency','precision','minTicketMinor','maxTicketMinor','maxCapacity','quantityLimit','feeMinor','feePayer','feeBasis','reservationTtlMs','maxDeadlineHorizonMs','nameLimit','maxEvents','allowDuplicateNames'];
const moneyShape=x=>typeof x.currency==='string'&&/^[A-Z]{3}$/.test(x.currency)&&nn(x.precision)&&x.precision<=9&&nn(x.feeMinor)&&['attendee','organizer'].includes(x.feePayer)&&['per_ticket','per_registration'].includes(x.feeBasis);
const validLimits=x=>exact(x,limitKeys)&&moneyShape(x)&&pos(x.minTicketMinor)&&pos(x.maxTicketMinor)&&x.minTicketMinor<=x.maxTicketMinor&&pos(x.maxCapacity)&&pos(x.quantityLimit)&&x.quantityLimit<=x.maxCapacity&&pos(x.reservationTtlMs)&&pos(x.maxDeadlineHorizonMs)&&pos(x.nameLimit)&&pos(x.maxEvents)&&typeof x.allowDuplicateNames==='boolean';
const capKeys=['available','state','registrationEnabled','configRef','limits'];
const capFields=x=>x?.deadlineZoneAvailable===true?[...capKeys,'deadlineZoneAvailable']:capKeys;
const legacyValidCap=x=>exact(x,capFields(x))&&x.available===true&&x.state==='draft-disabled'&&x.registrationEnabled===false&&ref(x.configRef)&&validLimits(x.limits);
const legacyLines=[
  "const exact=(v,keys)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k));",
  "const nn=n=>Number.isSafeInteger(n)&&n>=0;",
  "const pos=n=>nn(n)&&n>0;",
  "const ref=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);",
  "const limitKeys=['currency','precision','minTicketMinor','maxTicketMinor','maxCapacity','quantityLimit','feeMinor','feePayer','feeBasis','reservationTtlMs','maxDeadlineHorizonMs','nameLimit','maxEvents','allowDuplicateNames'];",
  "const moneyShape=x=>typeof x.currency==='string'&&/^[A-Z]{3}$/.test(x.currency)&&nn(x.precision)&&x.precision<=9&&nn(x.feeMinor)&&['attendee','organizer'].includes(x.feePayer)&&['per_ticket','per_registration'].includes(x.feeBasis);",
  "const validLimits=x=>exact(x,limitKeys)&&moneyShape(x)&&pos(x.minTicketMinor)&&pos(x.maxTicketMinor)&&x.minTicketMinor<=x.maxTicketMinor&&pos(x.maxCapacity)&&pos(x.quantityLimit)&&x.quantityLimit<=x.maxCapacity&&pos(x.reservationTtlMs)&&pos(x.maxDeadlineHorizonMs)&&pos(x.nameLimit)&&pos(x.maxEvents)&&typeof x.allowDuplicateNames==='boolean';",
  "const capKeys=['available','state','registrationEnabled','configRef','limits'];",
  "const capFields=x=>x?.deadlineZoneAvailable===true?[...capKeys,'deadlineZoneAvailable']:capKeys;",
  "const legacyValidCap=x=>exact(x,capFields(x))&&x.available===true&&x.state==='draft-disabled'&&x.registrationEnabled===false&&ref(x.configRef)&&validLimits(x.limits);"
];

const limits={currency:'INR',precision:2,minTicketMinor:100,maxTicketMinor:10000,maxCapacity:10,quantityLimit:2,feeMinor:0,
 feePayer:'organizer',feeBasis:'per_registration',reservationTtlMs:30000,maxDeadlineHorizonMs:3650*86400000,
 nameLimit:60,maxEvents:3,allowDuplicateNames:false};
// Same exact stable fictional service policy as the current native fixture.
// observedAt is intentionally not part of the existing server configRef.
const policy={enabled:true,revision:1,recordedAt:1,...limits};
const configRef=createHash('sha256').update(JSON.stringify(['registration-organizer-draft-policy-v1',Object.values(policy)])).digest('hex');
const good={available:true,state:'draft-disabled',registrationEnabled:false,configRef,limits};
const omit=(o,k)=>Object.fromEntries(Object.entries(o).filter(([key])=>key!==k));
const withLimit=(k,v)=>({...good,limits:{...limits,[k]:v}});
const valid=[
 ['exact current fictional local marker',good],
 ['exact current optional deadline-zone true',{...good,deadlineZoneAvailable:true}],
 // Existing client marker shape historically supports these values; do not
 // turn the loader into a policy writer or claim a commercial setting.
 ['client shape permits nonzero fee (not current server fixture)',withLimit('feeMinor',17)],
 ['client shape permits uppercase 3-letter currency',withLimit('currency','USD')],
 ['safe numeric boundary',{...good,limits:{...limits,precision:9,minTicketMinor:1,maxTicketMinor:Number.MAX_SAFE_INTEGER,
   maxCapacity:1,quantityLimit:1,feeMinor:Number.MAX_SAFE_INTEGER,reservationTtlMs:1,maxDeadlineHorizonMs:1,nameLimit:1,maxEvents:1,allowDuplicateNames:true}}],
];
const invalid=[
 ['null',null],['undefined',undefined],['array',[]],['empty',{}],['primitive',1],
 ['disabled flag',{...good,available:false}],['wrong available type',{...good,available:'true'}],
 ['other state',{...good,state:'available'}],['live registration flag',{...good,registrationEnabled:true}],
 ['wrong live flag type',{...good,registrationEnabled:0}],['missing required top-level key',omit(good,'registrationEnabled')],
 ['extra top-level key',{...good,permission:true}],['deadline false not equivalent to absent',{...good,deadlineZoneAvailable:false}],
 ['deadline string',{...good,deadlineZoneAvailable:'true'}],['deadline null',{...good,deadlineZoneAvailable:null}],
 ['hash short',{...good,configRef:'a'.repeat(63)}],['hash uppercase',{...good,configRef:'A'.repeat(64)}],['hash wrong type',{...good,configRef:42}],
 ['hash nonhex',{...good,configRef:'z'.repeat(64)}],['limits missing',omit(good,'limits')],['limits null',{...good,limits:null}],
 ['limits array',{...good,limits:[]}],['limits extra',withLimit('extra',1)],
 ['limits key absent',{...good,limits:omit(limits,'feeBasis')}],
 ['currency lowercase',withLimit('currency','inr')],['currency length',withLimit('currency','IN')],['currency type',withLimit('currency',42)],
 ['precision negative',withLimit('precision',-1)],['precision too high',withLimit('precision',10)],['precision string',withLimit('precision','2')],
 ['precision fractional',withLimit('precision',2.5)],['minimum positive only',withLimit('minTicketMinor',0)],
 ['minimum exceeds maximum',withLimit('minTicketMinor',10001)],['maximum less than minimum',withLimit('maxTicketMinor',99)],
 ['maximum unsafe',withLimit('maxTicketMinor',Number.MAX_SAFE_INTEGER+1)],['capacity positive only',withLimit('maxCapacity',0)],
 ['quantity positive only',withLimit('quantityLimit',0)],['quantity exceeds capacity',withLimit('quantityLimit',11)],
 ['quantity fraction',withLimit('quantityLimit',1.5)],['fee negative',withLimit('feeMinor',-1)],['fee string',withLimit('feeMinor','0')],
 ['fee nonfinite',withLimit('feeMinor',Infinity)],['payer unknown',withLimit('feePayer','other')],['basis unknown',withLimit('feeBasis','other')],
 ['reservation TTL zero',withLimit('reservationTtlMs',0)],['reservation TTL unsafe',withLimit('reservationTtlMs',Number.MAX_SAFE_INTEGER+1)],
 ['deadline horizon zero',withLimit('maxDeadlineHorizonMs',0)],['name length zero',withLimit('nameLimit',0)],
 ['event limit zero',withLimit('maxEvents',0)],['duplicate flag wrong type',withLimit('allowDuplicateNames','false')],
];

test('strict lazy marker exactly matches retained legacy cached-controller validation',async()=>{
 const existing=await readFile(new URL('../public/app/customer-registration-drafts.js',import.meta.url),'utf8');
 const sourceLines=existing.split(/\r?\n/);
 for(const expected of legacyLines)assert.equal(sourceLines.filter(line=>line===expected).length,1,'legacy fallback source changed; re-review exact compatibility: '+expected.split('=')[0]);
 for(const [label,marker] of valid){assert.equal(current(marker),true,label);assert.equal(Boolean(legacyValidCap(marker)),true,label);}
 for(const [label,marker] of invalid){assert.equal(current(marker),false,label);assert.equal(Boolean(legacyValidCap(marker)),false,label);}
});
