// Optional trial-only metadata repository. Caller must already supply a
// trusted resolved scope and trusted observed time; these identifiers and
// capacity checks are NOT actor authorization, upload or actual storage.
const maxStorage=107374182400,maxTime=8640000000000000;
const id=value=>typeof value==='string'&&value.length>=1&&value.length<=128&&value.trim()===value;
const time=value=>Number.isSafeInteger(value)&&value>=0&&value<=maxTime;
const bytes=value=>Number.isSafeInteger(value)&&value>0&&value<=maxStorage;
const validScope=scope=>scope&&id(scope.workspaceId)&&id(scope.requestId);
const unavailable=()=>({ok:false,reason:'reservation_unavailable'});
const aggregateValue=value=>Number.isSafeInteger(value)&&value>=0;

export async function readTrialProofUsage(db,scope){
  if(!validScope(scope))return {ok:false,reason:'workspace_unavailable'};
  try{
    const row=await db.prepare(`SELECT w.photo_limit AS photoLimit,w.storage_bytes AS storageLimit,
      (SELECT count(*) FROM studio_trial_proofs p WHERE p.workspace_id=w.workspace_id) AS settledTuples,
      (SELECT coalesce(sum(normalized_bytes),0) FROM studio_trial_proofs p WHERE p.workspace_id=w.workspace_id) AS settledBytes,
      (SELECT count(*) FROM studio_trial_proof_reservations r WHERE r.workspace_id=w.workspace_id AND r.kind='new') AS pendingNewTuples,
      (SELECT count(*) FROM studio_trial_proof_reservations r WHERE r.workspace_id=w.workspace_id AND r.kind='replacement') AS pendingReplacementTuples,
      (SELECT coalesce(sum(normalized_bytes),0) FROM studio_trial_proof_reservations r WHERE r.workspace_id=w.workspace_id) AS reservedBytes
      FROM studio_trial_workspaces w WHERE w.workspace_id=? AND w.request_id=?`).bind(scope.workspaceId,scope.requestId).first();
    if(!row||!Object.values(row).every(aggregateValue))return {ok:false,reason:'workspace_unavailable'};
    const countedTuples=row.settledTuples+row.pendingNewTuples,accountedBytes=row.settledBytes+row.reservedBytes;
    if(!aggregateValue(countedTuples)||!aggregateValue(accountedBytes))return {ok:false,reason:'workspace_unavailable'};
    return {ok:true,...row,countedTuples,accountedBytes};
  }catch{return {ok:false,reason:'workspace_unavailable'};}
}
const validRequest=value=>value&&id(value.reservationId)&&id(value.projectId)&&id(value.galleryId)&&id(value.assetId)&&bytes(value.normalizedBytes)&&
  ((value.kind==='new'&&value.expectedRevisionRef===null)||(value.kind==='replacement'&&id(value.expectedRevisionRef)));
async function existingReservation(db,scope,reservationId){
  return db.prepare(`SELECT r.reservation_id AS reservationId,r.project_id AS projectId,r.gallery_id AS galleryId,r.asset_id AS assetId,
    r.kind,r.expected_revision_ref AS expectedRevisionRef,r.normalized_bytes AS normalizedBytes,r.observed_at AS observedAt
    FROM studio_trial_proof_reservations r JOIN studio_trial_workspaces w ON w.workspace_id=r.workspace_id
    WHERE r.workspace_id=? AND w.request_id=? AND r.reservation_id=?`).bind(scope.workspaceId,scope.requestId,reservationId).first();
}
const comparable=['reservationId','projectId','galleryId','assetId','kind','expectedRevisionRef','normalizedBytes'];
function replay(row,input){
  if(!row)return null;
  if(!comparable.every(key=>row[key]===input[key]))return {ok:false,reason:'reservation_conflict'};
  return {ok:true,created:false,receipt:{state:'pending-metadata-only',...row}};
}

export async function reserveTrialProofMetadata(db,scope,input,observedAt){
  if(!validScope(scope)||!validRequest(input)||!time(observedAt))return {ok:false,reason:'invalid_metadata'};
  try{
    // An exact retry returns the historical pending metadata receipt, even
    // after cutoff. It is neither a fresh reservation nor permission to upload.
    const old=replay(await existingReservation(db,scope,input.reservationId),input);
    if(old)return old;
    // Single insert: the table guard checks exact active window, scoped tuple,
    // pinned integer capacities, current revision and outstanding reservations.
    const result=await db.prepare(`INSERT INTO studio_trial_proof_reservations
      (reservation_id,workspace_id,project_id,gallery_id,asset_id,kind,expected_revision_ref,normalized_bytes,observed_at)
      SELECT ?,w.workspace_id,?,?,?,?,?,?,? FROM studio_trial_workspaces w WHERE w.workspace_id=? AND w.request_id=?`)
      .bind(input.reservationId,input.projectId,input.galleryId,input.assetId,input.kind,input.expectedRevisionRef,input.normalizedBytes,observedAt,scope.workspaceId,scope.requestId).run();
    if(result.meta?.changes===1){
      const row=await existingReservation(db,scope,input.reservationId);
      if(row&&comparable.every(key=>row[key]===input[key]))return {ok:true,created:true,receipt:{state:'pending-metadata-only',...row}};
    }
    return replay(await existingReservation(db,scope,input.reservationId),input)||unavailable();
  }catch{
    // Conflicting/concurrent insert, or ambiguous acknowledgement: only the
    // same exact persisted receipt may be recovered, otherwise unavailable.
    try{return replay(await existingReservation(db,scope,input.reservationId),input)||unavailable();}
    catch{return unavailable();}
  }
}
