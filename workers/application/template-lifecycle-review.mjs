import {resolveNativeOperatorAssurance} from './auth.mjs';
import {readAuthJson} from './auth-security.mjs';
import {resolveTemplateVersion} from './template-version.mjs';

const opaque=/^[A-Za-z0-9_-]{1,128}$/;
const route=/^\/api\/super-admin\/template-reviews\/([A-Za-z0-9_-]{1,128})(\/history)?$/;
const json=(status,body)=>Response.json(body,{status,headers:{
 'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','X-Robots-Tag':'noindex, nofollow'
}});
const denied=()=>json(403,{error:'template_review_unavailable'});
const operations=Object.freeze(Object.assign(Object.create(null),{
 submit:{action:'template.review.request',from:'draft',to:'submitted',reason:'review_requested'},
 review:{action:'template.review',from:'submitted',to:'reviewed',reason:'review_recorded'},
 reject:{action:'template.review',from:'submitted',to:'rejected',reason:'changes_required'},
 release:{action:'template.release.request',from:'reviewed',to:'release-requested',reason:'release_review_requested',intent:'release'},
 retirement:{action:'template.retirement.request',from:'reviewed',to:'retirement-requested',reason:'retirement_review_requested',intent:'retirement'},
}));
function operationFor(command) {
 if(!command||Object.keys(command).length!==2||!Object.hasOwn(command,'expectedRevision')||
   !Object.hasOwn(command,'decision')||!Number.isSafeInteger(command.expectedRevision)||command.expectedRevision<0||
   command.expectedRevision>=2147483647||typeof command.decision!=='string'||!Object.hasOwn(operations,command.decision))return null;
 return operations[command.decision];
}
export function nativeTemplateReviewEnabled(env){
 return env?.NATIVE_TEMPLATE_REVIEW_ENABLED==='true' && env.SUPER_ADMIN_ENABLED==='true' &&
   env.OPERATOR_MFA_MODE==='native-owner' && env.OPERATOR_TOTP_ENABLED==='true' &&
   env.REQUIRE_CLOUDFLARE_ACCESS!=='true' && env.APP_ENV==='production' && env.APP_PRIMARY_HOST_TARGET==='apex-primary' &&
   env.APP_ORIGIN==='https://shubhavele.life' && env.AUTH_PRODUCTION_APPROVED==='true' &&
   opaque.test(env.OPERATOR_TOTP_OWNER_ID||'') && !env.AUTH_LOCAL_DEV && !env.TEST_COMMERCE && !env.AUTH_EMAIL_MODE;
}
// Not a renderer selector. Known compiled template pins only; artifact digest approval is separate; no studio preset or supplied code.
export async function recordTemplateReview(db,proof,candidateId,command,now=Date.now()){
 return recordTemplateEvent(db,proof,candidateId,command,now,false);
}
// Uses the existing exact-candidate template.read grant and known compiled pins. The
// same audited INSERT RETURNING statement projects only workflow transitions, excluding
// actor, authority, candidate/target IDs, artifact/evidence references and any paid data.
export async function recordTemplateReviewHistory(db,proof,candidateId,now=Date.now()){
 const row=await recordTemplateEvent(db,proof,candidateId,null,now,true);
 if(!row)return null;
 if(typeof row.historyJson!=='string')throw Error('Invalid template review history');
 const events=JSON.parse(row.historyJson);
 if(!Array.isArray(events)||events.length!==row.revision||events.length>3)throw Error('Invalid template review history');
 let prior='draft',stamp=0;
 for(let i=0;i<events.length;i++){
  const e=events[i];
  const allowed=e&&Object.values(operations).some(op=>op.from===e.from&&op.to===e.to&&op.reason===e.reason);
  if(!allowed||Object.keys(e).sort().join(',')!=='at,from,reason,revision,to'||e.revision!==i+1||e.from!==prior||
    !Number.isSafeInteger(e.at)||e.at<=0||e.at<stamp||e.at>row.observedAt)throw Error('Invalid template review history');
  prior=e.to;stamp=e.at;
 }
 if(row.state!==prior||!Number.isSafeInteger(row.observedAt)||row.observedAt<=0)throw Error('Invalid template review history');
 return {state:row.state,revision:row.revision,observedAt:row.observedAt,events};
}
async function recordTemplateEvent(db,proof,candidateId,command,now,history){
 if(!proof||!opaque.test(candidateId)||!opaque.test(proof.subject||'')||typeof proof.sessionId!=='string'||
   !Number.isSafeInteger(proof.issuedAt)||!Number.isSafeInteger(proof.expiresAt)||proof.issuedAt>now||
   proof.expiresAt<=now||proof.expiresAt-proof.issuedAt>300000)return null;
 const op=command===null?{action:'template.read',reason:history?'review_history_viewed':'review_viewed'}:operationFor(command);
 if(!op)return null;
 const candidate=await db.prepare('SELECT template_id,template_version,schema_version,renderer_version FROM native_template_candidates WHERE id=?').bind(candidateId).first();
 if(!candidate)return null;
 const pins=resolveTemplateVersion(candidate.template_id,candidate.template_version);
 if(!pins||pins.schema!==candidate.schema_version||pins.renderer!==candidate.renderer_version)return null;
 const sql=`WITH statement_clock AS (SELECT CAST(unixepoch('subsec')*1000 AS INTEGER) AS at), scope AS (
   SELECT c.*, g.id AS grant_id,g.authority_ref AS authority,p.user_id AS actor,statement_clock.at AS clock_ms,
     COALESCE((SELECT result_state FROM native_template_events e WHERE e.candidate_id=c.id AND e.action<>'template.read' ORDER BY result_revision DESC LIMIT 1),'draft') AS prior_state,
     COALESCE((SELECT MAX(result_revision) FROM native_template_events e WHERE e.candidate_id=c.id AND e.action<>'template.read'),0) AS prior_revision
   FROM native_template_candidates c JOIN native_template_candidate_grants g ON g.candidate_id=c.id
     JOIN operator_native_proof p ON p.user_id=g.subject AND p.epoch=g.epoch
     JOIN operator_native_subject o ON o.user_id=p.user_id AND o.epoch=p.epoch
     JOIN session s ON s.id=p.session_id AND s.userId=p.user_id
     JOIN user u ON u.id=p.user_id JOIN twoFactor t ON t.userId=u.id CROSS JOIN statement_clock
   WHERE c.id=? AND c.template_id=? AND c.template_version=? AND c.schema_version=? AND c.renderer_version=?
     AND g.subject=? AND g.action=? AND p.session_id=? AND p.issued_ms=? AND p.expires_ms=?
     AND p.issued_ms<=statement_clock.at AND p.expires_ms>statement_clock.at AND p.expires_ms-p.issued_ms<=300000
     AND (CASE WHEN typeof(s.expiresAt) IN ('integer','real') THEN s.expiresAt ELSE unixepoch(s.expiresAt)*1000 END)>statement_clock.at
     AND o.active=1 AND u.emailVerified=1 AND u.twoFactorEnabled=1 AND t.verified=1
     AND g.issued_ms<=p.issued_ms AND g.expires_ms>statement_clock.at AND g.revoked_ms IS NULL
   ORDER BY g.issued_ms DESC,g.id LIMIT 1
 ) INSERT INTO native_template_events(id,candidate_id,grant_id,actor_subject,authority_ref,template_id,template_version,
   schema_version,renderer_version,intent,source_commit,manifest_sha256,evidence_ref,action,reason_code,
   previous_state,result_state,previous_revision,result_revision,effective_ms)
 SELECT ?,id,grant_id,actor,authority,template_id,template_version,schema_version,renderer_version,intent,source_commit,manifest_sha256,evidence_ref,?,?,
   prior_state,COALESCE(?,prior_state),prior_revision,prior_revision+?,clock_ms FROM scope
 WHERE ?=0 OR (prior_revision=? AND prior_state=? AND (? IS NULL OR intent=?))
 RETURNING ${history?`result_state AS state,result_revision AS revision,effective_ms AS observedAt,
  (SELECT COALESCE(json_group_array(json_object('revision',result_revision,'from',previous_state,'to',result_state,'reason',reason_code,'at',effective_ms)),'[]')
    FROM (SELECT result_revision,previous_state,result_state,reason_code,effective_ms FROM native_template_events
      WHERE candidate_id=? AND action<>'template.read' ORDER BY result_revision LIMIT 4)) AS historyJson`:`candidate_id AS id,template_id AS templateId,template_version AS templateVersion,schema_version AS schemaVersion,
  renderer_version AS rendererVersion,intent,source_commit AS sourceCommit,manifest_sha256 AS manifestSha256,evidence_ref AS evidenceRef,
  result_state AS state,result_revision AS revision,effective_ms AS effectiveAt`}`;
 const delta=command===null?0:1;
 return await db.prepare(sql).bind(candidateId,candidate.template_id,pins.template,pins.schema,pins.renderer,proof.subject,op.action,
  proof.sessionId,proof.issuedAt,proof.expiresAt,crypto.randomUUID(),op.action,op.reason,op.to??null,delta,delta,
  command?.expectedRevision??-1,op.from??null,op.intent??null,op.intent??null,...(history?[candidateId]:[])).first();
}
export async function handleNativeTemplateReview(request,env){
 const url=new URL(request.url),match=route.exec(url.pathname);
 if(!match)return null;
 if(!nativeTemplateReviewEnabled(env)||url.origin!==env.APP_ORIGIN||url.search)return json(404,{error:'not_found'});
 const history=Boolean(match[2]);
 if(!['GET','POST'].includes(request.method)||history&&request.method!=='GET')return json(405,{error:'method_not_allowed'});
 if(request.headers.get('sec-fetch-site')==='cross-site')return denied();
 if(history){const h=request.headers,site=h.get('sec-fetch-site'),origin=h.get('origin');
  if(!['same-origin','none'].includes(site)||(origin&&origin!==env.APP_ORIGIN)||h.get('purpose')?.toLowerCase().includes('prefetch')||h.get('sec-purpose')?.toLowerCase().includes('prefetch'))return denied();
 }
 let command=null;
 if(request.method==='POST'){
  if(request.headers.get('origin')!==env.APP_ORIGIN)return denied();
  try{command=await readAuthJson(request,512)}catch{return json(400,{error:'invalid_review_action'})}
  if(!operationFor(command))return json(400,{error:'invalid_review_action'});
 }
 try{
  const proof=await resolveNativeOperatorAssurance(request,env);
  if(!proof||proof.subject!==env.OPERATOR_TOTP_OWNER_ID)return denied();
  const result=history?await recordTemplateReviewHistory(env.DB,proof,match[1]):await recordTemplateReview(env.DB,proof,match[1],command);
  return result?json(200,result):denied();
 }catch{return json(503,{error:'template_review_temporarily_unavailable'});}
}
