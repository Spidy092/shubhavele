// Internal continuity projection over the separate Studio trial data namespace.
// This reads stored identities and time only. It neither proves requester authority,
// current paid eligibility, nor access to expired data. A future trusted server
// caller must independently establish the exact workspace/request and use its clock.
const id = value => typeof value === 'string' && /^[A-Za-z0-9_-]{1,128}$/.test(value);
const time = value => Number.isSafeInteger(value) && value >= 0 && value <= 8640000000000000;
const positive = value => Number.isSafeInteger(value) && value > 0;
const unavailable = () => ({ok:false,reason:'workspace_unavailable'});

export async function readTrialWorkspaceContinuity(db, scope, now=Date.now()) {
  if (!scope || !id(scope.workspaceId) || !id(scope.requestId) || !time(now)) return unavailable();
  try {
    // One read statement gives a consistent workspace/project view. No owner,
    // project name, media, object reference, paid row or unrelated workspace selected.
    const result = await db.prepare(`
      SELECT w.workspace_id AS workspaceId,w.request_id AS requestId,
        w.request_created_at AS requestCreatedAt,w.policy_observed_at AS policyObservedAt,
        w.reviewed_at AS reviewedAt,w.started_at AS startedAt,w.expires_at AS expiresAt,
        w.duration_days AS durationDays,w.storage_bytes AS storageBytes,
        w.photo_limit AS photoLimit,w.seat_limit AS seatLimit,w.project_limit AS projectLimit,
        p.project_id AS projectId,p.created_at AS projectCreatedAt
      FROM studio_trial_workspaces w
      LEFT JOIN studio_trial_projects p ON p.workspace_id=w.workspace_id
      WHERE w.workspace_id=? AND w.request_id=?
      ORDER BY p.project_id
    `).bind(scope.workspaceId,scope.requestId).all();
    const rows = result?.results;
    if (!Array.isArray(rows) || !rows.length) return unavailable();
    const first = rows[0];
    const {workspaceId,requestId,requestCreatedAt,policyObservedAt,reviewedAt,startedAt,
      expiresAt,durationDays,storageBytes,photoLimit,seatLimit,projectLimit} = first;
    if (workspaceId!==scope.workspaceId || requestId!==scope.requestId ||
        ![requestCreatedAt,policyObservedAt,reviewedAt,startedAt,expiresAt].every(time) ||
        requestCreatedAt>policyObservedAt || policyObservedAt>reviewedAt || reviewedAt>startedAt ||
        reviewedAt>now || !positive(durationDays) || durationDays>90 ||
        expiresAt!==startedAt+durationDays*86400000 ||
        !positive(storageBytes) || storageBytes>107374182400 ||
        ![photoLimit,seatLimit,projectLimit].every(positive)) return unavailable();

    const projectIds = [];
    const seen = new Set();
    for (const row of rows) {
      if (row.workspaceId!==workspaceId || row.requestId!==requestId) return unavailable();
      if (row.projectId===null && row.projectCreatedAt===null && rows.length===1) continue;
      if (!id(row.projectId) || !time(row.projectCreatedAt) || row.projectCreatedAt<startedAt ||
          row.projectCreatedAt>=expiresAt || row.projectCreatedAt>now ||
          seen.has(row.projectId)) return unavailable();
      seen.add(row.projectId);
      projectIds.push(row.projectId);
    }
    if (projectIds.length>projectLimit) return unavailable();
    // A non-mutating projection, including exact expiry cutoff. Returning stable
    // internal IDs after expiry is not permission to view or move their content.
    const phase=now<startedAt?'not_started':now>=expiresAt?'expired':'active';
    return {ok:true,workspaceId,requestId,startedAt,expiresAt,phase,projectIds};
  } catch {
    return unavailable();
  }
}
