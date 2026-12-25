// Internal trial data repository, not an auth/entitlement/approval interface.
// Caller must independently verify the currently authorized trial context and pinned
// application receipt. These functions neither create workspace metadata nor grant access.
const id = value => typeof value === 'string' && /^[A-Za-z0-9_-]{1,128}$/.test(value);
const validTime = value => Number.isSafeInteger(value) && value >= 0 && value <= 8640000000000000;
const scopeValid = scope => scope && id(scope.workspaceId) && id(scope.requestId);
const unavailable = () => ({ok:false, reason:'workspace_unavailable'});

export async function readTrialProjectUsage(db, scope) {
  if (!scopeValid(scope)) return unavailable();
  const row = await db.prepare(`
    SELECT w.project_limit AS projectLimit,w.seat_limit AS seatLimit,
      (SELECT count(*) FROM studio_trial_projects p WHERE p.workspace_id=w.workspace_id) AS projectCount
    FROM studio_trial_workspaces w WHERE w.workspace_id=? AND w.request_id=?
  `).bind(scope.workspaceId,scope.requestId).first();
  if (!row || !Number.isSafeInteger(row.projectCount) || row.projectCount<0) return unavailable();
  // The single stored trial-owner metadata row represents the owner seat, not a membership or billable paid seat.
  return {ok:true, projectCount:row.projectCount, projectLimit:row.projectLimit, ownerSeatCount:1, seatLimit:row.seatLimit};
}

// Caller supplies stable projectId and trusted server clock, not client values.
// Repeat is a stored receipt, never a new insertion (even after the creation cutoff).
export async function insertTrialProject(db, scope, input, now=Date.now()) {
  if (!scopeValid(scope)) return unavailable();
  if (!input || !id(input.projectId) || typeof input.name!=='string' || !input.name.trim() ||
      input.name.trim().length>160 || /[\u0000-\u001f\u007f]/u.test(input.name) || !validTime(now))
    return {ok:false,reason:'invalid_project'};
  const name=input.name.trim();
  const receipt=()=>db.prepare(`
    SELECT p.project_id AS projectId,p.name,p.created_at AS createdAt
    FROM studio_trial_projects p JOIN studio_trial_workspaces w ON w.workspace_id=p.workspace_id
    WHERE w.workspace_id=? AND w.request_id=? AND p.project_id=?
  `).bind(scope.workspaceId,scope.requestId,input.projectId).first();
  const previous=await receipt();
  if(previous) return previous.name===name?{ok:true,created:false,project:previous}:{ok:false,reason:'project_conflict'};
  // One SQLite statement rechecks the exact row, cutoff and persisted count at insertion.
  const row=await db.prepare(`
    INSERT INTO studio_trial_projects(project_id,workspace_id,name,created_at)
    SELECT ?,w.workspace_id,?,? FROM studio_trial_workspaces w
    WHERE w.workspace_id=? AND w.request_id=? AND ?>=w.started_at AND ?<w.expires_at
      AND (SELECT count(*) FROM studio_trial_projects p WHERE p.workspace_id=w.workspace_id)<w.project_limit
      AND NOT EXISTS(SELECT 1 FROM studio_trial_projects p WHERE p.project_id=?)
    RETURNING project_id AS projectId,name,created_at AS createdAt
  `).bind(input.projectId,name,now,scope.workspaceId,scope.requestId,now,now,input.projectId).first();
  if(row) return {ok:true,created:true,project:row};
  const after=await receipt();
  if(after) return after.name===name?{ok:true,created:false,project:after}:{ok:false,reason:'project_conflict'};
  const w=await db.prepare('SELECT 1 AS present FROM studio_trial_workspaces WHERE workspace_id=? AND request_id=?').bind(scope.workspaceId,scope.requestId).first();
  return w?{ok:false,reason:'project_unavailable'}:unavailable();
}
