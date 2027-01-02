import {annualTest,annualTestEnabled} from './annual-razorpay-test.mjs';
const ID = /^[a-zA-Z0-9_-]{16,96}$/;
const KEY = /^[a-zA-Z0-9_:-]{8,128}$/;
const encoder = new TextEncoder();
const MAX_HTML_BYTES = 512 * 1024; // Technical hold point, not a commercial allowance.
const LEASE_MS = 90_000;
// Fixed internal SQL literals; these record known uncertainty about immutable
// history independently of the job's current lease or later queued intent.
const RECOVERY_HISTORY_ERRORS = "('recovery-history-missing','recovery-history-conflict','recovery-history-malformed','recovery-history-unavailable')";
export const PUBLICATION_MEDIA_UNAVAILABLE = 'publication-media-unavailable';
const operation = (env, sql, ...params) => env.DB.prepare(sql).bind(...params);
const date = () => Date.now();

export class PublicationError extends Error {
  constructor(code, status = 409) {
    super(code);
    this.name = 'PublicationError';
    this.code = code;
    this.status = status;
  }
}

export function liveKey(publicId) {
  if (!ID.test(publicId || '')) throw new PublicationError('invalid-public-id');
  return `live/${publicId}/index.html`;
}

function generationOf(value) {
  const n = Number(value);
  if (!Number.isSafeInteger(n) || n < 1) throw new PublicationError('invalid-object-generation');
  return n;
}

function expirationOf(value) {
  if (value == null) return null;
  if (!Number.isSafeInteger(value) || value <= 0) throw new PublicationError('invalid-publication-expiry', 400);
  return value;
}

const GRACE_POLICY='owner-8299948189', GRACE_DAYS=15, GRACE_FIRST_KIND='calendar-first-grace-live-v1', GRACE_FIXED_KIND='calendar-grace-live-v1';
const GRACE_MS=GRACE_DAYS*86400000;
function graceAccessEnd(paidEnd){
  const access=paidEnd+GRACE_MS;
  if(!Number.isSafeInteger(paidEnd)||paidEnd<=0||!Number.isSafeInteger(access)||access>8640000000000000)
    throw new PublicationError('calendar-guest-grace-invalid');
  return access;
}
function localCalendarGraceEnabled(env){
  return localCalendarFirstEmitterEnabled(env)&&env.TEST_HOSTING_CALENDAR_GUEST_GRACE==='local-v1'&&
    /^https:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(env.APP_ORIGIN||'');
}
function calendarReadMode(env,first=false){
  return localCalendarGraceEnabled(env)?(first?'grace-first':'grace'):first;
}
const escapeMarker=value=>encodeURIComponent(value).replaceAll('-', '%2D');
function marker({ publicId, generation, kind, revisionId, expiresAt, guestAccessEndsAt }) {
  if(guestAccessEndsAt!==undefined){
    if(kind!=='live'||generation<2||guestAccessEndsAt!==graceAccessEnd(expiresAt))
      throw new PublicationError('calendar-guest-grace-invalid');
    return `<!-- sv:calendar-grace:v1:${escapeMarker(publicId)}:${generation}:${escapeMarker(revisionId)}:${expiresAt}:${guestAccessEndsAt}:15:${GRACE_POLICY} -->\n`;
  }
  // No comment delimiter or untrusted markup can be embedded.
  const rev = encodeURIComponent(revisionId || '').replaceAll('-', '%2D');
  return `<!-- sv:1:${publicId.replaceAll('-', '%2D')}:${generation}:${kind}:${rev}:${expiresAt ?? ''} -->\n`;
}

async function hash(value) {
  const digest = await crypto.subtle.digest('SHA-256', encoder.encode(value));
  return [...new Uint8Array(digest)].map(byte => byte.toString(16).padStart(2, '0')).join('');
}

function readIdentity(object, publicId, grace=false) {
  if (!object) return null;
  const metadata = object.customMetadata;
  if(grace&&metadata?.kind===GRACE_FIXED_KIND){
    const keys=['expiresAt','generation','graceDays','guestAccessEndsAt','kind','policyRevision','publicId','revisionId','sha256'];
    const gen=generationOf(metadata.generation),paid=Number(metadata.expiresAt),access=Number(metadata.guestAccessEndsAt),uploaded=object.uploaded?.getTime();
    if(Object.keys(metadata).sort().join(',')!==keys.join(',')||metadata.publicId!==publicId||gen<2||
      metadata.generation!==String(gen)||metadata.expiresAt!==String(paid)||metadata.guestAccessEndsAt!==String(access)||
      metadata.graceDays!=='15'||metadata.policyRevision!==GRACE_POLICY||access!==graceAccessEnd(paid)||
      typeof metadata.revisionId!=='string'||!metadata.revisionId.length||metadata.revisionId.length>128||/[^A-Za-z0-9_.:-]/.test(metadata.revisionId)||
      typeof metadata.sha256!=='string'||metadata.sha256.length!==64||/[^a-f0-9]/.test(metadata.sha256)||
      !Number.isSafeInteger(uploaded)||uploaded<=0||uploaded>=paid||typeof object.version!=='string'||!object.version||
      typeof object.httpEtag!=='string'||!object.httpEtag||!Number.isSafeInteger(object.size)||object.size<1||object.size>MAX_HTML_BYTES)
      throw new PublicationError('unrecognized-calendar-grace-object');
    return {publicId,generation:gen,kind:'live',revisionId:metadata.revisionId,expiresAt:paid,guestAccessEndsAt:access,
      sha256:metadata.sha256,etag:object.httpEtag,version:object.version,uploaded};
  }
  if (!metadata || metadata.publicId !== publicId ||
      !['live', 'tombstone'].includes(metadata.kind) ||
      (metadata.kind === 'live' ? !metadata.revisionId : !!metadata.revisionId || metadata.expiresAt != null) ||
      !/^[a-f0-9]{64}$/.test(metadata.sha256 || '')) {
    throw new PublicationError('unrecognized-live-object');
  }
  return {
    publicId, generation: generationOf(metadata.generation), kind: metadata.kind,
    revisionId: metadata.revisionId || null,
    expiresAt: expirationOf(metadata.expiresAt == null ? null : Number(metadata.expiresAt)),
    sha256: metadata.sha256, etag: object.httpEtag || `"${object.etag}"`,
  };
}

function samePublication(a, b) {
  return a.publicId === b.publicId && a.generation === b.generation && a.kind === b.kind &&
    a.revisionId === b.revisionId && a.expiresAt === b.expiresAt && a.guestAccessEndsAt===b.guestAccessEndsAt;
}

// New calendar carrier is recognized only for an explicitly local authorized
// withdrawal. Ordinary read/restore/republish/QR and the default gate still
// reject it. Its logical current identity is NOT a durable first-term receipt.
function localCalendarWithdrawalEnabled(env) {
  return localCalendarOrderCarrierEnabled(env) &&
    env.TEST_HOSTING_CALENDAR_WITHDRAWAL === 'local-v1';
}
function localCalendarFixedBridgeEnabled(env) {
  return localCalendarWithdrawalEnabled(env) && env.TEST_HOSTING_CALENDAR_FIXED_BRIDGE === 'local-v1';
}
function calendarFirstPrefix(publicId, revisionId, grace=false) {
  const escape = value => encodeURIComponent(value).replaceAll('-', '%2D');
  if(grace)return `<!doctype html>\n<!-- sv:calendar-first-grace:v1:${escape(publicId)}:1:${escape(revisionId)}:12:Asia/Kolkata:15:${GRACE_POLICY} -->\n`;
  return `<!doctype html>\n<!-- sv:calendar-first:v1:${escape(publicId)}:1:${escape(revisionId)}:12:Asia/Kolkata -->\n`;
}
async function readCalendarFirstForWithdrawal(object, publicId, grace=false) {
  const metadata = object.customMetadata;
  const fields = ['calendar','generation','kind','months','publicId','revisionId','sha256',
    ...(grace?['graceDays','policyRevision']:[])].sort();
  if (!metadata || Object.keys(metadata).sort().join(',') !== fields.join(',') ||
      metadata.publicId !== publicId || metadata.kind !== (grace?GRACE_FIRST_KIND:'calendar-first-live-v1') ||
      (grace&&(metadata.graceDays!=='15'||metadata.policyRevision!==GRACE_POLICY)) ||
      metadata.generation !== '1' || metadata.months !== '12' || metadata.calendar !== 'Asia/Kolkata' ||
      typeof metadata.revisionId !== 'string' || !/^[A-Za-z0-9_.:-]{1,128}$/.test(metadata.revisionId) ||
      !/^[a-f0-9]{64}$/.test(metadata.sha256 || '') ||
      typeof object.version !== 'string' || !object.version ||
      typeof object.httpEtag !== 'string' || !object.httpEtag ||
      !Number.isSafeInteger(object.size) || object.size < 1 || object.size > MAX_HTML_BYTES) {
    throw new PublicationError('unrecognized-calendar-first-object');
  }
  const uploaded = object.uploaded?.getTime();
  let expiresAt;
  try {
    // Lazy pure dependency, only on the local withdrawal read path. Existing
    // raw standalone native publication fixture/default reads remain unchanged.
    const { addHostingCalendarMonthsIst } = await import('./hosting-calendar-term.mjs');
    expiresAt = addHostingCalendarMonthsIst(uploaded, 12);
  } catch {
    throw new PublicationError('unrecognized-calendar-first-object');
  }
  const prefix = calendarFirstPrefix(publicId, metadata.revisionId,grace);
  const html = await object.text();
  if (encoder.encode(html).byteLength !== object.size || !html.startsWith(prefix) ||
      !/^<html\b[\s\S]*<\/html>$/i.test(html.slice(prefix.length)) ||
      await hash(html) !== metadata.sha256) throw new PublicationError('calendar-first-object-integrity-mismatch');
  return { publicId, generation: 1, kind: 'live', revisionId: metadata.revisionId, expiresAt,
    sha256: metadata.sha256, etag: object.httpEtag, html, calendarFirst: true, uploaded, version: object.version,
    ...(grace?{guestAccessEndsAt:graceAccessEnd(expiresAt)}:{}) };
}

async function readObject(bucket, key, publicId, calendarWithdrawal = false) {
  const obj = await bucket.get(key);
  if (!obj) return null;
  try {
    if ((calendarWithdrawal===true||calendarWithdrawal==='grace-first') && obj.customMetadata?.kind === 'calendar-first-live-v1') {
      return await readCalendarFirstForWithdrawal(obj, publicId);
    }
    if(calendarWithdrawal==='grace-first'&&obj.customMetadata?.kind===GRACE_FIRST_KIND)
      return await readCalendarFirstForWithdrawal(obj,publicId,true);
    const identity = readIdentity(obj, publicId, calendarWithdrawal==='grace'||calendarWithdrawal==='grace-first');
    if (obj.size > MAX_HTML_BYTES) throw new PublicationError('html-too-large');
    const html = await obj.text(),prefix=`<!doctype html>\n${marker(identity)}`;
    if (!html.startsWith(prefix) || await hash(html) !== identity.sha256 ||
      (identity.guestAccessEndsAt!==undefined&&(encoder.encode(html).byteLength!==obj.size||!/^<html\b[\s\S]*<\/html>$/i.test(html.slice(prefix.length))))) {
      throw new PublicationError('object-body-metadata-mismatch');
    }
    return { ...identity, html };
  } catch (error) {
    if (!obj.bodyUsed) await obj.body?.cancel().catch(() => {});
    throw error;
  }
}

function writeOptions(target, observed = null) {
  const customMetadata = {
    publicId: target.publicId, generation: String(target.generation), kind: target.kind,
    sha256: target.sha256,
  };
  if (target.revisionId) customMetadata.revisionId = target.revisionId;
  if (target.expiresAt !== null) customMetadata.expiresAt = String(target.expiresAt);
  if(target.guestAccessEndsAt!==undefined){
    if(target.kind!=='live'||target.generation<2||target.guestAccessEndsAt!==graceAccessEnd(target.expiresAt))
      throw new PublicationError('calendar-guest-grace-invalid');
    Object.assign(customMetadata,{kind:GRACE_FIXED_KIND,guestAccessEndsAt:String(target.guestAccessEndsAt),graceDays:'15',policyRevision:GRACE_POLICY});
  }
  return {
    onlyIf: new Headers(observed ? { 'If-Match': observed.etag } : { 'If-None-Match': '*' }),
    httpMetadata: { contentType: 'text/html; charset=utf-8' },
    customMetadata,
  };
}

function historyKey(target) {
  liveKey(target.publicId);
  return `history/${target.publicId}/${generationOf(target.generation)}/index.html`;
}

function freezeHtml(target, rendered) {
  if (target.kind === 'tombstone') {
    rendered = '<!doctype html><html lang="en"><title>Invitation unavailable</title><p>Invitation unavailable.</p></html>';
  }
  const body = rendered?.match(/^\s*<!doctype html>\s*(<html\b[\s\S]*<\/html>)\s*$/i)?.[1];
  if (!body) throw new PublicationError('invalid-rendered-document');
  const html = `<!doctype html>\n${marker(target)}${body}`;
  if (encoder.encode(html).byteLength > MAX_HTML_BYTES) throw new PublicationError('html-too-large');
  return html;
}

async function prepareArtifact(bucket, target, render, read=readObject) {
  const key = historyKey(target);
  let saved = await read(bucket, key, target.publicId);
  if (!saved) {
    const html = freezeHtml(target, target.kind === 'live' ? await render(target) : undefined);
    const artifact = { ...target, html, sha256: await hash(html) };
    const savedObject = await bucket.put(key, html, writeOptions(artifact));
    if (savedObject) return artifact;
    saved = await read(bucket, key, target.publicId);
  }
  if (!saved || !samePublication(saved, target)) throw new PublicationError('immutable-history-conflict');
  return saved;
}

/**
 * The only linearization point for guest state is a successful conditional R2
 * PUT of the complete live object. The pending D1 intent and worker lease do
 * not establish a distributed transaction. A newer write (including a
 * tombstone) changes the ETag, and the content marker defeats identical-HTML
 * ABA. Expired workers may race only for the same already-frozen artifact.
 * Direct edits/deletes or in-place restores of live keys violate this model.
 */
export async function promoteArtifact(bucket, artifact, canWrite = async () => true) {
  return promoteArtifactWithReader(bucket, artifact, canWrite, readObject);
}
async function promoteArtifactWithReader(bucket, artifact, canWrite, readCurrent) {
  const key = liveKey(artifact.publicId);
  for (let tries = 0; tries < 5; tries++) {
    const observed = await readCurrent(bucket, key, artifact.publicId);
    if (observed?.generation > artifact.generation) return { outcome: 'superseded', observed };
    if (observed?.generation === artifact.generation) {
      if (!samePublication(observed, artifact) || (artifact.sha256 && observed.sha256 !== artifact.sha256)) {
        throw new PublicationError('conflicting-publication-generation');
      }
      return { outcome: 'done', observed };
    }
    if (!(await canWrite())) return { outcome: 'stopped', observed };
    const result = await bucket.put(key, artifact.html, writeOptions(artifact, observed));
    if (result) return { outcome: 'done', observed: artifact };
  }
  throw new PublicationError('publication-cas-contention');
}

function observationStatement(env, invitationId, row, now) {
  return operation(env, `
    INSERT INTO publication_live (invitation_id, public_id, generation, revision_id, kind, expires_at, observed_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(invitation_id) DO UPDATE SET
      generation = excluded.generation, public_id = excluded.public_id,
      revision_id = excluded.revision_id, kind = excluded.kind, expires_at = excluded.expires_at,
      observed_at = excluded.observed_at
    WHERE excluded.generation > publication_live.generation`,
    invitationId, row.publicId, row.generation, row.revisionId, row.kind, row.expiresAt, now);
}

async function ownerInvitation(env, ownerId, invitationId) {
  if (!ownerId || !invitationId) throw new PublicationError('invitation-not-found', 404);
  const invitation = await operation(env,
    'SELECT id, public_id FROM invitations WHERE id = ? AND owner_id = ?',
    invitationId, ownerId).first();
  if (!invitation) throw new PublicationError('invitation-not-found', 404);
  return invitation;
}

/**
 * Restore gate: pause writes/background jobs, then reconcile each restored
 * invitation with the intact live bucket BEFORE reopening queue writes.
 * Live first, deleted keys never synthesized, unknown/storage errors fail closed.
 * Keep public-ID mapping in backups; unknown IDs need manual review.
 */
export async function reconcileRestoredPublication(env, { invitationId, publicId }) {
  return reconcileCurrentPublication(env, { invitationId, publicId }, false);
}
// The current special carrier must be tied to the existing first purchase
// intent. Do not require a known term receipt or a current entitlement to
// withdraw; the actual existing owner check remains the authority.
async function assertLocalCalendarWithdrawalIdentity(env, invitationId, observed, recorded) {
  const first = await operation(env, `
    SELECT j.generation FROM publication_jobs j
    JOIN payment_orders o ON o.invitation_id=j.invitation_id AND o.revision_id=j.revision_id
    WHERE j.invitation_id=? AND j.generation=1 AND j.kind='live' AND j.expires_at IS NULL
      AND j.revision_id=? AND j.request_key='purchase:'||o.id AND o.paid_at>0 AND o.paid_at>=o.created_at`,
    invitationId, observed.revisionId).first();
  if (first?.generation !== 1 || (recorded && (recorded.public_id !== observed.publicId ||
      recorded.generation !== observed.generation || recorded.revision_id !== observed.revisionId ||
      recorded.kind !== 'live' || recorded.expires_at !== observed.expiresAt))) {
    throw new PublicationError('calendar-first-withdrawal-identity-unverified');
  }
}
async function reconcileCurrentPublication(env, { invitationId, publicId }, calendarWithdrawal, allowLocalGrace=false) {
  const invitation = await operation(env, 'SELECT id, public_id FROM invitations WHERE id = ?', invitationId).first();
  if (!invitation || invitation.public_id !== publicId) {
    throw new PublicationError('restore-public-id-mismatch');
  }
  const [observed, recorded] = await Promise.all([
    readObject(env.PUBLISHED_HTML, liveKey(publicId), publicId, allowLocalGrace?calendarReadMode(env,calendarWithdrawal):calendarWithdrawal),
    operation(env, 'SELECT public_id, generation, revision_id, kind, expires_at FROM publication_live WHERE invitation_id = ?',
      invitationId).first(),
  ]);
  // A restored observation must identify the same immutable public link as the
  // trusted invitation. A higher R2 generation cannot authorize silently
  // rewriting a different recorded URL mapping.
  if (recorded && recorded.public_id !== publicId) throw new PublicationError('restore-public-id-mismatch');
  if (observed?.calendarFirst) {
    await assertLocalCalendarWithdrawalIdentity(env, invitationId, observed, recorded);
    // No logical live observation, term activation, or expiry source is
    // inserted from the special carrier. The existing gen1 purchase intent
    // establishes the next tombstone generation; unknown receipt remains unknown.
    return { generation: observed.generation, kind: 'live' };
  }
  if (!observed && recorded) throw new PublicationError('recorded-live-object-missing');
  if (observed && recorded && (recorded.generation > observed.generation ||
      (recorded.generation === observed.generation &&
        (recorded.revision_id !== observed.revisionId || recorded.kind !== observed.kind ||
          recorded.expires_at !== observed.expiresAt)))) {
    throw new PublicationError('restored-live-object-needs-operator-review');
  }
  if(observed?.guestAccessEndsAt!==undefined&&!calendarWithdrawal){
    const receipt=await readLocalCalendarBridgeReceipt(env,invitationId);
    if(receipt.raw.publicId!==publicId||receipt.activation.expiresAtMs!==observed.expiresAt||receipt.guestAccessEndsAt!==observed.guestAccessEndsAt)
      throw new PublicationError('calendar-guest-grace-receipt-unverified');
  }
  if (observed) await observationStatement(env, invitationId, observed, date()).run();
  return observed ? { generation: observed.generation, kind: observed.kind,
    ...(observed.guestAccessEndsAt===undefined?{}:{expiresAt:observed.expiresAt,guestAccessEndsAt:observed.guestAccessEndsAt}) } : null;
}

export function initialPublicationStatement(env, { invitationId, revisionId, orderId, expiresAt, now = date() }) {
  // Inclusion in the same D1 batch after verified entitlement INSERT is mandatory.
  // No late retry supersedes an existing owner action or a recovered live fence.
  return operation(env, `
    INSERT INTO publication_jobs
      (invitation_id, generation, request_key, revision_id, kind, expires_at, next_attempt_at, created_at)
    SELECT i.id, 1, ?, r.id, 'live', ?, ?, ?
    FROM invitations i
    JOIN entitlements e ON e.invitation_id = i.id AND e.order_id = ?
    JOIN revisions r ON r.invitation_id = i.id AND r.id = ?
    WHERE i.id = ?
      AND NOT EXISTS (SELECT 1 FROM publication_jobs WHERE invitation_id = i.id)
      AND NOT EXISTS (SELECT 1 FROM publication_live WHERE invitation_id = i.id)`,
    `purchase:${orderId}`, expirationOf(expiresAt), now, now, orderId, revisionId, invitationId);
}

async function queue(env, { ownerId, invitationId, revisionId = null, expiresAt, idempotencyKey, correction, protectInitialPurchase = false }, kind) {
  if (!KEY.test(idempotencyKey || '')) throw new PublicationError('invalid-idempotency-key', 400);
  if (kind === 'live' && !revisionId) throw new PublicationError('revision-not-found', 404);
  const invitation = await ownerInvitation(env, ownerId, invitationId);
  const live = await reconcileCurrentPublication(env, { invitationId, publicId: invitation.public_id },
    kind === 'tombstone' && localCalendarWithdrawalEnabled(env),true);
  if (correction && (kind !== 'live' || !Number.isSafeInteger(correction.generation) || correction.generation < 1 ||
      !Number.isSafeInteger(correction.version) || correction.version < 1)) {
    throw new PublicationError('invalid-publication-correction', 400);
  }
  const requestKey = correction ? `correction:${correction.generation}:${idempotencyKey}` : `owner:${idempotencyKey}`;
  // Guest continuation never extends the paid live queue. Recover the exact
  // immutable grace registration even after a tombstone, so a withdrawn
  // grace invitation cannot be requeued once its paid term has ended.
  let gracePaidEnd=live?.guestAccessEndsAt===undefined?undefined:live.expiresAt;
  if(kind==='live'&&localCalendarGraceEnabled(env)){
    const reg=await localCalendarReadRegistration(env,invitationId);
    if(reg){
      let registeredKind;
      try{registeredKind=JSON.parse(reg.target_json).kind;}catch{throw new PublicationError('calendar-guest-grace-receipt-unverified');}
      if(registeredKind===GRACE_FIRST_KIND){
        const receipt=await readLocalCalendarBridgeReceipt(env,invitationId);
        if(receipt.stored.owner_id!==ownerId||receipt.raw.publicId!==invitation.public_id||
           receipt.guestAccessEndsAt===undefined||(gracePaidEnd!==undefined&&gracePaidEnd!==receipt.activation.expiresAtMs))
          throw new PublicationError('calendar-guest-grace-receipt-unverified');
        gracePaidEnd=receipt.activation.expiresAtMs;
      }
    }
  }
  const now = date();
  if(kind==='live'&&gracePaidEnd!==undefined&&gracePaidEnd<=now)
    throw new PublicationError('hosting-term-expired',409);
  const expiration = kind === 'live' ? expirationOf(expiresAt) : null;
  const hasFailedMedia = `EXISTS (
    SELECT 1 FROM publication_jobs failed
    WHERE failed.invitation_id=i.id AND failed.generation=(SELECT MAX(generation) FROM publication_jobs WHERE invitation_id=i.id)
      AND failed.kind='live' AND failed.work_state='retry' AND failed.last_error=?)
    AND NOT EXISTS (SELECT 1 FROM publication_live WHERE invitation_id=i.id)`;
  // The customer API may not replace a paid, never-published candidate merely
  // by sending a normal publish request while its current generation is unresolved.
  const protect = kind === 'live' && protectInitialPurchase;
  const hasInitialPending = `EXISTS (
    SELECT 1 FROM publication_jobs pending
    WHERE pending.invitation_id=i.id AND pending.generation=(SELECT MAX(generation) FROM publication_jobs WHERE invitation_id=i.id)
      AND pending.kind='live' AND pending.work_state IN ('queued','running','retry'))
    AND NOT EXISTS (SELECT 1 FROM publication_live WHERE invitation_id=i.id)`;
  const extra = correction ? `AND i.draft_version=? AND ${hasFailedMedia}
    AND EXISTS (
      SELECT 1 FROM publication_jobs failed
      JOIN revisions old ON old.id=failed.revision_id AND old.invitation_id=i.id
      JOIN revisions chosen ON chosen.id=? AND chosen.invitation_id=i.id
      JOIN entitlements e ON e.invitation_id=i.id
      JOIN payment_orders paid ON paid.id=e.order_id AND paid.invitation_id=i.id AND paid.state='paid'
      JOIN revisions purchased ON purchased.id=paid.revision_id AND purchased.invitation_id=i.id
      WHERE failed.invitation_id=i.id AND failed.generation=?
        AND failed.generation=(SELECT MAX(generation) FROM publication_jobs WHERE invitation_id=i.id)
        AND (failed.expires_at IS NULL OR failed.expires_at>?)
        AND chosen.draft_version=i.draft_version AND chosen.draft_version>old.draft_version
        AND json_extract(chosen.snapshot,'$.templateId')=i.template_id
        AND json_extract(purchased.snapshot,'$.templateId')=i.template_id
        AND json_extract(chosen.snapshot,'$._versions')=json_extract(purchased.snapshot,'$._versions')
    )` : protect ? `AND NOT (${hasInitialPending})` : '';
  const extraParams = correction
    ? [correction.version, PUBLICATION_MEDIA_UNAVAILABLE, revisionId, correction.generation, now] : [];
  // One SQL write is atomic; conditional SELECT prevents zero-row guard bypasses.
  // Inherited cutoff means republish cannot accidentally extend hosting.
  await operation(env, `
    INSERT INTO publication_jobs
      (invitation_id, generation, request_key, revision_id, kind, expires_at, next_attempt_at, created_at)
    SELECT i.id,
      MAX(COALESCE((SELECT MAX(generation) FROM publication_jobs WHERE invitation_id = i.id), 0),
          COALESCE((SELECT generation FROM publication_live WHERE invitation_id = i.id), 0)) + 1,
      ?, ?, ?, CASE WHEN ? = 'live' THEN
        COALESCE((SELECT expires_at FROM publication_jobs WHERE invitation_id = i.id AND kind = 'live'
          AND expires_at IS NOT NULL ORDER BY generation DESC LIMIT 1),
          (SELECT expires_at FROM publication_live WHERE invitation_id = i.id), ?)
      ELSE NULL END, ?, ?
    FROM invitations i WHERE i.id = ? AND i.owner_id = ?
      AND (CASE WHEN ? = 'tombstone' THEN
        (EXISTS (SELECT 1 FROM publication_jobs j WHERE j.invitation_id = i.id) OR
         EXISTS (SELECT 1 FROM publication_live l WHERE l.invitation_id = i.id))
        ELSE (
          EXISTS (SELECT 1 FROM entitlements e WHERE e.invitation_id = i.id) AND
          EXISTS (SELECT 1 FROM revisions r WHERE r.invitation_id = i.id AND r.id = ?))
      END)
      ${extra}
      ${kind==='live'&&gracePaidEnd!==undefined?'AND ?>CAST(unixepoch(\'subsec\')*1000 AS INTEGER)':''}
    ON CONFLICT(invitation_id, request_key) DO NOTHING`,
    requestKey, revisionId, kind, kind, expiration, now, now, invitationId, ownerId, kind, revisionId, ...extraParams,
    ...(kind==='live'&&gracePaidEnd!==undefined?[gracePaidEnd]:[])).run();
  const queued = await operation(env, `
    SELECT generation, kind, revision_id FROM publication_jobs
    WHERE invitation_id = ? AND request_key = ?`, invitationId, requestKey).first();
  if (!queued) {
    if (correction || (protect && !live && await operation(env, `
      SELECT 1 FROM invitations i WHERE i.id=? AND (${hasInitialPending})`, invitationId).first())) {
      throw new PublicationError('publication-correction-changed');
    }
    throw new PublicationError('publication-not-authorized', 403);
  }
  if (queued.kind !== kind || queued.revision_id !== revisionId) {
    throw new PublicationError('idempotency-conflict');
  }
  return { generation: queued.generation, kind: queued.kind };
}
export const queuePublication = options => queue(options.env, options, 'live');
export const queueUnpublication = options => queue(options.env, { ...options, revisionId: null }, 'tombstone');

// Local-only technical bridge from an ALREADY successful special first marker.
// No first writer, route, authorization or schema supplied by this source.
// The disposable trusted paid pin and first receipt are both required.
async function readLocalCalendarBridgeReceipt(env, invitationId, claimed = null) {
  if (!localCalendarFixedBridgeEnabled(env)) throw new PublicationError('calendar-fixed-bridge-disabled');
  let stored;
  try {
    stored = await operation(env, `
      SELECT c.*,p.offer_id,p.offer_version,p.months,p.calendar,o.paid_at,
        o.revision_id,o.id AS paid_order_id,i.owner_id
      FROM calendar_first_live_rehearsal c
      JOIN invitations i ON i.id=c.invitation_id AND i.public_id=c.public_id
      JOIN entitlements e ON e.invitation_id=i.id AND e.order_id=c.order_id
      JOIN payment_orders o ON o.id=c.order_id AND o.invitation_id=i.id
      JOIN revisions r ON r.id=o.revision_id AND r.invitation_id=i.id
      JOIN local_hosting_calendar_order_pin p ON p.order_id=o.id
      JOIN publication_jobs j ON j.invitation_id=i.id AND j.generation=1
        AND j.revision_id=r.id AND j.kind='live' AND j.expires_at IS NULL AND j.request_key='purchase:'||o.id
      WHERE c.invitation_id=? AND c.activation_json IS NOT NULL AND c.receipt_json IS NOT NULL
        AND ${calendarProviderScope(env,'o')} AND o.state='paid' AND o.paid_at>0 AND o.paid_at>=o.created_at
        AND o.hosting_days IS NULL AND o.currency='INR' AND o.amount_paisa>=100
        AND p.invitation_id=i.id AND p.paid_revision_id=r.id AND p.amount_paisa=o.amount_paisa
        AND p.currency=o.currency AND p.order_created_at=o.created_at
        AND p.offer_id IN ('standard-invitation','premium-invitation','signature-invitation')
        AND p.offer_version BETWEEN 1 AND 9007199254740991 AND p.months=12 AND p.calendar='Asia/Kolkata'
        AND EXISTS(SELECT 1 FROM payment_captures capture WHERE capture.order_id=o.id
          AND capture.amount_paisa=o.amount_paisa AND capture.currency=o.currency AND capture.verified_at>=o.created_at)
        ${claimed ? `AND EXISTS(SELECT 1 FROM publication_jobs running WHERE running.invitation_id=i.id
          AND running.generation=? AND running.revision_id=r.id AND running.request_key=? AND running.kind='live'
          AND running.expires_at=? AND running.work_state='running' AND running.lease_id=? AND running.lease_until>?
          AND NOT EXISTS(SELECT 1 FROM publication_jobs newer WHERE newer.invitation_id=i.id AND newer.generation>running.generation))` : ''}`,
      invitationId,...(claimed?[claimed.row.generation,claimed.row.request_key,claimed.row.expires_at,claimed.leaseId,date()]:[])).first();
  } catch {
    throw new PublicationError('calendar-fixed-bridge-receipt-unavailable');
  }
  if (!stored) throw new PublicationError('calendar-fixed-bridge-receipt-unavailable');
  try {
    const sold = JSON.parse(stored.sold_json), target = JSON.parse(stored.target_json);
    const raw = JSON.parse(stored.receipt_json), activation = JSON.parse(stored.activation_json);
    const { resolveHostingSoldTerm } = await import('./hosting-calendar-term.mjs');
    const verified = resolveHostingSoldTerm({soldTerm:sold,existingActivation:activation,firstSuccessReceipt:null});
    const first = verified.activation?.firstSuccess;
    const grace=target.kind===GRACE_FIRST_KIND;
    const identityFields = ['publicId','generation','kind','revisionId','months','calendar','sha256','bodySha256',
      ...(grace?['graceDays','policyRevision']:[])];
    const exact = (obj,keys) => obj && Object.keys(obj).sort().join(',') === [...keys].sort().join(',');
    if (verified.status !== 'recorded' || sold.kind !== 'calendar-months' || sold.invitationId !== invitationId ||
        sold.orderId !== stored.order_id || sold.paidRevisionId !== stored.revision_id ||
        sold.offerRevision !== stored.offer_id + ':v' + stored.offer_version || sold.purchasedAtMs !== stored.paid_at ||
        sold.months !== 12 || sold.calendar !== 'Asia/Kolkata' ||
        !exact(target,identityFields) || !exact(raw,[...identityFields,'uploaded','version','etag']) ||
        identityFields.some(k=>target[k]!==raw[k]) || target.publicId !== stored.public_id ||
        target.generation !== 1 || target.kind !== (grace?GRACE_FIRST_KIND:'calendar-first-live-v1') ||
        (grace&&(!localCalendarGraceEnabled(env)||target.graceDays!==15||target.policyRevision!==GRACE_POLICY)) ||
        target.revisionId !== sold.paidRevisionId ||
        target.months !== 12 || target.calendar !== 'Asia/Kolkata' ||
        !/^[a-f0-9]{64}$/.test(raw.sha256 || '') || !/^[a-f0-9]{64}$/.test(raw.bodySha256 || '') ||
        typeof raw.version !== 'string' || !raw.version || typeof raw.etag !== 'string' || !raw.etag ||
        first.firstSucceededAtMs !== raw.uploaded || first.artifactSha256 !== raw.sha256 ||
        first.publishedRevisionId !== raw.revisionId || first.publicationGeneration !== 1 ||
        first.receiptRef !== 'r2receipt:' + await hash(JSON.stringify(raw))) throw Error('invalid receipt');
    return {stored,sold,raw,activation:verified.activation,requestKey:'calendar-fixed-bridge:'+stored.order_id,
      ...(grace?{guestAccessEndsAt:graceAccessEnd(verified.activation.expiresAtMs)}:{})};
  } catch {
    throw new PublicationError('calendar-fixed-bridge-receipt-unverified');
  }
}

async function validateCalendarBridgeCurrent(current, receipt) {
  if (!current) throw new PublicationError('calendar-fixed-bridge-current-missing');
  if (current.generation > 2) return current; // normal existing supersession; never treat as bridge proof
  if (current.publicId !== receipt.raw.publicId || current.revisionId !== receipt.raw.revisionId ||
      current.expiresAt !== receipt.activation.expiresAtMs || current.guestAccessEndsAt!==receipt.guestAccessEndsAt) throw new PublicationError('calendar-fixed-bridge-current-conflict');
  if (current.calendarFirst) {
    const body = current.html.slice(calendarFirstPrefix(current.publicId,current.revisionId,receipt.guestAccessEndsAt!==undefined).length);
    if (current.generation !== 1 || current.uploaded !== receipt.raw.uploaded || current.version !== receipt.raw.version ||
        current.etag !== receipt.raw.etag || current.sha256 !== receipt.raw.sha256 ||
        await hash(body) !== receipt.raw.bodySha256) throw new PublicationError('calendar-fixed-bridge-current-conflict');
  } else {
    const body = current.html.slice(`<!doctype html>\n${marker(current)}`.length);
    if (current.generation !== 2 || current.kind !== 'live' || await hash(body) !== receipt.raw.bodySha256)
      throw new PublicationError('calendar-fixed-bridge-current-conflict');
  }
  return current;
}
const localBridgeJobMatches = (job,receipt) => job?.generation===2 && job.kind==='live' &&
  job.request_key===receipt.requestKey && job.revision_id===receipt.raw.revisionId && job.expires_at===receipt.activation.expiresAtMs;

// Internal local fixture/controller entry only, no actual HTTP route. This
// reserves the normal canonical generation-2 job AFTER exact first success
// has been recorded; reserving it before success would supersede gen1.
export async function queueLocalCalendarFixedBridge(env,{ownerId,invitationId}) {
  if (!localCalendarFixedBridgeEnabled(env)) throw new PublicationError('calendar-fixed-bridge-disabled');
  const inv = await ownerInvitation(env,ownerId,invitationId);
  const receipt = await readLocalCalendarBridgeReceipt(env,invitationId);
  if (receipt.stored.owner_id !== ownerId || receipt.raw.publicId !== inv.public_id)
    throw new PublicationError('calendar-fixed-bridge-receipt-unverified');
  const current = await validateCalendarBridgeCurrent(
    await readObject(env.PUBLISHED_HTML,liveKey(inv.public_id),inv.public_id,calendarReadMode(env,true)),receipt);
  const recorded = await operation(env,'SELECT public_id,generation,revision_id,kind,expires_at FROM publication_live WHERE invitation_id=?',invitationId).first();
  if(recorded && (current.calendarFirst || recorded.public_id!==current.publicId || recorded.generation!==current.generation ||
      recorded.revision_id!==current.revisionId || recorded.kind!==current.kind || recorded.expires_at!==current.expiresAt))
    throw new PublicationError('calendar-fixed-bridge-observation-conflict');
  const newest = await operation(env,`SELECT generation,kind,revision_id,request_key,expires_at
    FROM publication_jobs WHERE invitation_id=? ORDER BY generation DESC LIMIT 1`,invitationId).first();
  if (newest?.generation>1) {
    if (localBridgeJobMatches(newest,receipt) && current.generation<=2) return {generation:2,kind:'live'};
    throw new PublicationError('calendar-fixed-bridge-superseded');
  }
  if (!current.calendarFirst || current.generation!==1 || receipt.activation.expiresAtMs<=date())
    throw new PublicationError('calendar-fixed-bridge-current-conflict');
  const now = date(), stored = receipt.stored;
  // One canonical existing job insertion, conditional on the original paid
  // intent, unchanged immutable local receipt/sold pin, current entitlement,
  // owner and no newer generation. No D1 live observation is manufactured.
  await operation(env,`
    INSERT INTO publication_jobs(invitation_id,generation,request_key,revision_id,kind,expires_at,next_attempt_at,created_at)
    SELECT i.id,2,?,first.revision_id,'live',?,?,?
    FROM invitations i
    JOIN publication_jobs first ON first.invitation_id=i.id AND first.generation=1 AND first.kind='live'
      AND first.expires_at IS NULL AND first.work_state IN ('queued','retry','running') AND first.request_key='purchase:'||?
    JOIN entitlements e ON e.invitation_id=i.id AND e.order_id=?
    JOIN payment_orders paid ON paid.id=e.order_id AND paid.invitation_id=i.id
      AND paid.revision_id=first.revision_id AND paid.state='paid' AND ${calendarProviderScope(env,'paid')}
      AND paid.hosting_days IS NULL AND paid.paid_at=? AND paid.paid_at>=paid.created_at
      AND paid.currency='INR' AND paid.amount_paisa>=100
    JOIN local_hosting_calendar_order_pin pin ON pin.order_id=paid.id AND pin.invitation_id=i.id AND pin.paid_revision_id=first.revision_id
      AND pin.offer_id=? AND pin.offer_version=? AND pin.months=12 AND pin.calendar='Asia/Kolkata'
      AND pin.amount_paisa=paid.amount_paisa AND pin.currency=paid.currency AND pin.order_created_at=paid.created_at
    JOIN calendar_first_live_rehearsal c ON c.invitation_id=i.id AND c.order_id=paid.id AND c.public_id=i.public_id
      AND c.sold_json=? AND c.target_json=? AND c.activation_json=? AND c.receipt_json=?
    WHERE i.id=? AND i.owner_id=? AND i.public_id=? AND first.revision_id=?
      AND NOT EXISTS(SELECT 1 FROM publication_jobs newer WHERE newer.invitation_id=i.id AND newer.generation>1)
      AND NOT EXISTS(SELECT 1 FROM publication_live l WHERE l.invitation_id=i.id)
      AND EXISTS(SELECT 1 FROM payment_captures capture WHERE capture.order_id=paid.id
        AND capture.amount_paisa=paid.amount_paisa AND capture.currency=paid.currency AND capture.verified_at>=paid.created_at)
    ON CONFLICT DO NOTHING`,receipt.requestKey,receipt.activation.expiresAtMs,now,now,stored.order_id,stored.order_id,receipt.sold.purchasedAtMs,
    stored.offer_id,stored.offer_version,stored.sold_json,stored.target_json,stored.activation_json,stored.receipt_json,
    invitationId,ownerId,inv.public_id,receipt.raw.revisionId).run();
  const queued = await operation(env,`SELECT generation,kind,revision_id,request_key,expires_at
    FROM publication_jobs WHERE invitation_id=? ORDER BY generation DESC LIMIT 1`,invitationId).first();
  if (!localBridgeJobMatches(queued,receipt)) throw new PublicationError('calendar-fixed-bridge-superseded');
  return {generation:2,kind:'live'};
}


export async function getPublicationStatus(env, { ownerId, invitationId }) {
  const invitation = await ownerInvitation(env, ownerId, invitationId);
  const object = await env.PUBLISHED_HTML.head(liveKey(invitation.public_id));
  let live,graceReceiptForStatus=null;
  if(localCalendarGraceEnabled(env)&&object?.customMetadata?.kind===GRACE_FIXED_KIND){
    live=await readObject(env.PUBLISHED_HTML,liveKey(invitation.public_id),invitation.public_id,'grace');
    const receipt=await readLocalCalendarBridgeReceipt(env,invitationId);
    if(!live||live.etag!==object.httpEtag||live.version!==object.version||receipt.raw.publicId!==invitation.public_id||receipt.stored.owner_id!==ownerId||
       receipt.activation.expiresAtMs!==live.expiresAt||receipt.guestAccessEndsAt!==live.guestAccessEndsAt)
      throw new PublicationError('calendar-guest-grace-receipt-unverified');
    const target=await operation(env,`SELECT generation,revision_id,kind,expires_at FROM publication_jobs
      WHERE invitation_id=? AND generation=?`,invitationId,live.generation).first();
    if(!target||target.generation!==live.generation||target.kind!=='live'||target.revision_id!==live.revisionId||target.expires_at!==live.expiresAt)
      throw new PublicationError('calendar-guest-grace-receipt-unverified');
    graceReceiptForStatus=receipt;
  }else live = readIdentity(object, invitation.public_id);
  const latest = await operation(env, `
    SELECT generation, kind, work_state, attempts, last_error, next_attempt_at, expires_at,
      EXISTS (SELECT 1 FROM publication_live l WHERE l.invitation_id=j.invitation_id) AS was_observed,
      EXISTS (SELECT 1 FROM publication_jobs held WHERE held.invitation_id=j.invitation_id
        AND held.generation=? AND held.kind='live' AND held.last_error IN ${RECOVERY_HISTORY_ERRORS}) AS recovery_unverified
    FROM publication_jobs j WHERE invitation_id = ? ORDER BY generation DESC LIMIT 1`,
    live?.generation ?? 0, invitationId).first();
  const observedAtMs=date();
  const visible = live?.kind === 'live' && (live.expiresAt === null || (live.guestAccessEndsAt??live.expiresAt)>observedAtMs);
  let hostingGuestAccess=null;
  if(graceReceiptForStatus){
    const {resolveLocalCalendarGrace,LOCAL_CALENDAR_GRACE_POLICY}=await import('../../tools/rehearsal/hosting-calendar-grace-policy.mjs');
    const sold=graceReceiptForStatus.sold;
    const view=resolveLocalCalendarGrace({soldTerm:sold,existingActivation:graceReceiptForStatus.activation,
      publication:{kind:'live',publicId:live.publicId,generation:live.generation,revisionId:live.revisionId,paidEndsAtMs:live.expiresAt,
        invitationId:sold.invitationId,orderId:sold.orderId,offerRevision:sold.offerRevision,paidRevisionId:sold.paidRevisionId},
      policy:LOCAL_CALENDAR_GRACE_POLICY,nowMs:observedAtMs});
    if(view.state==='unavailable'||view.guestAccessEndsAtMs!==live.guestAccessEndsAt||view.guestAccessible!==visible)
      throw new PublicationError('calendar-guest-grace-receipt-unverified');
    hostingGuestAccess={contract:'hosting-guest-access/v1',paidTermEndsAtMs:view.paidEndsAtMs,guestAccessEndsAtMs:view.guestAccessEndsAtMs,
      graceDays:view.graceDays,phase:view.state,observedAtMs};
  }
  // Known same-generation recovery failure is not an ordinary lost receipt.
  // Report the owner status as unconfirmed rather than certifying a permanent
  // link/QR from metadata alone. The independent guest object is not changed.
  if (visible && latest?.recovery_unverified) throw new PublicationError('publication-recovery-unverified');
  const { expires_at: expiry, was_observed: wasObserved, recovery_unverified: recoveryUnverified, ...summary } = latest ?? {};
  const pending = latest?.generation > (live?.generation ?? 0)
    && !['done', 'superseded'].includes(latest.work_state) ? summary : null;
  const replaceable = !live && !wasObserved && pending?.kind === 'live' && pending.work_state === 'retry'
    && pending.last_error === PUBLICATION_MEDIA_UNAVAILABLE && (expiry === null || expiry > date());
  return {
    state: visible ? 'live' : live?.kind === 'tombstone' ? 'unpublished' : live ? 'expired' : 'not-published',
    publicId: visible ? invitation.public_id : null,
    publicPath: visible ? `/i/${invitation.public_id}/` : null,
    ...(live?.expiresAt ? {hostingExpiresAt:live.expiresAt} : {}),
    ...(hostingGuestAccess?{hostingGuestAccess}:{}),
    liveGeneration: live?.generation ?? 0,
    pending: replaceable ? { ...pending, replaceable: true } : pending,
  };
}

function toTarget(row) {
  return {
    invitationId: row.invitation_id, publicId: row.public_id,
    generation: generationOf(row.generation), revisionId: row.revision_id,
    kind: row.kind, expiresAt: expirationOf(row.expires_at),
  };
}

async function claim(env, token, now, onlyRetry) {
  if (onlyRetry) {
    return operation(env, `
      UPDATE publication_jobs AS j SET work_state='running', attempts=attempts+1, lease_id=?, lease_until=?
      WHERE j.invitation_id=? AND j.generation=? AND j.kind='live'
        AND j.work_state='retry' AND j.next_attempt_at<=?
        AND (j.expires_at IS NULL OR j.expires_at>?)
        AND EXISTS (SELECT 1 FROM entitlements e WHERE e.invitation_id=j.invitation_id)
        AND NOT EXISTS (SELECT 1 FROM publication_jobs n WHERE n.invitation_id=j.invitation_id AND n.generation>j.generation)
      RETURNING invitation_id, generation, revision_id, kind, expires_at, attempts, request_key`,
      token, now + LEASE_MS, onlyRetry.invitationId, onlyRetry.generation, now, now).first();
  }
  // Claim at most one due generation. No read/modify/write race; condition is rechecked inside UPDATE.
  return operation(env, `
    UPDATE publication_jobs SET
      work_state = 'running', attempts = attempts + 1, lease_id = ?, lease_until = ?
    WHERE (invitation_id, generation) = (
      SELECT invitation_id, generation FROM publication_jobs WHERE
       ((work_state IN ('queued','retry') AND next_attempt_at <= ?) OR
        (work_state = 'running' AND lease_until <= ?))
      ORDER BY next_attempt_at, generation DESC LIMIT 1)
    RETURNING invitation_id, generation, revision_id, kind, expires_at, attempts, request_key`,
    token, now + LEASE_MS, now, now).first();
}

async function stillEligible(env, row, leaseId, now) {
  // Reversible test: if a competing generation is already requested, avoid
  // publication. This check alone is not a fence. Only the R2 CAS provides it.
  const info = await operation(env, `
    SELECT j.lease_id, j.lease_until,
      EXISTS(SELECT 1 FROM publication_jobs n
        WHERE n.invitation_id=j.invitation_id AND n.generation>j.generation) AS superseded,
      EXISTS(SELECT 1 FROM entitlements e WHERE e.invitation_id=j.invitation_id) AS entitled
    FROM publication_jobs j WHERE invitation_id=? AND generation=?`,
    row.invitation_id, row.generation).first();
  if (info?.lease_id !== leaseId || info.lease_until <= now) return 'lease-lost';
  if (info.superseded) return 'superseded';
  if (row.kind === 'live' && !info.entitled) return 'entitlement-required';
  if (row.expires_at !== null && row.expires_at <= now) return 'hosting-term-expired';
  return 'ok';
}

async function finish(env, row, leaseId, outcome, observed) {
  const now = date();
  const final = operation(env, `
    UPDATE publication_jobs SET work_state=?, lease_id=NULL, lease_until=NULL, finished_at=?,
      last_error=CASE WHEN ?<>'done' AND last_error IN ${RECOVERY_HISTORY_ERRORS} THEN last_error ELSE NULL END
    WHERE invitation_id=? AND generation=? AND lease_id=?`,
    outcome, now, outcome, row.invitation_id, row.generation, leaseId);
  if (observed) await env.DB.batch([observationStatement(env, row.invitation_id, observed, now), final]);
  else await final.run();
}

// Local-only sold-calendar sidecar guard, deliberately not a publisher.
// A null legacy expiry is not a calendar term. When the existing explicit
// disposable carrier is enabled, never send its null live job to the old
// unbounded publication path. Default/historical behavior is unchanged.
// No source marker/bridge write yet: current restore/withdrawal reader and
// generation job/lease/archive contract cannot safely reconcile that carrier.
function localCalendarOrderCarrierEnabled(env) {
  return env.APP_ENV === 'development' && env.AUTH_LOCAL_DEV === 'true' &&
    env.TEST_HOSTING_SOLD_ORDER_CARRIER === 'enabled';
}

// Only internal aliases and immutable contract literals enter this SQL.
function calendarProviderScope(env,alias){
  if(annualTestEnabled(env))return `${alias}.provider='razorpay' AND ${alias}.provider_mode='test'
    AND ${alias}.hosting_offer='${annualTest.key}' AND ${alias}.amount_paisa=${annualTest.amountPaisa}`;
  return `${alias}.provider='cashfree_sandbox' AND ${alias}.hosting_offer IS NULL`;
}
function localCalendarClaimScope(env,row, leaseId, selected) {
  let sql = `
      FROM publication_jobs j
      JOIN invitations i ON i.id=j.invitation_id
      JOIN revisions r ON r.id=j.revision_id AND r.invitation_id=i.id
      JOIN entitlements e ON e.invitation_id=i.id
      JOIN payment_orders o ON o.id=e.order_id AND o.invitation_id=i.id AND o.revision_id=r.id
      JOIN local_hosting_calendar_order_pin p ON p.order_id=o.id
      WHERE j.invitation_id=? AND j.generation=? AND j.generation=1 AND j.revision_id=?
        AND j.kind='live' AND j.expires_at IS NULL AND j.request_key='purchase:'||o.id
        AND j.work_state='running' AND j.lease_id=? AND j.lease_until>?
        AND ${calendarProviderScope(env,'o')} AND o.state='paid' AND o.paid_at IS NOT NULL
        AND o.paid_at>=o.created_at AND o.hosting_days IS NULL
        AND o.currency='INR' AND o.amount_paisa>=100
        AND p.invitation_id=i.id AND p.paid_revision_id=r.id
        AND p.offer_id IN ('standard-invitation','premium-invitation','signature-invitation')
        AND p.offer_version BETWEEN 1 AND 9007199254740991
        AND p.amount_paisa=o.amount_paisa AND p.currency=o.currency AND p.order_created_at=o.created_at
        AND p.months=12 AND p.calendar='Asia/Kolkata'
        AND EXISTS (SELECT 1 FROM payment_captures c
          WHERE c.order_id=o.id AND c.amount_paisa=o.amount_paisa
            AND c.currency=o.currency AND c.verified_at>=o.created_at)
        AND NOT EXISTS (SELECT 1 FROM publication_jobs n
          WHERE n.invitation_id=j.invitation_id AND n.generation>j.generation)
        AND NOT EXISTS (SELECT 1 FROM publication_live l WHERE l.invitation_id=i.id)`;
  const args = [row.invitation_id,row.generation,row.revision_id,leaseId,date()];
  // undefined = unchanged #802 hold. null = initial local emitter scope read.
  if(selected!==undefined){
    sql += ` AND j.request_key=? AND j.attempts=? AND j.lease_until>CAST(unixepoch('subsec')*1000 AS INTEGER)`;
    args.push(row.request_key,row.attempts);
    if(selected){
      sql += ` AND i.owner_id=? AND i.public_id=? AND o.id=? AND o.paid_at=? AND o.amount_paisa=? AND o.currency=?
        AND o.created_at=? AND p.offer_id=? AND p.offer_version=?`;
      args.push(selected.owner_id,selected.public_id,selected.order_id,selected.paid_at,selected.amount_paisa,
        selected.currency,selected.order_created_at,selected.offer_id,selected.offer_version);
    }
  }
  return {sql,args};
}

async function holdLocalCalendarCandidate(env, row, leaseId) {
  let exact;
  try {
    const scope=localCalendarClaimScope(env,row,leaseId);
    exact=await operation(env,'SELECT 1 AS valid '+scope.sql,...scope.args).first();
  } catch {
    throw new PublicationError('calendar-local-paid-scope-unavailable');
  }
  if(exact?.valid!==1)throw new PublicationError('calendar-local-paid-scope-unverified');
  throw new PublicationError('calendar-local-publication-carrier-required');
}

function localCalendarFirstEmitterEnabled(env){
  return localCalendarFixedBridgeEnabled(env)&&env.TEST_HOSTING_CALENDAR_FIRST_EMITTER==='local-v1'&&
    /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(env.APP_ORIGIN||'')&&env.TEAM_TEST_ONLY!=='true';
}
async function readLocalCalendarFirstClaim(env,row,leaseId,selected=null){
  if(!localCalendarFirstEmitterEnabled(env))throw new PublicationError('calendar-local-publication-carrier-required');
  let scope=localCalendarClaimScope(env,row,leaseId,selected),result;
  try{
    result=await operation(env,`SELECT i.id AS invitation_id,i.owner_id,i.public_id,r.id AS revision_id,
      o.id AS order_id,o.paid_at,o.amount_paisa,o.currency,o.created_at AS order_created_at,
      p.offer_id,p.offer_version `+scope.sql,...scope.args).first();
  }catch{throw new PublicationError('calendar-local-paid-scope-unavailable');}
  if(!result||!result.owner_id||!ID.test(result.public_id)||result.invitation_id!==row.invitation_id||
    result.revision_id!==row.revision_id||row.request_key!=='purchase:'+result.order_id)
    throw new PublicationError('calendar-local-paid-scope-unverified');
  return result;
}
const localCalendarTargetKeys=['publicId','generation','kind','revisionId','months','calendar','sha256','bodySha256'];
const localCalendarSame=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
function localCalendarShape(v,selected,env){
  const grace=v?.kind===GRACE_FIRST_KIND;
  const keys=[...localCalendarTargetKeys,...(grace?['graceDays','policyRevision']:[])];
  return v&&Object.keys(v).sort().join(',')===keys.sort().join(',')&&
    v.publicId===selected.public_id&&v.generation===1&&v.kind===(grace?GRACE_FIRST_KIND:'calendar-first-live-v1')&&
    (!grace||(localCalendarGraceEnabled(env)&&v.graceDays===15&&v.policyRevision===GRACE_POLICY))&&
    v.revisionId===selected.revision_id&&v.months===12&&v.calendar==='Asia/Kolkata'&&
    /^[a-f0-9]{64}$/.test(v.sha256||'')&&/^[a-f0-9]{64}$/.test(v.bodySha256||'');
}
async function localCalendarReadRegistration(env,invitationId){
  return operation(env,'SELECT * FROM calendar_first_live_rehearsal WHERE invitation_id=?',invitationId).first();
}
function localCalendarValidateRegistration(reg,selected,sold,env){
  try{
    if(!reg||reg.invitation_id!==selected.invitation_id||reg.order_id!==selected.order_id||
      reg.public_id!==selected.public_id||!localCalendarSame(JSON.parse(reg.sold_json),sold)||
      (reg.activation_json===null)!==(reg.receipt_json===null))throw Error();
    const target=JSON.parse(reg.target_json);
    if(!localCalendarShape(target,selected,env))throw Error();
    return target;
  }catch{throw new PublicationError('calendar-first-target-unverified');}
}
async function localCalendarRenderedArtifact(selected,target,render,grace=false){
  // Existing renderer receives the ordinary immutable job target and paid revision.
  const rendered=await render(target);
  const body=rendered?.match(/^\s*<!doctype html>\s*(<html\b[\s\S]*<\/html>)\s*$/i)?.[1];
  if(!body)throw new PublicationError('invalid-rendered-document');
  const html=calendarFirstPrefix(selected.public_id,selected.revision_id,grace)+body;
  if(encoder.encode(html).byteLength>MAX_HTML_BYTES)throw new PublicationError('html-too-large');
  const first={publicId:selected.public_id,generation:1,kind:grace?GRACE_FIRST_KIND:'calendar-first-live-v1',
    revisionId:selected.revision_id,months:12,calendar:'Asia/Kolkata',sha256:await hash(html),bodySha256:await hash(body),
    ...(grace?{graceDays:15,policyRevision:GRACE_POLICY}:{})};
  return {html,first};
}
function localCalendarFirstWriteOptions(first){
  return {onlyIf:new Headers({'If-None-Match':'*'}),httpMetadata:{contentType:'text/html; charset=utf-8'},
    customMetadata:{publicId:first.publicId,generation:'1',kind:first.kind,revisionId:first.revisionId,
      months:'12',calendar:'Asia/Kolkata',sha256:first.sha256,
      ...(first.kind===GRACE_FIRST_KIND?{graceDays:'15',policyRevision:GRACE_POLICY}:{})}};
}
async function localCalendarAssertArtifact(value,first){
  const grace=first.kind===GRACE_FIRST_KIND;
  if(!value?.calendarFirst||((value.guestAccessEndsAt!==undefined)!==grace)||value.publicId!==first.publicId||value.generation!==1||
    value.revisionId!==first.revisionId||value.sha256!==first.sha256||
    !value.html.startsWith(calendarFirstPrefix(first.publicId,first.revisionId,grace))||
    await hash(value.html.slice(calendarFirstPrefix(first.publicId,first.revisionId,grace).length))!==first.bodySha256)
    throw new PublicationError('calendar-first-artifact-conflict');
}

// Internal local gen1 only. A verified first LIVE receipt is not a bridge
// receipt or an ordinary publication_live observation.
async function runLocalCalendarFirst(env,row,leaseId,target,render){
  const selected=await readLocalCalendarFirstClaim(env,row,leaseId);
  if(target.publicId!==selected.public_id)throw new PublicationError('calendar-first-target-unverified');
  const {HOSTING_SOLD_TERM_CONTRACT,FIRST_HOSTING_SUCCESS_CONTRACT,resolveHostingSoldTerm}=await import('./hosting-calendar-term.mjs');
  const candidate={contract:HOSTING_SOLD_TERM_CONTRACT,kind:'calendar-months',invitationId:selected.invitation_id,
    orderId:selected.order_id,offerRevision:selected.offer_id+':v'+selected.offer_version,
    paidRevisionId:selected.revision_id,purchasedAtMs:selected.paid_at,months:12,calendar:'Asia/Kolkata'};
  const pending=resolveHostingSoldTerm({soldTerm:candidate,existingActivation:null,firstSuccessReceipt:null});
  if(pending.status!=='awaiting-first-publication')throw new PublicationError('calendar-first-sold-term-unverified');
  const sold=pending.soldTerm,bucket=env.PUBLISHED_HTML;
  const archiveKey=historyKey(target),key=liveKey(target.publicId);
  let registration=await localCalendarReadRegistration(env,row.invitation_id);
  let rendered=null;
  if(!registration){
    if(await readObject(bucket,key,target.publicId,calendarReadMode(env,true))||await readObject(bucket,archiveKey,target.publicId,calendarReadMode(env,true)))
      throw new PublicationError('calendar-first-untracked-artifact');
    rendered=await localCalendarRenderedArtifact(selected,target,render,localCalendarGraceEnabled(env));
    // Register immutable target only while exact original paid scope remains
    // valid at DB execution. Do not interpret a returned write as a receipt.
    const scope=localCalendarClaimScope(env,row,leaseId,selected);
    await operation(env,`
      INSERT INTO calendar_first_live_rehearsal(invitation_id,order_id,public_id,sold_json,target_json)
      SELECT i.id,o.id,i.public_id,?,? `+scope.sql+`
        AND NOT EXISTS(SELECT 1 FROM calendar_first_live_rehearsal c WHERE c.invitation_id=i.id)
      ON CONFLICT DO NOTHING`,JSON.stringify(sold),JSON.stringify(rendered.first),...scope.args).run();
    registration=await localCalendarReadRegistration(env,row.invitation_id);
  }
  const first=localCalendarValidateRegistration(registration,selected,sold,env);
  const grace=first.kind===GRACE_FIRST_KIND;
  if(rendered&&!localCalendarSame(rendered.first,first))throw new PublicationError('calendar-first-target-unverified');
  let archive=await readObject(bucket,archiveKey,target.publicId,calendarReadMode(env,true));
  if(!archive){
    // A previously written live object with missing history is not a safe
    // source for reconstructing authorization or a missing frozen archive.
    if(registration.activation_json!==null||await readObject(bucket,key,target.publicId,calendarReadMode(env,true)))
      throw new PublicationError('recovery-history-missing');
    rendered=rendered??await localCalendarRenderedArtifact(selected,target,render,grace);
    if(!localCalendarSame(rendered.first,first))throw new PublicationError('calendar-first-target-unverified');
    await readLocalCalendarFirstClaim(env,row,leaseId,selected);
    await bucket.put(archiveKey,rendered.html,localCalendarFirstWriteOptions(first));
    archive=await readObject(bucket,archiveKey,target.publicId,calendarReadMode(env,true));
  }
  await localCalendarAssertArtifact(archive,first);
  let current=await readObject(bucket,key,target.publicId,calendarReadMode(env,true));
  if(!current){
    if(registration.activation_json!==null)throw new PublicationError('calendar-first-recorded-live-missing');
    const latest=await localCalendarReadRegistration(env,row.invitation_id);
    if(latest?.sold_json!==registration.sold_json||latest?.target_json!==registration.target_json||latest.activation_json!==null||
      latest.receipt_json!==null)throw new PublicationError('calendar-first-target-unverified');
    // Recheck exact current paid pin/owner/lease LAST, then conditional create.
    await readLocalCalendarFirstClaim(env,row,leaseId,selected);
    await bucket.put(key,archive.html,localCalendarFirstWriteOptions(first));
    current=await readObject(bucket,key,target.publicId,calendarReadMode(env,true));
  }
  // A lost first PUT ACK is recovered on next invocation by reading exact
  // live and immutable archive. Never use archive.uploaded or re-render live.
  await localCalendarAssertArtifact(current,first);
  const raw={publicId:first.publicId,generation:1,revisionId:first.revisionId,kind:first.kind,
    months:12,calendar:'Asia/Kolkata',sha256:first.sha256,bodySha256:first.bodySha256,
    uploaded:current.uploaded,version:current.version,etag:current.etag,
    ...(grace?{graceDays:15,policyRevision:GRACE_POLICY}:{})};
  const firstSuccessReceipt={contract:FIRST_HOSTING_SUCCESS_CONTRACT,invitationId:sold.invitationId,
    orderId:sold.orderId,offerRevision:sold.offerRevision,paidRevisionId:sold.paidRevisionId,
    publishedRevisionId:first.revisionId,receiptRef:'r2receipt:'+await hash(JSON.stringify(raw)),
    publicationGeneration:1,kind:'live',firstSuccessfulPublication:true,
    firstSucceededAtMs:raw.uploaded,artifactSha256:raw.sha256};
  const prior=await localCalendarReadRegistration(env,row.invitation_id);
  const priorTarget=localCalendarValidateRegistration(prior,selected,sold,env);
  if(!localCalendarSame(priorTarget,first))throw new PublicationError('calendar-first-target-unverified');
  let activation;
  try{
    const resolved=resolveHostingSoldTerm({soldTerm:sold,existingActivation:JSON.parse(prior.activation_json),firstSuccessReceipt});
    if(!['activation-candidate','recorded'].includes(resolved.status))throw Error();
    activation=resolved.activation;
  }catch{throw new PublicationError('calendar-first-receipt-unverified');}
  if(prior.activation_json===null){
    const scope=localCalendarClaimScope(env,row,leaseId,selected);
    await operation(env,`
      WITH exact_claim AS MATERIALIZED (SELECT 1 AS valid `+scope.sql+`)
      UPDATE calendar_first_live_rehearsal SET activation_json=?,receipt_json=?
      WHERE invitation_id=? AND order_id=? AND public_id=? AND sold_json=? AND target_json=?
        AND activation_json IS NULL AND receipt_json IS NULL
        AND EXISTS(SELECT 1 FROM exact_claim WHERE valid=1)`,
      ...scope.args,JSON.stringify(activation),JSON.stringify(raw),row.invitation_id,sold.orderId,first.publicId,
      prior.sold_json,prior.target_json).run();
  }
  // Existing #823 exact private receipt validator; this is the verification
  // boundary before claiming a local first success. A failed readback is not
  // an authorized success, even if a native R2 object was observed.
  const verified=await readLocalCalendarBridgeReceipt(env,row.invitation_id);
  if(verified.stored.owner_id!==selected.owner_id||!localCalendarSame(verified.sold,sold)||
    !localCalendarSame(verified.raw,raw)||!localCalendarSame(verified.activation,activation))
    throw new PublicationError('calendar-first-receipt-unverified');

  // Existing fixed bridge requires gen1 queued/retry/running and no
  // publication_live. Do not finish gen1 done or create D1 observation.
  // Once a durable first receipt has been verified, deliberate bridge
  // pending is not a first-publication failure (see #1007 failure receipts).
  try{
    await readLocalCalendarFirstClaim(env,row,leaseId,selected);
    const bridge=await queueLocalCalendarFixedBridge(env,{ownerId:selected.owner_id,invitationId:row.invitation_id});
    if(bridge?.generation!==2||bridge.kind!=='live')throw Error();
    await finish(env,row,leaseId,'superseded',null);
    return 'calendar-first-recorded-bridge-queued';
  }catch{
    // Best-effort release only this same unexpired lease. If the queue or
    // release ACK is lost, existing next claim/reconcile determines reality.
    // Do not retry the bridge invocation again within this catch or claim it
    // queued. No throw to the existing genuine-failed-attempt receipt lane.
    try{
      await operation(env,`
        UPDATE publication_jobs SET work_state='retry',lease_id=NULL,lease_until=NULL,last_error=NULL,next_attempt_at=?
        WHERE invitation_id=? AND generation=? AND attempts=? AND lease_id=? AND work_state='running'
          AND lease_until>CAST(unixepoch('subsec')*1000 AS INTEGER)`,
        date()+Math.min(900_000,1000*2**Math.min(row.attempts,10)),row.invitation_id,row.generation,row.attempts,leaseId).run();
    }catch{/* uncertain release, do not claim it */}
    return 'calendar-first-recorded-awaiting-bridge';
  }
}

async function processJob(env, row, leaseId, render) {
  const inv = await operation(env, 'SELECT public_id FROM invitations WHERE id=?', row.invitation_id).first();
  if (!inv) throw new PublicationError('invitation-not-found', 404);
  const target = toTarget({ ...row, public_id: inv.public_id });
  if (localCalendarOrderCarrierEnabled(env) && row.kind === 'live' && row.expires_at === null) {
    // An exact newer canonical tombstone/bridge intent uses the established
    // generation supersession and current lease; never fabricate gen1 done.
    const newer = await operation(env,`SELECT generation,kind,revision_id,request_key,expires_at
      FROM publication_jobs WHERE invitation_id=? AND generation>? ORDER BY generation DESC LIMIT 1`,
      row.invitation_id,row.generation).first();
    if (newer && await stillEligible(env,row,leaseId,date())==='superseded') {
      let supersede = newer.kind==='tombstone';
      if (!supersede && localCalendarFixedBridgeEnabled(env) && newer.request_key?.startsWith('calendar-fixed-bridge:')) {
        try { supersede=localBridgeJobMatches(newer,await readLocalCalendarBridgeReceipt(env,row.invitation_id)); } catch {}
      }
      if(supersede){await finish(env,row,leaseId,'superseded',null);return 'superseded';}
    }
    if(localCalendarFirstEmitterEnabled(env))return runLocalCalendarFirst(env,row,leaseId,target,render);
    await holdLocalCalendarCandidate(env, row, leaseId);
  }
  const bridge = row.request_key?.startsWith('calendar-fixed-bridge:') === true;
  let bridgeReceipt = null, graceReceipt = null;
  if(bridge){
    bridgeReceipt = await readLocalCalendarBridgeReceipt(env,row.invitation_id);
    if(!localBridgeJobMatches(row,bridgeReceipt)||target.publicId!==bridgeReceipt.raw.publicId)
      throw new PublicationError('calendar-fixed-bridge-job-unverified');
  }
  if(row.kind==='live'&&row.expires_at!==null&&localCalendarGraceEnabled(env)){
    // Scope only new exact grace registrations; legacy and ordinary jobs keep
    // the old artifact format. A malformed grace registration fails closed.
    const reg=await localCalendarReadRegistration(env,row.invitation_id);
    if(reg&&JSON.parse(reg.target_json).kind===GRACE_FIRST_KIND){
      graceReceipt=bridgeReceipt??await readLocalCalendarBridgeReceipt(env,row.invitation_id);
      if(graceReceipt.raw.publicId!==target.publicId||graceReceipt.activation.expiresAtMs!==target.expiresAt||
         graceReceipt.guestAccessEndsAt===undefined||target.generation<2)
        throw new PublicationError('calendar-guest-grace-receipt-unverified');
      target.guestAccessEndsAt=graceReceipt.guestAccessEndsAt;
    }
  }
  const readFixed=(bucket,key,publicId)=>readObject(bucket,key,publicId,calendarReadMode(env,false));
  // Correctly complete a prior successful R2 write even when the previous D1
  // transaction failed (or a provider response was lost).
  const calendarWithdrawal = row.kind === 'tombstone' && localCalendarWithdrawalEnabled(env);
  const readCurrent = bridge ? async (bucket,key,publicId) => {
    const current=await validateCalendarBridgeCurrent(await readObject(bucket,key,publicId,calendarReadMode(env,true)),bridgeReceipt);
    const observed=await operation(env,'SELECT public_id,generation,revision_id,kind,expires_at FROM publication_live WHERE invitation_id=?',row.invitation_id).first();
    if(observed&&(current.calendarFirst||observed.public_id!==current.publicId||observed.generation>current.generation||
      (observed.generation===current.generation&&(observed.revision_id!==current.revisionId||observed.kind!==current.kind||observed.expires_at!==current.expiresAt))))
      throw new PublicationError('calendar-fixed-bridge-observation-conflict');
    return current;
  } : calendarWithdrawal ? async (bucket, key, publicId) => {
    const current = await readObject(bucket, key, publicId, calendarReadMode(env,true));
    if (current?.calendarFirst) {
      const recorded = await operation(env,
        'SELECT public_id, generation, revision_id, kind, expires_at FROM publication_live WHERE invitation_id = ?',
        row.invitation_id).first();
      await assertLocalCalendarWithdrawalIdentity(env, row.invitation_id, current, recorded);
      if (target.generation <= current.generation) throw new PublicationError('calendar-first-withdrawal-generation-invalid');
    }
    return current;
  } : graceReceipt ? async(bucket,key,publicId)=>{
    const current=await readFixed(bucket,key,publicId);
    if(current?.kind==='live'&&current.guestAccessEndsAt!==graceReceipt.guestAccessEndsAt)
      throw new PublicationError('calendar-guest-grace-current-conflict');
    return current;
  } : row.kind==='live' ? async(bucket,key,publicId)=>{
    const current=await readFixed(bucket,key,publicId);
    // A pre-existing queued job or incomplete restore is not a grace policy
    // source. Do not replace or observe a grace object as ordinary live when
    // its immutable registration/receipt could not be established.
    if(current?.guestAccessEndsAt!==undefined)throw new PublicationError('calendar-guest-grace-receipt-unverified');
    return current;
  } : readFixed;
  const before = await readCurrent(env.PUBLISHED_HTML, liveKey(target.publicId), target.publicId);
  if (before?.generation >= target.generation) {
    if (before.generation === target.generation) {
      if (!samePublication(before, target)) throw new PublicationError('conflicting-publication-generation');
      // Every normal promotion freezes its artifact before publishing. A
      // self-consistent live object alone cannot prove that a lost-ack retry
      // published those exact bytes, especially after an incomplete restore.
      // Do not render, recreate history or overwrite either existing object.
      let archived;
      try {
        archived = await readFixed(env.PUBLISHED_HTML, historyKey(target), target.publicId);
      } catch (error) {
        // An unreadable archive is not evidence that the already-visible bytes
        // were the authorized frozen artifact. Distinguish integrity from I/O.
        throw new PublicationError(error instanceof PublicationError
          ? 'recovery-history-malformed' : 'recovery-history-unavailable');
      }
      if (!archived) throw new PublicationError('recovery-history-missing');
      if (!samePublication(archived, target) || archived.sha256 !== before.sha256) {
        throw new PublicationError('recovery-history-conflict');
      }
    }
    const outcome = before.generation > target.generation ? 'superseded' : 'done';
    await finish(env, row, leaseId, outcome, before?.calendarFirst ? null : before);
    return outcome;
  }

  const eligibility = await stillEligible(env, row, leaseId, date());
  if (eligibility === 'lease-lost') return eligibility;
  if (eligibility === 'superseded') {
    await finish(env, row, leaseId, 'superseded', before?.calendarFirst ? null : before);
    return eligibility;
  }
  if (eligibility !== 'ok') throw new PublicationError(eligibility);
  const bridgeRender = bridge ? () => {
    if(!before?.calendarFirst)throw new PublicationError('calendar-fixed-bridge-current-conflict');
    return '<!doctype html>'+before.html.slice(calendarFirstPrefix(before.publicId,before.revisionId,bridgeReceipt.guestAccessEndsAt!==undefined).length);
  } : render;
  const artifact = await prepareArtifact(env.PUBLISHED_HTML, target, bridgeRender,readFixed);
  if(bridge&&await hash(artifact.html.slice(`<!doctype html>\n${marker(target)}`.length))!==bridgeReceipt.raw.bodySha256)
    throw new PublicationError('calendar-fixed-bridge-archive-conflict');
  const outcome = await promoteArtifactWithReader(env.PUBLISHED_HTML, artifact, async () => {
    if((await stillEligible(env,row,leaseId,date()))!=='ok')return false;
    if(bridge){
      // Ordinary eligibility checks any current entitlement. A local fixed
      // bridge must revalidate its exact paid order/pin/receipt and claimed
      // job/lease immediately before the conditional write, not infer from a
      // replacement grant. There is still no cross-D1/R2 transaction.
      try {
        const fresh=await readLocalCalendarBridgeReceipt(env,row.invitation_id,{row,leaseId});
        if(!localBridgeJobMatches(row,fresh)||fresh.stored.owner_id!==bridgeReceipt.stored.owner_id||
          ['sold_json','target_json','activation_json','receipt_json'].some(k=>fresh.stored[k]!==bridgeReceipt.stored[k]))
          throw Error('changed calendar grant');
      } catch {
        throw new PublicationError('calendar-fixed-bridge-scope-changed');
      }
    }
    if(graceReceipt&&!bridge){
      try{
        const fresh=await readLocalCalendarBridgeReceipt(env,row.invitation_id);
        if(fresh.guestAccessEndsAt!==target.guestAccessEndsAt||fresh.activation.expiresAtMs!==target.expiresAt||
          fresh.stored.owner_id!==graceReceipt.stored.owner_id||
          ['sold_json','target_json','activation_json','receipt_json'].some(k=>fresh.stored[k]!==graceReceipt.stored[k]))
          throw Error();
      }catch{throw new PublicationError('calendar-guest-grace-receipt-unverified');}
    }
    return true;
  }, readCurrent);
  // A stopped worker never updates guest state. If a different worker took the
  // lease, the conditional lease-token update avoids corrupting its task.
  if (outcome.outcome === 'stopped') {
    const after = await stillEligible(env, row, leaseId, date());
    if (after === 'superseded') await finish(env, row, leaseId, 'superseded', outcome.observed?.calendarFirst ? null : outcome.observed);
    else if (after !== 'lease-lost') throw new PublicationError(after === 'ok' ? 'publication-guard-changed' : after);
  } else await finish(env, row, leaseId, outcome.outcome, outcome.observed?.calendarFirst ? null : outcome.observed);
  return outcome.outcome;
}

export async function retryPublication(env, { ownerId, invitationId, generation, render }) {
  if (!Number.isSafeInteger(generation) || generation < 1) throw new PublicationError('invalid-publication-generation', 400);
  await ownerInvitation(env, ownerId, invitationId);
  return runPublicationJobs(env, {render, onlyRetry:{invitationId,generation}});
}
function localPublicationFailureReceiptsEnabled(env) {
  return env.APP_ENV === 'development' && env.AUTH_LOCAL_DEV === 'true' &&
    /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(env.APP_ORIGIN || '') &&
    env.TEST_SUPPORT_INTAKE === 'enabled' &&
    env.TEST_PUBLICATION_FAILURE_RECEIPTS === 'enabled' && env.TEAM_TEST_ONLY !== 'true';
}

// Fixed operational categories only. Never retain a thrown message, arbitrary
// PublicationError code, customer/provider detail, payer or lease credential.
function localPublicationFailureCategory(code) {
  if (code === 'publication-infrastructure-error') return 'infrastructure';
  if (code === PUBLICATION_MEDIA_UNAVAILABLE) return 'media-unavailable';
  if (['recovery-history-missing','recovery-history-conflict','recovery-history-malformed','recovery-history-unavailable'].includes(code)) return 'history-unverified';
  return 'other';
}

export async function runPublicationJobs(env, { render, limit = 1, onlyRetry } = {}) {
  if (typeof render !== 'function') throw new TypeError('A trusted publication renderer is required');
  if (!Number.isSafeInteger(limit) || limit < 1 || limit > 10) throw new TypeError('Invalid job limit');
  const counts = {};
  for (let i = 0; i < limit; i++) {
    const leaseId = crypto.randomUUID();
    const row = await claim(env, leaseId, date(), onlyRetry);
    if (!row) break;
    try {
      const outcome = await processJob(env, row, leaseId, render);
      counts[outcome] = (counts[outcome] || 0) + 1;
    } catch (error) {
      const code = error instanceof PublicationError ? error.code : 'publication-infrastructure-error';
      const nextAttempt = date() + Math.min(900_000, 1_000 * 2 ** Math.min(row.attempts, 10));
      const retry = operation(env, `
        UPDATE publication_jobs SET work_state='retry', lease_id=NULL, lease_until=NULL,
          last_error=CASE WHEN last_error IN ${RECOVERY_HISTORY_ERRORS} AND ? NOT IN ${RECOVERY_HISTORY_ERRORS}
            THEN last_error ELSE ? END, next_attempt_at=?
        WHERE invitation_id=? AND generation=? AND lease_id=?`,
        code, code, nextAttempt, row.invitation_id, row.generation, leaseId);
      if (localPublicationFailureReceiptsEnabled(env) && row.kind === 'live' &&
          row.generation === 1 && row.request_key?.startsWith('purchase:')) {
        // Same D1 atomic batch: the receipt SELECT sees the winning failure
        // lease/attempt; the unchanged retry UPDATE consumes that lease.
        // A replaced/expired lease, superseded generation or unrelated paid
        // order can never mint a receipt. No actual case, grant or association.
        const receipt = operation(env, `
          INSERT INTO local_publication_failure_receipts
            (invitation_id,generation,attempt,failure_category,recorded_at)
          SELECT j.invitation_id,j.generation,j.attempts,?,
            CAST(unixepoch('subsec')*1000 AS INTEGER)
          FROM publication_jobs j
          JOIN entitlements e ON e.invitation_id=j.invitation_id
          JOIN payment_orders o ON o.id=e.order_id AND o.invitation_id=j.invitation_id
            AND o.revision_id=j.revision_id
          JOIN revisions r ON r.id=j.revision_id AND r.invitation_id=j.invitation_id
          WHERE j.invitation_id=? AND j.generation=? AND j.generation=1
            AND j.kind='live' AND j.revision_id=? AND j.request_key=?
            AND j.request_key='purchase:'||o.id AND o.state='paid' AND o.paid_at IS NOT NULL
            AND EXISTS(SELECT 1 FROM payment_captures c WHERE c.order_id=o.id AND c.amount_paisa=o.amount_paisa AND c.currency=o.currency)
            AND j.work_state='running' AND j.attempts=? AND j.lease_id=?
            AND j.lease_until>CAST(unixepoch('subsec')*1000 AS INTEGER)
            AND NOT EXISTS(SELECT 1 FROM publication_jobs n
              WHERE n.invitation_id=j.invitation_id AND n.generation>j.generation)
            AND NOT EXISTS(SELECT 1 FROM local_publication_failure_receipts f
              WHERE f.invitation_id=j.invitation_id AND f.generation=j.generation AND f.attempt=j.attempts)`,
          localPublicationFailureCategory(code), row.invitation_id, row.generation,
          row.revision_id, row.request_key, row.attempts, leaseId);
        await env.DB.batch([receipt, retry]);
      } else {
        await retry.run();
      }
      counts.retry = (counts.retry || 0) + 1;
    }
  }
  return counts;
}
