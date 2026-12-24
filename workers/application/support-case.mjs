import { resolveNativeOperatorAssurance } from './auth.mjs';
import { readAuthJson } from './auth-security.mjs';

const id = /^[A-Za-z0-9_-]{1,128}$/;
const path = /^\/api\/super-admin\/support\/cases\/([A-Za-z0-9_-]{1,128})(\/history)?$/;
const response = (status,body) => Response.json(body,{status,headers:{
  'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','X-Robots-Tag':'noindex, nofollow'
}});
const denied=()=>response(403,{error:'support_case_unavailable'});
const states = new Set(['review','escalated','closed']);
const reasons = new Set(['review_started','technical_escalation','studio_referral','resolution_recorded']);
const allowedPayload = new Set(['expectedRevision','state','reason']);
export function validSupportTransition(input){
  return input && Object.keys(input).every(k=>allowedPayload.has(k)) && Object.keys(input).length===3 &&
    Number.isSafeInteger(input.expectedRevision) && input.expectedRevision>=0 && input.expectedRevision<2147483647 &&
    states.has(input.state) && reasons.has(input.reason);
}
export function nativeSupportEnabled(env) {
  return env?.NATIVE_SUPPORT_CASE_ENABLED==='true' && env.SUPER_ADMIN_ENABLED==='true' &&
    env.OPERATOR_MFA_MODE==='native-owner' && env.OPERATOR_TOTP_ENABLED==='true' &&
    env.REQUIRE_CLOUDFLARE_ACCESS!=='true' && env.APP_ENV==='production' && env.APP_PRIMARY_HOST_TARGET==='apex-primary' &&
    env.APP_ORIGIN==='https://shubhavele.life' && env.AUTH_PRODUCTION_APPROVED==='true' &&
    id.test(env.OPERATOR_TOTP_OWNER_ID||'') && !env.AUTH_LOCAL_DEV && !env.TEST_COMMERCE && !env.AUTH_EMAIL_MODE;
}
// The event is the sole mutable-state ledger (reads also append). SELECT + INSERT is one D1 statement:
// native proof, its current epoch, session, subject, exact action grant, and revision all gate the same event.
// No direct case edits, no customer or guest access, no refund/publish/suppress/transfer operation.
export async function recordSupportCase(db,proof,caseId,command,now=Date.now()){
  return recordCaseEvent(db,proof,caseId,command,now,false);
}
// History has no ambient read scope: it uses exactly case.read and the same event-audit gate.
// The transition projection is selected in the INSERT ... RETURNING statement, never via an
// unchecked second SELECT. No actor, grant, authority, target or customer reference leaves D1.
export async function recordSupportCaseHistory(db,proof,caseId,now=Date.now()){
  const row=await recordCaseEvent(db,proof,caseId,null,now,true);
  if(!row)return null;
  if(typeof row.historyJson!=='string')throw Error('Invalid case history projection');
  const events=JSON.parse(row.historyJson);
  if(!Array.isArray(events)||events.length!==row.revision||events.length>3)throw Error('Invalid case history projection');
  let prior='open',stamp=0;
  for(let i=0;i<events.length;i++){
    const e=events[i],allowed=e&&((e.from==='open'&&e.to==='review'&&e.reason==='review_started')||
      (e.from==='review'&&e.to==='escalated'&&['technical_escalation','studio_referral'].includes(e.reason))||
      (['review','escalated'].includes(e.from)&&e.to==='closed'&&e.reason==='resolution_recorded'));
    if(!allowed||Object.keys(e).sort().join(',')!=='at,from,reason,revision,to'||e.revision!==i+1||e.from!==prior||
      !Number.isSafeInteger(e.at)||e.at<=0||e.at<stamp||e.at>row.observedAt)throw Error('Invalid case history projection');
    prior=e.to;stamp=e.at;
  }
  if(row.state!==prior||!Number.isSafeInteger(row.observedAt)||row.observedAt<=0)throw Error('Invalid case history projection');
  return {state:row.state,revision:row.revision,observedAt:row.observedAt,events};
}
async function recordCaseEvent(db,proof,caseId,command,now,history){
  if(!proof || !id.test(caseId) || !id.test(proof.subject||'') || typeof proof.sessionId!=='string' ||
    !Number.isSafeInteger(proof.issuedAt)||!Number.isSafeInteger(proof.expiresAt)||proof.issuedAt>now||
    proof.expiresAt<=now||proof.expiresAt-proof.issuedAt>300000 || (command!==null&&!validSupportTransition(command)))return null;
  const action=command?'case.transition':'case.read';
  const sql=`WITH statement_clock AS (SELECT CAST(unixepoch('subsec')*1000 AS INTEGER) AS at), scope AS (
    SELECT c.*,g.id AS grant_id,g.authority_ref AS grant_authority,p.user_id AS actor,statement_clock.at AS clock_ms,
      COALESCE((SELECT result_state FROM native_support_case_events e WHERE e.case_id=c.id AND e.action='case.transition' ORDER BY result_revision DESC LIMIT 1),'open') AS prior_state,
      COALESCE((SELECT MAX(result_revision) FROM native_support_case_events e WHERE e.case_id=c.id AND e.action='case.transition'),0) AS prior_revision
    FROM native_support_cases c JOIN native_support_case_grants g ON g.case_id=c.id
      JOIN operator_native_proof p ON p.user_id=g.subject AND p.epoch=g.epoch
      JOIN operator_native_subject o ON o.user_id=p.user_id AND o.epoch=p.epoch
      JOIN session s ON s.id=p.session_id AND s.userId=p.user_id
      JOIN user u ON u.id=p.user_id JOIN twoFactor t ON t.userId=u.id CROSS JOIN statement_clock
    WHERE c.id=? AND g.subject=? AND g.action=? AND p.session_id=? AND p.issued_ms=? AND p.expires_ms=?
      AND p.issued_ms<=statement_clock.at AND p.expires_ms>statement_clock.at AND p.expires_ms-p.issued_ms<=300000
      AND (CASE WHEN typeof(s.expiresAt) IN ('integer','real') THEN s.expiresAt ELSE unixepoch(s.expiresAt)*1000 END)>statement_clock.at
      AND o.active=1 AND u.emailVerified=1 AND u.twoFactorEnabled=1 AND t.verified=1
      AND g.issued_ms<=p.issued_ms AND g.expires_ms>statement_clock.at AND g.revoked_ms IS NULL
    ORDER BY g.issued_ms DESC,g.id LIMIT 1
  )
  INSERT INTO native_support_case_events(id,case_id,grant_id,actor_subject,authority_ref,case_authority_ref,
    category,target_ref,accountable_studio_ref,action,reason_code,previous_state,result_state,previous_revision,result_revision,effective_ms)
  SELECT ?,id,grant_id,actor,grant_authority,authority_ref,category,target_ref,accountable_studio_ref,?,?,
    prior_state,COALESCE(?,prior_state),prior_revision,prior_revision+?,clock_ms FROM scope
  WHERE ?=0 OR (prior_revision=? AND (
    (prior_state='open' AND ?='review' AND ?='review_started') OR
    (prior_state='review' AND ?='escalated' AND
      ((category IN ('wrong-match','removal','studio-dispute') AND accountable_studio_ref IS NOT NULL AND ?='studio_referral')
       OR (category NOT IN ('wrong-match','removal','studio-dispute') AND ?='technical_escalation'))) OR
    (prior_state='escalated' AND ?='closed' AND ?='resolution_recorded') OR
    (prior_state='review' AND category NOT IN ('wrong-match','removal','studio-dispute') AND ?='closed' AND ?='resolution_recorded')
  ))
  RETURNING ${history?`result_state AS state,result_revision AS revision,effective_ms AS observedAt,
    (SELECT COALESCE(json_group_array(json_object('revision',result_revision,'from',previous_state,'to',result_state,'reason',reason_code,'at',effective_ms)),'[]')
      FROM (SELECT result_revision,previous_state,result_state,reason_code,effective_ms
        FROM native_support_case_events WHERE case_id=? AND action='case.transition'
        ORDER BY result_revision LIMIT 4)) AS historyJson`:`case_id AS id,category,target_ref AS targetRef,accountable_studio_ref AS accountableStudioRef,
    result_state AS state,result_revision AS revision,effective_ms AS effectiveAt`}`;
  const v=command?.state??null,r=command?.reason??(history?'case_history_viewed':'case_viewed'),delta=command?1:0;
  return await db.prepare(sql).bind(caseId,proof.subject,action,proof.sessionId,proof.issuedAt,proof.expiresAt,
    crypto.randomUUID(),action,r,v,delta,delta,command?.expectedRevision??-1,
    v,r,v,r,r,v,r,v,r,...(history?[caseId]:[])).first();
}
// Register only in the native-owner Super Admin dispatch branch, before its default-deny return.
// The request can supply only an opaque pre-existing case ID and permitted transition metadata.
export async function handleNativeSupportCase(request,env){
  const url=new URL(request.url);
  const match=path.exec(url.pathname);
  if(!match)return null;
  if(!nativeSupportEnabled(env)||url.origin!==env.APP_ORIGIN||url.search)return response(404,{error:'not_found'});
  const history=Boolean(match[2]);
  if(!['GET','POST'].includes(request.method)||history&&request.method!=='GET')return response(405,{error:'method_not_allowed'});
  if(request.headers.get('sec-fetch-site')==='cross-site')return denied();
  if(history){const h=request.headers,site=h.get('sec-fetch-site'),origin=h.get('origin');
    if(!['same-origin','none'].includes(site)||(origin&&origin!==env.APP_ORIGIN)||h.get('purpose')?.toLowerCase().includes('prefetch')||h.get('sec-purpose')?.toLowerCase().includes('prefetch'))return denied();
  }
  let command=null;
  if(request.method==='POST'){
    if(request.headers.get('origin')!==env.APP_ORIGIN||request.headers.get('sec-fetch-site')==='cross-site')return denied();
    try{command=await readAuthJson(request,1024)}catch{return response(400,{error:'invalid_transition'})}
    if(!validSupportTransition(command))return response(400,{error:'invalid_transition'});
  }
  try{
    const proof=await resolveNativeOperatorAssurance(request,env);
    if(!proof||proof.subject!==env.OPERATOR_TOTP_OWNER_ID)return denied();
    const result=history?await recordSupportCaseHistory(env.DB,proof,match[1]):await recordSupportCase(env.DB,proof,match[1],command);
    if(!result)return denied();
    return response(200,result);
  }catch{return response(503,{error:'support_case_temporarily_unavailable'});}
}
