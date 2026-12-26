import {activationInfo,issueActivation,consumeActivation,activationPage} from './owner-activation.mjs';
import {deskPage} from './desk.mjs';
import {reviewPage} from './recipient.mjs';
import {studioReview,recipientReview} from './review.mjs';
const MAX_BODY = 2 * 1024 * 1024;
const MAX_ITEMS = 2500;
const CONTROL = /[\u0000-\u001f\u007f]/u;
const ASSET_ID = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/u;

class ApiError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

const responseHeaders = {
  'cache-control': 'private, no-store',
  'content-type': 'application/json; charset=UTF-8',
  'x-content-type-options': 'nosniff',
};

function json(body, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: responseHeaders });
}

function reject(status, message) {
  throw new ApiError(status, message);
}

function notFound() {
  reject(404, 'Not found');
}

function name(value, field, max = 160) {
  if (typeof value !== 'string' || !value.trim() || value.length > max || CONTROL.test(value)) {
    reject(400, `Invalid ${field}`);
  }
  return value.trim();
}

function subject(value, field = 'subject') {
  if (typeof value !== 'string' || !value || value.length > 300 || CONTROL.test(value) || value.trim() !== value) {
    reject(400, `Invalid ${field}`);
  }
  return value;
}

function version(value, allowZero = false) {
  if (!Number.isSafeInteger(value) || value < (allowZero ? 0 : 1)) reject(400, 'Invalid version');
  return value;
}

function array(value, field, max = MAX_ITEMS) {
  if (!Array.isArray(value) || !value.length || value.length > max) reject(400, `Invalid ${field}`);
  return value;
}

function assetId(value) {
  if (typeof value !== 'string' || !ASSET_ID.test(value)) reject(400, 'Invalid asset ID');
  return value;
}

function distinct(values, key = (x) => x) {
  if (new Set(values.map(key)).size !== values.length) reject(400, 'Duplicate asset ID');
  return values;
}

function itemsOf(value) {
  return distinct(array(value, 'items').map((item) => {
    if (!item || typeof item !== 'object' || Array.isArray(item)) reject(400, 'Invalid item');
    const fileName = item.fileName;
    const trimmed = name(fileName, 'file name', 255);
    if (/[\\/]/u.test(fileName) || trimmed === '.' || trimmed === '..') reject(400, 'Invalid file name');
    // A relative label for the photographer only. Never treat it as a storage key.
    if(item.sourcePath!=null){
      const path=name(item.sourcePath,'relative source path',1024);
      if(path!==item.sourcePath || /[:\\]/.test(path) || path.split('/').some(x=>!x.trim()||x.trim()==='.'||x.trim()==='..') || path.split('/').at(-1)!==fileName)
        reject(400,'Invalid relative source path');
    }
    return { assetId: assetId(item.assetId), fileName, ...(item.sourcePath?{sourcePath:item.sourcePath}:{}), ...(item.ceremony == null ? {} : {ceremony:name(item.ceremony,'ceremony',120)}) };
  }), (item) => item.assetId);
}

async function jsonBody(request) {
  const type = request.headers.get('content-type')?.split(';')[0].trim().toLowerCase();
  if (type !== 'application/json' || !request.body) reject(400, 'Expected a JSON object');
  if (Number(request.headers.get('content-length')) > MAX_BODY) reject(413, 'Request too large');
  const reader = request.body.getReader();
  const decoder = new TextDecoder('utf-8', { fatal: true });
  const parts = [];
  let length = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      length += value.byteLength;
      if (length > MAX_BODY) {
        await reader.cancel();
        reject(413, 'Request too large');
      }
      parts.push(decoder.decode(value, { stream: true }));
    }
    parts.push(decoder.decode());
    const body = JSON.parse(parts.join(''));
    if (!body || typeof body !== 'object' || Array.isArray(body)) reject(400, 'Expected a JSON object');
    return body;
  } catch (error) {
    if (error instanceof ApiError) throw error;
    reject(400, 'Invalid JSON');
  } finally {
    reader.releaseLock();
  }
}

function assertSameOrigin(request, url) {
  const origin = request.headers.get('origin');
  if ((origin && origin !== url.origin) || request.headers.get('sec-fetch-site') === 'cross-site') {
    reject(403, 'Cross-origin write blocked');
  }
}

const member = (column) => `EXISTS (
  SELECT 1 FROM photo_studio_memberships AS membership
  WHERE membership.studio_id = ${column} AND membership.subject = ? AND membership.active = 1
)`;

function statement(db, sql, ...args) {
  return db.prepare(sql).bind(...args);
}

async function all(db, sql, ...args) {
  return (await statement(db, sql, ...args).all()).results;
}

async function first(db, sql, ...args) {
  return statement(db, sql, ...args).first();
}

async function run(db, sql, ...args) {
  return statement(db, sql, ...args).run();
}

function changed(result) {
  return (result.meta?.changes ?? 0) > 0;
}

async function requireMembership(db, studioId, actor) {
  if (!await first(db, `SELECT id FROM photo_studios WHERE id = ? AND ${member('id')}`, studioId, actor)) {
    notFound();
  }
}

async function requireGallery(db, studioId, galleryId, actor) {
  const gallery = await first(db, `
    SELECT g.id, g.name, g.project_id AS projectId, g.created_at AS createdAt,
      COALESCE((SELECT MAX(r.version) FROM photo_gallery_revisions r
        WHERE r.studio_id = g.studio_id AND r.gallery_id = g.id), 0) AS currentVersion
    FROM photo_galleries g WHERE g.studio_id = ? AND g.id = ? AND ${member('g.studio_id')}
  `, studioId, galleryId, actor);
  return gallery ?? notFound();
}

async function session(db, identity) {
  const studios = await all(db, `
    SELECT s.id, s.name FROM photo_studios s
    JOIN photo_studio_memberships m ON m.studio_id = s.id
    WHERE m.subject = ? AND m.active = 1 ORDER BY s.name, s.id
  `, identity.subject);
  return json({ subject: identity.subject, teamAdmin: identity.teamAdmin === true, studios });
}

async function provision(db, actor, request, confirmPurchase) {
  const body = await jsonBody(request);
  const studioName = name(body.name, 'studio name');
  const purchaseReference = name(body.purchaseReference, 'purchase reference', 200);
  const ownerSubject = subject(body.ownerSubject, 'owner subject');
  if (!await confirmPurchase(db, purchaseReference, ownerSubject)) reject(409, 'A verified purchase for this studio owner is required');
  const id = crypto.randomUUID();
  const now = new Date().toISOString();
  try {
    const insert=await run(db,`INSERT INTO photo_studios (id,name,purchase_reference,owner_subject,provisioned_by,created_at)
      SELECT ?,?,?,?,?,? WHERE EXISTS (SELECT 1 FROM photo_verified_purchases WHERE purchase_reference=? AND owner_subject=? AND active=1)
        AND EXISTS(SELECT 1 FROM photo_team_operators WHERE subject=? AND active=1)`,
      id,studioName,purchaseReference,ownerSubject,actor,now,purchaseReference,ownerSubject,actor);
    if(!changed(insert))reject(409,'An active operator and verified purchase for this owner are required');
  } catch (error) {
    // Recover a lost success response by comparing the original purchase facts, not current membership.
    if (!String(error).includes('photo_studios.purchase_reference')) throw error;
    const existing = await first(db, `SELECT id,name,owner_subject FROM photo_studios WHERE purchase_reference=?`,
      purchaseReference);
    if (!existing || existing.name !== studioName || existing.owner_subject !== ownerSubject) {
      reject(409, 'Purchase reference already recorded with different details');
    }
    return json({ id: existing.id, name: existing.name, ...(await activationInfo(db,existing.id)) });
  }
  return json({ id, name: studioName, activationStatus:'pending',generation:0,expiresAt:null }, 201);
}

// The existing team provisioning flow prepares a purchase-bound, unactivated
// studio. Matching it to an application never issues a token or adds a member.
async function studioRequests(db, actor, request, url, path, team) {
  const method = request.method;
  const operator = 'EXISTS (SELECT 1 FROM photo_team_operators WHERE subject=? AND active=1)';
  const fields = 'id,name,state,submitted_at AS submittedAt,decided_at AS decidedAt,studio_id AS studioId';
  if (path.length === 0 && method === 'GET') {
    if (!team) return json(await all(db, `SELECT ${fields} FROM photo_studio_requests
      WHERE applicant=? ORDER BY id DESC LIMIT 20`, actor));
    const after = Number(url.searchParams.get('after') ?? 0);
    version(after, true);
    return json(await all(db, `SELECT ${fields},applicant FROM photo_studio_requests
      WHERE state='pending' AND id>? AND ${operator} ORDER BY id LIMIT 50`, after, actor));
  }
  if (method !== 'POST') notFound();
  const body = await jsonBody(request);
  if (!team && !path.length) {
    if (Object.keys(body).some(k => k !== 'name')) reject(400, 'Only a studio name is required');
    const label = name(body.name, 'studio name');
    const row = await first(db, `INSERT INTO photo_studio_requests(applicant,name)
      VALUES (?,?) ON CONFLICT DO NOTHING RETURNING ${fields}`, actor, label);
    if (row) return json(row, 201);
    const pending = await first(db, `SELECT ${fields} FROM photo_studio_requests
      WHERE applicant=? AND state='pending'`, actor);
    if (pending?.name === label) return json(pending);
    reject(409, 'Check your existing request before submitting another');
  }
  if (path.length !== 1 || !/^[1-9]\d*$/.test(path[0])) notFound();
  const id = version(Number(path[0]));
  const state = body.state;
  if (!(team ? ['approved','declined'] : ['withdrawn']).includes(state)) reject(400, 'Invalid decision');
  const approving = state === 'approved';
  const studio = approving ? name(body.studioId, 'prepared studio') : null;
  const scope = team ? `applicant<>? AND ${operator}` : 'applicant=?';
  const match = approving ? `AND EXISTS (
    SELECT 1 FROM photo_studios s JOIN photo_owner_activations a ON a.studio_id=s.id
    JOIN photo_verified_purchases p ON p.purchase_reference=s.purchase_reference
    WHERE s.id=? AND s.owner_subject=photo_studio_requests.applicant
    AND s.name=photo_studio_requests.name AND p.owner_subject=s.owner_subject AND p.active=1
    AND NOT EXISTS (SELECT 1 FROM photo_studio_requests linked WHERE linked.studio_id=s.id)
    AND a.generation=0 AND a.revoked_at IS NULL AND a.used_at IS NULL)` : '';
  const result = await first(db, `UPDATE photo_studio_requests
    SET state=?,decided_by=?,decided_at=unixepoch(),studio_id=?
    WHERE id=? AND state='pending' AND ${scope} ${match} RETURNING ${fields}`,
    state, actor, studio, id, actor, ...(team ? [actor] : []), ...(approving ? [studio] : []));
  if (!result) reject(409, 'Request or prepared studio unavailable');
  return json(result);
}

// Owner-only scheduling pilot. Crew assignment conveys no access to the project.
// Account-bound invitations never create a full Studio membership.
async function operations(db, actor, request, parts, team) {
  const get = request.method === 'GET';
  if (!get && request.method !== 'POST') notFound();
  const body = get ? null : await jsonBody(request);
  if (team) {
    if (parts.length !== 3) notFound();
    if (get) return json(await all(db, `SELECT s.id,s.name,s.owner_subject AS owner,
      COALESCE((SELECT MAX(revision) FROM photo_workspace_events e WHERE e.studio_id=s.id),0) AS revision,
      EXISTS(SELECT 1 FROM photo_paused p WHERE p.studio_id=s.id) AS paused
      FROM photo_studios s JOIN photo_owner_activations a ON a.studio_id=s.id
      WHERE a.used_at IS NOT NULL AND a.revoked_at IS NULL ORDER BY s.name,s.id`));
    const current = version(body.revision,true);
    const result = await first(db,`INSERT INTO photo_workspace_events(studio_id,revision,paused,actor)
      SELECT s.id,?,NOT EXISTS(SELECT 1 FROM photo_paused p WHERE p.studio_id=s.id),? FROM photo_studios s JOIN photo_owner_activations a ON s.id=a.studio_id
      WHERE s.id=? AND a.used_at IS NOT NULL AND a.revoked_at IS NULL
      AND EXISTS(SELECT 1 FROM photo_team_operators WHERE subject=? AND active=1)
      AND COALESCE((SELECT MAX(revision) FROM photo_workspace_events WHERE studio_id=s.id),0)=?
      RETURNING revision,paused`,current+1,actor,name(body.studioId,'studio'),actor,current);
    if (!result) reject(409,'Refresh workspace status');
    return json(result);
  }
  const valid = `revoked IS NULL AND (accepted IS NOT NULL OR created+86400>unixepoch())
    AND EXISTS(SELECT 1 FROM photo_studio_memberships m WHERE m.subject=issuer
      AND m.studio_id=photo_assignments.studio_id AND m.active=1)`;
  if (parts.length===2) {
    if (get) return json(await all(db,`SELECT id,accepted,
      (SELECT name FROM photo_studios WHERE id=studio_id) AS studio,
      CASE WHEN accepted IS NOT NULL THEN (SELECT name FROM photo_projects p WHERE p.id=project_id AND p.studio_id=photo_assignments.studio_id) END AS project
      FROM photo_assignments WHERE recipient=? AND ${valid}`,actor));
    const accepted = await first(db,`UPDATE photo_assignments SET accepted=unixepoch()
      WHERE id=? AND recipient=? AND accepted IS NULL AND ${valid} RETURNING id`,version(body.id),actor);
    return json(accepted ?? notFound());
  }
  if(parts.length!==3) notFound();
  const studio = parts[2];
  const owner = `EXISTS(SELECT 1 FROM photo_studios s WHERE s.id=? AND s.owner_subject=? AND ${member('s.id')})`;
  const args = [studio,actor,actor];
  if(!await first(db,`SELECT 1 WHERE ${owner}`,...args)) {
    if(get){await requireMembership(db,studio,actor);return json({access:'staff'});}
    notFound();
  }
  if(get) return json({
    members:await all(db,`SELECT subject FROM photo_studio_memberships WHERE studio_id=? AND active=1 AND ${owner}`,studio,...args),
    assignments:await all(db,`SELECT id,recipient,project_id AS projectId,accepted,created FROM photo_assignments
      WHERE studio_id=? AND revoked IS NULL AND ${owner}`,studio,...args)
  });
  if(body.remove) {
    const row=await first(db,`UPDATE photo_assignments SET revoked=unixepoch()
      WHERE id=? AND studio_id=? AND revoked IS NULL AND ${owner} RETURNING id`,version(body.remove),studio,...args);
    return json(row ?? notFound());
  }
  const recipient=subject(body.recipient);
  if(recipient===actor) reject(400,'Select another account');
  const row=await first(db,`INSERT INTO photo_assignments(studio_id,project_id,recipient,issuer)
    SELECT studio_id,id,?,? FROM photo_projects WHERE studio_id=? AND id=? AND ${owner}
    ON CONFLICT DO NOTHING RETURNING id`,recipient,actor,studio,name(body.projectId,'project'),...args);
  if(!row) reject(409,'Check the project and remove any prior invitation first');
  return json(row,201);
}

function bookingOwnerScope(studio,actor){
  return {authority:`EXISTS (SELECT 1 FROM photo_studios s WHERE s.id=? AND s.owner_subject=? AND ${member('s.id')})`,
    auth:[studio,actor,actor],role:'owner'};
}

async function bookings(db, actor, request, url, studio, id, managerApi=null) {
  let scope=bookingOwnerScope(studio,actor);
  if(!await first(db,`SELECT 1 WHERE ${scope.authority}`,...scope.auth)){
    scope=managerApi?await managerApi.managerBookingScope(db,studio,actor,{first}):null;
    if(!scope)notFound();
  }
  const {authority,auth,role}=scope;
  const manager=role==='booking-manager';
  const columns = `booking_id AS id, project_id AS projectId, revision, state, starts, ends,
    crew, details, reason, actor, recorded`;
  const decode = row => ({...row,crew:JSON.parse(row.crew),details:JSON.parse(row.details)});
  if (request.method === 'GET') {
    if (id) {
      const before = version(Number(url.searchParams.get('before') ?? Number.MAX_SAFE_INTEGER));
      const rows = await all(db, `SELECT ${columns} FROM photo_booking_history
        WHERE studio_id=? AND booking_id=? AND revision<? AND ${authority} ORDER BY revision DESC LIMIT 100`, studio,id,before,...auth);
      if (!rows.length && !url.searchParams.has('before')) notFound();
      return json(rows.map(decode));
    }
    const from = version(Number(url.searchParams.get('from')));
    const to = version(Number(url.searchParams.get('to')));
    if (to <= from) reject(400,'Invalid calendar interval');
    const offset=version(Number(url.searchParams.get('offset')??0),true);
    const query=(url.searchParams.get('q')??'').trim().toLowerCase();
    const state=url.searchParams.get('state')??'';
    if(query.length>160||!['','enquiry','tentative','confirmed','delivered','cancelled'].includes(state))
      reject(400,'Check the booking filters');
    const projectSearch=manager?`EXISTS(SELECT 1 FROM photo_projects p WHERE p.studio_id=b.studio_id AND p.id=b.project_id
        AND instr(lower(p.name),?)>0)`:`EXISTS(
        SELECT 1 FROM photo_projects p JOIN photo_clients c ON c.studio_id=p.studio_id AND c.id=p.client_id
        WHERE p.studio_id=b.studio_id AND p.id=b.project_id
        AND (instr(lower(p.name),?)>0 OR instr(lower(c.name),?)>0))`;
    const rows = await all(db, `SELECT ${columns} FROM photo_current_bookings b
      WHERE studio_id=? AND starts<? AND ends>? AND ${authority}
      AND (?='' OR b.state=?)
      AND (?='' OR instr(lower(json_extract(b.details,'$.ceremony')),?)>0 OR ${projectSearch})
      ORDER BY starts,booking_id LIMIT 100 OFFSET ?`,
      studio,to,from,...auth,state,state,query,query,query,...(manager?[]:[query]),offset);
    return json(rows.map(decode));
  }
  if (request.method !== 'POST' || !id) notFound();
  const body = await jsonBody(request);
  const previous = await first(db, `SELECT * FROM photo_current_bookings WHERE studio_id=? AND booking_id=?${manager?' AND '+authority:''}`,studio,id,...(manager?auth:[]));
  if(manager&&!await first(db,`SELECT 1 WHERE ${authority}`,...auth))notFound();
  const expected = version(body.expectedRevision,true);
  if ((previous?.revision ?? 0) !== expected) reject(409,'Reload the booking');
  const state = body.state;
  if(manager&&state==='delivered')reject(403,'Only the Studio owner can record booking delivery');
  const transitions = {
    new:['enquiry','tentative','confirmed'], enquiry:['enquiry','tentative','confirmed','cancelled'],
    tentative:['tentative','confirmed','cancelled'], confirmed:['confirmed','delivered','cancelled']
  };
  if (!transitions[previous?.state ?? 'new']?.includes(state)) reject(409,'Invalid booking transition');
  const project = previous?.project_id ?? name(body.projectId,'project');
  if (body.projectId !== undefined && body.projectId !== project) reject(409,'Project cannot change');
  const terminal = state === 'cancelled' || state === 'delivered';
  const reason = state === 'cancelled' ? name(body.reason,'cancellation reason',500) : null;
  const starts = terminal ? previous.starts : version(body.starts);
  const ends = terminal ? previous.ends : version(body.ends);
  if (starts >= ends || ends > 8640000000000000) reject(400,'Invalid event interval');
  const crew = terminal ? JSON.parse(previous.crew) : body.crew;
  if (state==='confirmed' && !crew?.length) reject(400,'Choose a photographer');
  if (!Array.isArray(crew) || crew.length>100 || new Set(crew).size!==crew.length) reject(400,'Invalid crew');
  for (const person of crew) subject(person);
  const details = previous ? JSON.parse(previous.details) : {};
  if (!terminal) {
    for (const key of ['ceremony','location','notes','deliverables','terms','depositReference']) {
      if (body[key] === '' && key!=='ceremony') delete details[key];
      else if (body[key] !== undefined) details[key] = name(body[key],key,1000);
    }
    if (body.timeZone !== undefined) {
      try { details.timeZone=name(body.timeZone,'time zone',100); new Intl.DateTimeFormat('en',{timeZone:details.timeZone}); }
      catch { reject(400,'Invalid time zone'); }
    }
    if (!details.ceremony) reject(400,'Ceremony required');
  }
  const assigned = JSON.stringify(crew);
  const reserve = state==='confirmed' || state==='tentative';
  // Conflict detection and revision comparison share the write snapshot.
  const row = await first(db, `INSERT INTO photo_booking_history
    (studio_id,project_id,booking_id,revision,state,starts,ends,crew,details,actor,reason)
    SELECT ?,?,?,?,?,?,?,?,?,?,? WHERE ${authority}
    AND EXISTS(SELECT 1 FROM photo_projects WHERE studio_id=? AND id=?)
    AND COALESCE((SELECT MAX(revision) FROM photo_booking_history WHERE studio_id=? AND booking_id=?),0)=?
    AND (? OR NOT EXISTS(SELECT 1 FROM json_each(?) j WHERE NOT EXISTS(
      SELECT 1 FROM photo_studio_memberships m WHERE m.studio_id=? AND m.subject=j.value AND m.active=1)))
    AND (? OR NOT EXISTS(SELECT 1 FROM photo_current_bookings b, json_each(b.crew) c
      WHERE b.studio_id=? AND b.booking_id<>? AND b.state IN ('tentative','confirmed')
      AND b.starts<? AND b.ends>? AND c.value IN (SELECT value FROM json_each(?))))
    RETURNING ${columns}`,studio,project,id,expected+1,state,starts,ends,assigned,JSON.stringify(details),actor,reason,
    ...auth,studio,project,studio,id,expected,Number(terminal),assigned,studio,Number(!reserve),studio,id,ends,starts,assigned);
  if(!row&&manager&&!await first(db,`SELECT 1 WHERE ${authority}`,...auth))notFound();
  if (!row && reserve) {
    // A post-conflict read is advisory. Recheck authority before revealing calendar data.
    const conflicts = await all(db, `SELECT b.booking_id AS id, b.starts, b.ends,
      json_extract(b.details,'$.ceremony') AS ceremony FROM photo_current_bookings b
      WHERE b.studio_id=? AND b.booking_id<>? AND b.state IN ('tentative','confirmed')
      AND b.starts<? AND b.ends>? AND ${authority} AND EXISTS(
        SELECT 1 FROM json_each(b.crew) c WHERE c.value IN (SELECT value FROM json_each(?)))
      ORDER BY b.starts,b.booking_id LIMIT 20`,studio,id,ends,starts,...auth,assigned);
    if (conflicts.length) return json({error:'Staff already scheduled',conflicts},409);
  }
  if (!row) reject(409,'Check the project, staff availability and current revision');
  return json(decode(row),previous ? 200 : 201);
}

async function addMember(db, studioId, actor, request) {
  const body = await jsonBody(request);
  const assignee = subject(body.subject);
  const result = await run(db, `
    INSERT INTO photo_studio_memberships (studio_id,subject,active,updated_by,updated_at)
    SELECT id,?,1,?,? FROM photo_studios WHERE id=?
      AND EXISTS(SELECT 1 FROM photo_team_operators WHERE subject=? AND active=1)
      AND EXISTS(SELECT 1 FROM photo_studio_memberships own WHERE own.studio_id=photo_studios.id AND own.subject=photo_studios.owner_subject AND own.active=1)
      AND NOT EXISTS(SELECT 1 FROM photo_owner_activations a WHERE a.studio_id=photo_studios.id AND (a.used_at IS NULL OR a.revoked_at IS NOT NULL))
    ON CONFLICT (studio_id,subject) DO NOTHING
  `, assignee, actor, new Date().toISOString(), studioId, actor);
  if (!changed(result)) {
    const existing = await first(db, 'SELECT active FROM photo_studio_memberships WHERE studio_id=? AND subject=?', studioId, assignee);
    if (!existing) {
      const activation=await activationInfo(db,studioId);
      if(activation && ['pending','issued','expired','revoked'].includes(activation.activationStatus))reject(409,'Studio owner activation is required');
      notFound();
    }
    if (existing.active !== 1) reject(409, 'Membership was revoked; a new approval flow is required');
  }
  return json({ subject: assignee, active: true });
}

async function revokeMember(db, studioId, actor, assignee) {
  subject(assignee);
  const [membership,activation]=await db.batch([
    statement(db,`UPDATE photo_studio_memberships SET active=0,
      updated_by=CASE WHEN active=1 THEN ? ELSE updated_by END,
      updated_at=CASE WHEN active=1 THEN ? ELSE updated_at END
      WHERE studio_id=? AND subject=? AND EXISTS(SELECT 1 FROM photo_team_operators WHERE subject=? AND active=1)`,actor,new Date().toISOString(),studioId,assignee,actor),
    statement(db,`UPDATE photo_owner_activations SET revoked_at=unixepoch(),revoked_by=?,token_digest=NULL
      WHERE studio_id=? AND revoked_at IS NULL AND EXISTS(SELECT 1 FROM photo_studios WHERE id=? AND owner_subject=?)
      AND EXISTS(SELECT 1 FROM photo_team_operators WHERE subject=? AND active=1)`,actor,studioId,studioId,assignee,actor),
  ]);
  if(!changed(membership)&&!changed(activation)&&!await first(db,`SELECT 1 FROM photo_studio_memberships WHERE studio_id=? AND subject=? AND active=0
    UNION ALL SELECT 1 FROM photo_owner_activations a JOIN photo_studios s ON a.studio_id=s.id
      WHERE s.id=? AND s.owner_subject=? AND a.revoked_at IS NOT NULL`,studioId,assignee,studioId,assignee))notFound();
  const headers = new Headers(responseHeaders);
  headers.delete('content-type');
  return new Response(null, { status: 204, headers });
}

const collections = {
  clients: { table: 'photo_clients' },
  projects: { table: 'photo_projects', relation: 'clientId', foreignKey: 'client_id', parent: 'photo_clients' },
  galleries: { table: 'photo_galleries', relation: 'projectId', foreignKey: 'project_id', parent: 'photo_projects' },
};

async function listCollection(db, studioId, actor, kind) {
  const { table, relation, foreignKey } = collections[kind];
  const fields = relation ? `, p.${foreignKey} AS ${relation}` : '';
  const rows = await all(db, `SELECT p.id,p.name,p.created_at AS createdAt${fields} FROM ${table} p
    WHERE p.studio_id=? AND ${member('p.studio_id')} ORDER BY p.created_at DESC,p.id`,
  studioId, actor);
  return json({ [kind]: rows });
}

async function renameClient(db,studioId,actor,id,request){
  const body=await jsonBody(request);
  const label=name(body.name,'client name');
  const previous=name(body.previous,'original name');
  const owner=`EXISTS(SELECT 1 FROM photo_studios s JOIN photo_studio_memberships m
    ON m.studio_id=s.id AND m.subject=s.owner_subject
    WHERE s.id=photo_clients.studio_id AND m.active=1 AND m.subject=?)`;
  const row=await first(db,`UPDATE photo_clients SET name=?
    WHERE studio_id=? AND id=? AND name=? AND ${owner} RETURNING id,name`,
    label,studioId,id,previous,actor);
  if(row)return json(row);
  if(!await first(db,`SELECT 1 FROM photo_clients WHERE studio_id=? AND id=? AND ${owner}`,studioId,id,actor))notFound();
  reject(409,'Client changed. Refresh before editing again.');
}

async function createCollection(db, studioId, actor, kind, request) {
  const { table, relation, foreignKey, parent } = collections[kind];
  const body = await jsonBody(request);
  const row = { id: crypto.randomUUID(), name: name(body.name, 'name'), createdAt: new Date().toISOString() };
  if (relation) row[relation] = name(body[relation], relation, 128);
  const result = relation
    ? await run(db, `INSERT INTO ${table} (id,name,created_at,studio_id,${foreignKey})
        SELECT ?,?,?,p.studio_id,p.id FROM ${parent} p
        WHERE p.id = ? AND p.studio_id = ? AND ${member('p.studio_id')}`,
      row.id, row.name, row.createdAt, row[relation], studioId, actor)
    : await run(db, `INSERT INTO ${table} (id,name,created_at,studio_id)
        SELECT ?,?,?,s.id FROM photo_studios s WHERE s.id=? AND ${member('s.id')}`,
      row.id, row.name, row.createdAt, studioId, actor);
  if (!changed(result)) notFound();
  return json(row, 201);
}

function revisionDto(row) {
  return { version: row.version, items: JSON.parse(row.items_json), createdAt: row.created_at, createdBy: row.created_by };
}

function approvalDto(row) {
  return { version: row.version, selectedAssetIds: JSON.parse(row.selected_ids_json), createdAt: row.created_at, createdBy: row.created_by };
}

async function galleryDetail(db, studioId, galleryId, actor) {
  const gallery = await requireGallery(db, studioId, galleryId, actor);
  const latest = await first(db, `SELECT r.* FROM photo_gallery_revisions r
    WHERE r.studio_id=? AND r.gallery_id=? AND r.version=? AND ${member('r.studio_id')}`,
  studioId, galleryId, gallery.currentVersion, actor);
  const approvals = await all(db, `SELECT a.* FROM photo_gallery_approvals a
    WHERE a.studio_id=? AND a.gallery_id=? AND a.version<=? AND ${member('a.studio_id')}
    ORDER BY a.version`, studioId, galleryId, gallery.currentVersion, actor);
  // Re-check access after collecting the proof data; avoid returning a mixed detail after revocation.
  await requireMembership(db, studioId, actor);
  return json({ ...gallery, latestRevision: latest ? revisionDto(latest) : null, approvals: approvals.map(approvalDto) });
}

async function listRevisions(db, studioId, galleryId, actor) {
  await requireGallery(db, studioId, galleryId, actor);
  const revisions = await all(db, `SELECT r.version,r.created_at AS createdAt,r.created_by AS createdBy
    FROM photo_gallery_revisions r WHERE r.studio_id=? AND r.gallery_id=? AND ${member('r.studio_id')}
    ORDER BY r.version DESC`, studioId, galleryId, actor);
  return json({ revisions });
}

async function getRevision(db, studioId, galleryId, actor, versionValue) {
  if (!/^[0-9]+$/u.test(versionValue)) notFound();
  const revision = await first(db, `SELECT r.* FROM photo_gallery_revisions r
    WHERE r.studio_id=? AND r.gallery_id=? AND r.version=? AND ${member('r.studio_id')}`,
  studioId, galleryId, version(Number(versionValue)), actor);
  if (!revision) notFound();
  return json(revisionDto(revision));
}

async function createRevision(db, studioId, galleryId, actor, request) {
  await requireGallery(db, studioId, galleryId, actor);
  const body = await jsonBody(request);
  const expected = version(body.expectedVersion, true);
  const items = itemsOf(body.items);
  if (expected === Number.MAX_SAFE_INTEGER) reject(400, 'Invalid version');
  const now = new Date().toISOString();
  const result = await run(db, `INSERT INTO photo_gallery_revisions
    (studio_id,gallery_id,version,items_json,created_by,created_at)
    SELECT g.studio_id,g.id,?,?,?,? FROM photo_galleries g
    WHERE g.studio_id=? AND g.id=? AND ${member('g.studio_id')}
      AND COALESCE((SELECT MAX(r.version) FROM photo_gallery_revisions r
       WHERE r.studio_id=g.studio_id AND r.gallery_id=g.id),0)=?
    ON CONFLICT(studio_id,gallery_id,version) DO NOTHING
  `, expected + 1, JSON.stringify(items), actor, now, studioId, galleryId, actor, expected);
  if (!changed(result)) {
    await requireGallery(db, studioId, galleryId, actor);
    reject(409, 'Gallery changed; reload before creating a revision');
  }
  return json({ version: expected + 1, items, createdAt: now, createdBy: actor }, 201);
}

async function approve(db, studioId, galleryId, actor, request) {
  const gallery = await requireGallery(db, studioId, galleryId, actor);
  const body = await jsonBody(request);
  const expected = version(body.version);
  const selectedAssetIds = distinct(array(body.selectedAssetIds, 'selected IDs').map(assetId));
  if (gallery.currentVersion !== expected) reject(409, 'Gallery changed; reload before approving');
  const revision = await first(db, `SELECT r.items_json FROM photo_gallery_revisions r
    WHERE r.studio_id=? AND r.gallery_id=? AND r.version=? AND ${member('r.studio_id')}`,
  studioId, galleryId, expected, actor);
  if (!revision) notFound();
  const available = new Set(JSON.parse(revision.items_json).map((item) => item.assetId));
  if (selectedAssetIds.some((id) => !available.has(id))) reject(400, 'Select only items in this revision');
  const now = new Date().toISOString();
  const result = await run(db, `INSERT INTO photo_gallery_approvals
    (studio_id,gallery_id,version,selected_ids_json,created_by,created_at)
    SELECT r.studio_id,r.gallery_id,r.version,?,?,? FROM photo_gallery_revisions r
    WHERE r.studio_id=? AND r.gallery_id=? AND r.version=? AND ${member('r.studio_id')}
      AND r.version=(SELECT MAX(latest.version) FROM photo_gallery_revisions latest
       WHERE latest.studio_id=r.studio_id AND latest.gallery_id=r.gallery_id)
    ON CONFLICT(studio_id,gallery_id,version) DO NOTHING
  `, JSON.stringify(selectedAssetIds), actor, now, studioId, galleryId, expected, actor);
  if (!changed(result)) {
    await requireGallery(db, studioId, galleryId, actor);
    reject(409, 'This revision changed or already has an approval');
  }
  return json({ version: expected, selectedAssetIds, createdAt: now, createdBy: actor }, 201);
}

function routeParts(path) {
  try {
    return path.split('/').slice(1).map(decodeURIComponent);
  } catch {
    notFound();
  }
}

function validIdentity(identity) {
  try {
    subject(identity?.subject);
    return true;
  } catch {
    return false;
  }
}

// Inject only a trusted adapter that verifies a real identity and resolves teamAdmin server-side.
// Never wire this directly to user-supplied headers, cookies, claims, or request bodies.
export async function sessionFromBinding(request,env) {
 const cookie=request.headers.get('cookie');
 if(!cookie||cookie.length>8192||!env?.IDENTITY?.fetch||!env.DB||!env.AUTH_ORIGIN)return null;
 let origin;try{origin=new URL(env.AUTH_ORIGIN)}catch{return null}
 if(origin.protocol!=='https:'||origin.origin!==env.AUTH_ORIGIN)return null;
 let res;try{res=await env.IDENTITY.fetch(new Request(origin.origin+'/api/auth/get-session',{headers:{Cookie:cookie,Accept:'application/json'},redirect:'manual'}))}catch{return null}
 if(res.status!==200)return null;
 let data;try{data=await res.json()}catch{return null}
 const u=data?.user, session=data?.session;
 if(!u||!session||u.emailVerified!==true||session.userId!==u.id||!Number.isFinite(Date.parse(session.expiresAt))||Date.parse(session.expiresAt)<=Date.now())return null;
 const identity={subject:u.id};if(!validIdentity(identity))return null;
 identity.teamAdmin=!!await first(env.DB,'SELECT subject FROM photo_team_operators WHERE subject=? AND active=1',u.id);return identity;
}
const confirmedPurchase=async(db,ref,owner)=>!!await first(db,'SELECT 1 ok FROM photo_verified_purchases WHERE purchase_reference=? AND owner_subject=? AND active=1',ref,owner);
const reviewHelpers={requireGallery,jsonBody,reject,notFound,json,assetId};
export function createPhotoStudioWorker({ resolveIdentity = sessionFromBinding, confirmPurchase = confirmedPurchase, guestPilot, albumPilot, directoryPilot, costingPilot, signInPage, projectAssociationRequestPilot } = {}) {
  return {
    async fetch(request, env) {
      try {
        const url = new URL(request.url);
        if(request.method==='GET' && env?.ALBUM_UI?.fetch && ['/desk/album/','/desk/album/editor.js','/desk/album/style.css'].includes(url.pathname)){
          const user=await resolveIdentity(request,env);
          if(!validIdentity(user))reject(401,'Sign in required');
          if(!await first(env.DB,'SELECT 1 FROM photo_studio_memberships WHERE subject=? AND active=1',user.subject))notFound();
          const asset=await env.ALBUM_UI.fetch(new Request(url.origin+url.pathname,{redirect:'manual'}));
          if(!asset.ok)notFound();
          const response=new Response(asset.body,asset);
          response.headers.set('cache-control','private, no-store');
          response.headers.set('referrer-policy','no-referrer');
          response.headers.set('x-content-type-options','nosniff');
          response.headers.set('content-security-policy',"default-src 'none'; connect-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src blob: data:; object-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'");
          return response;
        }
        const costing=env?.STUDIO_COSTING==="enabled" && costingPilot;
        if(costing && request.method==="GET"){const page=costing.page(url.pathname);if(page)return page;}
        const directory=env?.STUDIO_DIRECTORY==="enabled" && directoryPilot;
        if(directory && request.method==="GET"){const page=directory.page(url.pathname,env.STUDIO_EVALUATION_DIRECTORY_SCOPE==='enabled');if(page)return page;}
        const albums=env?.STUDIO_ALBUM_PILOT==="enabled" && albumPilot;
        if(albums && request.method==="GET"){const page=albums.page(url.pathname);if(page)return page;}
        const events = env?.STUDIO_GUEST_PILOT==="enabled" && guestPilot;
        if(events && request.method==="GET"){const page=events.page(url.pathname);if(page)return page;}
        // Explicit review gate; no manager role in owner evaluation or other restricted modes.
        const bookingManagersEnabled=env?.STUDIO_BOOKING_MANAGERS==='enabled'&&env.STUDIO_BOOKINGS==='enabled'
          &&env.STUDIO_OPERATIONS==='enabled'&&env.STUDIO_REQUESTS==='enabled'
          &&env.STUDIO_EVALUATION_BOOKINGS_SCOPE!=='enabled'&&env.STUDIO_EVALUATION_DIRECTORY_SCOPE!=='enabled'
          &&env.STUDIO_EVALUATION_EVENT_RECORDS_SCOPE!=='enabled';
        const studioAuth = !!signInPage && env?.STUDIO_AUTH_UI==='enabled' && url.origin===env.AUTH_ORIGIN && !!env?.IDENTITY?.fetch;
        const bookingsOnly=env?.STUDIO_EVALUATION_BOOKINGS_SCOPE==='enabled'&&env.STUDIO_BOOKINGS==='enabled';
        const directoryOnly=env?.STUDIO_EVALUATION_DIRECTORY_SCOPE==='enabled'&&!!directory;
        const evaluationEvents=env?.STUDIO_EVALUATION_EVENT_RECORDS_SCOPE==='enabled';
        const officeEnabled = bookingsOnly || (env?.STUDIO_OPERATIONS==='enabled' && env.STUDIO_REQUESTS==='enabled' && env.STUDIO_BOOKINGS==='enabled');
        const signIn = signInPage?.(request,url.pathname,studioAuth,{operations:officeEnabled,bookingsOnly,directoryOnly,directory:!!directory,events:!!events||evaluationEvents,eventRecords:evaluationEvents,costing:!!costing});
        if(signIn)return signIn;
        const recipientPage=activationPage(request,url.pathname,studioAuth)||reviewPage(request,url.pathname)||deskPage(request,url.pathname,officeEnabled,!!env?.ALBUM_UI?.fetch,!!events||evaluationEvents,!!directory,env?.STUDIO_PROOF_ALLOWANCE==="enabled",!!costing,studioAuth,bookingsOnly,directoryOnly,evaluationEvents,bookingManagersEnabled); if(recipientPage)return recipientPage;
        const parts = routeParts(url.pathname);
        const method = request.method;
        if (parts[0] !== 'api') notFound();
        if (!['GET', 'POST', 'PUT', 'DELETE'].includes(method)) reject(405, 'Method not allowed');
        if (method !== 'GET') assertSameOrigin(request, url);
        if (parts[1]==='review') return await recipientReview(request,env,parts,reviewHelpers);
        const identity = await resolveIdentity(request, env);
        if (!validIdentity(identity)) reject(401, 'Sign in required');
        const db = env?.DB;
        if (!db) reject(503, 'Photo Studio is unavailable');
        const actor = identity.subject;
        const expectedActor=request.headers.get('x-studio-context');
        if(expectedActor!==null && expectedActor!==encodeURIComponent(actor))reject(403,'Account changed. Refresh access.');
        if(projectAssociationRequestPilot && parts[1]==='project-association-requests')return await projectAssociationRequestPilot({request,db,actor,env,url,parts,json,jsonBody,reject,notFound});
        if(costing && parts[1]==="costing")return await costing.api({request,db,actor,parts,first,all,json,jsonBody,reject,notFound});
        if(directory && parts[1]==="directory")return await directory.api({request,db,actor,parts,url,all,first,json,reject,jsonBody,notFound,version});
        if(albums && parts[1]==="albums")return await albums.api({request,db,actor,env,parts,url,all,first,run,json,reject,jsonBody,notFound,subject,version});
        if(events && parts[1]==="events")return await events.api({request,db,actor,env,parts,url,all,first,run,json,reject,jsonBody,notFound});
        if (env.STUDIO_OPERATIONS==='enabled' && parts[1]==='assignments') return await operations(db,actor,request,parts,false);
        if (parts.length === 2 && parts[1] === 'session' && method === 'GET') return await session(db, identity);
        if(parts.length===3 && parts[1]==='studio-activation' && parts[2]==='consume' && method==='POST'){
          return await consumeActivation(db,actor,await jsonBody(request),{json,reject});
        }
        if (env.STUDIO_REQUESTS === 'enabled' && parts[1] === 'studio-requests') {
          return await studioRequests(db, actor, request, url, parts.slice(2), false);
        }
        if (parts[1] === 'team') {
          if (identity.teamAdmin !== true) reject(403, 'Team access required');
          if (!await first(db, 'SELECT 1 FROM photo_team_operators WHERE subject=? AND active=1', actor)) reject(403, 'Team access required');
          if (env.STUDIO_REQUESTS === 'enabled' && parts[2] === 'studio-requests') {
            return await studioRequests(db, actor, request, url, parts.slice(3), true);
          }
          if (env.STUDIO_OPERATIONS==='enabled' && parts[2]==='workspaces') return await operations(db,actor,request,parts,true);
          if (parts[2] !== 'studios') notFound();
          if (parts.length === 3 && method === 'POST') return await provision(db, actor, request, confirmPurchase);
          if(parts.length===5 && parts[4]==='activation'){
            if(method==='GET')return json(await activationInfo(db,parts[3])??notFound());
            if(method==='POST')return await issueActivation(db,parts[3],actor,await jsonBody(request),{json,reject});
          }
          if (parts[4] === 'members') {
            if (env.STUDIO_OPERATIONS==='enabled' && parts.length===5 && method==='GET') {
              const cursor=url.searchParams.get('after')??'';
              if(cursor)subject(cursor);
              const rows=await all(db,`SELECT m.subject,
                CASE WHEN m.active=1 THEN 'active'
                  WHEN p.subject IS NOT NULL THEN 'suspended'
                  ELSE 'revoked' END AS state
                FROM photo_studio_memberships m JOIN photo_studios s ON s.id=m.studio_id
                LEFT JOIN photo_paused_members p ON p.studio_id=m.studio_id AND p.subject=m.subject
                WHERE m.studio_id=? AND m.subject<>s.owner_subject AND m.subject>?
                AND EXISTS(SELECT 1 FROM photo_team_operators WHERE subject=? AND active=1)
                ORDER BY m.subject LIMIT 51`,parts[3],cursor,actor);
              return json({staff:rows.slice(0,50),next:rows.length>50?rows[49].subject:null});
            }
            const paused = env.STUDIO_OPERATIONS==='enabled' && !!await first(db,'SELECT 1 FROM photo_paused WHERE studio_id=?',parts[3]);
            if (paused && method==='POST') reject(409,'Workspace suspended');
            if (parts.length === 5 && method === 'POST') return await addMember(db, parts[3], actor, request);
            if (parts.length === 6 && method === 'DELETE') return await revokeMember(db, parts[3], actor, parts[5]);
          }
          notFound();
        }
        if(bookingManagersEnabled&&parts[1]==='studios'&&parts.length===4&&
          (parts[3]==='booking-manager-designations'||parts[3]==='booking-context')){
          const managerApi=await import('./booking-manager-api.mjs');
          const scope=bookingOwnerScope(parts[2],actor),helpers={first,all,json,jsonBody,notFound,reject,subject,version};
          return await (parts[3]==='booking-manager-designations'?managerApi.bookingManagerDesignations:managerApi.bookingManagerContext)
            (db,parts[2],actor,request,scope,helpers);
        }
        if (env.STUDIO_BOOKINGS === 'enabled' && parts[1] === 'studios' && parts[3] === 'bookings' && parts.length <= 5) {
          if (parts[4] && !/^[a-zA-Z0-9_-]{1,80}$/.test(parts[4])) notFound();
          const managerApi=bookingManagersEnabled?await import('./booking-manager-api.mjs'):null;
          return await bookings(db,actor,request,url,parts[2],parts[4],managerApi);
        }
        if (parts[1] !== 'studios' || !Object.hasOwn(collections, parts[3])) notFound();
        const [, , studioId, kind, galleryId, galleryAction, oldVersion] = parts;
        await requireMembership(db, studioId, actor);
        if((env.STUDIO_OPERATIONS==='enabled'||bookingsOnly) && kind==='clients' && parts.length===5 && method==='PUT')
          return await renameClient(db,studioId,actor,galleryId,request);
        const review = await studioReview(request,env,parts,actor,reviewHelpers);
        if(review)return review;
        if (parts.length === 4) {
          if (method === 'GET') return await listCollection(db, studioId, actor, kind);
          if (method === 'POST') return await createCollection(db, studioId, actor, kind, request);
        }
        if (kind !== 'galleries') notFound();
        if (parts.length === 5 && method === 'GET') return await galleryDetail(db, studioId, galleryId, actor);
        if (parts.length === 6 && galleryAction === 'revisions') {
          if (method === 'POST') return await createRevision(db, studioId, galleryId, actor, request);
          if (method === 'GET') return await listRevisions(db, studioId, galleryId, actor);
        }
        if (parts.length === 7 && galleryAction === 'revisions' && method === 'GET') {
          return await getRevision(db, studioId, galleryId, actor, oldVersion);
        }
        if (parts.length === 6 && galleryAction === 'approvals' && method === 'POST') {
          return await approve(db, studioId, galleryId, actor, request);
        }
        notFound();
      } catch (error) {
        if (error instanceof ApiError) return json({ error: error.message }, error.status);
        return json({ error: 'Photo Studio request could not be completed' }, 500);
      }
    },
  };
}

export default createPhotoStudioWorker();
