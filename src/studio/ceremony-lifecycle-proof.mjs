// Offline proof; intentionally not imported by a page, Worker, or paid renderer.
import {createHash} from 'node:crypto';
import {normalizeInvitation, MAX_CEREMONIES} from '../../workers/shared/invitations.mjs';
import {buildICS} from '../templates/shared/ics.ts';

const states=['scheduled','tba','postponed','canceled','completed'];
const labels={scheduled:'Scheduled',tba:'Date to be announced',postponed:'Postponed — new details to follow',canceled:'Canceled',completed:'Event completed',unconfirmed:'Not confirmed'};
const html=x=>String(x).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
function invalid(reason){throw new TypeError('Invalid private event proof: '+reason);}
function keys(row,allow){if(!row || typeof row!=='object' || Array.isArray(row)||Object.keys(row).some(k=>!allow.includes(k)))invalid('unrecognized field');}
const uuid=/^[a-f\d]{8}-(?:[a-f\d]{4}-){3}[a-f\d]{12}$/i;
function pin(scope){keys(scope,['projectRef','revision']);if(typeof scope.projectRef!=='string'||!uuid.test(scope.projectRef)||!Number.isSafeInteger(scope.revision)||scope.revision<1)invalid('draft identity or revision');return {projectRef:scope.projectRef,revision:scope.revision};}
function state(s){if(!states.includes(s))invalid('unsupported status');return s;}
function iso(s){if(typeof s!=='string'||!/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.000)?Z$/.test(s))invalid('explicit UTC instant required');
 const d=new Date(s);if(!Number.isFinite(+d)||d.toISOString().replace('.000Z','Z')!==s.replace('.000Z','Z'))invalid('nonexistent UTC instant');return d;}
// UTC is supplied deliberately, not guessed from the viewer timezone or a wall
// clock (especially in a DST gap/fold). Only an exact named-zone round trip qualifies.
function matchInstant(value,fn){const d=iso(value);if(!fn.date||!fn.time||!fn.timeZone)invalid('missing local date, time or zone');
 const parts=Object.fromEntries(new Intl.DateTimeFormat('en-CA',{timeZone:fn.timeZone,calendar:'gregory',numberingSystem:'latn',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).formatToParts(d).map(p=>[p.type,p.value]));
 if(d.getUTCSeconds()!==0||parts.year+'-'+parts.month+'-'+parts.day!==fn.date||parts.hour+':'+parts.minute!==fn.time)invalid('UTC must match the confirmed local start in its time zone');return d;}
function sourceDigest(canonical){return createHash('sha256').update(JSON.stringify(canonical.ceremonies)).digest('hex');}
export function createStatusSheet(scope,invitation,eventState){const canonical=normalizeInvitation(invitation,{templateId:'naadu'});return {version:1,scope:pin(scope),sourceDigest:sourceDigest(canonical),eventState:state(eventState),functions:[]};}
function verify(scope,sheet,invitation){
 const target=pin(scope);keys(sheet,['version','scope','sourceDigest','eventState','functions']);const bound=pin(sheet.scope);if(sheet.version!==1||target.projectRef!==bound.projectRef||target.revision!==bound.revision)invalid('different draft or revision; reconfirm on the current snapshot');state(sheet.eventState);
 if(!Array.isArray(sheet.functions)||sheet.functions.length>MAX_CEREMONIES)invalid('function list');
 if(sheet.eventState!=='scheduled' && sheet.functions.length)invalid('reconfirm functions only after the event is scheduled');
 const canonical=normalizeInvitation(invitation,{templateId:'naadu'});
 if(sheet.sourceDigest!==sourceDigest(canonical))invalid('draft function data changed; reconfirm the schedule');
 const functions=new Map(canonical.ceremonies.map(f=>[f.id,f])),statuses=new Map();
 for(const r of sheet.functions){keys(r,['id','status','startsAt']);if(!functions.has(r.id)||statuses.has(r.id))invalid('unknown or duplicate function ID');state(r.status);
 if(r.startsAt!==undefined){if(r.status!=='scheduled')invalid('start instant is only for scheduled functions');matchInstant(r.startsAt,functions.get(r.id));}statuses.set(r.id,r);}
 return {canonical,statuses,target};}
export function withFunctionStatus(scope,invitation,sheet,id,status,startsAt){
 verify(scope,sheet,invitation);const entry={id,status,...(startsAt===undefined?{}:{startsAt})};
 const next={...sheet,functions:[...sheet.functions.filter(f=>f.id!==id),entry]};verify(scope,next,invitation);return next;
}
export function withEventStatus(scope,invitation,sheet,status){
 verify(scope,sheet,invitation);const next={...sheet,eventState:state(status)};
 // A deliberate interruption invalidates every former schedule confirmation.
 // Previous dates, original files and stable function IDs remain in the source.
 if(next.eventState!=='scheduled')next.functions=[];
 return next;
}
export function compileStatusProof({scope,invitation,sheet,asOf}){
 const now=iso(asOf),{canonical,statuses,target}=verify(scope,sheet,invitation);
 if(sheet.eventState!=='scheduled')return {eventStatus:sheet.eventState,heading:labels[sheet.eventState],asOf:now.toISOString(),functions:[]};
 const result=[];
 for(const fn of canonical.ceremonies){if(!fn.enabled||!fn.title)continue;
  const entry=statuses.get(fn.id),status=entry?.status||'unconfirmed';
  const row={id:fn.id,title:fn.title,status,label:labels[status],when:null,venue:null,countdownMinutes:null,ics:null};
  if(status==='scheduled'&&fn.date){
    row.when=fn.date+(fn.time?' '+fn.time+' ('+fn.timeZone+')':' · time to be announced');row.venue=fn.venue||null;
    if(entry.startsAt){const start=matchInstant(entry.startsAt,fn);if(+start>+now){row.countdownMinutes=Math.ceil((+start-+now)/60000);
      row.ics=buildICS({id:target.projectRef+'.'+fn.id,date:start.toISOString(),title:fn.title,venue:fn.venue,description:'',category:'event',appendWedding:false});}
      else row.label='Scheduled start has passed';}
  }else if(status==='scheduled'){row.label='Date to be announced';}
  result.push(row);
 }
 return {eventStatus:'scheduled',heading:labels.scheduled,asOf:now.toISOString(),functions:result};
}
export function renderStatusProof(input){
 const report=compileStatusProof(input);
 const items=report.functions.map(r=>'<li><h3>'+html(r.title)+'</h3><p>'+html(r.label)+'</p>'+(r.when?'<p>'+html(r.when)+'</p>':'')+(r.venue?'<p>'+html(r.venue)+'</p>':'')+(r.countdownMinutes!==null?'<p>Starts in '+r.countdownMinutes+' minute'+(r.countdownMinutes===1?'':'s')+' at the proof time.</p>':'')+(r.ics?'<p><a download="ceremony.ics" href="data:text/calendar;charset=utf-8,'+html(encodeURIComponent(r.ics))+'">Download calendar entry for '+html(r.title)+'</a></p>':'')+'</li>').join('');
 return '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow"><meta name="referrer" content="no-referrer"><title>Private ceremony status proof</title><style>body{margin:auto;padding:1rem;max-width:44rem;font:1rem/1.5 system-ui;color:#282025;background:#fffaf4;overflow-wrap:anywhere}li{margin-block:1.2rem}a{display:inline-block;padding-block:.7rem}</style></head><body><main><h1>Private ceremony status proof</h1><p>Snapshot at <time>'+html(report.asOf)+'</time>. This is not a live guest page. No guest is notified.</p><h2>'+html(report.heading)+'</h2>'+(items?'<ol>'+items+'</ol>':'<p>No current schedule or calendar downloads are shown.</p>')+'</main></body></html>';
}
