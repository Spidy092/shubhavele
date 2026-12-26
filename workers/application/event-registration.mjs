// Fictional data-only engineering contract. Caller supplies trusted coherent
// current policy and owner/opaque attendee scope; this module is NOT an auth
// adapter, actual checkout, admission, capture, refund, or published capability.
const fail=(status,code)=>{throw Object.assign(new Error(code),{status,code});};
const stmt=(db,sql,...v)=>db.prepare(sql).bind(...v);
const exact=(v,keys)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k));
const positive=n=>Number.isSafeInteger(n)&&n>0;
const zero=n=>Number.isSafeInteger(n)&&n>=0;
const time=n=>zero(n)&&Number.isFinite(new Date(n).getTime());
const opaque=n=>typeof n==='string'&&/^[A-Za-z0-9_-]{1,128}$/.test(n);
const uuid=n=>typeof n==='string'&&/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/.test(n);
const intent=n=>typeof n==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(n);
const digest=async v=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(v)))),b=>b.toString(16).padStart(2,'0')).join('');
const clock="CAST(unixepoch('subsec')*1000 AS INTEGER)";
const MAX=BigInt(Number.MAX_SAFE_INTEGER);
const feePayer=v=>v==='attendee'||v==='organizer';
const feeBasis=v=>v==='per_ticket'||v==='per_registration';
function policyValues(p,now){
 const keys=['enabled','revision','recordedAt','observedAt','currency','precision','minTicketMinor','maxTicketMinor','maxFeeMinor','maxCapacity','maxQuantity','maxReservationTtlMs'];
 if(!exact(p,keys)||p.enabled!==true||!positive(p.revision)||!time(p.recordedAt)||!time(p.observedAt)||p.recordedAt>p.observedAt||p.observedAt>now||
    p.currency!=='INR'||p.precision!==2||!positive(p.minTicketMinor)||!positive(p.maxTicketMinor)||p.minTicketMinor>p.maxTicketMinor||
    !zero(p.maxFeeMinor)||!positive(p.maxCapacity)||!positive(p.maxQuantity)||p.maxQuantity>p.maxCapacity||!positive(p.maxReservationTtlMs)||p.maxReservationTtlMs>8640000000000000)
  fail(503,'registration_unavailable');
 return keys.filter(k=>k!=='observedAt').map(k=>p[k]);
}
function scopeValues(s){
 if(!exact(s,['ownerId','invitationId','eventKey','attendeeScope'])||!opaque(s.ownerId)||!uuid(s.invitationId)||!opaque(s.eventKey)||!opaque(s.attendeeScope))fail(400,'invalid_registration_scope');
 return [s.invitationId,s.eventKey,s.ownerId];
}
async function currentOwner(db,s){
 if(!await stmt(db,'SELECT 1 AS ok FROM invitations WHERE id=? AND owner_id=?',s.invitationId,s.ownerId).first())fail(404,'registration_not_found');
}
async function currentOffer(db,s){
 const row=await stmt(db,`SELECT o.* FROM event_registration_offer_versions o JOIN invitations i ON i.id=o.invitation_id AND i.owner_id=o.owner_id
  WHERE o.invitation_id=? AND o.event_key=? AND o.owner_id=? AND o.revision=(SELECT max(v.revision) FROM event_registration_offer_versions v WHERE v.invitation_id=o.invitation_id AND v.event_key=o.event_key)`,...scopeValues(s)).first();
 if(!row||row.enabled!==1)fail(503,'registration_unavailable');
 return row;
}
function exactTotals(o,p,q){
 if(o.currency!==p.currency||o.precision!==p.precision||!positive(o.revision)||!positive(o.ticket_minor)||o.ticket_minor<p.minTicketMinor||o.ticket_minor>p.maxTicketMinor||
    !zero(o.fee_minor)||o.fee_minor>p.maxFeeMinor||!feePayer(o.fee_payer)||!feeBasis(o.fee_basis)||
    !positive(o.capacity)||o.capacity>p.maxCapacity||!positive(o.quantity_limit)||o.quantity_limit>o.capacity||o.quantity_limit>p.maxQuantity||
    !positive(o.reservation_ttl_ms)||o.reservation_ttl_ms>p.maxReservationTtlMs)fail(503,'registration_unavailable');
 if(!positive(q)||q>o.quantity_limit)fail(400,'registration_quantity_unavailable');
 const ticket=BigInt(o.ticket_minor)*BigInt(q),fee=BigInt(o.fee_minor)*BigInt(o.fee_basis==='per_ticket'?q:1),payable=ticket+(o.fee_payer==='attendee'?fee:0n);
 if(ticket>MAX||fee>MAX||payable>MAX)fail(503,'registration_unavailable');
 return {ticketSubtotalMinor:Number(ticket),feeTotalMinor:Number(fee),feePayer:o.fee_payer,feeBasis:o.fee_basis,guestPayableMinor:Number(payable)};
}
async function quote(db,scope,policy,quantity,options){
 if(options?.localEnabled!==true||!db)fail(503,'registration_unavailable');
 const p=policyValues(policy,Date.now());await currentOwner(db,scope);
 const o=await currentOffer(db,scope),totals=exactTotals(o,policy,quantity);
 const quoteRef=await digest(['event-registration:v1',scope.ownerId,scope.invitationId,scope.eventKey,scope.attendeeScope,o.revision,o.ticket_minor,o.fee_minor,o.fee_payer,o.fee_basis,o.capacity,o.quantity_limit,o.reservation_ttl_ms,p,quantity]);
 return {o,dto:{offerRevision:o.revision,quoteRef,quantity,currency:o.currency,precision:o.precision,...totals,reservationTtlMs:o.reservation_ttl_ms,admission:false}};
}
export async function readEventRegistrationQuote(db,input,options={}){
 if(!exact(input,['scope','policy','quantity']))fail(400,'invalid_registration_request');
 const {scope,policy,quantity}=input;scopeValues(scope);
 const result=await quote(db,scope,policy,quantity,options);
 await currentOwner(db,scope);
 const latest=await currentOffer(db,scope);
 if(latest.revision!==result.o.revision)fail(409,'registration_quote_changed');
 return result.dto;
}
function receipt(r,replayed){
 return {reservationId:r.reservation_id,offerRevision:r.offer_revision,quantity:r.quantity,currency:r.currency,precision:r.precision,ticketSubtotalMinor:r.ticket_subtotal_minor,feeTotalMinor:r.fee_total_minor,feePayer:r.fee_payer,feeBasis:r.fee_basis,guestPayableMinor:r.guest_payable_minor,createdAt:r.created_at,expiresAt:r.expires_at,state:r.expires_at>Date.now()?'held':'expired',admission:false,replayed};
}
async function priorReceipt(db,s,id,ref,revision,q){
 const r=await stmt(db,`SELECT r.* FROM event_registration_reservations r JOIN invitations i ON i.id=r.invitation_id AND i.owner_id=r.owner_id
  WHERE r.invitation_id=? AND r.event_key=? AND r.owner_id=? AND r.attendee_scope=? AND r.intent_id=?`,...scopeValues(s),s.attendeeScope,id).first();
 if(!r)return null;
 if(r.quote_ref!==ref||r.offer_revision!==revision||r.quantity!==q)fail(409,'registration_intent_conflict');
 return r;
}
export async function reserveEventRegistration(db,input,options={}){
 if(!exact(input,['scope','policy','quantity','offerRevision','quoteRef','intentId']))fail(400,'invalid_registration_request');
 const {scope,policy,quantity,offerRevision,quoteRef,intentId}=input;
 if(options?.localEnabled!==true||!db)fail(503,'registration_unavailable');
 scopeValues(scope);policyValues(policy,Date.now());
 if(!intent(intentId)||!positive(quantity)||!positive(offerRevision)||typeof quoteRef!=='string'||! /^[a-f0-9]{64}$/.test(quoteRef))fail(400,'invalid_registration_intent');
 await currentOwner(db,scope);
 const prior=await priorReceipt(db,scope,intentId,quoteRef,offerRevision,quantity);if(prior)return receipt(prior,true);
 const {o,dto}=await quote(db,scope,policy,quantity,options);
 if(dto.offerRevision!==offerRevision||dto.quoteRef!==quoteRef)fail(409,'registration_quote_changed');
 const newId=crypto.randomUUID();
 // Sum across *all* offer revisions for this same event scope. Expiry frees
 // only these fictional unpaid holds; no captured/admitted state exists.
 // The current offer and invitation owner are rechecked inside the single
 // D1 statement. The trusted policy is caller's verified current observation,
 // not a private settings read and not an independently authorized grant.
 const written=await stmt(db,`INSERT INTO event_registration_reservations
  (reservation_id,invitation_id,owner_id,event_key,attendee_scope,intent_id,offer_revision,quote_ref,quantity,currency,precision,ticket_subtotal_minor,fee_total_minor,fee_payer,fee_basis,guest_payable_minor,created_at,expires_at)
  SELECT ?,o.invitation_id,o.owner_id,o.event_key,?,?,o.revision,?,?,o.currency,o.precision,?,?,o.fee_payer,o.fee_basis,?,${clock},${clock}+o.reservation_ttl_ms
  FROM event_registration_offer_versions o JOIN invitations i ON i.id=o.invitation_id AND i.owner_id=o.owner_id
  WHERE o.invitation_id=? AND o.event_key=? AND o.owner_id=? AND o.revision=? AND o.enabled=1
  AND o.revision=(SELECT max(v.revision) FROM event_registration_offer_versions v WHERE v.invitation_id=o.invitation_id AND v.event_key=o.event_key)
  AND o.capacity=? AND o.quantity_limit=? AND o.reservation_ttl_ms=? AND o.ticket_minor=? AND o.fee_minor=? AND o.fee_payer=? AND o.fee_basis=? AND o.currency=? AND o.precision=?
  AND ${clock}+o.reservation_ttl_ms<=8640000000000000
  AND NOT EXISTS(SELECT 1 FROM event_registration_reservations r WHERE r.invitation_id=o.invitation_id AND r.event_key=o.event_key AND r.attendee_scope=? AND r.intent_id=?)
  AND o.capacity-COALESCE((SELECT sum(r.quantity) FROM event_registration_reservations r WHERE r.invitation_id=o.invitation_id AND r.event_key=o.event_key AND r.expires_at>${clock}),0)>=?
  RETURNING *`,newId,scope.attendeeScope,intentId,quoteRef,quantity,dto.ticketSubtotalMinor,dto.feeTotalMinor,dto.guestPayableMinor,
  ...scopeValues(scope),o.revision,o.capacity,o.quantity_limit,o.reservation_ttl_ms,o.ticket_minor,o.fee_minor,o.fee_payer,o.fee_basis,o.currency,o.precision,
  scope.attendeeScope,intentId,quantity).first();
 if(written)return receipt(written,false);
 await currentOwner(db,scope);
 const won=await priorReceipt(db,scope,intentId,quoteRef,offerRevision,quantity);if(won)return receipt(won,true);
 const latest=await quote(db,scope,policy,quantity,options);
 if(latest.dto.quoteRef!==quoteRef)fail(409,'registration_quote_changed');
 fail(409,'registration_capacity_unavailable');
}
