// Local rehearsal only. Trusted server-resolved proof and store, never a client route.
// Distinct private/public D1 cannot share an atomic transaction. No production mount.
import {types} from 'node:util';
import {localPricingPublishAuthority as authority,localPricingPublishProof as proofCheck} from './operator-pricing-publish-intent.mjs';
const hosted=new Set(['standard-invitation','premium-invitation','signature-invitation']);
const fail=error=>({ok:false,error});
const deny=()=>fail('pricing_publish_scope_required');
const unavailable=()=>fail('unavailable');
const safeInt=(v,min,max=Number.MAX_SAFE_INTEGER)=>Number.isSafeInteger(v)&&v>=min&&v<=max;
const uuid=v=>typeof v==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.exec(v)?.[0]===v;
function exact(input){
 if(!input||typeof input!=='object'||types.isProxy(input)||Array.isArray(input))return null;
 const proto=Object.getPrototypeOf(input);
 if(proto!==Object.prototype&&proto!==null)return null;
 const keys=['action','offerId','operationId','expectedPublicVersion','privateRevision'];
 if(Reflect.ownKeys(input).length!==keys.length)return null;
 const c=Object.create(null);
 for(const k of keys){
  const d=Object.getOwnPropertyDescriptor(input,k);
  if(!d||!Object.hasOwn(d,'value')||!d.enumerable)return null;
  c[k]=d.value;
 }
 if(!hosted.has(c.offerId)||!uuid(c.operationId)||!safeInt(c.expectedPublicVersion,0,Number.MAX_SAFE_INTEGER-1))return null;
 if(c.action==='publish'? !safeInt(c.privateRevision,1) : c.action!=='withdraw'||c.privateRevision!==null)return null;
 return c;
}
const resultShape=(r,max)=>r?.success===true&&Array.isArray(r.results)&&r.results.length<=max;
const selectionCurrent=`d.private_revision=(SELECT MAX(v.revision) FROM operator_native_price_versions v WHERE v.offer_id=d.offer_id)`;
const readSql=`SELECT d.*,i.selling_amount_paisa,i.reference_amount_paisa,
 CASE WHEN d.action='withdraw' THEN NOT EXISTS(SELECT 1 FROM local_pricing_publish_intents x WHERE x.operation_id=d.operation_id)
 WHEN i.operation_id IS NOT NULL AND ${selectionCurrent} THEN 1 ELSE 0 END AS current_selection
 FROM local_pricing_public_dispatch d LEFT JOIN local_pricing_publish_intents i ON i.operation_id=d.operation_id
 AND i.actor_subject=d.actor_subject AND i.offer_id=d.offer_id AND i.private_revision=d.private_revision
 AND i.expected_public_version=d.expected_public_version
 WHERE d.operation_id=? AND d.actor_subject=? AND EXISTS (${authority})`;
const same=(r,c,p)=>r.operation_id===c.operationId&&r.actor_subject===p.subject&&r.offer_id===c.offerId&&r.action===c.action&&r.private_revision===c.privateRevision&&r.expected_public_version===c.expectedPublicVersion;
function command(row){
 const base={action:row.action,operationId:row.operation_id,expectedVersion:row.expected_public_version};
 if(row.action==='withdraw')return base;
 if(!safeInt(row.selling_amount_paisa,1)||!(row.reference_amount_paisa===null||safeInt(row.reference_amount_paisa,row.selling_amount_paisa)))return null;
 return {...base,terms:{currency:'INR',sellingAmountPaisa:row.selling_amount_paisa,referenceAmountPaisa:row.reference_amount_paisa,
  hostingCalendarMonths:12,hostingStartBasis:'first-successful-publication',advertisedTotalTaxInclusive:true}};
}
async function privateRead(env,proof,c,record){
 const p=proofCheck(env,proof);
 if(!p||env.TEST_OPERATOR_PRICING_PUBLIC_DISPATCH!=='enabled')return deny();
 const db=env.DB,bind=[p.subject,p.sessionId,p.issuedAt,p.expiresAt];
 try{
  const check=db.prepare(`SELECT EXISTS (${authority}) AS allowed`).bind(...bind);
  const read=db.prepare(readSql).bind(c.operationId,p.subject,...bind);
  let a,w=null,r;
  if(record){
   const write=db.prepare(`INSERT INTO local_pricing_public_dispatch
    (operation_id,actor_subject,offer_id,action,private_revision,expected_public_version,recorded_at)
    SELECT ?,?,?,?,?,?,?
    WHERE NOT EXISTS(SELECT 1 FROM local_pricing_public_dispatch WHERE operation_id=?)
    AND EXISTS (${authority})
    AND ((?='publish' AND EXISTS(SELECT 1 FROM local_pricing_publish_intents i
     WHERE i.operation_id=? AND i.actor_subject=? AND i.offer_id=? AND i.private_revision=? AND i.expected_public_version=?
     AND i.private_revision=(SELECT MAX(v.revision) FROM operator_native_price_versions v WHERE v.offer_id=i.offer_id)))
     OR (?='withdraw' AND NOT EXISTS(SELECT 1 FROM local_pricing_publish_intents i WHERE i.operation_id=?)))
    RETURNING operation_id`).bind(c.operationId,p.subject,c.offerId,c.action,c.privateRevision,c.expectedPublicVersion,Date.now(),
      c.operationId,...bind,c.action,c.operationId,p.subject,c.offerId,c.privateRevision,c.expectedPublicVersion,c.action,c.operationId);
   [a,w,r]=await db.batch([check,write,read]);
  }else [a,r]=await db.batch([check,read]);
  if(!resultShape(a,1)||a.results.length!==1||!resultShape(r,1)||(record&&!resultShape(w,1)))return unavailable();
  if(a.results[0].allowed===0)return deny();
  if(a.results[0].allowed!==1)return unavailable();
  const row=r.results[0];if(!row)return fail('conflict_or_unapproved_draft');
  if(!same(row,c,p))return fail('operation_conflict');
  if(w?.results.length===1&&w.results[0].operation_id!==row.operation_id)return unavailable();
  if(![0,1].includes(row.current_selection))return unavailable();
  const value=command(row);if(!value)return unavailable();
  return {ok:true,current:row.current_selection===1,command:value};
 }catch{return unavailable()}
}
function reconciled(value,c){
 if(value?.status==='recorded'){
  const r=value.receipt;
  if(r?.version!==c.expectedPublicVersion+1||r.state!==(c.action==='publish'?'published':'withdrawn')||r.replayed!==true||typeof value.current!=='boolean')return unavailable();
  return {ok:true,state:value.current?'recorded-current':'recorded-superseded',receipt:{version:r.version,state:r.state}};
 }
 if(value?.status==='not-recorded')return fail('not_recorded');
 if(value?.status==='conflict'&&['operation_conflict','version_conflict','not_published'].includes(value.reason))return fail(value.reason);
 return unavailable();
}
async function reconcile(store,c,cmd){
 try{return reconciled(await store.reconcile(c.offerId,cmd),c)}catch{return unavailable()}
}
/** Nonshipping local capability, not a trusted production publisher. Each call
 * records its exact intent in private D1, observes public state, then rechecks
 * private authority/current revision immediately before ONE public apply.
 * The cross-binding gap cannot be eliminated by D1 sessions. If a public
 * outcome is uncertain, reconcile once; never blindly issue another write. */
export async function dispatchLocalPricingPublication(env,proof,input,store){
 if(!proofCheck(env,proof)||env.TEST_OPERATOR_PRICING_PUBLIC_DISPATCH!=='enabled')return deny();
 const c=exact(input);if(!c)return fail('invalid_command');
 if(!env.DB?.prepare||!env.DB?.batch||!store?.reconcile||!store?.apply)return unavailable();
 const selected=await privateRead(env,proof,c,true);if(!selected.ok)return selected;
 const observed=await reconcile(store,c,selected.command);
 if(observed.ok||observed.error!=='not_recorded')return observed;
 // This is the last private DB read before crossing to public D1.
 const fresh=await privateRead(env,proof,c,false);if(!fresh.ok)return fresh;
 if(!fresh.current)return fail('stale_private_selection');
 if(JSON.stringify(fresh.command)!==JSON.stringify(selected.command))return unavailable();
 try{await store.apply(c.offerId,fresh.command)}catch{/* unknown; only reconcile */}
 const after=await reconcile(store,c,fresh.command);
 if(after.error==='not_recorded')return fail('retry_requires_fresh_revalidation');
 return after;
}
