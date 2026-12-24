// REQ-105: private synthetic continuity intent only. No router, no API for
// issuing authority, no payment/provider call, and no publication job or R2
// mutation. A future approved dispatcher must consume/recheck this independently
// scoped proof at the actual publication boundary; recording intent is NOT a
// promise that D1 and R2 constitute one transaction.
import { checkedRevisionDraft } from './pinned-revision.mjs';
import { normalizeInvitation } from '../shared/invitations.mjs';
import { liveKey } from './publication.mjs';
const id=x=>typeof x==='string'&&/^[A-Za-z0-9_-]{1,128}$/.test(x);
const reqKey=x=>typeof x==='string'&&/^[A-Za-z0-9_-]{8,128}$/.test(x);
const time="CAST(unixepoch('now','subsec')*1000 AS INTEGER)";
const held=()=>({state:'continuity-unavailable'});
const enabled=e=>e?.TEST_SITE_CONTINUITY==='enabled'&&e.APP_ENV==='development'&&e.AUTH_LOCAL_DEV==='true'&&
 /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(e.APP_ORIGIN||'')&&e.DB?.prepare&&e.PUBLISHED_HTML?.head;
// Purchase/activation/hosting are intentionally independent of workspace
// subscription or membership. Never use order.expires_at (checkout expiry)
// as the activation deadline, and never calculate a new site term from now.
// A trusted, independently reviewed authority record supplies the exact term,
// payer, publisher, linkage, approval and licensed-right evidence. The prior
// app data has no payer-vs-publisher contract; do not infer those from owner_id.
const relation=`FROM site_continuity_authorities g
 JOIN invitations i ON i.id=g.invitation_id AND i.owner_id=g.owner_id
 JOIN entitlements e ON e.invitation_id=i.id AND e.order_id=g.order_id
 JOIN payment_orders o ON o.id=e.order_id AND o.invitation_id=i.id AND o.revision_id=g.revision_id
 JOIN revisions r ON r.id=g.revision_id AND r.invitation_id=i.id
 JOIN user publisher ON publisher.id=g.publisher_id AND publisher.emailVerified=1
 JOIN user payer ON payer.id=g.payer_id AND payer.emailVerified=1
 WHERE g.id=? AND g.publisher_id=? AND g.revoked_at IS NULL
 AND g.approved_at<=${time} AND g.valid_until>${time}
 AND g.term_start<=${time} AND g.term_end>${time} AND g.activation_deadline>${time}
 AND o.state='paid' AND o.provider='cashfree_sandbox' AND o.currency='INR' AND o.provider_order_id IS NOT NULL AND length(trim(o.provider_order_id))>0
 AND o.paid_at IS NOT NULL AND o.paid_at<=${time} AND e.granted_at<=${time}
 AND typeof(o.hosting_days)='integer' AND o.hosting_days BETWEEN 1 AND 36500 AND o.hosting_offer IS NOT NULL AND length(trim(o.hosting_offer))>0
 AND g.term_end-g.term_start=o.hosting_days*86400000
 AND EXISTS(SELECT 1 FROM payment_captures c WHERE c.order_id=o.id AND length(trim(c.provider_payment_id))>0 AND c.amount_paisa=o.amount_paisa AND c.currency=o.currency AND c.verified_at<=${time})
 AND NOT EXISTS(SELECT 1 FROM publication_live l WHERE l.invitation_id=i.id)
 AND NOT EXISTS(SELECT 1 FROM publication_jobs j WHERE j.invitation_id=i.id)`;
const read=(db,authority,actor)=>db.prepare('SELECT g.snapshot_sha256 AS sha,r.snapshot,i.template_id AS template,i.public_id AS publicId '+relation).bind(authority,actor).first();
async function snapshotHash(text){const b=new TextEncoder().encode(text);if(b.length>400000)return null;return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',b)),v=>v.toString(16).padStart(2,'0')).join('');}
/** Trusted server caller supplies verified actor, not request body. No active
 * publication can be changed by this function. A different publisher cannot
 * manufacture access from possession of an order, invite, or workspace ID. */
export async function requestSiteContinuityIntent(env, actor, input) {
 if(!enabled(env)||!id(actor)||!input||typeof input!=='object'||Array.isArray(input)||Object.keys(input).sort().join(',')!=='authorityId,requestKey'||!id(input.authorityId)||!reqKey(input.requestKey))return held();
 const {authorityId,requestKey}=input, db=env.DB;
 try {
  const row=await read(db,authorityId,actor);
  if(!row||await snapshotHash(row.snapshot)!==row.sha)return held();
  // Restored D1 may not know an intact live/tombstone object. Never prepare
  // a continuity review from an observed live key or unverifiable storage.
  const objectKey=liveKey(row.publicId);if(await env.PUBLISHED_HTML.head(objectKey))return held();
  normalizeInvitation(checkedRevisionDraft(row.snapshot,row.template),{templateId:row.template,requireTitle:true});
  // Authoritative D1 statement time, exact snapshot bytes and all entitlement,
  // current actor/payer, deadline and revocation conditions are checked again
  // in the same write. Reject competing effective intents for this site.
  const intent=crypto.randomUUID();
  const written=await db.prepare(`INSERT INTO site_continuity_intents(id,authority_id,invitation_id,order_id,revision_id,publisher_id,request_key,snapshot_sha256,term_start,term_end,activation_deadline,requested_at)
   SELECT ?,g.id,i.id,o.id,r.id,g.publisher_id,?,g.snapshot_sha256,g.term_start,g.term_end,g.activation_deadline,${time}
   ${relation} AND r.snapshot=? AND g.snapshot_sha256=?
   AND NOT EXISTS(SELECT 1 FROM site_continuity_intents other JOIN site_continuity_authorities a ON a.id=other.authority_id
     WHERE other.invitation_id=i.id AND a.revoked_at IS NULL AND a.valid_until>${time} AND a.activation_deadline>${time} AND a.term_end>${time})
   ON CONFLICT(authority_id) DO NOTHING`).bind(intent,requestKey,authorityId,actor,row.snapshot,row.sha).run();
  // A lost response can replay only the exact request key under still-current
  // authority; stale/revoked/changed approvals or competing requests disclose no
  // intent identity. Do not treat an intent receipt as publication permission.
  const receiptRelation=relation.replace(' WHERE g.id=?',` JOIN site_continuity_intents q ON q.authority_id=g.id AND q.invitation_id=i.id AND q.order_id=o.id AND q.revision_id=r.id AND q.publisher_id=g.publisher_id AND q.snapshot_sha256=g.snapshot_sha256 AND q.term_start=g.term_start AND q.term_end=g.term_end AND q.activation_deadline=g.activation_deadline\n WHERE g.id=?`);
  const receipt=await db.prepare(`SELECT q.id ${receiptRelation} AND q.request_key=? AND r.snapshot=? AND g.snapshot_sha256=?`).bind(authorityId,actor,requestKey,row.snapshot,row.sha).first();
  if(!receipt||await env.PUBLISHED_HTML.head(objectKey))return held();
  return {state:'continuity-review-ready',intentId:receipt.id,replayed:!written.meta?.changes};
 }catch{return held();}
}
