// Private service-binding adapter. Never bind to a public route or use browser-supplied assurance.
const json=(data,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','X-Robots-Tag':'noindex, nofollow, noarchive','Referrer-Policy':'no-referrer'}});
const deny=()=>json({error:'pricing_scope_required'},403);
const shape=(o,keys)=>o!==null&&typeof o==='object'&&!Array.isArray(o)&&Object.keys(o).length===keys.length&&keys.every(k=>Object.hasOwn(o,k));
const id=x=>typeof x==='string'&&/^[a-z0-9][a-z0-9-]{0,46}$/.test(x);
const operation=x=>typeof x==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(x);
const positive=x=>Number.isSafeInteger(x)&&x>0;
const nullable=x=>x===null||positive(x);
const reasons=new Set(['market-review','owner-adjustment','correction']);
// Both the app and this independent private service enforce the exact owner and fresh MFA proof.
// Check at D1 execution time too; a queued request must never write under an expired proof.
const grant=`SELECT 1 FROM operator_subjects s JOIN operator_pricing_scopes p ON p.subject=s.subject
 WHERE s.subject=? AND p.action=? AND s.role='super_admin' AND s.active=1 AND s.revoked_at IS NULL
 AND s.mfa_enrolled_at IS NOT NULL AND s.mfa_enrolled_at<=? AND p.granted_at<=? AND p.revoked_at IS NULL
 AND ? > CAST(unixepoch('subsec')*1000 AS INTEGER)`;
const baseKeys=['subject','issuedAt','expiresAt','action'];
const vcols='offer_id,revision,label,family,billing_basis,amount_paisa,storage_bytes,photo_count,trial_days,reason,recorded_at';
function present(row){return {id:row.offer_id,revision:row.revision,label:row.label,family:row.family,billingBasis:row.billing_basis,amountPaisa:row.amount_paisa,
 storageBytes:row.storage_bytes,photoCount:row.photo_count,trialDays:row.trial_days,reason:row.reason,recordedAt:row.recorded_at,
 currency:'INR',state:'private-draft',publicDisplay:false,liveCheckout:false,taxTreatment:null,hostingDays:null,guestAccessDays:null,retentionDays:null,seatCount:null}}
async function boundedBody(req){
 if((req.headers.get('content-type')||'').split(';')[0].toLowerCase()!=='application/json'||!req.body)return null;
 const reader=req.body.getReader(), decoder=new TextDecoder('utf-8',{fatal:true});let bytes=0,buf='';
 try {while(true){const {done,value}=await reader.read();if(done)break;bytes+=value.byteLength;if(bytes>4096){await reader.cancel();return null}buf+=decoder.decode(value,{stream:true})}
 return JSON.parse(buf+decoder.decode());} catch{return null} finally{reader.releaseLock()}
}
export async function handleNativePricing(request,env){
 const url=new URL(request.url);
 if(url.origin!=='https://operator.internal'||url.pathname!=='/native-pricing'||url.search||request.method!=='POST')return json({error:'not_found'},404);
 if(env.OPERATOR_NATIVE_PRICING_ENABLED!=='true'||!/^[A-Za-z0-9_-]{1,128}$/.test(env.OPERATOR_NATIVE_OWNER_ID||''))return deny();
 if(!env.DB?.batch)return json({error:'pricing_unavailable'},503);
 const b=await boundedBody(request),now=Date.now();
 if(!b||b.subject!==env.OPERATOR_NATIVE_OWNER_ID||!positive(b.issuedAt)||!positive(b.expiresAt)||b.issuedAt>now||b.expiresAt<=now||b.expiresAt-b.issuedAt>300000)return deny();
 const kind=b.action;
 const extra=kind==='catalogue'?[]:kind==='history'?['offerId','beforeRevision']:kind==='revise'?['offerId','expectedRevision','operation','reason','amountPaisa','storageBytes','photoCount','trialDays']:null;
 if(extra===null||!shape(b,[...baseKeys,...extra]))return json({error:'invalid_pricing_request'},400);
 if(kind!=='catalogue'&&!id(b.offerId))return json({error:'invalid_pricing_request'},400);
 if(kind==='history'&&!nullable(b.beforeRevision))return json({error:'invalid_pricing_request'},400);
 if(kind==='revise'&&(!positive(b.expectedRevision)||b.expectedRevision===Number.MAX_SAFE_INTEGER||!operation(b.operation)||!reasons.has(b.reason)||!Number.isSafeInteger(b.amountPaisa)||b.amountPaisa<0||![b.storageBytes,b.photoCount,b.trialDays].every(nullable)))return json({error:'invalid_pricing_request'},400);
 const scope=kind==='revise'?'pricing.edit':'pricing.read', bind=[b.subject,scope,b.issuedAt,b.issuedAt,b.expiresAt],db=env.DB;
 // Scope check, audit and read/write run as a single D1 batch. Failed audit causes rollback.
 const audit=db.prepare(`INSERT INTO operator_audit_log(event_type,actor_subject,target_subject,action,reason,recorded_at)
 SELECT 'authorize_allow',?,?,?, ?,? WHERE EXISTS (${grant})`).bind(b.subject,b.subject,scope,'native_pricing_'+kind,now,...bind);
 try{
   if(kind!=='revise'){
    const select=kind==='catalogue'
      ?db.prepare(`SELECT ${vcols} FROM operator_offer_draft_versions v WHERE v.revision=(SELECT MAX(w.revision) FROM operator_offer_draft_versions w WHERE w.offer_id=v.offer_id)
        AND EXISTS (${grant}) ORDER BY family, amount_paisa, offer_id`).bind(...bind)
      :db.prepare(`SELECT ${vcols} FROM operator_offer_draft_versions v WHERE v.offer_id=? AND (? IS NULL OR revision<?) AND EXISTS (${grant}) ORDER BY revision DESC LIMIT 51`).bind(b.offerId,b.beforeRevision,b.beforeRevision,...bind);
    const [a,r]=await db.batch([audit,select]);
    if(!a.success||!r.success)return json({error:'pricing_unavailable'},503);
    if(a.meta?.changes!==1)return deny();
    if(kind==='history'&&r.results.length===0&&b.beforeRevision===null)return json({error:'offer_not_found'},404);
    const rows=r.results.slice(0,50).map(present);
    return json({offers:rows,nextBeforeRevision:r.results.length>50?rows.at(-1).revision:null,state:'private-draft',checkoutEnabled:false});
   }
   const insert=db.prepare(`INSERT INTO operator_offer_draft_versions(offer_id,revision,label,family,billing_basis,amount_paisa,storage_bytes,photo_count,trial_days,actor_subject,reason,operation,recorded_at)
    SELECT v.offer_id,v.revision+1,v.label,v.family,v.billing_basis,?,?,?,?,?,?,?,?
    FROM operator_offer_draft_versions v WHERE v.offer_id=? AND v.revision=? AND v.revision=(SELECT MAX(w.revision) FROM operator_offer_draft_versions w WHERE w.offer_id=v.offer_id)
    AND (v.billing_basis='trial')=(?=0) AND (v.storage_bytes IS NULL)=(? IS NULL) AND (v.photo_count IS NULL)=(? IS NULL) AND (v.trial_days IS NULL)=(? IS NULL)
    AND NOT EXISTS (SELECT 1 FROM operator_offer_draft_versions WHERE operation=?)
    AND EXISTS (${grant})`).bind(b.amountPaisa,b.storageBytes,b.photoCount,b.trialDays,b.subject,b.reason,b.operation,now,b.offerId,b.expectedRevision,b.amountPaisa,b.storageBytes,b.photoCount,b.trialDays,b.operation,...bind);
   const select=db.prepare(`SELECT ${vcols},actor_subject FROM operator_offer_draft_versions WHERE operation=? AND EXISTS (${grant})`).bind(b.operation,...bind);
   const [a,w,r]=await db.batch([audit,insert,select]);
   if(!a.success||!w.success||!r.success)return json({error:'pricing_unavailable'},503);
   if(a.meta?.changes!==1)return deny();
   const saved=r.results[0];
   if(!saved||saved.actor_subject!==b.subject||saved.offer_id!==b.offerId||saved.revision!==b.expectedRevision+1||saved.reason!==b.reason||saved.amount_paisa!==b.amountPaisa||saved.storage_bytes!==b.storageBytes||saved.photo_count!==b.photoCount||saved.trial_days!==b.trialDays)
     return json({error:'conflict_or_unapproved_draft_fields'},409);
   if(!Number.isSafeInteger(w.meta?.changes)||w.meta.changes<0)return json({error:'pricing_unavailable'},503);
   const created=w.meta.changes>0; // D1 may count the atomic audit trigger alongside the version insert.
   return json({offer:present(saved),replayed:!created},created?201:200);
 }catch{return json({error:'pricing_unavailable'},503)}
}
