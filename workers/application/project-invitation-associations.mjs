// Canonical application-side relationship data. Trusted existing verified actor
// and fresh Studio owner-directory scope are caller obligations; their shaped
// metadata below is NOT identity/consent/permission verification or a grant.
// Unmounted until the approved private Studio service and ordinary app entry exist.
const id=x=>typeof x==='string'&&/^[A-Za-z0-9_-]{1,128}$/.test(x);
const time=x=>Number.isSafeInteger(x)&&x>=0&&Number.isFinite(new Date(x).getTime());
const shape=(x,keys)=>x!==null&&typeof x==='object'&&!Array.isArray(x)&&
 Object.keys(x).length===keys.length&&keys.every(k=>Object.hasOwn(x,k));
const scopeKeys=['studioId','clientId','projectId'];
const scopeValid=(s,now)=>shape(s,['ok',...scopeKeys,'scopeKind','observedAt'])&&s.ok===true&&
 s.scopeKind==='owner-directory-record'&&scopeKeys.every(k=>id(s[k]))&&time(s.observedAt)&&s.observedAt<=now;
const invalid=()=>({ok:false,error:'invalid_relationship_receipt'});
const conflict=()=>({ok:false,error:'relationship_receipt_conflict'});
const requestDto=r=>({requestId:r.id,studioId:r.studio_id,clientId:r.client_id,projectId:r.project_id,
 intentKey:r.intent_key,requestedBy:r.requested_by,scopeObservedAt:r.scope_observed_at,createdAt:r.created_at});
const eventDto=r=>({requestId:r.request_id,eventRef:r.event_ref,previousEventRef:r.previous_event_ref,state:r.state,
 actorSubject:r.actor_subject,actorKind:r.actor_kind,invitationId:r.invitation_id,customerSubject:r.customer_subject,
 scopeObservedAt:r.scope_observed_at,recordedAt:r.recorded_at});
const checked=(r)=>{if(!r.success)throw Error('relationship_receipt_unavailable');return r;};

export async function requestProjectInvitationAssociation(db,input,now=Date.now()){
 if(!shape(input,['verifiedStudioSubject','intentKey','scope'])||!id(input.verifiedStudioSubject)||!id(input.intentKey)||
   !time(now)||!scopeValid(input.scope,now))return invalid();
 const {verifiedStudioSubject,intentKey,scope}=input,{studioId,clientId,projectId,observedAt}=scope;
 const requestId=crypto.randomUUID();
 const [write,read]=await db.batch([
  db.prepare(`INSERT INTO project_invitation_requests
   (id,studio_id,client_id,project_id,intent_key,requested_by,scope_observed_at,created_at)
   SELECT ?,?,?,?,?,?,?,? WHERE NOT EXISTS(SELECT 1 FROM project_invitation_requests
    WHERE studio_id=? AND client_id=? AND project_id=? AND intent_key=?)`)
   .bind(requestId,studioId,clientId,projectId,intentKey,verifiedStudioSubject,observedAt,now,studioId,clientId,projectId,intentKey),
  db.prepare(`SELECT * FROM project_invitation_requests WHERE studio_id=? AND client_id=? AND project_id=? AND intent_key=?`)
   .bind(studioId,clientId,projectId,intentKey),
 ]);
 checked(write);checked(read);
 if(![0,1].includes(write.meta?.changes)||read.results.length!==1)throw Error('relationship_receipt_unavailable');
 const record=requestDto(read.results[0]);
 if(record.requestedBy!==verifiedStudioSubject)return conflict();
 return {ok:true,replayed:write.meta.changes===0,record};
}

// Known original creation receipt only. Trusted caller independently
// verifies the current Studio owner and exact tuple on each read. Never
// list requests, read event/current-link state or infer a new authority.
export async function readOriginalUnlinkedProjectInvitationReceipt(db,input,now=Date.now()){
 if(!shape(input,['verifiedStudioSubject','requestId','scope'])||!id(input.verifiedStudioSubject)||!id(input.requestId)||
   !time(now)||!scopeValid(input.scope,now))return invalid();
 const {verifiedStudioSubject,requestId,scope}=input;
 const {studioId,clientId,projectId,observedAt}=scope;
 const row=await db.prepare(`SELECT id,created_at FROM project_invitation_requests
   WHERE id=? AND studio_id=? AND client_id=? AND project_id=? AND requested_by=? AND created_at<=?`)
  .bind(requestId,studioId,clientId,projectId,verifiedStudioSubject,observedAt).first();
 if(!row||row.id!==requestId||!time(row.created_at)||row.created_at>observedAt)return invalid();
 return {ok:true,receipt:{requestId:row.id,initialState:'unlinked',createdAt:row.created_at}};
}

const eventKeys=['requestId','eventRef','previousEventRef','state','verifiedSubject','actorKind','invitationId','customerSubject','scope'];
// Internal supplied event facts only. Customer-approval caller first verifies
// active session and explicit choice. Studio caller separately resolves current
// scope. The DB enforces invitation's actual current owner for owner-dependent
// states, not the existence/authenticity of an outside verified session.
export async function appendProjectInvitationAssociationEvent(db,input,now=Date.now()){
 if(!shape(input,eventKeys)||!time(now)||!id(input.requestId)||!id(input.eventRef)||
  !(input.previousEventRef===null||id(input.previousEventRef))||input.previousEventRef===input.eventRef||
  !id(input.verifiedSubject)||!['studio','customer'].includes(input.actorKind)||
  !['customer_approved','linked','rejected','canceled','withdrawn'].includes(input.state)||
  !(input.invitationId===null||id(input.invitationId))||!(input.customerSubject===null||id(input.customerSubject))||
  (input.invitationId===null)!==(input.customerSubject===null)||
  (input.actorKind==='studio'?!scopeValid(input.scope,now):input.scope!==null)||
  (input.actorKind==='customer'&&input.customerSubject!==input.verifiedSubject))return invalid();
 const {requestId,eventRef,previousEventRef,state,verifiedSubject,actorKind,invitationId,customerSubject,scope}=input;
 const relation=scope||{studioId:null,clientId:null,projectId:null,observedAt:null};
 // One append-only chain. A stable exact repeat returns its original receipt,
 // not the latest status. Changed receipt payload conflicts; no rewrite.
 // A linked tuple is unique only while linked, across independent requests.
 const [write,read]=await db.batch([
  db.prepare(`INSERT INTO project_invitation_events
   (request_id,event_ref,previous_event_ref,sequence,state,actor_subject,actor_kind,invitation_id,customer_subject,scope_observed_at,recorded_at)
   SELECT r.id,?,?,COALESCE(p.sequence,0)+1,?,?,?,?,?,?,?
   FROM project_invitation_requests r
   LEFT JOIN project_invitation_events p ON p.request_id=r.id AND p.event_ref=?
   WHERE r.id=? AND r.created_at<=?
   AND NOT EXISTS(SELECT 1 FROM project_invitation_events e WHERE e.request_id=r.id AND e.event_ref=?)
   AND NOT EXISTS(SELECT 1 FROM project_invitation_events e WHERE e.request_id=r.id AND e.sequence>COALESCE(p.sequence,0))
   AND ((? IS NULL AND p.event_ref IS NULL) OR (? IS NOT NULL AND p.event_ref IS NOT NULL AND p.recorded_at<=?))
   AND (?='customer' OR (r.studio_id=? AND r.client_id=? AND r.project_id=? AND ?>=r.created_at))
   AND (
    (?='customer_approved' AND ?='customer' AND p.event_ref IS NULL AND ? IS NOT NULL)
    OR (?='canceled' AND ?='studio' AND p.event_ref IS NULL AND ? IS NULL)
    OR (? IN ('linked','rejected') AND ?='studio' AND p.state='customer_approved' AND p.invitation_id=? AND p.customer_subject=? AND ?>=p.recorded_at)
    OR (?='withdrawn' AND ((?='customer' AND p.state IN ('customer_approved','linked')) OR (?='studio' AND p.state='linked' AND ?>=p.recorded_at))
      AND p.invitation_id=? AND p.customer_subject=?)
   )
   AND ((? NOT IN ('customer_approved','linked') AND ?<>'customer') OR
     EXISTS(SELECT 1 FROM invitations i WHERE i.id=? AND i.owner_id=?))
   AND (?<>'linked' OR NOT EXISTS(
     SELECT 1 FROM project_invitation_events e JOIN project_invitation_requests q ON q.id=e.request_id
     WHERE q.studio_id=r.studio_id AND q.client_id=r.client_id AND q.project_id=r.project_id
       AND e.invitation_id=? AND e.state='linked'
       AND NOT EXISTS(SELECT 1 FROM project_invitation_events later WHERE later.request_id=e.request_id AND later.sequence>e.sequence)
   ))`)
  .bind(eventRef,previousEventRef,state,verifiedSubject,actorKind,invitationId,customerSubject,relation.observedAt,now,
    previousEventRef,requestId,now,eventRef,previousEventRef,previousEventRef,now,
    actorKind,relation.studioId,relation.clientId,relation.projectId,relation.observedAt,
    state,actorKind,invitationId,state,actorKind,invitationId,
    state,actorKind,invitationId,customerSubject,relation.observedAt,
    state,actorKind,actorKind,relation.observedAt,invitationId,customerSubject,
    state,actorKind,invitationId,customerSubject,state,invitationId),
  db.prepare(`SELECT e.* FROM project_invitation_events e JOIN project_invitation_requests r ON r.id=e.request_id
   WHERE e.request_id=? AND e.event_ref=? AND (?='customer' OR (r.studio_id=? AND r.client_id=? AND r.project_id=?))`)
   .bind(requestId,eventRef,actorKind,relation.studioId,relation.clientId,relation.projectId),
 ]);
 checked(write);checked(read);
 if(![0,1].includes(write.meta?.changes)||read.results.length>1)throw Error('relationship_receipt_unavailable');
 if(!read.results.length)return conflict();
 const event=eventDto(read.results[0]);
 if(event.previousEventRef!==previousEventRef||event.state!==state||event.actorSubject!==verifiedSubject||
   event.actorKind!==actorKind||event.invitationId!==invitationId||event.customerSubject!==customerSubject)return conflict();
 return {ok:true,replayed:write.meta.changes===0,event};
}

// Current relation projection only after a separately trusted fresh Studio
// scope supplied. Current invitation ownership and latest relation are checked
// in one DB query. Never use this as permission or a customer review grant.
export async function listCurrentProjectInvitationAssociations(db,input,now=Date.now()){
 if(!shape(input,['verifiedStudioSubject','scope'])||!id(input.verifiedStudioSubject)||!time(now)||!scopeValid(input.scope,now))return invalid();
 const {studioId,clientId,projectId,observedAt}=input.scope;
 const r=checked(await db.prepare(`SELECT q.id AS request_id,e.invitation_id,e.recorded_at
  FROM project_invitation_requests q JOIN project_invitation_events e ON e.request_id=q.id
  JOIN invitations i ON i.id=e.invitation_id AND i.owner_id=e.customer_subject
  WHERE q.studio_id=? AND q.client_id=? AND q.project_id=? AND e.state='linked' AND e.recorded_at<=?
   AND NOT EXISTS(SELECT 1 FROM project_invitation_events later WHERE later.request_id=e.request_id AND later.sequence>e.sequence)
  ORDER BY e.invitation_id,q.id`).bind(studioId,clientId,projectId,observedAt).all());
 return {ok:true,records:r.results.map(x=>({requestId:x.request_id,invitationId:x.invitation_id,linkedAt:x.recorded_at}))};
}
