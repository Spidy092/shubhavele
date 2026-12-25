// Same-APP-D1 authority. Only internal application callers may supply server-resolved proof; never a public route.
const json=(data,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','X-Robots-Tag':'noindex, nofollow, noarchive','Referrer-Policy':'no-referrer'}});
const deny=()=>json({error:'pricing_scope_required'},403);
const shape=(o,keys)=>o!==null&&typeof o==='object'&&!Array.isArray(o)&&Object.keys(o).length===keys.length&&keys.every(k=>Object.hasOwn(o,k));
const id=x=>typeof x==='string'&&/^[a-z0-9][a-z0-9-]{0,46}$/.test(x);
const operation=x=>typeof x==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(x);
const positive=x=>Number.isSafeInteger(x)&&x>0;
const nullable=x=>x===null||positive(x);
const reasons=new Set(['market-review','owner-adjustment','correction']);
// The same D1 statement checks the actual native MFA receipt and separate pricing scope.
// Check at D1 execution time too; a queued request must never write under an expired proof.
const grant=`SELECT 1 FROM operator_native_proof p JOIN operator_native_subject o ON o.user_id=p.user_id AND o.epoch=p.epoch
 JOIN session s ON s.id=p.session_id AND s.userId=o.user_id JOIN user u ON u.id=o.user_id JOIN twoFactor t ON t.userId=u.id
 JOIN operator_native_pricing_scopes g ON g.subject=o.user_id
 WHERE o.user_id=? AND g.action=? AND p.session_id=? AND p.issued_ms=? AND p.expires_ms=? AND o.active=1
 AND u.emailVerified=1 AND u.twoFactorEnabled=1 AND t.verified=1
 AND p.issued_ms<=CAST(unixepoch('subsec')*1000 AS INTEGER)
 AND p.expires_ms>CAST(unixepoch('subsec')*1000 AS INTEGER)
 AND (CASE typeof(s.expiresAt) WHEN 'integer' THEN s.expiresAt WHEN 'text' THEN CAST(unixepoch(s.expiresAt,'subsec')*1000 AS INTEGER) ELSE NULL END)>CAST(unixepoch('subsec')*1000 AS INTEGER)
 AND g.granted_at<=p.issued_ms AND g.revoked_at IS NULL`;
const baseKeys=['action'];
const vcols='offer_id,revision,label,family,billing_basis,amount_paisa,storage_bytes,photo_count,trial_days,reason,recorded_at';
function present(row){return {id:row.offer_id,revision:row.revision,label:row.label,family:row.family,billingBasis:row.billing_basis,amountPaisa:row.amount_paisa,
 storageBytes:row.storage_bytes,photoCount:row.photo_count,trialDays:row.trial_days,reason:row.reason,recordedAt:row.recorded_at,
 currency:'INR',state:'private-draft',publicDisplay:false,liveCheckout:false,taxTreatment:null,hostingDays:null,guestAccessDays:null,retentionDays:null,seatCount:null}}
export async function executeNativePricing(env,proof,b){
 if(env.OPERATOR_PRICING_UI_ENABLED!=='true'||env.OPERATOR_TOTP_ENABLED!=='true'||env.OPERATOR_MFA_MODE!=='native-owner'||!/^[A-Za-z0-9_-]{1,128}$/.test(env.OPERATOR_TOTP_OWNER_ID||''))return deny();
 if(!env.DB?.batch)return json({error:'pricing_unavailable'},503);
 const now=Date.now();
 if(!proof||proof.subject!==env.OPERATOR_TOTP_OWNER_ID||typeof proof.sessionId!=='string'||proof.sessionId.length===0||proof.sessionId.length>128
 ||!positive(proof.issuedAt)||!positive(proof.expiresAt)||proof.issuedAt>now||proof.expiresAt<=now||proof.expiresAt-proof.issuedAt>300000)return deny();
 const kind=b?.action;
 const extra=kind==='catalogue'?[]:kind==='history'?['offerId','beforeRevision']:kind==='revise'?['offerId','expectedRevision','operation','reason','amountPaisa','storageBytes','photoCount','trialDays']:null;
 if(extra===null||!shape(b,[...baseKeys,...extra]))return json({error:'invalid_pricing_request'},400);
 if(kind!=='catalogue'&&!id(b.offerId))return json({error:'invalid_pricing_request'},400);
 if(kind==='history'&&!nullable(b.beforeRevision))return json({error:'invalid_pricing_request'},400);
 if(kind==='revise'&&(!positive(b.expectedRevision)||b.expectedRevision===Number.MAX_SAFE_INTEGER||!operation(b.operation)||!reasons.has(b.reason)||!Number.isSafeInteger(b.amountPaisa)||b.amountPaisa<0||![b.storageBytes,b.photoCount,b.trialDays].every(nullable)))return json({error:'invalid_pricing_request'},400);
 const scope=kind==='revise'?'pricing.edit':'pricing.read', bind=[proof.subject,scope,proof.sessionId,proof.issuedAt,proof.expiresAt],db=env.DB;
 // Scope check, audit and read/write run as a single D1 batch. Failed audit causes rollback.
 const audit=db.prepare(`INSERT INTO operator_native_pricing_audit(event_type,actor_subject,target_subject,action,reason,recorded_at)
 SELECT 'authorize_allow',?,?,?, ?,? WHERE EXISTS (${grant})`).bind(proof.subject,proof.subject,scope,'native_pricing_'+kind,now,...bind);
 try{
   if(kind!=='revise'){
    const select=kind==='catalogue'
      ?db.prepare(`SELECT ${vcols} FROM operator_native_price_versions v WHERE v.revision=(SELECT MAX(w.revision) FROM operator_native_price_versions w WHERE w.offer_id=v.offer_id)
        AND EXISTS (${grant}) ORDER BY family, amount_paisa, offer_id`).bind(...bind)
      :db.prepare(`SELECT ${vcols} FROM operator_native_price_versions v WHERE v.offer_id=? AND (? IS NULL OR revision<?) AND EXISTS (${grant}) ORDER BY revision DESC LIMIT 51`).bind(b.offerId,b.beforeRevision,b.beforeRevision,...bind);
    // A read may describe the *current* edit affordance using the
    // identical native proof/grant predicate. It never delegates or changes a
    // scope, and revise still checks pricing.edit in its own write transaction.
    const capability=db.prepare(`SELECT EXISTS (${grant}) AS can_edit WHERE EXISTS (${grant})`)
      .bind(proof.subject,'pricing.edit',proof.sessionId,proof.issuedAt,proof.expiresAt,...bind);
    const [a,r,c]=await db.batch([audit,select,capability]);
    if(!a.success||!r.success||!c.success)return json({error:'pricing_unavailable'},503);
    if(a.meta?.changes!==1||c.results.length!==1)return deny();
    const editCapability=c.results[0].can_edit;
    if(editCapability!==0&&editCapability!==1)return json({error:'pricing_unavailable'},503);
    if(kind==='history'&&r.results.length===0&&b.beforeRevision===null)return json({error:'offer_not_found'},404);
    const rows=r.results.slice(0,50).map(present);
    return json({offers:rows,nextBeforeRevision:r.results.length>50?rows.at(-1).revision:null,state:'private-draft',checkoutEnabled:false,
      canEditDrafts:editCapability===1});
   }
   const insert=db.prepare(`INSERT INTO operator_native_price_versions(offer_id,revision,label,family,billing_basis,amount_paisa,storage_bytes,photo_count,trial_days,actor_subject,reason,operation,recorded_at)
    SELECT v.offer_id,v.revision+1,v.label,v.family,v.billing_basis,?,?,?,?,?,?,?,?
    FROM operator_native_price_versions v WHERE v.offer_id=? AND v.revision=? AND v.revision=(SELECT MAX(w.revision) FROM operator_native_price_versions w WHERE w.offer_id=v.offer_id)
    AND (v.billing_basis='trial')=(?=0) AND (v.storage_bytes IS NULL)=(? IS NULL) AND (v.photo_count IS NULL)=(? IS NULL) AND (v.trial_days IS NULL)=(? IS NULL)
    AND NOT EXISTS (SELECT 1 FROM operator_native_price_versions WHERE operation=?)
    AND EXISTS (${grant})`).bind(b.amountPaisa,b.storageBytes,b.photoCount,b.trialDays,proof.subject,b.reason,b.operation,now,b.offerId,b.expectedRevision,b.amountPaisa,b.storageBytes,b.photoCount,b.trialDays,b.operation,...bind);
   const select=db.prepare(`SELECT ${vcols},actor_subject FROM operator_native_price_versions WHERE operation=? AND EXISTS (${grant})`).bind(b.operation,...bind);
   const [a,w,r]=await db.batch([audit,insert,select]);
   if(!a.success||!w.success||!r.success)return json({error:'pricing_unavailable'},503);
   if(a.meta?.changes!==1)return deny();
   const saved=r.results[0];
   if(!saved||saved.actor_subject!==proof.subject||saved.offer_id!==b.offerId||saved.revision!==b.expectedRevision+1||saved.reason!==b.reason||saved.amount_paisa!==b.amountPaisa||saved.storage_bytes!==b.storageBytes||saved.photo_count!==b.photoCount||saved.trial_days!==b.trialDays)
     return json({error:'conflict_or_unapproved_draft_fields'},409);
   if(!Number.isSafeInteger(w.meta?.changes)||w.meta.changes<0)return json({error:'pricing_unavailable'},503);
   const created=w.meta.changes>0; // D1 may count the atomic audit trigger alongside the version insert.
   return json({offer:present(saved),replayed:!created},created?201:200);
 }catch{return json({error:'pricing_unavailable'},503)}
}
