// Unmounted owner-review data contract. A recorded designation is NOT effective booking authority.
// Future HTTP integration must supply the verified actor from existing Studio identity,
// fence every booking-specific operation against current designation and membership.
function identifier(value,max){
 if(typeof value!=='string'||!value||value.length>max||value.trim()!==value||/[\u0000-\u001f\u007f]/u.test(value))
  throw new TypeError('Invalid designation identity');
 return value;
}
function expected(value){
 if(!Number.isSafeInteger(value)||value<0||value>=Number.MAX_SAFE_INTEGER)throw new TypeError('Invalid designation revision');
 return value;
}
const activeOwner=`EXISTS(SELECT 1 FROM photo_studios s JOIN photo_studio_memberships own
 ON own.studio_id=s.id AND own.subject=s.owner_subject AND own.active=1
 WHERE s.id=? AND s.owner_subject=?)`;

export async function recordBookingManagerDesignation(db,{studioId,verifiedOwnerActor,subject,state,expectedRevision}){
 const studio=identifier(studioId,160),actor=identifier(verifiedOwnerActor,300),recipient=identifier(subject,300),revision=expected(expectedRevision);
 if(!['approved','revoked'].includes(state))throw new TypeError('Invalid designation state');
 if(actor===recipient)return null;
 // All constraints are checked in the same append statement; no stand-alone grant or membership write.
 return await db.prepare(`INSERT INTO photo_booking_manager_events(studio_id,subject,revision,state,owner_actor)
 SELECT ?,?,?,?,? WHERE ${activeOwner}
 AND EXISTS(SELECT 1 FROM photo_studio_memberships WHERE studio_id=? AND subject=? AND (?='revoked' OR active=1))
 AND COALESCE((SELECT max(revision) FROM photo_booking_manager_events WHERE studio_id=? AND subject=?),0)=?
 AND ((?='approved')<>(COALESCE((SELECT state FROM photo_current_booking_manager_designations WHERE studio_id=? AND subject=?),'')='approved'))
 RETURNING studio_id AS studioId,subject,revision,state AS recordedState,owner_actor AS ownerActor,recorded`)
 .bind(studio,recipient,revision+1,state,actor,studio,actor,studio,recipient,state,studio,recipient,revision,state,studio,recipient).first();
}

export async function listBookingManagerDesignationRecords(db,{studioId,verifiedOwnerActor}){
 const studio=identifier(studioId,160),actor=identifier(verifiedOwnerActor,300);
 const result=await db.prepare(`SELECT e.studio_id AS studioId,e.subject,e.revision,e.state AS recordedState,
 e.owner_actor AS ownerActor,e.membership_loss_subject AS membershipLossSubject,e.recorded,m.active AS membershipActive
 FROM photo_current_booking_manager_designations e JOIN photo_studio_memberships m
 ON m.studio_id=e.studio_id AND m.subject=e.subject WHERE e.studio_id=? AND ${activeOwner}
 ORDER BY e.subject`).bind(studio,studio,actor).all();
 return result.results;
}
