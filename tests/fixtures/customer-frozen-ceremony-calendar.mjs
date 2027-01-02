// NONSHIPPING isolated fictional fixture. No production import, role, policy,
// guest publication or route. Caller supplies the actual native request only.
import {createHash} from 'node:crypto';
import {createApp} from '../../workers/application/index.mjs';
import {getIdentity} from '../../workers/application/auth.mjs';
import {checkedRevisionDraft} from '../../workers/application/pinned-revision.mjs';
import {normalizeInvitation} from '../../workers/shared/invitations.mjs';
import {compileStatusProof,createStatusSheet,withFunctionStatus} from '../../src/studio/ceremony-lifecycle-proof.mjs';
const app=createApp(), sha=x=>createHash('sha256').update(x).digest('hex');
const uuid=x=>typeof x==='string'&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(x);
const plain=x=>x!==null&&typeof x==='object'&&!Array.isArray(x);
const exact=(x,keys)=>plain(x)&&Object.keys(x).sort().join(',')===keys.slice().sort().join(',');
const reply=(state)=>Object.freeze({state});
const unavailable=()=>reply('unavailable');
function local(env,req){
 return env?.APP_ENV==='development'&&env.AUTH_LOCAL_DEV==='true'&&
 env.TEST_CUSTOMER_FROZEN_CEREMONY_CALENDAR==='local-v1'&&env.TEAM_TEST_ONLY!=='true'&&
 typeof env.DB?.prepare==='function'&&/^https:\/\/(?:localhost|127\.0\.0\.1)(?::\d+)?$/.test(env.APP_ORIGIN||'')&&
 req.method==='POST'&&new URL(req.url).origin===env.APP_ORIGIN&&req.headers.get('origin')===env.APP_ORIGIN;
}
async function nativeOwner(req,env,ctx){
 const identity=await getIdentity(req,env);
 if(!identity?.emailVerified)return null;
 const r=await app.fetch(new Request(env.APP_ORIGIN+'/api/auth/get-session?disableCookieCache=true',{headers:req.headers}),env,ctx);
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
function stored(row,cmdDigest,snapshotDigest,bind){
 if(row.owner_id!==bind.owner_id||row.invitation_id!==bind.invitation_id||row.revision_id!==bind.revision_id||
 row.draft_version!==bind.draft_version||row.snapshot_digest!==snapshotDigest||
 row.command_digest!==cmdDigest)return reply('conflict');
 const payload=JSON.parse(row.payload_json);
 if(sha(row.payload_json)!==row.payload_digest||!Array.isArray(payload.assets)||
 payload.assets.some(a=>typeof a.ics!=='string'||sha(a.ics)!==a.sha256))return unavailable();
 return Object.freeze({state:'recorded',receipt:payload});
}
export async function recordLocalFrozenCeremonyCalendar(req,env,ctx,command){
 try{
  if(!local(env,req)||!inputValid(command))return unavailable();
  const owner=await nativeOwner(req,env,ctx);if(!owner)return unavailable();
  const row=await boundRow(env.DB,owner,command.invitationId,command.revisionId,command.draftVersion);
  if(!row)return unavailable();
  const frozen=validate(row),scope={projectRef:row.invitation_id,revision:row.draft_version},
   cmdDigest=sha(JSON.stringify(command)),snapshotDigest=sha(row.snapshot);
  const prior=await env.DB.prepare('SELECT * FROM local_frozen_ceremony_calendars WHERE invitation_id=? AND revision_id=?').bind(row.invitation_id,row.revision_id).first();
  if(prior){
   const current=await boundRow(env.DB,owner,row.invitation_id,row.revision_id,row.draft_version);
   return current&&current.draft===row.draft&&current.snapshot===row.snapshot?stored(prior,cmdDigest,snapshotDigest,row):unavailable();
  }
  // Existing reviewed proof is the exclusive status/date/UTC validator.
  let sheet=createStatusSheet(scope,frozen,command.eventState);
  for(const f of command.functions)sheet=withFunctionStatus(scope,frozen,sheet,f.id,f.status,f.startsAt);
  const at=Date.now(), report=compileStatusProof({scope,invitation:frozen,sheet,asOf:new Date(Math.floor(at/1000)*1000).toISOString()});
  const assets=report.functions.filter(f=>f.ics!==null).map(f=>({functionId:f.id,
   assetId:'calendar-'+sha(row.revision_id+'\u0000'+f.id).slice(0,32),
   title:f.title,when:f.when,venue:f.venue,ics:f.ics,sha256:sha(f.ics)}));
  const payload={contract:'local-frozen-ceremony-calendar/v1',invitationId:row.invitation_id,revisionId:row.revision_id,
   draftVersion:row.draft_version,snapshotDigest,sheet,asOf:report.asOf,assets};
  const payloadJson=JSON.stringify(payload);
  // Final independent native session reread plus atomic exact draft/revision/owner
  // fence. All identifiers below originate from the actual verified local row.
  const final=await nativeOwner(req,env,ctx);if(!final||final.id!==owner.id||final.sessionId!==owner.sessionId)return unavailable();
  const result=await env.DB.prepare(`INSERT OR IGNORE INTO local_frozen_ceremony_calendars
   (invitation_id,revision_id,owner_id,draft_version,snapshot_digest,command_digest,payload_json,payload_digest,recorded_at)
   SELECT i.id,r.id,i.owner_id,i.draft_version,?,?,?,?,? FROM invitations i JOIN revisions r ON r.invitation_id=i.id
   JOIN user u ON u.id=i.owner_id JOIN session s ON s.userId=u.id
   WHERE i.id=? AND r.id=? AND i.owner_id=? AND i.template_id='naadu' AND i.draft_version=?
   AND r.draft_version=i.draft_version AND i.draft=? AND r.snapshot=? AND u.emailVerified=1
   AND s.id=? AND ${liveSession} AND ? > ${clock}`)
   .bind(snapshotDigest,cmdDigest,payloadJson,sha(payloadJson),at,row.invitation_id,row.revision_id,owner.id,
   row.draft_version,row.draft,row.snapshot,final.sessionId,final.expiresMs).run();
  if(result?.success!==true)return unavailable();
  const saved=await env.DB.prepare('SELECT * FROM local_frozen_ceremony_calendars WHERE invitation_id=? AND revision_id=?').bind(row.invitation_id,row.revision_id).first();
  const current=await boundRow(env.DB,owner,row.invitation_id,row.revision_id,row.draft_version);
  if(!current||current.draft!==row.draft||current.snapshot!==row.snapshot)return unavailable();
  return saved?stored(saved,cmdDigest,snapshotDigest,row):unavailable();
 }catch{return unavailable();}
}
