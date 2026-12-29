// Private production pilot reservation writer. No standalone HTTP entry.
// The controlling route supplies current native session, owned row, existing
// freeze/renderer, and exact origin. No paid/public/provider behavior.
import {classifyPrivateSharedPreviewRecipients,preparePrivateSharedPreviewPilotGrant,privateSharedPreviewPilotReplayMatches} from './private-shared-preview-pilot.mjs';
const fail=(status,code)=>{throw Object.assign(Error(code),{status,code})};
const stmt=(env,sql,...args)=>env.DB.prepare(sql).bind(...args);
const liveSession=`EXISTS(SELECT 1 FROM session s JOIN user u ON u.id=s.userId
 WHERE s.id=? AND s.userId=? AND u.emailVerified=1
 AND (CASE WHEN typeof(s.expiresAt) IN ('integer','real') THEN s.expiresAt ELSE CAST(unixepoch(s.expiresAt,'subsec')*1000 AS INTEGER) END)>CAST(unixepoch('subsec')*1000 AS INTEGER))`;

async function sessionOwns(env,row,sessionId,owner){
 return !!(await stmt(env,`SELECT 1 AS ok FROM invitations i WHERE i.id=? AND i.owner_id=? AND ${liveSession}`,row.id,owner,sessionId,owner).first())?.ok;
}
async function existing(env,row,sessionId,owner,p){
 const list=(await stmt(env,`SELECT pg.* FROM preview_grants pg
 WHERE pg.owner_id=? AND pg.request_key IN (?,?)
 AND EXISTS(SELECT 1 FROM invitations i WHERE i.id=pg.invitation_id AND i.owner_id=pg.owner_id)
 AND ${liveSession}`,owner,p.keys.raw,p.keys.marked,sessionId,owner).all()).results;
 // Raw/marked ambiguity is never resolved by picking one.
 if(list.length>1)fail(409,'idempotency_key_reused');
 const prior=list[0];
 if(prior&&!privateSharedPreviewPilotReplayMatches(prior,p))fail(409,'idempotency_key_reused');
 return prior??null;
}
async function accountState(env,owner,p){
 const rows=(await stmt(env,'SELECT request_key,recipients FROM preview_grants WHERE owner_id=? ORDER BY slot',owner).all()).results;
 if(rows.length>=3)fail(409,'preview_allowance_exhausted');
 const emails=new Set(p.emails);
 for(const row of rows){
  const value=classifyPrivateSharedPreviewRecipients(row.request_key,row.recipients);
  if(value.kind==='invalid')fail(503,'preview_temporarily_unavailable');
  for(const email of value.emails)emails.add(email);
 }
 if(p.policy.scope==='account'&&emails.size>(p.policy.ownerCounts?2:3))fail(409,'member_limit');
 // Atomic reservation checks the exact observed row set, not just its count,
 // so a concurrent grant or changed encoding cannot bypass the email union.
 return {count:rows.length,snapshot:JSON.stringify(rows)};
}
const INSERT=`
 INSERT INTO preview_grants (id,owner_id,invitation_id,revision_id,request_key,fingerprint,slot,recipients,issued_at,expires_at,html_key)
 SELECT ?1,?2,?3,?4,?5,?6,slots.slot,?7,?8,?8+3600000,?9
 FROM (SELECT 1 slot UNION ALL SELECT 2 UNION ALL SELECT 3) slots
 WHERE NOT EXISTS(SELECT 1 FROM preview_grants p WHERE p.owner_id=?2 AND (p.slot=slots.slot OR p.request_key IN (?5,?14)))
 AND (SELECT count(*) FROM preview_grants p WHERE p.owner_id=?2)=?10
 AND NOT EXISTS(SELECT 1 FROM preview_grants p WHERE p.owner_id=?2 AND NOT EXISTS(
  SELECT 1 FROM json_each(?11) j WHERE json_extract(j.value,'$.request_key')=p.request_key AND json_extract(j.value,'$.recipients')=p.recipients))
 AND NOT EXISTS(SELECT 1 FROM json_each(?12) j WHERE NOT EXISTS(
  SELECT 1 FROM user u WHERE u.id=json_extract(j.value,'$.subject') AND u.email=json_extract(j.value,'$.email') COLLATE BINARY AND u.emailVerified=1))
 AND EXISTS(SELECT 1 FROM session s JOIN user u ON u.id=s.userId WHERE s.id=?13 AND s.userId=?2 AND u.emailVerified=1
  AND (CASE WHEN typeof(s.expiresAt) IN ('integer','real') THEN s.expiresAt ELSE CAST(unixepoch(s.expiresAt,'subsec')*1000 AS INTEGER) END)>CAST(unixepoch('subsec')*1000 AS INTEGER))
 AND EXISTS(SELECT 1 FROM invitations i JOIN revisions r ON r.invitation_id=i.id WHERE i.id=?3 AND i.owner_id=?2 AND r.id=?4)
 ORDER BY slots.slot LIMIT 1`;

export async function issuePrivateSharedPreviewPilot(env,row,identity,input,{sessionId,freeze,render,now,uuid}){
 const owner=identity?.id;
 if(!sessionId||row.owner_id!==owner||typeof freeze!=='function'||typeof render!=='function')fail(403,'preview_policy_pending');
 const prepare=()=>preparePrivateSharedPreviewPilotGrant(env,identity,{invitationId:row.id,rawKey:input.idempotencyKey,memberEmails:input.memberEmails??[]});
 const p=await prepare();
 if(!p)fail(503,'preview_policy_pending');
 const ensureSession=async()=>{if(!await sessionOwns(env,row,sessionId,owner))fail(401,'verified_sign_in_required')};
 await ensureSession();
 const prior=await existing(env,row,sessionId,owner,p);
 await ensureSession();
 if(prior)return prior;
 await accountState(env,owner,p);
 const revision=await freeze(env,row),id=uuid(),htmlKey='previews/'+id+'/index.html';
 const doc=render(JSON.parse(revision.snapshot),id);
 if(new TextEncoder().encode(doc).byteLength>400000)fail(413,'preview_too_large');
 // The object is private and unreachable without the durable grant row.
 await env.DRAFTS.put(htmlKey,doc,{httpMetadata:{contentType:'text/html; charset=utf-8',cacheControl:'private, no-store'}});
 let cleanupSafe=true;
 try{
  for(let attempt=0;attempt<4;attempt++){
   await ensureSession();
   const recovered=await existing(env,row,sessionId,owner,p);
   await ensureSession();
   if(recovered)return recovered;
   const observed=await accountState(env,owner,p);
   // Detect any subject reassignment before reservation, and require the
   // same bindings again inside the actual INSERT transaction.
   const current=await prepare();
   if(!current||current.recipients!==p.recipients||JSON.stringify(current.subjectBindings)!==JSON.stringify(p.subjectBindings)||
    JSON.stringify(current.policy)!==JSON.stringify(p.policy))fail(503,'preview_policy_pending');
   const issued=now();
   let result;
   try{result=await stmt(env,INSERT,id,owner,row.id,revision.id,p.keys.marked,p.fingerprint,p.recipients,issued,htmlKey,
    observed.count,observed.snapshot,JSON.stringify(p.subjectBindings),sessionId,p.keys.raw).run()}
   catch{
    // A transport failure can be an acknowledged-late commit. Never delete
    // a potentially referenced object; require recovery with the same key.
    cleanupSafe=false;
    fail(503,'preview_retry_same_key');
   }
   const changes=result?.meta?.changes;
   if(changes===1)cleanupSafe=false;
   else if(changes!==0){cleanupSafe=false;fail(503,'preview_retry_same_key')}
   const exact=await existing(env,row,sessionId,owner,p);
   await ensureSession();
   if(exact){
    if(exact.id===id)cleanupSafe=false;
    return exact;
   }
   if(changes===1)fail(503,'preview_retry_same_key');
   // Snapshot or immutable membership/session moved before INSERT; recheck
   // rather than creating another grant or allocating a fourth slot.
  }
  fail(503,'preview_retry_same_key');
 }finally{
  if(cleanupSafe)await env.DRAFTS.delete(htmlKey).catch(()=>{});
 }
}
