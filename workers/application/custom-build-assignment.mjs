// Internal, unmounted persistence for already-established initial attribution.
// A future authorized server must establish the real case, current actor,
// assignee and assignment decision. These shaped values are not credentials.
const id = value => typeof value === 'string' && /^[A-Za-z0-9_-]{1,128}$/.test(value);
const timestamp = value => Number.isSafeInteger(value) && value >= 0 && value <= 8640000000000000;
const keys = ['caseId','caseHandoffId','assignmentId','assignedSubject','recordedBy','authorityRef','recordedAt'];
const error = (status, code) => ({ok:false,status,error:code});
const unavailable = () => error(409,'custom_build_assignment_unavailable');
const storageFailure = () => error(503,'custom_build_assignment_receipt_unavailable');

export async function recordInitialCustomBuildAssignment(db,input) {
  if(!input || typeof input !== 'object' || Array.isArray(input) ||
     Object.keys(input).length !== keys.length || !keys.every(key => Object.hasOwn(input,key))) {
    return error(400,'invalid_custom_build_assignment_receipt');
  }
  const values=keys.map(key=>input[key]);
  if(!values.slice(0,-1).every(id) || !timestamp(values.at(-1)))
    return error(400,'invalid_custom_build_assignment_receipt');
  const [caseId,caseHandoffId,assignmentId,assignee,actor,authority,recordedAt]=values;
  try {
    // D1 executes both statements atomically. Conflict conditions prevent
    // replacement; canonical readback never reinterprets a historical retry.
    const [change,read]=await db.batch([
      db.prepare(`INSERT INTO custom_build_case_initial_assignments
        (case_id,case_handoff_id,assignment_id,assigned_subject,recorded_by,authority_ref,recorded_at)
        SELECT c.case_id,c.handoff_id,?,?,?,?,?
        FROM custom_build_cases c
        WHERE c.case_id=? AND c.handoff_id=? AND c.recorded_at<=?
          AND NOT EXISTS (SELECT 1 FROM custom_build_case_initial_assignments a
          WHERE a.case_id=c.case_id OR a.assignment_id=?)`)
        .bind(assignmentId,assignee,actor,authority,recordedAt,caseId,caseHandoffId,recordedAt,assignmentId),
      db.prepare(`SELECT a.case_id AS caseId,a.case_handoff_id AS caseHandoffId,
        a.assignment_id AS assignmentId,a.assigned_subject AS assignedSubject,
        a.recorded_by AS recordedBy,a.authority_ref AS authorityRef,a.recorded_at AS recordedAt
        FROM custom_build_case_initial_assignments a
        JOIN custom_build_cases c ON c.case_id=a.case_id AND c.handoff_id=a.case_handoff_id
          AND c.recorded_at<=a.recorded_at
        WHERE a.case_id=? OR a.assignment_id=?`).bind(caseId,assignmentId),
    ]);
    const count=change?.meta?.changes;
    if(!change?.success || !read?.success || ![0,1].includes(count) || !Array.isArray(read.results))return storageFailure();
    if(read.results.length!==1 || !keys.every((key,i)=>read.results[0][key]===values[i]))return unavailable();
    // Only historical opaque correlation. No actor, assignee, authority,
    // inquiry content, current-case visibility or permissions in response.
    return {ok:true,status:count===1?201:200,replayed:count===0,
      receipt:{caseId,caseHandoffId,assignmentId,recordedAt}};
  } catch {
    return storageFailure();
  }
}
