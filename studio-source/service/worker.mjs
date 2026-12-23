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
    return { assetId: assetId(item.assetId), fileName, ...(item.ceremony == null ? {} : {ceremony:name(item.ceremony,'ceremony',120)}) };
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

async function addMember(db, studioId, actor, request) {
  const body = await jsonBody(request);
  const assignee = subject(body.subject);
  const result = await run(db, `
    INSERT INTO photo_studio_memberships (studio_id,subject,active,updated_by,updated_at)
    SELECT id,?,1,?,? FROM photo_studios WHERE id=?
      AND NOT EXISTS(SELECT 1 FROM photo_owner_activations a WHERE a.studio_id=photo_studios.id AND a.used_at IS NULL)
    ON CONFLICT (studio_id,subject) DO NOTHING
  `, assignee, actor, new Date().toISOString(), studioId);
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
    statement(db,`UPDATE photo_studio_memberships SET active=0,updated_by=?,updated_at=?
      WHERE studio_id=? AND subject=? AND active=1`,actor,new Date().toISOString(),studioId,assignee),
    statement(db,`UPDATE photo_owner_activations SET revoked_at=unixepoch(),revoked_by=?,token_digest=NULL
      WHERE studio_id=? AND revoked_at IS NULL AND EXISTS(SELECT 1 FROM photo_studios WHERE id=? AND owner_subject=?)`,actor,studioId,studioId,assignee),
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
async function sessionFromBinding(request,env) {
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
export function createPhotoStudioWorker({ resolveIdentity = sessionFromBinding, confirmPurchase = confirmedPurchase } = {}) {
  return {
    async fetch(request, env) {
      try {
        const url = new URL(request.url);
        const recipientPage=activationPage(request,url.pathname)||reviewPage(request,url.pathname)||deskPage(request,url.pathname); if(recipientPage)return recipientPage;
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
        if (parts.length === 2 && parts[1] === 'session' && method === 'GET') return await session(db, identity);
        if(parts.length===3 && parts[1]==='studio-activation' && parts[2]==='consume' && method==='POST'){
          return await consumeActivation(db,actor,await jsonBody(request),{json,reject});
        }
        if (parts[1] === 'team') {
          if (identity.teamAdmin !== true) reject(403, 'Team access required');
          if (parts[2] !== 'studios') notFound();
          if (parts.length === 3 && method === 'POST') return await provision(db, actor, request, confirmPurchase);
          if(parts.length===5 && parts[4]==='activation'){
            if(method==='GET')return json(await activationInfo(db,parts[3])??notFound());
            if(method==='POST')return await issueActivation(db,parts[3],actor,await jsonBody(request),{json,reject});
          }
          if (parts[4] === 'members') {
            if (parts.length === 5 && method === 'POST') return await addMember(db, parts[3], actor, request);
            if (parts.length === 6 && method === 'DELETE') return await revokeMember(db, parts[3], actor, parts[5]);
          }
          notFound();
        }
        if (parts[1] !== 'studios' || !Object.hasOwn(collections, parts[3])) notFound();
        const [, , studioId, kind, galleryId, galleryAction, oldVersion] = parts;
        await requireMembership(db, studioId, actor);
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
