// NONSHIPPING trusted fixture carrier. No product route, grant, payment,
// order creation, publisher or actual provider configuration is changed.
import {HOSTING_SOLD_TERM_CONTRACT,resolveHostingSoldTerm} from '../../workers/application/hosting-calendar-term.mjs';
import {createLocalAtomicOfferPairReader} from '../../tools/rehearsal/operator-pricing-atomic-delivery.mjs';
import {publicInvitationOfferField} from '../../workers/application/public-invitation-offer-response.mjs';
const gate=env=>env?.APP_ENV==='development'&&env.AUTH_LOCAL_DEV==='true'&&env.TEST_HOSTING_SOLD_ORDER_CARRIER==='enabled'&&env.DB?.batch&&env.DB?.prepare;
const unavailable=()=>({status:'unavailable'});
const opaque=v=>typeof v==='string'&&/^[A-Za-z0-9_.:-]{1,128}$/.exec(v)?.[0]===v;
const positive=v=>Number.isSafeInteger(v)&&v>0;
const scope=s=>s&&['invitationId','orderId','paidRevisionId','ownerId'].every(k=>opaque(s[k]));
const hosted=new Set(['standard-invitation','premium-invitation','signature-invitation']);
const shape=(r,max=1)=>r?.success===true&&Array.isArray(r.results)&&r.results.length<=max;
const validOffer=(o,id,version)=>o?.state==='available'&&o.offerId===id&&o.version===version&&positive(version)&&
 o.currency==='INR'&&positive(o.sellingAmountPaisa)&&o.sellingAmountPaisa>=100&&
 o.hostingCalendarMonths===12&&o.hostingStartBasis==='first-successful-publication'&&o.advertisedTotalTaxInclusive===true;
const scopeBind=s=>[s.orderId,s.invitationId,s.paidRevisionId,s.ownerId];
const orderScope='o.id=? AND o.invitation_id=? AND o.revision_id=? AND i.owner_id=?';
// Explicit opt-in only for the same-APP-D1 atomic decision fixture. Object
// identity is defensive; the native fixture establishes the actual database
// topology. No shipping authorization, actual quote, or checkout activation.
const atomicGate=(env,deliveryEnv,db)=>gate(env)&&env.TEST_HOSTING_ATOMIC_ORDER_PIN==='enabled'&&env.TEAM_TEST_ONLY!=='true'&&
 deliveryEnv?.APP_ENV==='development'&&deliveryEnv.AUTH_LOCAL_DEV==='true'&&deliveryEnv.TEAM_TEST_ONLY!=='true'&&
 deliveryEnv.TEST_OPERATOR_PRICING_ATOMIC_DECISION==='enabled'&&deliveryEnv.TEST_PUBLIC_OFFER_JOURNAL_D1==='enabled'&&
 deliveryEnv.TEST_OPERATOR_PRICING_ATOMIC_DELIVERY==='enabled'&&env.DB===db&&deliveryEnv.ATOMIC_PRICING_AUTHORITY===db&&
 !!deliveryEnv.PUBLIC_OFFER_JOURNAL&&deliveryEnv.PUBLIC_OFFER_JOURNAL!==db;
const atomicFence=` AND EXISTS(SELECT 1 FROM local_pricing_atomic_decisions d
 WHERE d.offer_id=? AND d.version=?
 AND d.version=(SELECT MAX(v.version) FROM local_pricing_atomic_decisions v WHERE v.offer_id=d.offer_id)
 AND d.action='publish' AND d.currency=o.currency AND d.selling_amount_paisa=o.amount_paisa
 AND d.currency=? AND d.selling_amount_paisa=? AND d.reference_amount_paisa IS ?
 AND d.hosting_calendar_months=? AND d.hosting_start_basis=? AND d.advertised_total_tax_inclusive=?)`;
const atomicTerms=o=>[o.offerId,o.version,o.currency,o.sellingAmountPaisa,o.referenceAmountPaisa,
 o.hostingCalendarMonths,o.hostingStartBasis,o.advertisedTotalTaxInclusive===true?1:0];
/** Caller is trusted disposable fixture; only exact public journal version is
 * accepted, not a caller price. Must run before any verified capture. */
export async function pinLocalCalendarOrder(env,s,store,offerId,version){
 // Preserve the existing fixture boundary and behavior; no atomic decision
 // table query or new gate is implied by ordinary historical callers.
 return pinCalendarOrder(env,s,store,offerId,version,null);
}
/** Explicit separate same-APP-D1 fixture entry, no caller-controlled reader or
 * amount. Read the exact guarded public pair, then recheck the current private
 * decision in the same native transaction as the immutable order pin.
 */
export async function pinLocalAtomicCalendarOrder(env,s,deliveryEnv,offerId,version){
 const db=env?.DB;
 if(!atomicGate(env,deliveryEnv,db)||!scope(s)||!hosted.has(offerId)||!positive(version))return unavailable();
 const readPair=createLocalAtomicOfferPairReader(deliveryEnv,offerId);
 if(!readPair)return unavailable();
 const store={async readCurrent(id){
  if(id!==offerId)return {state:'unavailable'};
  const pair=await readPair();
  return publicInvitationOfferField(pair?.snapshotJSON,pair?.currentPointerJSON).publicInvitationOffer;
 }};
 return pinCalendarOrder(env,s,store,offerId,version,{deliveryEnv,db});
}
async function pinCalendarOrder(env,s,store,offerId,version,atomic){
 if(!gate(env)||!scope(s)||!hosted.has(offerId)||!positive(version)||!store?.readCurrent)return unavailable();
 try{
  const offer=await store.readCurrent(offerId);
  if(!validOffer(offer,offerId,version))return unavailable();
  const db=env.DB;
  if(atomic&&!atomicGate(env,atomic.deliveryEnv,atomic.db))return unavailable();
  const fence=atomic?atomicFence:'',terms=atomic?atomicTerms(offer):[];
  const write=db.prepare(`INSERT INTO local_hosting_calendar_order_pin
   (order_id,invitation_id,paid_revision_id,offer_id,offer_version,amount_paisa,currency,months,calendar,order_created_at)
   SELECT o.id,o.invitation_id,o.revision_id,?,?,o.amount_paisa,o.currency,12,'Asia/Kolkata',o.created_at
   FROM payment_orders o JOIN invitations i ON i.id=o.invitation_id JOIN revisions r ON r.id=o.revision_id AND r.invitation_id=i.id
   WHERE ${orderScope} AND o.provider='cashfree_sandbox' AND o.state IN ('creating','active') AND o.paid_at IS NULL
   AND o.hosting_offer IS NULL AND o.hosting_days IS NULL AND o.amount_paisa=? AND o.currency=?
   AND NOT EXISTS(SELECT 1 FROM local_hosting_calendar_order_pin p WHERE p.order_id=o.id)
   AND NOT EXISTS(SELECT 1 FROM payment_captures c WHERE c.order_id=o.id)
   AND NOT EXISTS(SELECT 1 FROM entitlements e WHERE e.invitation_id=i.id)${fence} RETURNING order_id`).bind(offerId,version,...scopeBind(s),offer.sellingAmountPaisa,offer.currency,...terms);
  const read=db.prepare(`SELECT p.* FROM local_hosting_calendar_order_pin p JOIN payment_orders o ON o.id=p.order_id
   JOIN invitations i ON i.id=o.invitation_id WHERE ${orderScope} AND o.paid_at IS NULL
   AND o.state IN ('creating','active') AND o.hosting_days IS NULL AND o.hosting_offer IS NULL
   AND p.amount_paisa=o.amount_paisa AND p.currency=o.currency AND p.order_created_at=o.created_at
   AND NOT EXISTS(SELECT 1 FROM payment_captures c WHERE c.order_id=o.id)
   AND NOT EXISTS(SELECT 1 FROM entitlements e WHERE e.invitation_id=i.id)${fence}`).bind(...scopeBind(s),...terms);
  const [w,r]=await db.batch([write,read]);if(!shape(w)||!shape(r)||r.results.length!==1)return unavailable();
  const p=r.results[0];
  if(p.order_id!==s.orderId||p.invitation_id!==s.invitationId||p.paid_revision_id!==s.paidRevisionId||
   p.offer_id!==offerId||p.offer_version!==version||p.amount_paisa!==offer.sellingAmountPaisa||p.currency!=='INR'||
   p.months!==12||p.calendar!=='Asia/Kolkata'||!positive(p.order_created_at)||(w.results.length&&w.results[0].order_id!==s.orderId))return unavailable();
  return {status:'pinned-before-capture',offerRevision:offerId+':v'+version};
 }catch{return unavailable()}
}
/** Read one canonical paid order, actual entitlement and capture, persisted
 * purchase job, immutable pre-capture pin. Never infer a calendar term from
 * today's pricing or paid_at. The fixture never runs the legacy publisher. */
export async function readLocalPaidHostingSoldTerm(env,s){
 if(!gate(env)||!scope(s))return unavailable();
 try{
  const query=env.DB.prepare(`SELECT o.id order_id,o.invitation_id,o.revision_id,o.amount_paisa,o.currency,o.hosting_offer,o.hosting_days,
    o.created_at,o.paid_at,o.provider,p.order_id pin_id,p.invitation_id pin_invitation,p.paid_revision_id pin_revision,p.offer_id,p.offer_version,
    p.amount_paisa pin_amount,p.currency pin_currency,p.order_created_at,p.months,p.calendar,j.expires_at purchase_job_expiry,j.work_state,
    EXISTS(SELECT 1 FROM publication_live l WHERE l.invitation_id=o.invitation_id) live_observed
   FROM payment_orders o JOIN invitations i ON i.id=o.invitation_id JOIN revisions r ON r.id=o.revision_id AND r.invitation_id=i.id
   JOIN entitlements e ON e.invitation_id=o.invitation_id AND e.order_id=o.id
   JOIN publication_jobs j ON j.invitation_id=o.invitation_id AND j.revision_id=o.revision_id AND j.request_key='purchase:'||o.id AND j.kind='live'
   LEFT JOIN local_hosting_calendar_order_pin p ON p.order_id=o.id
   WHERE ${orderScope} AND o.state='paid' AND o.paid_at IS NOT NULL AND o.paid_at>=o.created_at
   AND EXISTS(SELECT 1 FROM payment_captures c WHERE c.order_id=o.id AND c.amount_paisa=o.amount_paisa AND c.currency=o.currency AND c.verified_at>=o.created_at)`).bind(...scopeBind(s));
  const [r]=await env.DB.batch([query]);if(!shape(r)||r.results.length!==1)return unavailable();
  const o=r.results[0];
  if(o.order_id!==s.orderId||o.invitation_id!==s.invitationId||o.revision_id!==s.paidRevisionId||!positive(o.paid_at))return unavailable();
  const base={contract:HOSTING_SOLD_TERM_CONTRACT,invitationId:o.invitation_id,orderId:o.order_id,paidRevisionId:o.revision_id,purchasedAtMs:o.paid_at};
  if(o.hosting_days!==null){
   if(o.pin_id!==null||!positive(o.hosting_days)||!positive(o.purchase_job_expiry))return unavailable();
   return resolveHostingSoldTerm({soldTerm:{...base,kind:'legacy-days',offerRevision:o.hosting_offer,days:o.hosting_days,expiresAtMs:o.purchase_job_expiry},existingActivation:null,firstSuccessReceipt:null});
  }
  if(o.hosting_offer!==null||o.provider!=='cashfree_sandbox'||o.pin_id!==o.order_id||o.pin_invitation!==o.invitation_id||
   o.pin_revision!==o.revision_id||!hosted.has(o.offer_id)||!positive(o.offer_version)||o.pin_amount!==o.amount_paisa||o.pin_currency!==o.currency||
   o.currency!=='INR'||o.order_created_at!==o.created_at||o.months!==12||o.calendar!=='Asia/Kolkata'||
   o.purchase_job_expiry!==null||o.work_state!=='queued'||o.live_observed!==0)return unavailable();
  return resolveHostingSoldTerm({soldTerm:{...base,kind:'calendar-months',offerRevision:o.offer_id+':v'+o.offer_version,months:o.months,calendar:o.calendar},existingActivation:null,firstSuccessReceipt:null});
 }catch{return unavailable()}
}
