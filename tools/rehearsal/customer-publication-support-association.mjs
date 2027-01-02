// Local rehearsal helper, never register in the application dispatch.
// Fixture scope comes from a trusted disposable harness which observed the exact
// original fictional owner, order/revision, original failure and submitted case.
// Current owner or the historical failure row alone cannot prove original custody.
// No operator case/ref mapping, authority/grant, case transition, charge or publication.
import {handleAuth} from '../../workers/application/auth.mjs';
import {readAuthJson} from '../../workers/application/auth-security.mjs';

const id=/^[A-Za-z0-9_-]{1,128}$/;
const ack=/^SV-SUP-[A-F0-9]{8}$/;
const exact=(v,keys)=>v&&typeof v==='object'&&!Array.isArray(v)&&
 Object.keys(v).sort().join(',')===keys.slice().sort().join(',');
const positive=v=>Number.isSafeInteger(v)&&v>0;
const scopeKeys=['originalOwnerId','requestId','acknowledgementCode','invitationId','orderId','revisionId','generation','attempt','receiptRecordedAt'];
const inputKeys=['acknowledgementCode','invitationId','generation','attempt','attach'];
const unavailable=(status=404)=>Response.json({state:'unavailable'},{status,headers:{'Cache-Control':'private, no-store'}});
const linked=()=>Response.json({state:'linked'},{headers:{'Cache-Control':'private, no-store'}});
function validScope(s){
 return exact(s,scopeKeys)&&['originalOwnerId','requestId','invitationId','orderId','revisionId'].every(k=>typeof s[k]==='string'&&id.test(s[k]))&&
 typeof s.acknowledgementCode==='string'&&ack.test(s.acknowledgementCode)&&s.generation===1&&
 positive(s.attempt)&&positive(s.receiptRecordedAt);
}
function enabled(request,env){
 if(env?.APP_ENV!=='development'||env.AUTH_LOCAL_DEV!=='true'||
    env.TEST_SUPPORT_INTAKE!=='enabled'||env.TEST_PUBLICATION_FAILURE_RECEIPTS!=='enabled'||
    env.TEST_PUBLICATION_SUPPORT_ASSOCIATION!=='enabled'||env.TEAM_TEST_ONLY==='true'||!env.DB)return false;
 try{
  const u=new URL(request.url),o=new URL(env.APP_ORIGIN);
  return o.origin===env.APP_ORIGIN&&o.protocol==='https:'&&['localhost','127.0.0.1'].includes(o.hostname)&&
   u.origin===o.origin&&!u.search&&!u.hash&&request.method==='POST'&&request.headers.get('origin')===o.origin&&
   request.headers.get('sec-fetch-site')!=='cross-site'&&
   (request.headers.get('content-type')||'').split(';')[0].trim().toLowerCase()==='application/json';
 }catch{return false;}
}

// Exact, fresh verified session, current invitation owner, fixed original
// fixture order/revision/capture and immutable attempt. Never use a receipt
// code or browser-supplied invitation reference as an authorization grant.
// Restrict this fixture to the existing ordinary account-only, submitted,
// platform_technical intake: no implicit Studio routing or case change.
// This is a fixed fixture, not a production custody or retention policy.
const eligible=`WITH clock AS (SELECT CAST(unixepoch('subsec')*1000 AS INTEGER) at), eligible AS (
 SELECT r.id request_id,r.requester_id,i.id invitation_id,o.id order_id,v.id revision_id,
        f.generation,f.attempt,f.recorded_at receipt_recorded_at,clock.at associated_at
 FROM support_intake_requests r
 JOIN invitations i ON i.id=? AND i.owner_id=r.requester_id
 JOIN local_publication_failure_receipts f ON f.invitation_id=i.id
 JOIN publication_jobs j ON j.invitation_id=i.id AND j.generation=f.generation
 JOIN entitlements e ON e.invitation_id=i.id
 JOIN payment_orders o ON o.id=e.order_id AND o.invitation_id=i.id AND o.revision_id=j.revision_id
 JOIN revisions v ON v.id=o.revision_id AND v.invitation_id=i.id
 JOIN session s ON s.id=? AND s.userId=r.requester_id
 JOIN user u ON u.id=s.userId AND u.emailVerified=1
 CROSS JOIN clock
 WHERE r.id=? AND r.requester_id=? AND r.acknowledgement_code=?
   AND r.category='platform_technical' AND r.routing_queue='platform_engineering'
   AND r.state='submitted' AND r.related_site_id IS NULL AND r.related_studio_id IS NULL
   AND r.authorizes_charge=0 AND r.guarantees_deadline=0
   AND r.created_at>=f.recorded_at AND NOT EXISTS(
     SELECT 1 FROM support_intake_events h WHERE h.request_id=r.id
       AND (h.action<>'submitted' OR h.actor_id<>r.requester_id OR h.previous_state IS NOT NULL
         OR h.next_state<>'submitted' OR h.recorded_at<>r.created_at))
   AND (SELECT COUNT(*) FROM support_intake_events h WHERE h.request_id=r.id)=1
   AND f.generation=? AND f.generation=1 AND f.attempt=? AND f.recorded_at=?
   AND j.kind='live' AND j.attempts>=f.attempt
   AND o.id=? AND v.id=? AND j.request_key='purchase:'||o.id
   AND o.state='paid' AND o.paid_at IS NOT NULL AND o.paid_at<=f.recorded_at
   AND EXISTS(SELECT 1 FROM payment_captures c WHERE c.order_id=o.id
     AND c.amount_paisa=o.amount_paisa AND c.currency=o.currency AND c.verified_at<=f.recorded_at)
   AND (CASE WHEN typeof(s.expiresAt) IN ('integer','real') THEN s.expiresAt
      ELSE CAST(unixepoch(s.expiresAt,'subsec')*1000 AS INTEGER) END)>clock.at
   AND clock.at>=r.created_at
)`;

export async function associateLocalPublicationSupportFailure(request,env,fixtureScope){
 if(!enabled(request,env)||!validScope(fixtureScope))return unavailable();
 // The scope is trusted, exact disposable fixture input; copy once before await.
 const scope=Object.freeze({...fixtureScope});
 try{
  const input=await readAuthJson(request,2048);
  if(!exact(input,inputKeys)||input.attach!==true||
     ['acknowledgementCode','invitationId','generation','attempt'].some(k=>input[k]!==scope[k]))return unavailable();
  const auth=await handleAuth(new Request(env.APP_ORIGIN+'/api/auth/get-session?disableCookieCache=true',{
    headers:{cookie:request.headers.get('cookie')||''}}),env);
  const actual=auth?.ok?await auth.json():null,s=actual?.session;
  if(actual?.user?.id!==scope.originalOwnerId||actual.user.emailVerified!==true||
     typeof s?.id!=='string'||s.userId!==scope.originalOwnerId||
     !Number.isFinite(Date.parse(s.expiresAt))||Date.parse(s.expiresAt)<=Date.now()||
     request.headers.get('x-invitation-context')!==encodeURIComponent(scope.originalOwnerId))return unavailable();
  const args=[scope.invitationId,s.id,scope.requestId,scope.originalOwnerId,scope.acknowledgementCode,
    scope.generation,scope.attempt,scope.receiptRecordedAt,scope.orderId,scope.revisionId];
  const [inserted,checked]=await env.DB.batch([
   env.DB.prepare(eligible+`
   INSERT INTO local_publication_support_links
    (request_id,requester_id,invitation_id,order_id,revision_id,generation,attempt,receipt_recorded_at,associated_at)
   SELECT e.request_id,e.requester_id,e.invitation_id,e.order_id,e.revision_id,e.generation,e.attempt,e.receipt_recorded_at,e.associated_at
   FROM eligible e WHERE NOT EXISTS(SELECT 1 FROM local_publication_support_links l WHERE l.request_id=e.request_id)`).bind(...args),
   env.DB.prepare(eligible+`
   SELECT 1 AS linked FROM eligible e JOIN local_publication_support_links l
    ON l.request_id=e.request_id AND l.requester_id=e.requester_id AND l.invitation_id=e.invitation_id
    AND l.order_id=e.order_id AND l.revision_id=e.revision_id AND l.generation=e.generation
    AND l.attempt=e.attempt AND l.receipt_recorded_at=e.receipt_recorded_at`).bind(...args)
  ]);
  if(!inserted.success||!checked.success||checked.results?.length>1)return unavailable(503);
  return checked.results?.[0]?.linked===1?linked():unavailable();
 }catch{return unavailable(503);}
}
