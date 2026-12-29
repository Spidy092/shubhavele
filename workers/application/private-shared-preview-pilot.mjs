// Unmounted private production team-sharing policy helper. No grant creation,
// storage, API, live flags or source integration. The controlling route must
// supply real native identity and perform the returned bindings' atomic fence.
const SUBJECT=/^[A-Za-z0-9_-]{16,128}$/;
const TOKEN=/^[A-Za-z0-9_-]{8,100}$/;
const MARKER='pilot-v1:';
const POLICY_FIELDS=['scope','recipientVerification','ownerCounts','pendingReserves','replacements','clock','replenish'];
const exact=(x,fields)=>x&&typeof x==='object'&&!Array.isArray(x)&&Object.keys(x).length===fields.length&&fields.every(k=>Object.hasOwn(x,k));
const subject=x=>typeof x==='string'&&SUBJECT.test(x);
const email=x=>typeof x==='string'&&x.length<=254&&x===x.trim().toLowerCase()&&/^\S+@[^\s@]+\.[^\s@]+$/.test(x)&&x.split('@').length===2;
const parsed=(x,max)=>{try{return typeof x==='string'&&x.length<=max?JSON.parse(x):null}catch{return null}};
const distinct=(xs,field)=>new Set(xs.map(x=>x[field])).size===xs.length;
function configured(env){
 if(env?.APP_ENV!=='production')return null;
 const policy=parsed(env.PRIVATE_SHARED_PREVIEW_PILOT_POLICY,1000);
 if(!exact(policy,POLICY_FIELDS)||!['account','preview'].includes(policy.scope)||policy.recipientVerification!=='verified-email'||
  typeof policy.ownerCounts!=='boolean'||policy.pendingReserves!==true||policy.replacements!==false||policy.clock!=='issuance'||policy.replenish!==false)return null;
 const issuers=parsed(env.PRIVATE_SHARED_PREVIEW_PILOT_ISSUER_IDS,2300);
 const recipients=parsed(env.PRIVATE_SHARED_PREVIEW_PILOT_RECIPIENTS,8192);
 if(!Array.isArray(issuers)||issuers.length<1||issuers.length>16||!issuers.every(subject)||new Set(issuers).size!==issuers.length)return null;
 if(!Array.isArray(recipients)||recipients.length>16||!recipients.every(x=>exact(x,['subject','email'])&&subject(x.subject)&&email(x.email))||
  !distinct(recipients,'subject')||!distinct(recipients,'email'))return null;
 return {policy,issuers:new Set(issuers),recipients};
}
const verified=x=>x?.emailVerified===true&&x?.membershipEmailVerified===true&&subject(x.id)&&email(x.email);
const invalid=()=>({kind:'invalid'});
const encoded=xs=>JSON.stringify(xs.map(x=>({v:1,subject:x.subject,email:x.email})));
export function privateSharedPreviewPilotKeys(raw){
 if(typeof raw!=='string'||!TOKEN.test(raw))return null;
 return {raw,marked:MARKER+raw};
}
// Same existing array column/length constraint. Version objects cannot satisfy
// an older reader's email-string includes check; marker disambiguates [].
export function classifyPrivateSharedPreviewRecipients(requestKey,stored){
 if(typeof requestKey!=='string')return invalid();
 const values=parsed(stored,4096);
 if(!Array.isArray(values)||values.length>3)return invalid();
 if(TOKEN.test(requestKey)){
  return values.every(x=>typeof x==='string')?{kind:'legacy',emails:values}:invalid();
 }
 if(!requestKey.startsWith(MARKER)||!TOKEN.test(requestKey.slice(MARKER.length))||
  !values.every(x=>exact(x,['v','subject','email'])&&x.v===1&&subject(x.subject)&&email(x.email))||
  !distinct(values,'subject')||!distinct(values,'email'))return invalid();
 return {kind:'pilot',bindings:values,emails:values.map(x=>x.email)};
}
async function exactUser(db,binding){
 // No arbitrary email lookup: roster supplied an immutable subject.
 const row=await db.prepare('SELECT id,email,emailVerified FROM user WHERE id=?').bind(binding.subject).first();
 return row?.id===binding.subject&&row.email===binding.email&&row.emailVerified===1;
}
// Scoped catalogue readiness only; no lookup for a signed-out/unlisted actor.
export async function privateSharedPreviewPilotIssuanceReady(env,identity){
 const cfg=configured(env);
 if(!cfg||env.SHARED_PREVIEW_POLICY!==undefined||env.PRIVATE_SHARED_PREVIEW_PILOT_ENABLED!=='true'||
  !verified(identity)||!cfg.issuers.has(identity.id))return false;
 try{return await exactUser(env.DB,{subject:identity.id,email:identity.email})}catch{return false}
}
// Returns input for subsequent atomic INSERT, never writes. Recheck every
// returned subject/email/verified pair in the same write as quota reservation.
// Caller must enforce exact row ownership, same-origin, actual native identity,
// raw+marked dual replay before write and serial slot/recipient-union policy.
export async function preparePrivateSharedPreviewPilotGrant(env,identity,{invitationId,rawKey,memberEmails}={}){
 const cfg=configured(env),keys=privateSharedPreviewPilotKeys(rawKey);
 if(!cfg||env.SHARED_PREVIEW_POLICY!==undefined||env.PRIVATE_SHARED_PREVIEW_PILOT_ENABLED!=='true'||!verified(identity)||!cfg.issuers.has(identity.id)||
  !keys||typeof invitationId!=='string'||!invitationId||!Array.isArray(memberEmails)||memberEmails.length>3)return null;
 const emails=memberEmails.map(x=>typeof x==='string'?x.trim().toLowerCase():'');
 if(!emails.every(email)||new Set(emails).size!==emails.length||emails.includes(identity.email)||
  emails.length+(cfg.policy.ownerCounts?1:0)>3)return null;
 emails.sort();
 const bindings=emails.map(e=>cfg.recipients.find(r=>r.email===e));
 if(bindings.some(x=>!x||x.subject===identity.id))return null;
 const issuer={subject:identity.id,email:identity.email};
 try{
  if(!await exactUser(env.DB,issuer))return null;
  for(const binding of bindings)if(!await exactUser(env.DB,binding))return null;
 }catch{return null}
 const recipients=encoded(bindings);
 const subjectBindings=[issuer,...bindings].map(x=>({subject:x.subject,email:x.email}));
 return {keys,policy:cfg.policy,emails,recipients,fingerprint:JSON.stringify([invitationId,emails]),subjectBindings};
}
// Preserve a same-key legacy receipt exactly, do not reissue or migrate it.
// New receipt must have same durable binding as the original request.
export function privateSharedPreviewPilotReplayMatches(row,prepared){
 if(!row||!prepared||row.fingerprint!==prepared.fingerprint)return false;
 const value=classifyPrivateSharedPreviewRecipients(row.request_key,row.recipients);
 if(row.request_key===prepared.keys.raw&&value.kind==='legacy')return JSON.stringify(value.emails)===JSON.stringify(prepared.emails);
 return row.request_key===prepared.keys.marked&&value.kind==='pilot'&&row.recipients===prepared.recipients;
}
// tri-state: 'legacy' leaves the existing legacy reader and policy untouched;
// 'allow'/'deny' apply ONLY to marked pilot grants. Disabling new issue while
// retaining reviewed roster/policy preserves valid frozen reads until expiry.
// This is recipient identity only, never a substitute for grant expiry,
// revocation, exact current owner/revision/media or fresh auth/storage recheck.
export function privateSharedPreviewPilotReadDecision(env,row,identity){
 const value=classifyPrivateSharedPreviewRecipients(row?.request_key,row?.recipients);
 if(value.kind==='legacy')return 'legacy';
 const cfg=configured(env);
 if(value.kind!=='pilot'||!cfg||!verified(identity)||!cfg.issuers.has(row.owner_id))return 'deny';
 // Require every stored binding still present, so roster changes cannot leave
 // a retired recipient in a valid pilot grant or admit a replacement account.
 if(value.bindings.some(b=>!cfg.recipients.some(r=>r.subject===b.subject&&r.email===b.email)))return 'deny';
 if(identity.id===row.owner_id)return 'allow';
 return value.bindings.some(b=>b.subject===identity.id&&b.email===identity.email)?'allow':'deny';
}
