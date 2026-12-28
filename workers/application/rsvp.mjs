// Optional source-only RSVP. Parent router and delivery need explicit D07/D10 approval.
import {liveKey} from './publication.mjs';
import {handleAuth} from './auth.mjs';
const key=/^[A-Za-z0-9_-]{1,100}$/,uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/,hashPattern=/^[a-f0-9]{64}$/;
const maxBody=24576,dbNow="CAST(unixepoch('subsec')*1000 AS INTEGER)";
const enc=new TextEncoder();
const hex=a=>Array.from(a,b=>b.toString(16).padStart(2,'0')).join('');
const digest=async s=>hex(new Uint8Array(await crypto.subtle.digest('SHA-256',enc.encode(s))));
const query=(env,q,...a)=>env.DB.prepare(q).bind(...a),first=(env,q,...a)=>query(env,q,...a).first(),all=async(env,q,...a)=>(await query(env,q,...a).all()).results;
const output=(status,data)=>new Response(JSON.stringify(data),{status,headers:{'content-type':'application/json; charset=utf-8','cache-control':'private, no-store','x-content-type-options':'nosniff','x-robots-tag':'noindex, nofollow, noarchive','referrer-policy':'no-referrer'}});
const missing=()=>output(404,{error:'not_found'}),error=(status,code)=>{throw Object.assign(Error(code),{status,code})};
const exact=(v,keys)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===keys.length&&keys.every(x=>Object.hasOwn(v,x));
const int=(x,min,max)=>Number.isSafeInteger(x)&&x>=min&&x<=max;
const clean=(s,max,min=1)=>typeof s==='string'&&s.length<=max&&s.trim().length>=min&&!/[\u0000-\u001f\u007f]/u.test(s)&&s===s.trim();
const json=JSON.stringify;
const read=x=>JSON.parse(x);
function requireKeys(x,fields){if(!exact(x,fields))error(400,'invalid_fields')}
async function readBody(request){
 if(!/^application\/json(?:;|$)/i.test(request.headers.get('content-type')||''))error(415,'json_required');
 if(!request.body)error(400,'invalid_body');
 const reader=request.body.getReader(),chunks=[];let n=0;
 try{for(;;){const {value,done}=await reader.read();if(done)break;n+=value.byteLength;if(n>maxBody){await reader.cancel();error(413,'body_too_large')}chunks.push(value)}}finally{reader.releaseLock()}
 const bytes=new Uint8Array(n);let p=0;for(const c of chunks){bytes.set(c,p);p+=c.length}
 try{return JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes))}catch{error(400,'invalid_json')}
}
async function currentPublication(env,column,id){
 const row=await first(env,'SELECT * FROM rsvp_available_publications WHERE '+column+'=?',id);
 if(!row)return null;
 const bound=await first(env,"SELECT owner_id,revision_id FROM rsvp_site_scopes WHERE site_id=? AND generation=?",row.site_id,row.generation);
 if(bound&&(bound.owner_id!==row.owner_id||bound.revision_id!==row.revision_id))return null;
 // R2 publication is authoritative. Its authenticated exact marker and full body digest
 // must agree with the observed D1 generation, not a draft or pending publication.
 const object=await env.PUBLISHED_HTML?.get(liveKey(row.public_id));
 if(!object)return null;
 try{
  const m=object.customMetadata;
  if(!m||object.size>512*1024||m.publicId!==row.public_id||m.generation!==String(row.generation)||m.revisionId!==row.revision_id||m.kind!=='live'||!hashPattern.test(m.sha256||'')||
      (m.expiresAt??null)!==(row.expires_at===null?null:String(row.expires_at)))return null;
  const text=await object.text(),marker='<!doctype html>\n<!-- sv:1:'+row.public_id.replaceAll('-','%2D')+':'+row.generation+':live:'+encodeURIComponent(row.revision_id).replaceAll('-','%2D')+':'+(row.expires_at??'')+' -->\n';
  return text.startsWith(marker)&&await digest(text)===m.sha256?row:null;
 }finally{if(!object.bodyUsed)await object.body?.cancel().catch(()=>{})}
}
// Internal projection only. The aggregate reader supplies the verified actor.
// The same D1/R2 publication check is required before and after counting.
export async function currentRsvpAggregateScope({env,siteId,actor}){
 if(!uuid.test(siteId)||!actor?.id)return null;
 const p=await currentPublication(env,'site_id',siteId);
 if(!p||p.owner_id!==actor.id)return null;
 return {siteId:p.site_id,publicId:p.public_id,ownerId:p.owner_id,
   generation:p.generation,revisionId:p.revision_id};
}
const scope=p=>[p.site_id,p.generation];
const scopeJoin="JOIN rsvp_site_scopes sc ON sc.site_id=p.site_id AND sc.generation=p.generation AND sc.revision_id=p.revision_id AND sc.owner_id=p.owner_id";
const actorJoin='JOIN "user" u ON u.id=p.owner_id AND u.emailVerified=1 JOIN "session" ss ON ss.userId=u.id';
const sessionLive="(CASE typeof(ss.expiresAt) WHEN 'integer' THEN ss.expiresAt WHEN 'text' THEN CAST(unixepoch(ss.expiresAt,'subsec')*1000 AS INTEGER) ELSE 0 END)>"+dbNow;
const pubGuard="EXISTS(SELECT 1 FROM rsvp_available_publications p "+scopeJoin+" WHERE p.site_id=? AND p.generation=? AND p.revision_id=?)";
const ownerPublicationGuard="EXISTS(SELECT 1 FROM rsvp_available_publications p "+actorJoin+" WHERE p.site_id=? AND p.generation=? AND p.revision_id=? AND p.owner_id=? AND ss.id=? AND "+sessionLive+")";
const ownerGuard=ownerPublicationGuard.replace("WHERE",scopeJoin+" WHERE");
const pin=p=>[p.site_id,p.generation,p.revision_id];
const eventRow=(env,p,e)=>first(env,'SELECT * FROM rsvp_event_heads WHERE site_id=? AND generation=? AND event_key=?',...scope(p),e);
const householdRow=(env,p,id)=>first(env,'SELECT * FROM rsvp_households WHERE site_id=? AND generation=? AND household_id=?',...scope(p),id);
const grantRow=(env,p,h,e)=>first(env,'SELECT * FROM rsvp_grant_heads WHERE site_id=? AND generation=? AND household_id=? AND event_key=?',...scope(p),h,e);
const responseRow=(env,p,h,e)=>first(env,'SELECT * FROM rsvp_response_heads WHERE site_id=? AND generation=? AND household_id=? AND event_key=?',...scope(p),h,e);
const eventDTO=r=>({eventId:r.event_key,version:r.version,enabled:!!r.enabled,deadlineMs:r.deadline_ms,capacity:r.capacity,details:read(r.details_json),questions:read(r.questions_json)});
const responseDTO=r=>r?{version:r.version,configVersion:r.config_version,grantVersion:r.grant_version,requestId:r.request_id,status:r.status,attendees:read(r.attendees_json),companions:read(r.companions_json),answers:read(r.answers_json),headcount:r.headcount,recordedMs:r.recorded_ms}:null;
const householdDTO=r=>({householdId:r.household_id,version:r.version,label:r.label,active:!!r.active,expiresMs:r.expires_ms});
const grantDTO=r=>({eventId:r.event_key,householdId:r.household_id,version:r.version,active:!!r.active,guests:read(r.guests_json),companionLimit:r.companion_limit});
function canonicalDetails(p,eventId,details){
 const snap=read(p.snapshot);
 if(eventId==='main'||eventId.startsWith('ceremony-')){
  if(details!==null)error(400,'public_event_details_are_pinned');
  const c=eventId==='main'?{title:snap.title,date:snap.eventDate||'',time:snap.eventTime||'',timeZone:snap.timeZone||'',venue:snap.venue||''}:
    (snap.ceremonies||[]).find(x=>x.id===eventId.slice(9)&&x.enabled===true);
  if(!c||!clean(c.title,160))error(400,'event_not_in_published_revision');
  return {visibility:'public',title:c.title,date:c.date||'',time:c.time||'',timeZone:c.timeZone||'',venue:c.venue||''};
 }
 if(!eventId.startsWith('private-'))error(400,'unknown_event');
 requireKeys(details,['title','date','time','timeZone','venue']);
 if(!clean(details.title,160)||!clean(details.venue,260,0)||!clean(details.date,10,0)||!clean(details.time,5,0)||!clean(details.timeZone,64,0))error(400,'invalid_private_event');
 if(details.date&&(!/^\d{4}-\d{2}-\d{2}$/.test(details.date)||!Number.isFinite(Date.parse(details.date+'T00:00:00Z'))||new Date(details.date+'T00:00:00Z').toISOString().slice(0,10)!==details.date))error(400,'invalid_private_event');
 if(details.time&&(!/^([01]\d|2[0-3]):[0-5]\d$/.test(details.time)||!details.date||!details.timeZone))error(400,'invalid_private_event');
 if(details.timeZone)try{new Intl.DateTimeFormat('en',{timeZone:details.timeZone})}catch{error(400,'invalid_private_event')}
 return {visibility:'private',...details};
}
function questions(xs){
 if(!Array.isArray(xs)||xs.length>12)error(400,'invalid_questions');
 const seen=new Set();
 return xs.map(q=>{
  requireKeys(q,['id','label','type','required','when','options']);
  if(typeof q.id!=='string'||!key.test(q.id)||seen.has(q.id)||!clean(q.label,160)||!['text','choice','boolean'].includes(q.type)||typeof q.required!=='boolean'||!['always','attending'].includes(q.when)||!Array.isArray(q.options)||
   (q.type==='choice'?(q.options.length<2||q.options.length>12||q.options.some(o=>!clean(o,100))||new Set(q.options).size!==q.options.length):q.options.length!==0))error(400,'invalid_questions');
  seen.add(q.id);return {id:q.id,label:q.label,type:q.type,required:q.required,when:q.when,options:q.options};
 });
}
function guests(xs){
 if(!Array.isArray(xs)||xs.length>20)error(400,'invalid_guests');const seen=new Set();
 return xs.map(g=>{requireKeys(g,['id','name']);if(typeof g.id!=='string'||!key.test(g.id)||seen.has(g.id)||!clean(g.name,100))error(400,'invalid_guests');seen.add(g.id);return {id:g.id,name:g.name}});
}
function validatedResponse(x,event,grant){
 requireKeys(x,['requestId','expectedVersion','configVersion','grantVersion','status','attendees','companions','answers']);
 if(typeof x.requestId!=='string'||!key.test(x.requestId)||x.requestId.length<8||!int(x.expectedVersion,0,49)||x.configVersion!==event.version||x.grantVersion!==grant.version||
 !['attending','declined','cancelled'].includes(x.status)||!Array.isArray(x.attendees)||!Array.isArray(x.companions)||!x.answers||typeof x.answers!=='object'||Array.isArray(x.answers))error(400,'invalid_response');
 const allowed=new Set(read(grant.guests_json).map(g=>g.id));
 if(x.attendees.some(id=>typeof id!=='string'||!allowed.has(id))||new Set(x.attendees).size!==x.attendees.length||x.companions.length>grant.companion_limit||
    x.companions.some(c=>!clean(c,100))||new Set(x.companions).size!==x.companions.length||
    (x.status==='attending'?x.attendees.length<1:x.attendees.length+x.companions.length!==0))error(400,'invalid_attendance');
 const allowedQuestions=read(event.questions_json).filter(q=>x.status!=='cancelled'&&(q.when==='always'||x.status==='attending'));
 const answers=Object.create(null);
 if(Object.keys(x.answers).some(k=>!allowedQuestions.some(q=>q.id===k)))error(400,'unexpected_answer');
 for(const q of allowedQuestions){
  const provided=Object.hasOwn(x.answers,q.id),v=x.answers[q.id];
  if(!provided){if(q.required)error(400,'required_answer');continue}
  if(q.type==='boolean'?typeof v!=='boolean':q.type==='choice'?!q.options.includes(v):!clean(v,500,q.required?1:0))error(400,'invalid_answer');
  answers[q.id]=v;
 }
 return {requestId:x.requestId,expectedVersion:x.expectedVersion,configVersion:x.configVersion,grantVersion:x.grantVersion,status:x.status,attendees:x.attendees,companions:x.companions,answers};
}
async function ownerEvent(env,p,owner,e,x){
 requireKeys(x,['expectedVersion','enabled','deadlineMs','capacity','details','questions']);
 if(!int(x.expectedVersion,0,19)||typeof x.enabled!=='boolean'||!int(x.deadlineMs,1,8_640_000_000_000_000)||(x.capacity!==null&&!int(x.capacity,1,100000)))error(400,'invalid_event_config');
 const details=canonicalDetails(p,e,x.details),qs=questions(x.questions);
 const result=await query(env,`INSERT INTO rsvp_event_versions(site_id,generation,revision_id,event_key,version,enabled,deadline_ms,capacity,details_json,questions_json)
 SELECT ?,?,?,?,?,?,?,?,?,? WHERE ${ownerGuard}
 AND COALESCE((SELECT version FROM rsvp_event_heads WHERE site_id=? AND generation=? AND event_key=?),0)=?
 AND (?=0 OR ? > ${dbNow}) AND (? IS NULL OR ? >= COALESCE((SELECT sum(headcount) FROM rsvp_capacity_usage WHERE site_id=? AND generation=? AND event_key=?),0))
 AND (? >0 OR (SELECT count(*) FROM rsvp_event_heads WHERE site_id=? AND generation=?)<20)
 ON CONFLICT DO NOTHING`,
 ...pin(p),e,x.expectedVersion+1,+x.enabled,x.deadlineMs,x.capacity,json(details),json(qs),...pin(p),owner.id,owner.sessionId,...scope(p),e,x.expectedVersion,+x.enabled,x.deadlineMs,x.capacity,x.capacity,...scope(p),e,x.expectedVersion,...scope(p)).run();
 if(!result.meta.changes)error(409,'event_changed_closed_or_capacity');
 return eventDTO(await first(env,"SELECT * FROM rsvp_event_versions WHERE site_id=? AND generation=? AND event_key=? AND version=?",...scope(p),e,x.expectedVersion+1));
}
async function ownerHousehold(env,p,owner,h,x){
 requireKeys(x,['expectedVersion','label','active','expiresMs']);
 if(!int(x.expectedVersion,0,49)||!clean(x.label,100)||typeof x.active!=='boolean'||!int(x.expiresMs,1,8_640_000_000_000_000)||(!x.expectedVersion&&!x.active))error(400,'invalid_household');
 const token=x.active?'svr1_'+hex(crypto.getRandomValues(new Uint8Array(32))):null,hashed=token?await digest(token):null;
 // Revocation is terminal for this household ID; reactivation could silently resurrect old attendance and breach capacity.
 const result=await query(env,`INSERT INTO rsvp_households(site_id,generation,revision_id,household_id,version,label,token_digest,active,expires_ms)
 SELECT ?,?,?,?,?,?,?,?,? WHERE ${ownerGuard}
 AND (?=0 OR ?>${dbNow}) AND
 ((?=0 AND (SELECT count(*) FROM rsvp_households WHERE site_id=? AND generation=?)<200) OR
  EXISTS(SELECT 1 FROM rsvp_households WHERE site_id=? AND generation=? AND household_id=? AND version=? AND active=1))
 ON CONFLICT(site_id,generation,household_id) DO UPDATE SET version=excluded.version,label=excluded.label,token_digest=excluded.token_digest,active=excluded.active,expires_ms=excluded.expires_ms
 WHERE rsvp_households.version=? AND rsvp_households.active=1`,
 ...pin(p),h,x.expectedVersion+1,x.label,hashed,+x.active,x.expiresMs,...pin(p),owner.id,owner.sessionId,+x.active,x.expiresMs,x.expectedVersion,...scope(p),...scope(p),h,x.expectedVersion,x.expectedVersion).run();
 if(!result.meta.changes)error(409,'household_changed_or_revoked');
 const saved=await householdRow(env,p,h);if(saved?.version!==x.expectedVersion+1||saved.token_digest!==hashed)error(409,"household_changed");
 return {household:householdDTO(saved),...(token?{token}:{}),note:token?'Copy capability privately; secret shown once. No message sent.':'Access revoked. Historic answers retained.'};
}
async function ownerGrant(env,p,owner,h,e,x){
 requireKeys(x,['expectedVersion','active','guests','companionLimit']);const members=guests(x.guests);
 if(!int(x.expectedVersion,0,19)||typeof x.active!=='boolean'||!int(x.companionLimit,0,10)||x.active&&members.length<1||!x.active&&(members.length||x.companionLimit))error(400,'invalid_grant');
 const result=await query(env,`INSERT INTO rsvp_grant_versions(site_id,generation,household_id,event_key,version,active,guests_json,companion_limit)
 SELECT ?,?,?,?,?,?,?,? WHERE ${ownerGuard}
 AND EXISTS(SELECT 1 FROM rsvp_event_heads WHERE site_id=? AND generation=? AND event_key=?)
 AND EXISTS(SELECT 1 FROM rsvp_households WHERE site_id=? AND generation=? AND household_id=? AND active=1)
 AND COALESCE((SELECT version FROM rsvp_grant_heads WHERE site_id=? AND generation=? AND household_id=? AND event_key=?),0)=?
 AND (?=0 OR NOT EXISTS(SELECT 1 FROM rsvp_grant_heads WHERE site_id=? AND generation=? AND household_id=? AND event_key=? AND active=0))
 ON CONFLICT DO NOTHING`,...scope(p),h,e,x.expectedVersion+1,+x.active,json(members),x.companionLimit,...pin(p),owner.id,owner.sessionId,...scope(p),e,...scope(p),h,...scope(p),h,e,x.expectedVersion,+x.active,...scope(p),h,e).run();
 if(!result.meta.changes)error(409,'grant_changed_or_revoked');
 return grantDTO(await first(env,"SELECT * FROM rsvp_grant_versions WHERE site_id=? AND generation=? AND household_id=? AND event_key=? AND version=?",...scope(p),h,e,x.expectedVersion+1));
}
async function ownerRead(env,p,e,h){
 if(e&&h){
  const event=await eventRow(env,p,e),household=await householdRow(env,p,h),grant=await grantRow(env,p,h,e);
  if(!event||!household||!grant)return missing();
  return output(200,{event:eventDTO(event),household:householdDTO(household),grant:grantDTO(grant),
    configs:(await all(env,'SELECT * FROM rsvp_event_versions WHERE site_id=? AND generation=? AND event_key=? ORDER BY version',...scope(p),e)).map(eventDTO),
    grants:(await all(env,'SELECT * FROM rsvp_grant_versions WHERE site_id=? AND generation=? AND household_id=? AND event_key=? ORDER BY version',...scope(p),h,e)).map(grantDTO),
    responses:(await all(env,'SELECT * FROM rsvp_responses WHERE site_id=? AND generation=? AND household_id=? AND event_key=? ORDER BY version',...scope(p),h,e)).map(responseDTO)});
 }
 const events=await all(env,'SELECT * FROM rsvp_event_heads WHERE site_id=? AND generation=? ORDER BY event_key',...scope(p));
 const households=await all(env,'SELECT * FROM rsvp_households WHERE site_id=? AND generation=? ORDER BY household_id',...scope(p));
 const totals=await all(env,'SELECT event_key,sum(headcount) AS headcount FROM rsvp_capacity_usage WHERE site_id=? AND generation=? GROUP BY event_key',...scope(p));
 return output(200,{generation:p.generation,revisionId:p.revision_id,events:events.map(r=>({...eventDTO(r),headcount:totals.find(t=>t.event_key===r.event_key)?.headcount||0})),households:households.map(householdDTO)});
}
const tokenHouse=(env,p,hash)=>first(env,`SELECT h.* FROM rsvp_households h WHERE site_id=? AND generation=? AND revision_id=? AND token_digest=? AND active=1 AND expires_ms>${dbNow} AND ${pubGuard}`,...pin(p),hash,...pin(p));
async function guestRead(env,p,h,hash){
 // Single primary-database snapshot projects only this currently active capability,
 // active assigned functions and responses from exactly the current membership version.
 const rows=await all(env,`SELECT e.event_key,e.version AS event_version,e.deadline_ms,e.details_json,e.questions_json,g.version AS grant_version,g.guests_json,g.companion_limit,
 CASE WHEN e.deadline_ms<=${dbNow} THEN 1 ELSE 0 END AS closed,r.version AS response_version,r.grant_version AS prior_grant,
 CASE WHEN r.grant_version=g.version THEN r.config_version END AS config_version,
 CASE WHEN r.grant_version=g.version THEN r.request_id END AS request_id,
 CASE WHEN r.grant_version=g.version THEN r.status END AS status,
 CASE WHEN r.grant_version=g.version THEN r.attendees_json END AS attendees_json,
 CASE WHEN r.grant_version=g.version THEN r.companions_json END AS companions_json,
 CASE WHEN r.grant_version=g.version THEN r.answers_json END AS answers_json,
 CASE WHEN r.grant_version=g.version THEN r.headcount END AS headcount,
 CASE WHEN r.grant_version=g.version THEN r.recorded_ms END AS recorded_ms
 FROM rsvp_grant_heads g JOIN rsvp_event_heads e USING(site_id,generation,event_key)
 JOIN rsvp_households h USING(site_id,generation,household_id)
 LEFT JOIN rsvp_response_heads r USING(site_id,generation,household_id,event_key)
 WHERE g.site_id=? AND g.generation=? AND g.household_id=? AND g.active=1 AND e.enabled=1 AND e.revision_id=?
 AND h.active=1 AND h.token_digest=? AND h.expires_ms>${dbNow} AND ${pubGuard}`,...scope(p),h.household_id,p.revision_id,hash,...pin(p));
 const forms=rows.map(r=>({eventId:r.event_key,configVersion:r.event_version,grantVersion:r.grant_version,deadlineMs:r.deadline_ms,closed:!!r.closed,details:read(r.details_json),questions:read(r.questions_json),guests:read(r.guests_json),companionLimit:r.companion_limit,responseVersion:r.response_version||0,
  response:r.prior_grant===r.grant_version?responseDTO({...r,version:r.response_version,grant_version:r.prior_grant}):null}));
 if(!await tokenHouse(env,p,hash))return missing();
 return output(200,{generation:p.generation,revisionId:p.revision_id,household:h.label,forms});
}
async function guestWrite(env,p,h,hash,e,x){
 const [event,grant]=await Promise.all([eventRow(env,p,e),grantRow(env,p,h.household_id,e)]);
 if(!event?.enabled||!grant?.active)return missing();
 if(x?.configVersion!==event.version||x?.grantVersion!==grant.version)error(409,'form_changed');
 const v=validatedResponse(x,event,grant),hashRequest=await digest(json(v)),prev=await responseRow(env,p,h.household_id,e);
 const exactRetry=prev?.request_id===v.requestId&&prev.request_digest===hashRequest&&prev.config_version===event.version&&prev.grant_version===grant.version;
 if(exactRetry){
  if(!await tokenHouse(env,p,hash)||!await first(env,'SELECT 1 FROM rsvp_grant_heads g JOIN rsvp_event_heads f USING(site_id,generation,event_key) WHERE g.site_id=? AND g.generation=? AND g.household_id=? AND g.event_key=? AND g.version=? AND g.active=1 AND f.version=? AND f.enabled=1',...scope(p),h.household_id,e,grant.version,event.version))return missing();
  return output(200,{response:responseDTO(prev),replayed:true});
 }
 const count=v.attendees.length+v.companions.length;
 const written=await query(env,`INSERT INTO rsvp_responses(site_id,generation,household_id,event_key,version,config_version,grant_version,request_id,request_digest,status,attendees_json,companions_json,answers_json,headcount)
 SELECT ?,?,?,?,?,?,?,?,?,?,?,?,?,? WHERE ${pubGuard}
 AND EXISTS(SELECT 1 FROM rsvp_households WHERE site_id=? AND generation=? AND household_id=? AND token_digest=? AND active=1 AND expires_ms>${dbNow})
 AND EXISTS(SELECT 1 FROM rsvp_grant_heads WHERE site_id=? AND generation=? AND household_id=? AND event_key=? AND version=? AND active=1)
 AND EXISTS(SELECT 1 FROM rsvp_event_heads f WHERE f.site_id=? AND f.generation=? AND f.event_key=? AND f.version=? AND f.enabled=1 AND f.deadline_ms>${dbNow}
  AND (f.capacity IS NULL OR f.capacity>=?+COALESCE((SELECT sum(headcount) FROM rsvp_capacity_usage c WHERE c.site_id=f.site_id AND c.generation=f.generation AND c.event_key=f.event_key AND c.household_id<>?),0)))
 AND COALESCE((SELECT version FROM rsvp_response_heads WHERE site_id=? AND generation=? AND household_id=? AND event_key=?),0)=?
 ON CONFLICT DO NOTHING`,...scope(p),h.household_id,e,v.expectedVersion+1,event.version,grant.version,v.requestId,hashRequest,v.status,json(v.attendees),json(v.companions),json(v.answers),count,
 ...pin(p),...scope(p),h.household_id,hash,...scope(p),h.household_id,e,grant.version,...scope(p),e,event.version,count,h.household_id,...scope(p),h.household_id,e,v.expectedVersion).run();
 const [latest,nowEvent,nowGrant,nowHouse]=await Promise.all([responseRow(env,p,h.household_id,e),eventRow(env,p,e),grantRow(env,p,h.household_id,e),tokenHouse(env,p,hash)]);
 if(!nowHouse||!nowGrant?.active||!nowEvent?.enabled)return missing();
 if(nowEvent.version!==event.version||nowGrant.version!==grant.version)error(409,'form_changed');
 if(latest?.request_id===v.requestId&&latest.request_digest===hashRequest)return output(written.meta.changes?201:200,{response:responseDTO(latest),replayed:!written.meta.changes});
 if(nowEvent.deadline_ms<=Date.now())error(409,'responses_closed');
 error(409,'response_changed_or_capacity_unavailable');
}
// Server-only, real pinned Better Auth path. No caller-supplied user or session ID,
// no cookie-cache fallback and no native operator assurance conflation.
export async function resolveRsvpOwnerSession(request,env){
 const url=new URL(request.url);
 if(url.origin!==env.APP_ORIGIN||!request.headers.get('cookie'))return null;
 const sessionRequest=new Request(url.origin+'/api/auth/get-session?disableCookieCache=true',{headers:{cookie:request.headers.get('cookie')}});
 const result=await handleAuth(sessionRequest,env);
 if(!result.ok)return null;
 const value=await result.json(),u=value?.user,ss=value?.session;
 if(!u||u.emailVerified!==true||typeof u.id!=='string'||typeof ss?.id!=='string'||ss.userId!==u.id||!ss.expiresAt||!Number.isFinite(Date.parse(ss.expiresAt))||Date.parse(ss.expiresAt)<=Date.now())return null;
 return {id:u.id,sessionId:ss.id};
}
export async function handleRsvp(request,env,{authorizeGuestSite}={}){
 const url=new URL(request.url);
 if(!url.pathname.startsWith('/api/rsvp/'))return null;
 if(env.RSVP_PILOT!=='enabled'||url.origin!==env.APP_ORIGIN||url.search||request.headers.get('sec-fetch-site')==='cross-site'||!['GET','POST'].includes(request.method))return missing();
 if(request.method==='POST'&&request.headers.get('origin')!==url.origin)return missing();
 const ownerRoute=/^\/api\/rsvp\/owner\/([^/]+)(?:\/(events|households)\/([^/]+)(?:\/events\/([^/]+))?)?$/.exec(url.pathname);
 const guestRoute=/^\/api\/rsvp\/respond\/([^/]+)(?:\/([^/]+))?$/.exec(url.pathname);
 try{
  if(ownerRoute){
   const [,site,operation,subject,event]=ownerRoute;
   if(!uuid.test(site)||subject&&!key.test(subject)||event&&!key.test(event)||operation==='events'&&event)return missing();
   const actor=await resolveRsvpOwnerSession(request,env);
   if(!actor?.id||!actor.sessionId)return missing();
   const p=await currentPublication(env,'site_id',site);
   if(!p||p.owner_id!==actor.id||!await first(env,'SELECT 1 WHERE '+ownerPublicationGuard,...pin(p),actor.id,actor.sessionId))return missing();
   if(request.method==='GET'){
    if(operation&&!(operation==='households'&&event))return missing();
    const result=await ownerRead(env,p,event,subject);
    if(!await first(env,'SELECT 1 WHERE '+ownerPublicationGuard,...pin(p),actor.id,actor.sessionId))return missing();
    return result;
   }
   if(!operation)return missing();
   const x=await readBody(request);
   if(x===null)error(400,'invalid_body');
   await query(env,`INSERT INTO rsvp_site_scopes(site_id,generation,revision_id,owner_id) SELECT ?,?,?,? WHERE ${ownerPublicationGuard} ON CONFLICT DO NOTHING`,...pin(p),actor.id,...pin(p),actor.id,actor.sessionId).run();
   if(!await first(env,'SELECT 1 WHERE '+ownerGuard,...pin(p),actor.id,actor.sessionId))return missing();
   const result=operation==='events'?{event:await ownerEvent(env,p,actor,subject,x)}:event?{grant:await ownerGrant(env,p,actor,subject,event,x)}:await ownerHousehold(env,p,actor,subject,x);
   if(!await first(env,'SELECT 1 WHERE '+ownerGuard,...pin(p),actor.id,actor.sessionId))return missing();
   return output(200,result);
  }
  if(guestRoute){
   const [,publicId,event]=guestRoute;
   // Future private-invitation authority is REQUIRED and separate. No RSVP
   // capability unlocks a hidden invitation, photos, messaging or another API.
   if(!uuid.test(publicId)||event&&!key.test(event)||typeof authorizeGuestSite!=='function')return missing();
   const token=/^Bearer (svr1_[a-f0-9]{64})$/.exec(request.headers.get('authorization')||'');
   if(!token)return missing();
   const p=await currentPublication(env,'public_id',publicId);
   if(!p)return missing();
   const accepted=await authorizeGuestSite(request,env,{siteId:p.site_id,publicId:p.public_id,generation:p.generation,revisionId:p.revision_id});
   // Only exact public-site authority. A private delivery access grant cannot
   // become RSVP access without a separately reviewed same-authority fence.
   if(accepted?.kind!=='public'||accepted.siteId!==p.site_id||accepted.publicId!==p.public_id||accepted.generation!==p.generation||accepted.revisionId!==p.revision_id)return missing();
   const hash=await digest(token[1]),h=await tokenHouse(env,p,hash);if(!h)return missing();
   if(request.method==='GET'&&!event)return await guestRead(env,p,h,hash);
   if(request.method==='POST'&&event)return await guestWrite(env,p,h,hash,event,await readBody(request));
  }
  return missing();
 }catch(e){return e.status?output(e.status,{error:e.code}):output(503,{error:'rsvp_temporarily_unavailable'})}
}
