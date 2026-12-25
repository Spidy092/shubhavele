// REQ-092 local relational-data fixture, deliberately unmounted.
// Caller must already have a trusted explicit association receipt and exact
// authoritative IDs. Shape checks below are NOT identity, consent, ownership,
// approval or permission verification. Never expose or authorize using these rows.
const id = value => typeof value === 'string' && /^[A-Za-z0-9_-]{1,128}$/.test(value);
const timestamp = value => Number.isSafeInteger(value) && value >= 0 && Number.isFinite(new Date(value).getTime());
const origins = new Set(['project-created','customer-approved-existing']);
const shape = (value, keys) => value !== null && typeof value === 'object' && !Array.isArray(value) &&
  Object.keys(value).length === keys.length && keys.every(key => Object.hasOwn(value,key));
const scopeKeys = ['studioId','clientId','projectId'];
const recordKeys = [...scopeKeys,'invitationId','origin','receiptRef','receiptRecordedAt'];
const dto = row => ({
  studioId:row.studio_id,clientId:row.client_id,projectId:row.project_id,invitationId:row.invitation_id,
  origin:row.origin,receiptRef:row.receipt_ref,receiptRecordedAt:row.receipt_recorded_at,
});
const validScope = input => scopeKeys.every(key => id(input[key]));
const conflict = () => ({ok:false,error:'association_record_conflict'});
const invalid = () => ({ok:false,error:'invalid_association_record'});

// The optional table is used only with synthetic local Studio directory records.
// The invitation ID is an opaque external reference; this module does not open
// the application DB or infer records from public IDs, contact names or emails.
export async function recordProjectInvitationAssociation(db,input) {
  if(!shape(input,recordKeys)||!validScope(input)||!id(input.invitationId)||
     !origins.has(input.origin)||!id(input.receiptRef)||!timestamp(input.receiptRecordedAt)) return invalid();
  const {studioId,clientId,projectId,invitationId,origin,receiptRef,receiptRecordedAt}=input;
  // Conditional join enforces exact existing project/client relational identity,
  // not a user's right to see or change it. One transaction records the link
  // and reads back the same tuple. Matching retry returns the original record.
  const [written,selected]=await db.batch([
    db.prepare(`INSERT INTO fixture_project_invitation_associations
      (studio_id,client_id,project_id,invitation_id,origin,receipt_ref,receipt_recorded_at)
      SELECT p.studio_id,p.client_id,p.id,?,?,?,?
      FROM photo_projects p JOIN photo_clients c ON c.studio_id=p.studio_id AND c.id=p.client_id
      WHERE p.studio_id=? AND p.client_id=? AND p.id=?
      ON CONFLICT DO NOTHING`).bind(invitationId,origin,receiptRef,receiptRecordedAt,studioId,clientId,projectId),
    db.prepare(`SELECT studio_id,client_id,project_id,invitation_id,origin,receipt_ref,receipt_recorded_at
      FROM fixture_project_invitation_associations
      WHERE studio_id=? AND project_id=? AND invitation_id=?`).bind(studioId,projectId,invitationId),
  ]);
  if(!written.success||!selected.success||![0,1].includes(written.meta?.changes)||selected.results.length>1)
    throw Error('association_record_unavailable');
  const row=selected.results[0];
  if(!row) return conflict();
  const record=dto(row);
  if(recordKeys.some(key=>record[key]!==input[key]))return conflict();
  return {ok:true,replayed:written.meta.changes===0,record};
}

// Historical recorded relationships, not live eligibility, validated consent
// or access. A future controller must independently establish current scope
// before displaying any row. No public list endpoint or mutation exists here.
export async function listRecordedProjectInvitationAssociations(db,input) {
  if(!shape(input,scopeKeys)||!validScope(input))return invalid();
  const rows=await db.prepare(`SELECT studio_id,client_id,project_id,invitation_id,origin,receipt_ref,receipt_recorded_at
    FROM fixture_project_invitation_associations WHERE studio_id=? AND client_id=? AND project_id=?
    ORDER BY invitation_id`).bind(input.studioId,input.clientId,input.projectId).all();
  if(!rows.success)throw Error('association_records_unavailable');
  return {ok:true,records:rows.results.map(dto)};
}
