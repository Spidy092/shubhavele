// D17 / REQ-023: narrow shared-preview read adapter. Integration requires the
// controller-owned route hunk; this module does not mount a route or issue grants.
import { getInvitationAssetIds } from '../shared/invitations.mjs';
import {privateSharedPreviewPilotReadDecision} from './private-shared-preview-pilot.mjs';

const query = `SELECT g.*,r.snapshot,m.storage_key AS media_key,
  m.mime AS media_mime,m.bytes AS media_bytes,m.sha256 AS media_sha
  FROM preview_grants g
  JOIN invitations i ON i.id=g.invitation_id AND i.owner_id=g.owner_id
  JOIN revisions r ON r.id=g.revision_id AND r.invitation_id=g.invitation_id
  LEFT JOIN media m ON m.id=? AND m.invitation_id=g.invitation_id
  WHERE g.id=?`;
const scope = (env, grantId, assetId) => env.DB.prepare(query).bind(assetId ?? null, grantId).first();
const missing = () => ({state:'missing'});
const mediaExtensions = Object.freeze({'image/png':'png','image/webp':'webp','image/jpeg':'jpg'});

function authorized(row, identity, assetId, env, allowPilot) {
  if (!row || !identity || row.revoked_at !== null ||
      !Number.isSafeInteger(row.expires_at) || row.expires_at <= Date.now()) return false;
  try {
    const pilot=privateSharedPreviewPilotReadDecision(env,row,identity);
    if(pilot==='deny'||(pilot==='allow'&&allowPilot!==true))return false;
    if (pilot==='legacy'&&identity.id !== row.owner_id &&
        !(identity.membershipEmailVerified === true && typeof identity.email === 'string' &&
          JSON.parse(row.recipients).includes(identity.email.toLowerCase()))) return false;
    if (row.html_key !== 'previews/'+row.id+'/index.html') return false;
    if (!assetId) return true;
    const extension = Object.hasOwn(mediaExtensions,row.media_mime) ? mediaExtensions[row.media_mime] : null;
    if (!extension || row.media_key !== 'owned/'+row.invitation_id+'/'+assetId+'.'+extension ||
        !Number.isSafeInteger(row.media_bytes) || row.media_bytes < 1 ||
        typeof row.media_sha !== 'string' || !/^[a-f0-9]{64}$/.test(row.media_sha)) return false;
    const snapshot = JSON.parse(row.snapshot);
    return !!row.media_key && getInvitationAssetIds({
      ...snapshot, sections: snapshot.sections.filter(section => section.enabled),
    }).includes(assetId);
  } catch {
    return false;
  }
}

// Compare every field of the grant used for response authority, plus the exact
// frozen snapshot and selected media record. A newer draft is not authority.
const fields = ['id','owner_id','invitation_id','revision_id','request_key','fingerprint',
  'slot','recipients','issued_at','expires_at','revoked_at','html_key','snapshot',
  'media_key','media_mime','media_bytes','media_sha'];
const sameScope = (before, after) => after && fields.every(key => before[key] === after[key]);

async function discard(object) {
  try { await object?.body?.cancel(); } catch { /* Never return a discarded stream. */ }
}

/**
 * Private read only; existing caller supplies the authenticated identity and a
 * fresh session resolver. Anonymous/generic sign-in handling remains in router.
 * No header or protected stream is returned until both the identity and exact
 * grant/revision/owner/visible media are rechecked after the asynchronous read.
 * The caller preserves the existing no-store and CSP response format.
 */
export async function readSharedPreviewMaterial(env, request, {
  grantId, assetId = null, identity, refreshIdentity, allowPilot = false,
}) {
  if (!['GET','HEAD'].includes(request.method) || !identity) return missing();
  const first = await scope(env, grantId, assetId);
  if (!authorized(first, identity, assetId, env, allowPilot)) return missing();
  let object, streamTransferred = false, disposed = false;
  try {
    object = assetId && request.method === 'HEAD'
      ? await env.DRAFTS.head(first.media_key)
      : await env.DRAFTS.get(assetId ? first.media_key : first.html_key);

    // For HTML HEAD, close the unused stream before the final authorization
    // check. Do not await any further storage operation on a successful path.
    if (request.method === 'HEAD') { await discard(object); disposed = true; }

    const currentIdentity = await refreshIdentity();
    const current = await scope(env, grantId, assetId);
    if (currentIdentity?.id !== identity.id || !sameScope(first, current) ||
        !authorized(current, currentIdentity, assetId, env, allowPilot)) return missing();
    if (!object) return assetId ? missing() : {state:'unavailable'};
    // Match the existing uploader's private media metadata. A mismatched or
    // incomplete restored object is not permission to disclose unrelated bytes.
    if (assetId && (object.size !== current.media_bytes ||
        object.customMetadata?.sha256 !== current.media_sha)) return missing();

    const body = request.method === 'HEAD' ? null : object.body;
    const response = assetId
      ? {state:'ready', kind:'media', body, mime:current.media_mime, bytes:current.media_bytes}
      : {state:'ready', kind:'html', body};
    streamTransferred = request.method === 'GET';
    return response;
  } finally {
    if (!streamTransferred && !disposed) await discard(object);
  }
}
