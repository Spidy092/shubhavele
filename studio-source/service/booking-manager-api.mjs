// Ordinary Studio booking manager API only. Imported only with explicit local/review flag.
// Existing verified actor, same-origin and active owner contract are provided by worker.mjs.
import {recordBookingManagerDesignation,listBookingManagerDesignationRecords} from './booking-manager-contract.mjs';

const eligibleManagerRows=`FROM photo_current_booking_manager_designations d
 JOIN photo_studios s ON s.id=d.studio_id AND s.owner_subject<>d.subject
 JOIN photo_studio_memberships own ON own.studio_id=s.id AND own.subject=s.owner_subject AND own.active=1
 JOIN photo_studio_memberships m ON m.studio_id=s.id AND m.subject=d.subject AND m.active=1
 WHERE d.studio_id=? AND d.subject=? AND d.state='approved'`;

// A request that starts under one designation must not inherit a subsequent reapproval.
export async function managerBookingScope(db,studio,actor,{first}){
 const current=await first(db,`SELECT d.revision ${eligibleManagerRows}`,studio,actor);
 if(!current)return null;
 return {authority:`EXISTS(SELECT 1 ${eligibleManagerRows} AND d.revision=?)`,
  auth:[studio,actor,current.revision],role:'booking-manager'};
}

export async function bookingManagerDesignations(db,studio,actor,request,ownerScope,h){
 const {first,json,jsonBody,notFound,reject,subject,version}=h;
 if(!await first(db,`SELECT 1 WHERE ${ownerScope.authority}`,...ownerScope.auth))notFound();
 if(request.method==='GET'){
  const records=await listBookingManagerDesignationRecords(db,{studioId:studio,verifiedOwnerActor:actor});
  if(!await first(db,`SELECT 1 WHERE ${ownerScope.authority}`,...ownerScope.auth))notFound();
  return json({records});
 }
 if(request.method!=='POST')notFound();
 const body=await jsonBody(request);
 const recipient=subject(body.subject),revision=version(body.expectedRevision,true);
 if(revision>=Number.MAX_SAFE_INTEGER||!['approved','revoked'].includes(body.state))reject(400,'Invalid booking manager designation');
 const row=await recordBookingManagerDesignation(db,{studioId:studio,verifiedOwnerActor:actor,
  subject:recipient,state:body.state,expectedRevision:revision});
 if(!row){
  if(!await first(db,`SELECT 1 WHERE ${ownerScope.authority}`,...ownerScope.auth))notFound();
  reject(409,'Check the active staff member and refresh the booking designation');
 }
 return json(row,201);
}

export async function bookingManagerContext(db,studio,actor,request,ownerScope,h){
 const {first,all,json,notFound}=h;
 if(request.method!=='GET')notFound();
 const scope=await first(db,`SELECT 1 WHERE ${ownerScope.authority}`,...ownerScope.auth)
  ? ownerScope : await managerBookingScope(db,studio,actor,h);
 if(!scope)notFound();
 // No client identity/contact, project membership administration, finance, or general control projection.
 const projects=await all(db,`SELECT id,name FROM photo_projects WHERE studio_id=? AND ${scope.authority} ORDER BY name,id`,studio,...scope.auth);
 const members=await all(db,`SELECT subject FROM photo_studio_memberships WHERE studio_id=? AND active=1 AND ${scope.authority} ORDER BY subject`,studio,...scope.auth);
 if(!await first(db,`SELECT 1 WHERE ${scope.authority}`,...scope.auth))notFound();
 return json({role:scope.role,projects,members});
}
