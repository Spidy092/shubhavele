// Rehearsal-only private publication-selection command. No product import,
// HTTP route, actual grant API, public write, provider, checkout or deployment.
// A recorded selection is NOT a delivered public offer. The separate D1
// journal still needs its own CAS and a reviewed cross-database delivery contract.
import {types} from 'node:util';
const gate=env=>env?.APP_ENV==='development'&&env.AUTH_LOCAL_DEV==='true'&&env.TEST_OPERATOR_PRICING_PUBLISH_INTENT==='enabled'
 &&env.OPERATOR_PRICING_UI_ENABLED==='true'&&env.OPERATOR_TOTP_ENABLED==='true'&&env.OPERATOR_MFA_MODE==='native-owner'
 &&env.OPERATOR_PRICING_TERMS_DRAFT_ENABLED==='true'&&env.OPERATOR_PRICING_ADVERTISED_PRICE_DRAFT_ENABLED==='true';
const deny=()=>({ok:false,error:'pricing_publish_scope_required'});
const fail=error=>({ok:false,error});
const positive=v=>Number.isSafeInteger(v)&&v>0;
const id=v=>typeof v==='string'&&/^[A-Za-z0-9_-]{1,128}$/.exec(v)?.[0]===v;
const op=v=>typeof v==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.exec(v)?.[0]===v;
const hosted=new Set(['standard-invitation','premium-invitation','signature-invitation']);
function exact(o,keys){
 if(!o||typeof o!=='object'||types.isProxy(o)||Array.isArray(o))return null;
 const proto=Object.getPrototypeOf(o);
 if(proto!==Object.prototype&&proto!==null)return null;
 if(Reflect.ownKeys(o).length!==keys.length)return null;
 const result=Object.create(null);
 for(const k of keys){
  const d=Object.getOwnPropertyDescriptor(o,k);
  if(!d||!Object.hasOwn(d,'value')||!d.enumerable)return null;
  result[k]=d.value;
 }
 return result;
}
// Same native owner proof, session, verified factor, epoch and grant chronology
// as the existing pricing executeNativePricing. Read + independently provisioned
// local Publish are required; Edit neither implies Publish nor is needed here.
export const localPricingPublishAuthority=`SELECT 1 FROM operator_native_proof p
 JOIN operator_native_subject o ON o.user_id=p.user_id AND o.epoch=p.epoch
 JOIN session s ON s.id=p.session_id AND s.userId=o.user_id
 JOIN user u ON u.id=o.user_id JOIN twoFactor t ON t.userId=u.id
 JOIN operator_native_pricing_scopes r ON r.subject=o.user_id AND r.action='pricing.read'
 JOIN local_pricing_publish_scopes g ON g.subject=o.user_id AND g.action='pricing.publish'
 WHERE o.user_id=? AND p.session_id=? AND p.issued_ms=? AND p.expires_ms=? AND o.active=1
 AND u.emailVerified=1 AND u.twoFactorEnabled=1 AND t.verified=1
 AND p.issued_ms<=CAST(unixepoch('subsec')*1000 AS INTEGER)
 AND p.expires_ms>CAST(unixepoch('subsec')*1000 AS INTEGER)
 AND (CASE typeof(s.expiresAt) WHEN 'integer' THEN s.expiresAt WHEN 'text' THEN CAST(unixepoch(s.expiresAt,'subsec')*1000 AS INTEGER) ELSE NULL END)>CAST(unixepoch('subsec')*1000 AS INTEGER)
 AND r.granted_at<=p.issued_ms AND r.revoked_at IS NULL
 AND g.granted_at<=p.issued_ms AND g.revoked_at IS NULL`;
// Shared only by disposable pricing rehearsals. No new product authority or route.
export function localPricingPublishProof(env,proof){
 if(!gate(env)||!id(env.OPERATOR_TOTP_OWNER_ID))return null;
 const p=exact(proof,['subject','sessionId','issuedAt','expiresAt']),now=Date.now();
 if(!p||p.subject!==env.OPERATOR_TOTP_OWNER_ID||typeof p.sessionId!=='string'||!p.sessionId.length||p.sessionId.length>128||
 !positive(p.issuedAt)||!positive(p.expiresAt)||p.issuedAt>now||p.expiresAt<=now||p.expiresAt-p.issuedAt>300000)return null;
 return p;
}
export async function recordLocalPricingPublishIntent(env,proof,input){
 if(!gate(env)||!id(env.OPERATOR_TOTP_OWNER_ID))return deny();
 if(!env.DB?.batch||!env.DB?.prepare)return fail('unavailable');
 // Only an internal server-resolved proof object is accepted. The disposable
 // D1 validates every scalar against actual authority, not a client capability.
 const p=localPricingPublishProof(env,proof),now=Date.now();
 if(!p)return deny();
 const c=exact(input,['action','offerId','privateRevision','expectedPublicVersion','operationId']);
 if(!c||c.action!=='publish'||!hosted.has(c.offerId)||!positive(c.privateRevision)||
 !Number.isSafeInteger(c.expectedPublicVersion)||c.expectedPublicVersion<0||c.expectedPublicVersion>=Number.MAX_SAFE_INTEGER||!op(c.operationId))return fail('invalid_command');
 const db=env.DB,bind=[p.subject,p.sessionId,p.issuedAt,p.expiresAt];
 try{
  const check=db.prepare(`SELECT EXISTS (${localPricingPublishAuthority}) AS allowed`).bind(...bind);
  // The immutable current draft is selected directly from private D1. No price
  // or term supplied by the caller is accepted. Scope and revision CAS happen
  // at the same D1 statement, not in a separate read before the write.
  const write=db.prepare(`INSERT INTO local_pricing_publish_intents
    (operation_id,actor_subject,offer_id,private_revision,expected_public_version,selling_amount_paisa,reference_amount_paisa,recorded_at)
    SELECT ?,?,v.offer_id,v.revision,?,v.amount_paisa,v.reference_amount_paisa,?
    FROM operator_native_price_versions v
    WHERE v.offer_id=? AND v.revision=? AND v.revision=(SELECT MAX(w.revision) FROM operator_native_price_versions w WHERE w.offer_id=v.offer_id)
    AND v.family='invitation' AND v.billing_basis='one-time' AND v.amount_paisa>0
    AND v.draft_terms_version=1 AND v.initial_hosting_months=12
    AND v.draft_advertised_price_version=1 AND v.advertised_total_tax_inclusive=1
    AND (v.tax_treatment IS NULL OR v.tax_treatment='inclusive')
    AND (v.reference_amount_paisa IS NULL OR v.reference_amount_paisa>=v.amount_paisa)
    AND NOT EXISTS(SELECT 1 FROM local_pricing_publish_intents WHERE operation_id=?)
    AND EXISTS (${localPricingPublishAuthority}) RETURNING operation_id`).bind(c.operationId,p.subject,c.expectedPublicVersion,now,c.offerId,c.privateRevision,c.operationId,...bind);
  const read=db.prepare(`SELECT * FROM local_pricing_publish_intents WHERE operation_id=? AND actor_subject=? AND EXISTS (${localPricingPublishAuthority})`).bind(c.operationId,p.subject,...bind);
  const [a,w,r]=await db.batch([check,write,read]);
  if(!a.success||!w.success||!r.success||a.results.length!==1||w.results.length>1||r.results.length>1)return fail('unavailable');
  if(a.results[0].allowed===0)return deny();
  if(a.results[0].allowed!==1)return fail('unavailable');
  const row=r.results[0];if(!row)return fail('conflict_or_unapproved_draft');
  if(row.offer_id!==c.offerId||row.private_revision!==c.privateRevision||row.expected_public_version!==c.expectedPublicVersion||row.actor_subject!==p.subject||row.operation_id!==c.operationId)return fail('operation_conflict');
  if(w.results.length===1&&w.results[0].operation_id!==row.operation_id)return fail('unavailable');
  if(!positive(row.selling_amount_paisa)||!(row.reference_amount_paisa===null||(positive(row.reference_amount_paisa)&&row.reference_amount_paisa>=row.selling_amount_paisa)))return fail('unavailable');
  return {ok:true,state:'selection-recorded',receipt:{offerId:row.offer_id,privateRevision:row.private_revision,
    expectedPublicVersion:row.expected_public_version,operationId:row.operation_id,replayed:w.results.length===0,
    terms:{currency:'INR',sellingAmountPaisa:row.selling_amount_paisa,referenceAmountPaisa:row.reference_amount_paisa,
    hostingCalendarMonths:12,hostingStartBasis:'first-successful-publication',advertisedTotalTaxInclusive:true}}};
 }catch{return fail('unavailable')}
}
