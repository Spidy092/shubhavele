// NONSHIPPING disposable local rehearsal. No product import, provider,
// production authorization, public delivery, grant, route or private DB exposure.
import {types} from 'node:util';
import {localPricingPublishAuthority as authority,localPricingPublishProof as proofCheck} from './operator-pricing-publish-intent.mjs';
const gate=env=>env?.TEST_OPERATOR_PRICING_ATOMIC_DECISION==='enabled';
const fail=error=>({ok:false,error});
const deny=()=>fail('pricing_publish_scope_required');
const unavailable=()=>fail('unavailable');
const positive=v=>Number.isSafeInteger(v)&&v>0;
const version=v=>Number.isSafeInteger(v)&&v>=0&&v<Number.MAX_SAFE_INTEGER;
const uuid=v=>typeof v==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.exec(v)?.[0]===v;
const hosted=new Set(['standard-invitation','premium-invitation','signature-invitation']);
function command(input){
 if(!input||typeof input!=='object'||types.isProxy(input)||Array.isArray(input))return null;
 const proto=Object.getPrototypeOf(input),keys=['action','offerId','operationId','expectedPublicVersion','privateRevision'];
 if((proto!==Object.prototype&&proto!==null)||Reflect.ownKeys(input).length!==keys.length)return null;
 const c=Object.create(null);
 for(const k of keys){
  const d=Object.getOwnPropertyDescriptor(input,k);
  if(!d||!Object.hasOwn(d,'value')||!d.enumerable)return null;
  c[k]=d.value;
 }
 if(!hosted.has(c.offerId)||!uuid(c.operationId)||!version(c.expectedPublicVersion))return null;
 if(c.action==='publish'?!positive(c.privateRevision):c.action!=='withdraw'||c.privateRevision!==null)return null;
 return c;
}
const shape=(r,max)=>r?.success===true&&Array.isArray(r.results)&&r.results.length<=max;
const params=p=>[p.subject,p.sessionId,p.issuedAt,p.expiresAt];
const columns='operation_id,actor_subject,offer_id,action,private_revision,version,currency,selling_amount_paisa,reference_amount_paisa,hosting_calendar_months,hosting_start_basis,advertised_total_tax_inclusive,recorded_at';
const same=(r,c,p)=>r.operation_id===c.operationId&&r.actor_subject===p.subject&&r.offer_id===c.offerId&&r.action===c.action&&r.private_revision===c.privateRevision&&r.version===c.expectedPublicVersion+1;
const termFields=['currency','selling_amount_paisa','reference_amount_paisa','hosting_calendar_months','hosting_start_basis','advertised_total_tax_inclusive'];
function valid(r){
 if(!positive(r.version)||!positive(r.recorded_at)||!positive(r.current_version)||r.current_version<r.version)return false;
 return r.action==='publish'?
  r.currency==='INR'&&positive(r.selling_amount_paisa)&&(r.reference_amount_paisa===null||positive(r.reference_amount_paisa)&&r.reference_amount_paisa>r.selling_amount_paisa)&&
  r.hosting_calendar_months===12&&r.hosting_start_basis==='first-successful-publication'&&r.advertised_total_tax_inclusive===1:
  r.action==='withdraw'&&termFields.every(k=>r[k]===null);
}
async function observe(env,proof,c){
 const p=gate(env)&&proofCheck(env,proof);
 if(!p)return deny();
 const db=env.DB;if(!db?.prepare||!db?.batch)return unavailable();
 try{
  // Same local authority query at DB execution time; no receipt enumeration.
  const check=db.prepare(`SELECT EXISTS (${authority}) AS allowed`).bind(...params(p));
  const read=db.prepare(`SELECT d.*, (SELECT MAX(v.version) FROM local_pricing_atomic_decisions v WHERE v.offer_id=d.offer_id) AS current_version
   FROM local_pricing_atomic_decisions d WHERE d.operation_id=? AND d.actor_subject=? AND EXISTS (${authority})`).bind(c.operationId,p.subject,...params(p));
  const [a,r]=await db.batch([check,read]);
  if(!shape(a,1)||a.results.length!==1||!shape(r,1))return unavailable();
  if(a.results[0].allowed===0)return deny();if(a.results[0].allowed!==1)return unavailable();
  const row=r.results[0];if(!row)return fail('not_recorded');
  if(!same(row,c,p))return fail('operation_conflict');if(!valid(row))return unavailable();
  // Receipt refers ONLY to durable private decision. No public delivery claim.
  return {ok:true,state:row.current_version===row.version?'decision-current':'decision-superseded',
   receipt:{version:row.version,action:row.action}};
 }catch{return unavailable();}
}
export async function reconcileLocalPricingAtomicDecision(env,proof,input){
 const p=gate(env)&&proofCheck(env,proof);if(!p)return deny();
 const c=command(input);return c?observe(env,p,c):fail('invalid_command');
}
export async function commitLocalPricingAtomicDecision(env,proof,input){
 const p=gate(env)&&proofCheck(env,proof);
 if(!p)return deny();
 const c=command(input);if(!c)return fail('invalid_command');
 const db=env.DB;if(!db?.prepare||!db?.batch)return unavailable();
 const seen=await observe(env,p,c);
 if(seen.ok||seen.error!=='not_recorded')return seen;
 // Re-evaluate proof before the one conditional write; the SQL independently
 // fences the proof at actual execution, selected revision, action, version and id.
 const fresh=gate(env)&&proofCheck(env,p);if(!fresh)return deny();
 const now=Date.now(),next=c.expectedPublicVersion+1;
 const latest=`COALESCE((SELECT MAX(d.version) FROM local_pricing_atomic_decisions d WHERE d.offer_id=?),0)=?`;
 const unused=`NOT EXISTS(SELECT 1 FROM local_pricing_atomic_decisions x WHERE x.operation_id=?)`;
 let statement;
 try{
  if(c.action==='publish'){
   statement=db.prepare(`INSERT INTO local_pricing_atomic_decisions(${columns})
    SELECT i.operation_id,i.actor_subject,i.offer_id,'publish',i.private_revision,?,'INR',i.selling_amount_paisa,
    CASE WHEN i.reference_amount_paisa=i.selling_amount_paisa THEN NULL ELSE i.reference_amount_paisa END,
    12,'first-successful-publication',1,?
    FROM local_pricing_publish_intents i WHERE i.operation_id=? AND i.actor_subject=? AND i.offer_id=? AND i.private_revision=? AND i.expected_public_version=?
    AND i.private_revision=(SELECT MAX(v.revision) FROM operator_native_price_versions v WHERE v.offer_id=i.offer_id)
    AND ${latest} AND ${unused} AND EXISTS (${authority}) RETURNING operation_id`).bind(next,now,c.operationId,fresh.subject,c.offerId,c.privateRevision,c.expectedPublicVersion,c.offerId,c.expectedPublicVersion,c.operationId,...params(fresh));
  }else{
   statement=db.prepare(`INSERT INTO local_pricing_atomic_decisions(${columns})
    SELECT ?,?,?,'withdraw',NULL,?,NULL,NULL,NULL,NULL,NULL,NULL,?
    WHERE ${latest} AND EXISTS(SELECT 1 FROM local_pricing_atomic_decisions d WHERE d.offer_id=? AND d.version=? AND d.action='publish')
    AND NOT EXISTS(SELECT 1 FROM local_pricing_publish_intents i WHERE i.operation_id=?)
    AND ${unused} AND EXISTS (${authority}) RETURNING operation_id`).bind(c.operationId,fresh.subject,c.offerId,next,now,c.offerId,c.expectedPublicVersion,c.offerId,c.expectedPublicVersion,c.operationId,c.operationId,...params(fresh));
  }
 }catch{return unavailable();}
 let definitelyNoWrite=false;
 try{
  const result=await statement.all();
  definitelyNoWrite=shape(result,1)&&result.results.length===0;
 }catch{/* uncertain; do not issue another write */}
 const after=await observe(env,p,c);
 if(after.ok||after.error!=='not_recorded')return after;
 return fail(definitelyNoWrite?'conflict_or_unapproved_draft':'retry_requires_fresh_revalidation');
}
