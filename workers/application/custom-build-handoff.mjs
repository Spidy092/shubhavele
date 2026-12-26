// Internal custom design case identity persistence only. Not a mounted route.
// A future trusted caller must independently verify actual authority, exact
// persisted inquiry and stable recorded handoff metadata before calling.
// These shape checks do not establish identity, assignment, permission or approval.
const opaque = value => typeof value==='string' && /^[A-Za-z0-9_-]{1,128}$/.test(value);
const time = value => Number.isSafeInteger(value) && value>=0 && value<=8640000000000000;
const fields=['caseId','intakeRequestId','handoffId','recordedBy','authorityRef','recordedAt'];
const unavailable=()=>({ok:false,status:409,error:'custom_build_case_unavailable'});

export async function recordCustomBuildCaseIdentity(db,input) {
  if(!input||typeof input!=='object'||Array.isArray(input)||
     Object.keys(input).length!==fields.length||!fields.every(key=>Object.hasOwn(input,key))||
     !fields.slice(0,-1).every(key=>opaque(input[key]))||!time(input.recordedAt))
    return {ok:false,status:400,error:'invalid_custom_build_case_receipt'};
  const {caseId,intakeRequestId,handoffId,recordedBy,authorityRef,recordedAt}=input;
  try {
    // The unique identities, eligible stored inquiry and exact canonical read
    // are one D1 batch. A retry must reuse the original recorded fields, not
    // select the current time or reinterpret a prior handoff.
    const [written,selected]=await db.batch([
      db.prepare(`INSERT INTO custom_build_cases
        (case_id,intake_request_id,handoff_id,recorded_by,authority_ref,recorded_at)
        SELECT ?,r.id,?,?,?,? FROM support_intake_requests r
        WHERE r.id=? AND r.category='custom_build_inquiry' AND r.routing_queue='custom_builds'
          AND r.state IN ('submitted','acknowledged') AND r.closed_at IS NULL
          AND r.authorizes_charge=0 AND r.guarantees_deadline=0
          AND typeof(r.created_at)='integer' AND typeof(r.updated_at)='integer'
          AND r.created_at BETWEEN 0 AND r.updated_at AND r.updated_at<=?
          AND NOT EXISTS(SELECT 1 FROM custom_build_cases c
            WHERE c.case_id=? OR c.intake_request_id=r.id OR c.handoff_id=?)`)
        .bind(caseId,handoffId,recordedBy,authorityRef,recordedAt,intakeRequestId,recordedAt,caseId,handoffId),
      db.prepare(`SELECT case_id AS caseId,intake_request_id AS intakeRequestId,
        handoff_id AS handoffId,recorded_by AS recordedBy,authority_ref AS authorityRef,recorded_at AS recordedAt
        FROM custom_build_cases WHERE case_id=? OR intake_request_id=? OR handoff_id=?`)
        .bind(caseId,intakeRequestId,handoffId),
    ]);
    if(!written?.success||!selected?.success||![0,1].includes(written.meta?.changes)||
       !Array.isArray(selected.results))return {ok:false,status:503,error:'custom_build_case_receipt_unavailable'};
    if(selected.results.length!==1)return unavailable();
    const row=selected.results[0];
    if(!fields.every(key=>row[key]===input[key]))return unavailable();
    // Internal opaque identifiers only; no subject/message, customer,
    // authority metadata or claim of current status/assignment is returned.
    return {ok:true,status:written.meta.changes===1?201:200,replayed:written.meta.changes===0,
      receipt:{caseId,intakeRequestId,handoffId,recordedAt}};
  } catch {
    return {ok:false,status:503,error:'custom_build_case_receipt_unavailable'};
  }
}
