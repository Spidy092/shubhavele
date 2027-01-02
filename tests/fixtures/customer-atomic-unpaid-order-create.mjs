// NONSHIPPING disposable local fixture. This allocates an unpaid order row
// plus immutable pin and receipt atomically. No actual checkout, payment,
// provider transport, role, customer identity grant or product route.
import {types} from 'node:util';
import {createLocalAtomicOfferPairReader} from '../../tools/rehearsal/operator-pricing-atomic-delivery.mjs';
import {publicInvitationOfferField} from '../../workers/application/public-invitation-offer-response.mjs';
const unavailable=()=>({status:'unavailable'});
const positive=v=>Number.isSafeInteger(v)&&v>0;
const uuid=v=>typeof v==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.exec(v)?.[0]===v;
const opaque=v=>typeof v==='string'&&/^[A-Za-z0-9_.:-]{1,128}$/.exec(v)?.[0]===v;
// Fixed synthetic order transport lifecycle, same existing payment fixture
// ORDER_DURATION_MS. No quote expiry/acceptance window is assigned here.
const LEGACY_FIXTURE_ORDER_DURATION_MS=30*60*1000;
const FIXTURE_OFFER='standard-invitation';
const gate=(env,offerEnv,db)=>env?.APP_ENV==='development'&&env.AUTH_LOCAL_DEV==='true'&&
 env.TEST_CUSTOMER_ATOMIC_UNPAID_ORDER_CREATE==='enabled'&&env.TEAM_TEST_ONLY!=='true'&&
 /^https:\/\/(?:localhost|127\.0\.0\.1)(?::\d+)?$/.test(env.APP_ORIGIN??'')&&
 offerEnv?.APP_ENV==='development'&&offerEnv.AUTH_LOCAL_DEV==='true'&&offerEnv.TEAM_TEST_ONLY!=='true'&&
 offerEnv.TEST_OPERATOR_PRICING_ATOMIC_DECISION==='enabled'&&offerEnv.TEST_PUBLIC_OFFER_JOURNAL_D1==='enabled'&&
 offerEnv.TEST_OPERATOR_PRICING_ATOMIC_DELIVERY==='enabled'&&env.DB===db&&offerEnv.ATOMIC_PRICING_AUTHORITY===db&&
 !!db?.batch&&!!db?.prepare&&!!offerEnv.PUBLIC_OFFER_JOURNAL&&offerEnv.PUBLIC_OFFER_JOURNAL!==db;
function command(input){
 if(!input||typeof input!=='object'||types.isProxy(input)||Array.isArray(input))return null;
 const proto=Object.getPrototypeOf(input),keys=['operationId','ownerId','invitationId','revisionId','draftVersion','offerVersion'];
 if((proto!==Object.prototype&&proto!==null)||Reflect.ownKeys(input).length!==keys.length)return null;
 const c=Object.create(null);
 for(const k of keys){const d=Object.getOwnPropertyDescriptor(input,k);if(!d||!Object.hasOwn(d,'value')||!d.enumerable)return null;c[k]=d.value;}
 if(!uuid(c.operationId)||![c.ownerId,c.invitationId,c.revisionId].every(opaque)||
 !positive(c.draftVersion)||!positive(c.offerVersion))return null;
 return Object.freeze(c);
}
const shape=(r,max=1)=>r?.success===true&&Array.isArray(r.results)&&r.results.length<=max;
const orderId=c=>'shv_'+c.operationId.replaceAll('-','');
const same=(q,c)=>q.operation_id===c.operationId&&q.owner_id===c.ownerId&&q.invitation_id===c.invitationId&&q.revision_id===c.revisionId&&q.draft_version===c.draftVersion&&q.offer_id===FIXTURE_OFFER&&q.offer_version===c.offerVersion&&q.order_id===orderId(c);
const exactCurrent=`d.offer_id=? AND d.version=? AND d.action='publish'
 AND d.version=(SELECT MAX(v.version) FROM local_pricing_atomic_decisions v WHERE v.offer_id=d.offer_id)
 AND d.currency=? AND d.selling_amount_paisa=? AND d.reference_amount_paisa IS ?
 AND d.hosting_calendar_months=? AND d.hosting_start_basis=? AND d.advertised_total_tax_inclusive=?`;
const terms=o=>[o.offerId,o.version,o.currency,o.sellingAmountPaisa,o.referenceAmountPaisa,
 o.hostingCalendarMonths,o.hostingStartBasis,o.advertisedTotalTaxInclusive===true?1:0];
const fixtureScope=`i.owner_id=? AND i.id=? AND r.id=? AND i.draft_version=? AND r.draft_version=i.draft_version
 AND i.template_id='naadu' AND json_extract(r.snapshot,'$.templateId')='naadu'
 AND json_extract(r.snapshot,'$._versions.schema')=1 AND json_extract(r.snapshot,'$._versions.template')=1
 AND json_extract(r.snapshot,'$._versions.renderer')=1 AND u.emailVerified=1
 AND NOT EXISTS(SELECT 1 FROM media m WHERE m.invitation_id=i.id)`;
const scopeArgs=c=>[c.ownerId,c.invitationId,c.revisionId,c.draftVersion];
async function observe(db,c,offer,active=false){
 try{
  // Both observations share the same D1 batch. An existing operation whose
  // tuple or authority changed can never be interpreted as absent.
  const find=db.prepare('SELECT * FROM local_atomic_unpaid_order_intents WHERE operation_id=?').bind(c.operationId);
  const receipt=db.prepare(`SELECT q.* FROM local_atomic_unpaid_order_intents q
   JOIN invitations i ON i.id=q.invitation_id JOIN revisions r ON r.id=q.revision_id AND r.invitation_id=i.id
   JOIN user u ON u.id=i.owner_id
   JOIN local_pricing_atomic_decisions d ON d.offer_id=q.offer_id AND d.version=q.offer_version
   JOIN payment_orders o ON o.id=q.order_id
   JOIN local_hosting_calendar_order_pin p ON p.order_id=o.id
   WHERE q.operation_id=? AND ${fixtureScope} AND ${exactCurrent}
   AND q.owner_id=i.owner_id AND q.draft_version=i.draft_version
   AND q.order_id=? AND q.offer_id=d.offer_id AND q.offer_version=d.version
   AND q.amount_paisa=d.selling_amount_paisa AND q.currency=d.currency AND q.reference_amount_paisa IS d.reference_amount_paisa
   AND q.months=d.hosting_calendar_months AND q.start_basis=d.hosting_start_basis AND q.advertised_tax_inclusive=d.advertised_total_tax_inclusive
   AND o.invitation_id=q.invitation_id AND o.revision_id=q.revision_id AND o.amount_paisa=q.amount_paisa AND o.currency=q.currency
   AND o.idempotency_key=q.operation_id AND o.provider='cashfree_sandbox' AND o.paid_at IS NULL
   ${active?`AND o.state='active' AND o.provider_order_id IS NOT NULL AND o.payment_session_id='local_'||o.id
      AND o.expires_at>CAST(unixepoch('subsec')*1000 AS INTEGER)`:`AND o.state='creating' AND o.provider_order_id IS NULL AND o.payment_session_id IS NULL`}
   AND o.hosting_days IS NULL AND o.hosting_offer IS NULL
   AND o.created_at=q.created_at AND o.expires_at=q.expires_at
   AND p.invitation_id=q.invitation_id AND p.paid_revision_id=q.revision_id AND p.offer_id=q.offer_id AND p.offer_version=q.offer_version
   AND p.amount_paisa=q.amount_paisa AND p.currency=q.currency AND p.months=q.months AND p.calendar='Asia/Kolkata'
   AND p.order_created_at=q.created_at
   AND NOT EXISTS(SELECT 1 FROM payment_captures cp WHERE cp.order_id=o.id)
   AND NOT EXISTS(SELECT 1 FROM entitlements e WHERE e.invitation_id=i.id)`).bind(c.operationId,...scopeArgs(c),...terms(offer),orderId(c));
  const [a,b]=await db.batch([find,receipt]);
  if(!shape(a)||!shape(b))return unavailable();
  if(!a.results.length)return b.results.length?unavailable():{status:'not-recorded'};
  if(!same(a.results[0],c)||b.results.length!==1||!same(b.results[0],c))return unavailable();
  const q=b.results[0];
  if(q.amount_paisa!==offer.sellingAmountPaisa||q.currency!==offer.currency||q.reference_amount_paisa!==offer.referenceAmountPaisa||
    q.months!==offer.hostingCalendarMonths||q.start_basis!==offer.hostingStartBasis||q.advertised_tax_inclusive!==1||
    !positive(q.created_at)||q.expires_at!==q.created_at+LEGACY_FIXTURE_ORDER_DURATION_MS)return unavailable();
  // This receipt is local durable allocation evidence, NOT a payable session,
  // paid entitlement, provider order or authorization to proceed with checkout.
  return {status:active?'active-recorded':'allocation-recorded',receipt:{orderId:q.order_id,offerRevision:q.offer_id+':v'+q.offer_version,
   amountPaisa:q.amount_paisa,currency:q.currency,months:q.months,hostingStartBasis:q.start_basis}};
 }catch{return unavailable();}
}
/** Trusted disposable server fixture only. This sole fixed mapping is NOT
 * a real eligibility rule; caller supplies exact existing native scope,
 * never a price, payer grant, provider code or duration. */
export async function allocateLocalAtomicUnpaidOrder(env,offerEnv,input){
 const db=env?.DB;
 if(!gate(env,offerEnv,db))return unavailable();
 const c=command(input);if(!c)return unavailable();
 try{
  const readPair=createLocalAtomicOfferPairReader(offerEnv,FIXTURE_OFFER);
  if(!readPair)return unavailable();
  const pair=await readPair();
  const {publicInvitationOffer:offer}=publicInvitationOfferField(pair?.snapshotJSON,pair?.currentPointerJSON);
  if(!gate(env,offerEnv,db)||offer.state!=='available'||offer.offerId!==FIXTURE_OFFER||offer.version!==c.offerVersion||
    offer.sellingAmountPaisa<100||offer.sellingAmountPaisa>100000000)return unavailable();
  const seen=await observe(db,c,offer);if(seen.status!=='not-recorded')return seen;
  if(!gate(env,offerEnv,db))return unavailable();
  const now=Date.now();
  // One conditional native intent INSERT. The existing immutable pin table
  // and actual payment_orders table are materialized by the local SQL trigger
  // in this SAME statement. No failure can commit just one child.
  const write=db.prepare(`INSERT INTO local_atomic_unpaid_order_intents
   (operation_id,order_id,owner_id,invitation_id,revision_id,draft_version,offer_id,offer_version,amount_paisa,currency,
    reference_amount_paisa,months,start_basis,advertised_tax_inclusive,created_at,expires_at)
   SELECT ?,?,i.owner_id,i.id,r.id,i.draft_version,d.offer_id,d.version,d.selling_amount_paisa,d.currency,
    d.reference_amount_paisa,d.hosting_calendar_months,d.hosting_start_basis,d.advertised_total_tax_inclusive,?,?
   FROM invitations i JOIN revisions r ON r.invitation_id=i.id JOIN user u ON u.id=i.owner_id
   CROSS JOIN local_pricing_atomic_decisions d
   WHERE ${fixtureScope} AND ${exactCurrent}
   AND d.selling_amount_paisa BETWEEN 100 AND 100000000
   AND NOT EXISTS(SELECT 1 FROM local_atomic_unpaid_order_intents q WHERE q.operation_id=?)
   AND NOT EXISTS(SELECT 1 FROM payment_orders o WHERE o.id=? OR o.idempotency_key=?
      OR (o.invitation_id=i.id AND o.state IN ('creating','active','paid_pending')))
   AND NOT EXISTS(SELECT 1 FROM entitlements e WHERE e.invitation_id=i.id)
   RETURNING operation_id`).bind(c.operationId,orderId(c),now,now+LEGACY_FIXTURE_ORDER_DURATION_MS,
    ...scopeArgs(c),...terms(offer),c.operationId,orderId(c),c.operationId);
  try{await write.all();}catch{/* uncertain; reconcile once, never blind repeat */}
  if(!gate(env,offerEnv,db))return unavailable();
  const after=await observe(db,c,offer);
  return after.status==='allocation-recorded'?after:unavailable();
 }catch{return unavailable();}
}

// Explicit recovery of an already-known active order is read-only. Reverse the
// existing deterministic local order identity, never accept an operation from
// request JSON and never call allocation if the persisted order is absent.
export async function readLocalAtomicActiveOrder(env,offerEnv,input){
 const db=env?.DB;
 if(env?.TEST_CUSTOMER_ATOMIC_ACTIVE_RESUME!=='local-v1'||!gate(env,offerEnv,db))return unavailable();
 if(!input||typeof input!=='object'||types.isProxy(input)||Array.isArray(input))return unavailable();
 const keys=['orderId','ownerId','invitationId','revisionId','draftVersion','offerVersion'];
 const proto=Object.getPrototypeOf(input);
 if((proto!==Object.prototype&&proto!==null)||Reflect.ownKeys(input).length!==keys.length)return unavailable();
 const values=Object.create(null);
 for(const k of keys){const d=Object.getOwnPropertyDescriptor(input,k);if(!d||!Object.hasOwn(d,'value')||!d.enumerable)return unavailable();values[k]=d.value;}
 if(typeof values.orderId!=='string'||!/^shv_[a-f0-9]{32}$/.test(values.orderId))return unavailable();
 const {orderId:known,...scope}=values,h=known.slice(4);
 const operationId=[h.slice(0,8),h.slice(8,12),h.slice(12,16),h.slice(16,20),h.slice(20)].join('-');
 const c=command({...scope,operationId});
 if(!c||orderId(c)!==known)return unavailable();
 try{
  const readPair=createLocalAtomicOfferPairReader(offerEnv,FIXTURE_OFFER);
  if(!readPair)return unavailable();
  const pair=await readPair();
  const {publicInvitationOffer:offer}=publicInvitationOfferField(pair?.snapshotJSON,pair?.currentPointerJSON);
  if(env.TEST_CUSTOMER_ATOMIC_ACTIVE_RESUME!=='local-v1'||!gate(env,offerEnv,db)||
    offer.state!=='available'||offer.offerId!==FIXTURE_OFFER||offer.version!==c.offerVersion||
    offer.sellingAmountPaisa<100||offer.sellingAmountPaisa>100000000)return unavailable();
  const result=await observe(db,c,offer,true);
  return result.status==='active-recorded'&&result.receipt.orderId===known?result:unavailable();
 }catch{return unavailable();}
}
