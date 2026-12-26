// Pure technical deadline mapping only. No clock, config, actual registration,
// authority, storage, or browser zone guess. Legacy UTC stays unchanged.
export const REGISTRATION_DEADLINE_ZONE_CONTRACT='registration-deadline-zone/v1';
const MS_PER_MINUTE=60000;
const MAX_OFFSET_MINUTES=24*60;
const receiptKeys=['contract','localDateTime','timeZone','offsetMinutes','registrationDeadlineMs'];
const exact=(v,keys)=>Boolean(v&&typeof v==='object'&&!Array.isArray(v)&&
 [Object.prototype,null].includes(Object.getPrototypeOf(v))&&Reflect.ownKeys(v).length===keys.length&&
 keys.every(k=>Object.hasOwn(v,k)&&Object.hasOwn(Object.getOwnPropertyDescriptor(v,k),'value')));
const invalid=()=>Object.freeze({status:'invalid'});
const gap=()=>Object.freeze({status:'gap'});
const epoch=v=>Number.isSafeInteger(v)&&v>=0&&v<=8640000000000000;
const offset=v=>Number.isSafeInteger(v)&&Math.abs(v)<=MAX_OFFSET_MINUTES;
const named=v=>typeof v==='string'&&v.length<=64&&
 /^(?:UTC|[A-Za-z_][A-Za-z0-9_+-]*(?:\/[A-Za-z0-9_+-]+)+)$/.exec(v)?.[0]===v;
function formatter(zone){
 if(!named(zone))return null;
 try{return new Intl.DateTimeFormat('en-CA',{timeZone:zone,calendar:'gregory',numberingSystem:'latn',
  year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',
  fractionalSecondDigits:3,hourCycle:'h23'});}catch{return null;}
}
export function isRegistrationDeadlineTimeZone(timeZone){return Boolean(formatter(timeZone));}

// Parse a wall clock as if UTC ONLY to perform integer arithmetic. Never use
// Date's local timezone, coercion, a calendar rollover, or a guessed offset.
function wall(value){
 if(typeof value!=='string')return null;
 const m=/^(\d{4})-(\d\d)-(\d\d)T(\d\d):(\d\d)(?::(\d\d)(?:\.(\d{1,3}))?)?$/.exec(value);
 if(!m||m[0]!==value)return null;
 const canonical=m[1]+'-'+m[2]+'-'+m[3]+'T'+m[4]+':'+m[5]+':'+(m[6]??'00')+'.'+(m[7]??'').padEnd(3,'0');
 const date=new Date(canonical+'Z'),ms=date.getTime();
 if(!Number.isSafeInteger(ms)||date.toISOString()!==canonical+'Z')return null;
 return {canonical,ms};
}
function show(fmt,ms){
 const p=Object.fromEntries(fmt.formatToParts(ms).map(x=>[x.type,x.value]));
 return wall(p.year.padStart(4,'0')+'-'+p.month+'-'+p.day+'T'+p.hour+':'+p.minute+':'+p.second+'.'+p.fractionalSecond);
}
function data(local,zone,offsetMinutes,registrationDeadlineMs){
 return Object.freeze({contract:REGISTRATION_DEADLINE_ZONE_CONTRACT,localDateTime:local,
  timeZone:zone,offsetMinutes:offsetMinutes===0?0:offsetMinutes,registrationDeadlineMs});
}
function resolved(deadline){return Object.freeze({status:'resolved',deadline});}

// Exact selected-offset validation, constant Intl work. Future server writes
// MUST require an explicit integer offset and call this path, not enumeration.
function explicit(local,zone,offsetMinutes){
 if(!offset(offsetMinutes))return invalid();
 const fmt=formatter(zone),w=wall(local);
 if(!fmt||!w)return invalid();
 const ms=w.ms-offsetMinutes*MS_PER_MINUTE;
 if(!epoch(ms))return invalid();
 const shown=show(fmt,ms);
 if(!shown||shown.canonical!==w.canonical)return invalid();
 return resolved(data(w.canonical,zone,offsetMinutes,ms));
}

// Deliberate local UI inspection only. Enumerate every supported whole-minute
// offset in bounded +/-24h; no heuristic sampling of one offset near a fold.
// Reject any encountered sub-minute rules instead of pretending gap/uniqueness.
// Do not use on each keystroke or on authoritative server writes.
export function inspectRegistrationDeadlineZone(input){
 if(!exact(input,['localDateTime','timeZone']))return invalid();
 try{
  const {localDateTime,timeZone}=input,w=wall(localDateTime),fmt=formatter(timeZone);
  if(!w||!fmt)return invalid();
  const candidates=[];let observed=false;
  for(let off=-MAX_OFFSET_MINUTES;off<=MAX_OFFSET_MINUTES;off++){
   const ms=w.ms-off*MS_PER_MINUTE;
   if(!epoch(ms))continue;
   const shown=show(fmt,ms);
   if(!shown)continue;
   observed=true;
   const actualOffset=(shown.ms-ms)/MS_PER_MINUTE;
   if(!offset(actualOffset))return invalid();
   if(shown.canonical===w.canonical)candidates.push(Object.freeze({offsetMinutes:off===0?0:off,registrationDeadlineMs:ms}));
  }
  if(!observed)return invalid();
  if(!candidates.length)return gap();
  candidates.sort((a,b)=>a.registrationDeadlineMs-b.registrationDeadlineMs);
  return Object.freeze({status:candidates.length===1?'unique':'ambiguous',
   localDateTime:w.canonical,timeZone,candidates:Object.freeze(candidates)});
 }catch{return invalid();}
}

export function resolveRegistrationDeadlineZone(input){
 if(!exact(input,['localDateTime','timeZone','offsetMinutes']))return invalid();
 try{
  const {localDateTime,timeZone,offsetMinutes}=input;
  if(offsetMinutes!==null)return explicit(localDateTime,timeZone,offsetMinutes);
  // Null only for a deliberate UI check. No default selection in a DST fold.
  const inspected=inspectRegistrationDeadlineZone({localDateTime,timeZone});
  if(inspected.status!=='unique')return inspected;
  const c=inspected.candidates[0];
  return resolved(data(inspected.localDateTime,timeZone,c.offsetMinutes,c.registrationDeadlineMs));
 }catch{return invalid();}
}

// Explicit selected zone for a known instant (keeps the instant); no implicit
// reinterpretation of legacy UTC. Caller must deliberate before saving.
export function projectRegistrationDeadlineInZone(input){
 if(!exact(input,['registrationDeadlineMs','timeZone']))return invalid();
 try{
  const {registrationDeadlineMs,timeZone}=input,fmt=formatter(timeZone);
  if(!epoch(registrationDeadlineMs)||!fmt)return invalid();
  const shown=show(fmt,registrationDeadlineMs);
  if(!shown)return invalid();
  const offsetMinutes=(shown.ms-registrationDeadlineMs)/MS_PER_MINUTE;
  if(!offset(offsetMinutes))return invalid();
  return resolved(data(shown.canonical,timeZone,offsetMinutes,registrationDeadlineMs));
 }catch{return invalid();}
}

// The persisted exact local/offset/instant arithmetic is independent of the
// currently installed IANA database. Old numeric UTC remains numeric UTC.
// Changed/unsupported current zone rules are a warning, never a rewrite.
export function inspectStoredRegistrationDeadlineZone(input){
 if(!exact(input,['registrationDeadlineMs','deadlineZone']))return invalid();
 try{
  const {registrationDeadlineMs,deadlineZone:r}=input;
  if(!epoch(registrationDeadlineMs))return invalid();
  if(r===null)return Object.freeze({status:'legacy-utc',registrationDeadlineMs,deadlineZone:null});
  if(!exact(r,receiptKeys)||r.contract!==REGISTRATION_DEADLINE_ZONE_CONTRACT||!named(r.timeZone)||
    !offset(r.offsetMinutes)||r.registrationDeadlineMs!==registrationDeadlineMs)return invalid();
  const w=wall(r.localDateTime);
  if(!w||w.canonical!==r.localDateTime||w.ms-r.offsetMinutes*MS_PER_MINUTE!==registrationDeadlineMs)return invalid();
  const current=explicit(r.localDateTime,r.timeZone,r.offsetMinutes);
  return Object.freeze({status:current.status==='resolved'?'stored':'rules-changed',registrationDeadlineMs,
   deadlineZone:data(r.localDateTime,r.timeZone,r.offsetMinutes,registrationDeadlineMs)});
 }catch{return invalid();}
}
