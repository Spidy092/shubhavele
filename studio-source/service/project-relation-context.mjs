// Data-only observation of the existing current owner-directory project tuple.
// Call ONLY after the existing Studio server has resolved a freshly verified
// actor and its current owner-directory operation scope. This plain input is
// not proof of identity, a capability, consent, assignment or authorization.
// Neither this function nor its result grants or extends rights; never expose
// it as an endpoint or reuse its result as a later operation's authority.
const opaque=(value,max)=>typeof value==='string'&&value.length>0&&value.length<=max&&
 value.trim()===value&&!/[\u0000-\u001f\u007f]/u.test(value);
const time=value=>Number.isSafeInteger(value)&&value>=0&&value<=8640000000000000;
const unavailable=()=>({ok:false,reason:'unavailable'});

export async function readCurrentOwnerProjectRelationContext(db,input,observedAt=Date.now()){
 if(!input||!opaque(input.verifiedOwnerSubject,300)||![input.studioId,input.clientId,input.projectId].every(v=>opaque(v,128))||!time(observedAt))return unavailable();
 const {verifiedOwnerSubject,studioId,clientId,projectId}=input;
 try{
  // Same current owner-directory predicate as existing directory-pilot.mjs.
  // Read the exact actual Studio/client/project tuple in one observation;
  // no names, gallery metadata, assignments, invitations or review content.
  const row=await db.prepare(`SELECT p.studio_id AS studioId,p.client_id AS clientId,p.id AS projectId
    FROM photo_projects p JOIN photo_clients c ON c.studio_id=p.studio_id AND c.id=p.client_id
    WHERE p.studio_id=? AND p.client_id=? AND p.id=?
    AND EXISTS(SELECT 1 FROM photo_studios s JOIN photo_studio_memberships m ON m.studio_id=s.id
      WHERE s.id=p.studio_id AND m.active=1 AND s.owner_subject=m.subject AND m.subject=?)`)
    .bind(studioId,clientId,projectId,verifiedOwnerSubject).first();
  if(!row||row.studioId!==studioId||row.clientId!==clientId||row.projectId!==projectId)return unavailable();
  // An observation is not a signed attestation or a TTL. A trusted caller
  // must independently re-resolve actual actor/action at each real use.
  return {ok:true,studioId:row.studioId,clientId:row.clientId,projectId:row.projectId,
    scopeKind:'owner-directory-record',observedAt};
 }catch{return unavailable();}
}
