// Explicit local-only Customer calendar review capability. This module is not
// registered by the default application and cannot enable production delivery.
// Caller supplies actual native Request; disposable exact schema is mandatory.
import {createHash} from 'node:crypto';
import {getIdentity,handleAuth} from './auth.mjs';
import {checkedRevisionDraft} from './pinned-revision.mjs';
import {normalizeInvitation} from '../shared/invitations.mjs';
import {compileStatusProof,createStatusSheet,withFunctionStatus} from '../../src/studio/ceremony-lifecycle-proof.mjs';
const sha=x=>createHash('sha256').update(x).digest('hex');
const uuid=x=>typeof x==='string'&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(x);
const plain=x=>x!==null&&typeof x==='object'&&!Array.isArray(x);
const exact=(x,keys)=>plain(x)&&Object.keys(x).sort().join(',')===keys.slice().sort().join(',');
const reply=(state)=>Object.freeze({state});
const unavailable=()=>reply('unavailable');
async function nativeOwner(req,env,ctx){
 const identity=await getIdentity(req,env);
 if(!identity?.emailVerified)return null;
 const r=await handleAuth(new Request(env.APP_ORIGIN+'/api/auth/get-session?disableCookieCache=true',{headers:{cookie:req.headers.get('cookie')||''}}),env);
 if(r.status!==200)return null;
 const n=await r.json();
 if(n?.user?.emailVerified!==true||n.user.id!==identity.id||n.session?.userId!==identity.id||
 typeof n.session.id!=='string'||!Number.isFinite(Date.parse(n.session.expiresAt))||Date.parse(n.session.expiresAt)<=Date.now())return null;
 return {id:identity.id,sessionId:n.session.id,expiresMs:Date.parse(n.session.expiresAt)};
}
const clock="CAST(unixepoch('subsec')*1000 AS INTEGER)";
const liveSession="(CASE WHEN typeof(s.expiresAt) IN ('integer','real') THEN s.expiresAt ELSE CAST(unixepoch(s.expiresAt,'subsec')*1000 AS INTEGER) END)>"+clock;
const boundRow=(db,owner,i,r,v)=>db.prepare(`SELECT i.id invitation_id,i.owner_id,i.public_id,i.draft_version,i.draft,
 i.template_id,r.id revision_id,r.snapshot FROM invitations i JOIN revisions r ON r.invitation_id=i.id
 JOIN user u ON u.id=i.owner_id JOIN session s ON s.userId=u.id
 WHERE i.id=? AND r.id=? AND i.owner_id=? AND i.template_id='naadu' AND i.draft_version=? AND r.draft_version=i.draft_version
 AND u.emailVerified=1 AND s.id=? AND ${liveSession}`)
 .bind(i,r,owner.id,v,owner.sessionId).first();
function validate(row){
 const frozen=checkedRevisionDraft(row.snapshot,'naadu'), pins=frozen._versions;
 if(pins.schema!==1||pins.template!==1||pins.renderer!==1)throw Error('unsupported');
 const current=normalizeInvitation(JSON.parse(row.draft),{templateId:'naadu',requireTitle:true});
 if(JSON.stringify({...current,_versions:pins})!==row.snapshot)throw Error('mismatch');
 return frozen;
}
const inputValid=c=>exact(c,['invitationId','revisionId','draftVersion','eventState','functions'])&&
 uuid(c.invitationId)&&uuid(c.revisionId)&&Number.isSafeInteger(c.draftVersion)&&c.draftVersion>0&&
 typeof c.eventState==='string'&&Array.isArray(c.functions)&&c.functions.length<=32&&
 c.functions.every(f=>(exact(f,['id','status'])||exact(f,['id','status','startsAt']))&&typeof f.id==='string'&&
 typeof f.status==='string'&&(!Object.hasOwn(f,'startsAt')||typeof f.startsAt==='string'))&&
 new Set(c.functions.map(f=>f.id)).size===c.functions.length;
// Canonicalize only the validated fixed command shape. Object key order is
// immaterial; visible function array order is deliberately preserved.
function canonicalReviewCommand(c){
 if(!inputValid(c))throw Error('invalid review command');
 return {invitationId:c.invitationId,revisionId:c.revisionId,draftVersion:c.draftVersion,eventState:c.eventState,
  functions:c.functions.map(f=>({id:f.id,status:f.status,...(Object.hasOwn(f,'startsAt')?{startsAt:f.startsAt}:{})}))};
}
function stored(row,cmdDigest,snapshotDigest,bind){
 if(row.owner_id!==bind.owner_id||row.invitation_id!==bind.invitation_id||row.revision_id!==bind.revision_id||
 row.draft_version!==bind.draft_version||row.snapshot_digest!==snapshotDigest||
 row.command_digest!==cmdDigest)return reply('conflict');
 const payload=JSON.parse(row.payload_json);
 if(sha(row.payload_json)!==row.payload_digest||payload.publicId!==bind.public_id||payload.ownerId!==bind.owner_id||!digest(payload.reviewRef)||!Array.isArray(payload.assets)||
 payload.assets.some(a=>typeof a.ics!=='string'||sha(a.ics)!==a.sha256))return unavailable();
 return Object.freeze({state:'recorded',receipt:payload});
}
async function recordLocalFrozenCeremonyCalendar(req,env,ctx,command,reviewBinding){
 try{
  if(!reviewBinding||!reviewGate(env,req,'POST')||!inputValid(command))return unavailable();
  command=canonicalReviewCommand(command);
  const owner=await nativeOwner(req,env,ctx);if(!owner)return unavailable();
  if(reviewBinding&&(!reviewGate(env,req,'POST')||!contextMatch(req,owner)||owner.id!==reviewBinding.expectedOwnerId||!await reviewSchema(env.DB)))return unavailable();
  const row=await boundRow(env.DB,owner,command.invitationId,command.revisionId,command.draftVersion);
  if(!row)return unavailable();
  const frozen=validate(row),scope={projectRef:row.invitation_id,revision:row.draft_version},
   cmdDigest=sha(JSON.stringify(command)),snapshotDigest=sha(row.snapshot);
  if(reviewBinding&&(reviewBinding.snapshotDigest!==snapshotDigest||!reviewCommandValid(command,frozen)))return unavailable();
  const prior=await env.DB.prepare('SELECT * FROM local_frozen_ceremony_calendars WHERE invitation_id=? AND revision_id=?').bind(row.invitation_id,row.revision_id).first();
  if(prior){
   const current=await boundRow(env.DB,owner,row.invitation_id,row.revision_id,row.draft_version);
   const observed=exactCurrent(row,current)?stored(prior,cmdDigest,snapshotDigest,row):unavailable();
   return reviewBinding?reviewReply(row,frozen,command,observed,reviewBinding.reviewRef):observed;
  }
  // Existing reviewed proof is the exclusive status/date/UTC validator.
  let sheet=createStatusSheet(scope,frozen,command.eventState);
  for(const f of command.functions)sheet=withFunctionStatus(scope,frozen,sheet,f.id,f.status,f.startsAt);
  const at=Date.now(), report=compileStatusProof({scope,invitation:frozen,sheet,asOf:new Date(Math.floor(at/1000)*1000).toISOString()});
  const projected=summarizeReview(row,command,report);
  if(projected.reviewRef!==reviewBinding.reviewRef)return reply('review-changed');
  const assets=report.functions.filter(f=>f.ics!==null).map(f=>({functionId:f.id,
   assetId:'calendar-'+sha(row.revision_id+'\u0000'+f.id).slice(0,32),
   title:f.title,when:f.when,venue:f.venue,ics:f.ics,sha256:sha(f.ics)}));
  const payload={contract:'local-frozen-ceremony-calendar/v1',invitationId:row.invitation_id,revisionId:row.revision_id,
   draftVersion:row.draft_version,snapshotDigest,publicId:row.public_id,ownerId:row.owner_id,reviewRef:projected.reviewRef,sheet,asOf:report.asOf,assets};
  const payloadJson=JSON.stringify(payload);
  // Final independent native session reread plus atomic exact draft/revision/owner
  // fence. All identifiers below originate from the actual verified local row.
  const final=await nativeOwner(req,env,ctx);if(!final||final.id!==owner.id||final.sessionId!==owner.sessionId)return unavailable();
  if(reviewBinding&&!await reviewSchema(env.DB))return unavailable();
  const result=await env.DB.prepare(`INSERT OR IGNORE INTO local_frozen_ceremony_calendars
   (invitation_id,revision_id,owner_id,draft_version,snapshot_digest,command_digest,payload_json,payload_digest,recorded_at)
   SELECT i.id,r.id,i.owner_id,i.draft_version,?,?,?,?,? FROM invitations i JOIN revisions r ON r.invitation_id=i.id
   JOIN user u ON u.id=i.owner_id JOIN session s ON s.userId=u.id
   WHERE i.id=? AND r.id=? AND i.owner_id=? AND i.public_id=? AND i.template_id='naadu' AND i.draft_version=?
   AND r.draft_version=i.draft_version AND i.draft=? AND r.snapshot=? AND u.emailVerified=1
   AND s.id=? AND ${liveSession} AND ? > ${clock}`)
   .bind(snapshotDigest,cmdDigest,payloadJson,sha(payloadJson),at,row.invitation_id,row.revision_id,owner.id,row.public_id,
   row.draft_version,row.draft,row.snapshot,final.sessionId,final.expiresMs).run();
  if(result?.success!==true)return unavailable();
  const saved=await env.DB.prepare('SELECT * FROM local_frozen_ceremony_calendars WHERE invitation_id=? AND revision_id=?').bind(row.invitation_id,row.revision_id).first();
  const current=await boundRow(env.DB,owner,row.invitation_id,row.revision_id,row.draft_version);
  if(!exactCurrent(row,current))return unavailable();
  const observed=saved?stored(saved,cmdDigest,snapshotDigest,row):unavailable();
  return reviewBinding?reviewReply(row,frozen,command,observed,reviewBinding.reviewRef):observed;
 }catch{return unavailable();}
}

// Standalone explicit local Customer review gate. No product route by itself,
// no production migration or authority. The internal receipt writer requires
// exact trusted review context from the confirmation interface below.
const reviewContract='local-frozen-ceremony-calendar-review/v1';
const digest=v=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
const statuses=['scheduled','tba','postponed','canceled','completed'];
const triggerSql=Object.freeze({
 "local_frozen_ceremony_calendars_no_update": "CREATE TRIGGER local_frozen_ceremony_calendars_no_update\n BEFORE UPDATE ON local_frozen_ceremony_calendars\n BEGIN\n SELECT RAISE(ABORT,'immutable local calendar receipt');\n END",
 "local_frozen_ceremony_calendars_no_delete": "CREATE TRIGGER local_frozen_ceremony_calendars_no_delete\n BEFORE DELETE ON local_frozen_ceremony_calendars\n BEGIN\n SELECT RAISE(ABORT,'immutable local calendar receipt');\n END",
 "local_frozen_ceremony_calendars_no_replace": "CREATE TRIGGER local_frozen_ceremony_calendars_no_replace\n BEFORE INSERT ON local_frozen_ceremony_calendars\n WHEN EXISTS(SELECT 1 FROM local_frozen_ceremony_calendars\n  WHERE invitation_id=NEW.invitation_id AND revision_id=NEW.revision_id)\n BEGIN\n SELECT RAISE(IGNORE);\n END"
});
function reviewGate(env,req,method){
 if(env?.APP_ENV!=='development'||env.AUTH_LOCAL_DEV!=='true'||
    env.TEST_CUSTOMER_FROZEN_CEREMONY_REVIEW!=='local-v1'||env.TEAM_TEST_ONLY==='true'||
    typeof env.DB?.prepare!=='function'||!/^https:\/\/(?:localhost|127\.0\.0\.1)(?::\d+)?$/.test(env.APP_ORIGIN||'')||
    req.method!==method||new URL(req.url).origin!==env.APP_ORIGIN||req.headers.get('sec-fetch-site')==='cross-site')return false;
 const origin=req.headers.get('origin');return method==='POST'?origin===env.APP_ORIGIN:origin===null||origin===env.APP_ORIGIN;
}
async function reviewSchema(db){
 try{
  const probe=await db.prepare('SELECT payload_digest FROM local_frozen_ceremony_calendars LIMIT 0').all();
  const names=Object.keys(triggerSql),actual=await db.prepare("SELECT name,sql FROM sqlite_master WHERE type='trigger' AND name IN ("+names.map(()=>'?').join(',')+")").bind(...names).all();
  return probe?.success===true&&Array.isArray(probe.results)&&probe.results.length===0&&actual?.success===true&&
   Array.isArray(actual.results)&&actual.results.length===names.length&&actual.results.every(r=>Object.hasOwn(triggerSql,r.name)&&typeof r.sql==='string'&&r.sql.trim().replace(/;$/,'')===triggerSql[r.name]);
 }catch{return false;}
}
const contextMatch=(req,owner)=>req.headers.get('x-invitation-context')===encodeURIComponent(owner.id);
const exactCurrent=(row,current)=>current&&current.draft===row.draft&&current.snapshot===row.snapshot&&current.public_id===row.public_id;
const listFunctions=frozen=>frozen.ceremonies.map(({id,enabled,title,date,time,timeZone,venue})=>({id,enabled,title,date,time,timeZone,venue}));
// Explicit review policy for this local interface only. Never infer a
// scheduled status or UTC. Hidden/unlabelled entries remain in source but
// don't become guest-visible confirmations. Incomplete date/time may be
// explicitly scheduled without a UTC/ICS; a fully timed item requires it.
function reviewCommandValid(command,frozen){
 if(!inputValid(command)||!statuses.includes(command.eventState))return false;
 if(command.eventState!=='scheduled')return command.functions.length===0;
 const visible=frozen.ceremonies.filter(f=>f.enabled&&f.title);
 return command.functions.length===visible.length&&command.functions.every((f,index)=>{
  const ceremony=visible[index];if(f.id!==ceremony.id||!statuses.includes(f.status))return false;
  const timed=Boolean(ceremony.date&&ceremony.time&&ceremony.timeZone);
  return f.status==='scheduled'&&timed?typeof f.startsAt==='string':!Object.hasOwn(f,'startsAt');
 });
}
function reviewReport(row,frozen,command,asOf){
 if(!reviewCommandValid(command,frozen))throw Error('invalid explicit review command');
 const scope={projectRef:row.invitation_id,revision:row.draft_version};
 let sheet=createStatusSheet(scope,frozen,command.eventState);
 for(const f of command.functions)sheet=withFunctionStatus(scope,frozen,sheet,f.id,f.status,f.startsAt);
 const report=compileStatusProof({scope,invitation:frozen,sheet,asOf});
 return {sheet,report};
}
function summarizeReview(row,command,report){
 const summary={eventStatus:report.eventStatus,heading:report.heading,functions:report.functions.map(f=>({
  id:f.id,title:f.title,status:f.status,label:f.label,when:f.when,venue:f.venue,calendarEntry:f.ics!==null
 }))};
 const snapshotDigest=sha(row.snapshot);
 // Bind precisely the reviewed current command and visible result. Do NOT
 // hash countdownMinutes/asOf or mutable DTSTAMP as commercial authority.
 // A passed-start label/eligibility change invalidates the review reference.
 const reviewRef=sha(JSON.stringify([reviewContract,row.owner_id,row.invitation_id,row.public_id,row.revision_id,row.draft_version,snapshotDigest,canonicalReviewCommand(command),summary]));
 return {contract:reviewContract,invitationId:row.invitation_id,revisionId:row.revision_id,
  draftVersion:row.draft_version,snapshotDigest,reviewRef,asOf:report.asOf,summary};
}
const atSecond=()=>new Date(Math.floor(Date.now()/1000)*1000).toISOString();
function reviewReply(row,frozen,command,result,expectedRef){
 if(result.state!=='recorded')return result;
 const payload=result.receipt;
 const {report}=reviewReport(row,frozen,command,payload.asOf);
 const projected=summarizeReview(row,command,report);
 if(payload.reviewRef!==projected.reviewRef)return unavailable();
 if(expectedRef!==undefined&&expectedRef!==projected.reviewRef)return reply('review-changed');
 return {state:'recorded',review:projected};
}
export async function readLocalFrozenCeremonyCalendarReviewPlan(req,env,ctx,input){
 try{
  if(!reviewGate(env,req,'GET')||!exact(input,['invitationId','draftVersion'])||
     !uuid(input.invitationId)||!Number.isSafeInteger(input.draftVersion)||input.draftVersion<1||!await reviewSchema(env.DB))return unavailable();
  const owner=await nativeOwner(req,env,ctx);if(!owner||!contextMatch(req,owner))return unavailable();
  const selected=await env.DB.prepare(`SELECT r.id FROM revisions r JOIN invitations i ON i.id=r.invitation_id
   JOIN user u ON u.id=i.owner_id JOIN session s ON s.userId=u.id
   WHERE i.id=? AND i.owner_id=? AND i.template_id='naadu' AND i.draft_version=? AND r.draft_version=i.draft_version
    AND u.emailVerified=1 AND s.id=? AND ${liveSession}`).bind(input.invitationId,owner.id,input.draftVersion,owner.sessionId).first();
  if(!selected)return unavailable();
  const row=await boundRow(env.DB,owner,input.invitationId,selected.id,input.draftVersion);if(!row)return unavailable();
  const frozen=validate(row),snapshotDigest=sha(row.snapshot);
  const prior=await env.DB.prepare('SELECT * FROM local_frozen_ceremony_calendars WHERE invitation_id=? AND revision_id=?').bind(row.invitation_id,row.revision_id).first();
  let recorded=null;
  if(prior){
   const p=JSON.parse(prior.payload_json);
   const command=canonicalReviewCommand({invitationId:row.invitation_id,revisionId:row.revision_id,draftVersion:row.draft_version,
    eventState:p.sheet.eventState,functions:p.sheet.functions});
   // Older records lacking this exact local review policy are not retrofitted.
   // Treat as unavailable rather than silently overwrite or guess status.
   const result=reviewReply(row,frozen,command,stored(prior,sha(JSON.stringify(command)),snapshotDigest,row));
   if(result.state!=='recorded')return unavailable();recorded=result.review;
  }
  if(!await reviewSchema(env.DB))return unavailable();
  const current=await boundRow(env.DB,owner,row.invitation_id,row.revision_id,row.draft_version);
  if(!exactCurrent(row,current))return unavailable();
  return {state:recorded?'recorded':'reviewable',plan:{contract:reviewContract,invitationId:row.invitation_id,
   revisionId:row.revision_id,draftVersion:row.draft_version,snapshotDigest,ceremonies:listFunctions(frozen)},...(recorded?{review:recorded}:{})};
 }catch{return unavailable();}
}
const reviewInputValid=input=>exact(input,['expectedOwnerId','snapshotDigest','command'])&&
 typeof input.expectedOwnerId==='string'&&digest(input.snapshotDigest)&&inputValid(input.command);
export async function previewLocalFrozenCeremonyCalendarReview(req,env,ctx,input){
 try{
  if(!reviewGate(env,req,'POST')||!reviewInputValid(input)||!await reviewSchema(env.DB))return unavailable();
  const owner=await nativeOwner(req,env,ctx);if(!owner||owner.id!==input.expectedOwnerId||!contextMatch(req,owner))return unavailable();
  const c=canonicalReviewCommand(input.command),row=await boundRow(env.DB,owner,c.invitationId,c.revisionId,c.draftVersion);
  if(!row||sha(row.snapshot)!==input.snapshotDigest)return unavailable();
  const frozen=validate(row),prior=await env.DB.prepare('SELECT * FROM local_frozen_ceremony_calendars WHERE invitation_id=? AND revision_id=?').bind(row.invitation_id,row.revision_id).first();
  if(prior)return reply('conflict'); // existing exact record is read through plan; never change it
  const {report}=reviewReport(row,frozen,c,atSecond());
  const final=await nativeOwner(req,env,ctx);
  if(!final||final.id!==owner.id||final.sessionId!==owner.sessionId)return unavailable();
  const current=await boundRow(env.DB,owner,row.invitation_id,row.revision_id,row.draft_version);
  if(!exactCurrent(row,current))return unavailable();
  return {state:'review-ready',review:summarizeReview(row,c,report)};
 }catch{return unavailable();}
}
export async function confirmLocalFrozenCeremonyCalendarReview(req,env,ctx,input){
 try{
  if(!exact(input,['expectedOwnerId','snapshotDigest','command','reviewRef','reviewed'])||
     input.reviewed!==true||!digest(input.reviewRef)||!reviewInputValid({expectedOwnerId:input.expectedOwnerId,snapshotDigest:input.snapshotDigest,command:input.command})||
     !reviewGate(env,req,'POST')||!await reviewSchema(env.DB))return unavailable();
  return recordLocalFrozenCeremonyCalendar(req,env,ctx,canonicalReviewCommand(input.command),{expectedOwnerId:input.expectedOwnerId,snapshotDigest:input.snapshotDigest,reviewRef:input.reviewRef});
 }catch{return unavailable();}
}
