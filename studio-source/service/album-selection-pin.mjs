import {prepareApprovedAlbumDraft} from './album-source.mjs';

const fail = code => Object.assign(new Error(code), {code});
const validId=(s,n=128)=>typeof s==='string' && s.length>0 && s.length<=n &&
  s===s.trim() && !/[\u0000-\u001f\u007f]/u.test(s);

// Keep locators, temporary URLs, private proof bytes and client JSON OUT of
// the receipt. A renamed storage key doesn't change the approved originals.
async function selectionDigest(draft, approvedAt) {
  const value=['shubhavele.album-selection.v1',draft.studioId,draft.projectId,
    draft.galleryId,draft.revision,draft.approvalId,approvedAt,
    draft.photos.map(p=>[p.assetId,p.versionId,p.sha256,p.fileName])];
  const bytes=new TextEncoder().encode(JSON.stringify(value));
  return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),
    b=>b.toString(16).padStart(2,'0')).join('');
}

// Serialize competing attempts on the scoped album key. A previously loaded
// membership or selection must still be valid at the instant of this write.
const PIN=`
  INSERT INTO photo_album_selection_pins
    (studio_id,project_id,album_id,gallery_id,version,approval_id,approved_at,selection_sha256)
  SELECT g.studio_id,g.project_id,?,g.id,f.version,f.grant_id,f.approved_at,?
  FROM photo_galleries g
  JOIN photo_couple_final f ON f.studio_id=g.studio_id AND f.gallery_id=g.id
  JOIN photo_review_grants c ON c.id=f.grant_id AND c.studio_id=f.studio_id
      AND c.gallery_id=f.gallery_id AND c.version=f.version AND c.role='couple'
  JOIN photo_studio_memberships m ON m.studio_id=g.studio_id AND m.subject=? AND m.active=1
  WHERE g.studio_id=? AND g.project_id=? AND g.id=? AND f.version=?
    AND f.grant_id=? AND f.approved_at=? AND json(f.picks_json)=json(?)
  ON CONFLICT(studio_id,project_id,album_id) DO NOTHING`;

const READ=`
  SELECT p.gallery_id AS galleryId,p.version AS revision,p.approval_id AS approvalId,
         p.approved_at AS approvedAt,p.selection_sha256 AS selectionSha256
  FROM photo_album_selection_pins p
  JOIN photo_studio_memberships m ON m.studio_id=p.studio_id AND m.subject=? AND m.active=1
  JOIN photo_galleries g ON g.studio_id=p.studio_id AND g.id=p.gallery_id AND g.project_id=p.project_id
  JOIN photo_couple_final f ON f.studio_id=p.studio_id AND f.gallery_id=p.gallery_id
      AND f.version=p.version AND f.grant_id=p.approval_id AND f.approved_at=p.approved_at
  WHERE p.studio_id=? AND p.project_id=? AND p.album_id=?`;

/** Internal only. Caller resolves verified staff + authorized album record.
 * A pin neither gives read rights to files nor approves an album layout.
 * Null means missing or unavailable, never a reason to disclose another scope.
 */
export async function readAlbumSelectionPin({db,actor,album}={}) {
  if(!validId(actor,300)||![album?.studioId,album?.projectId,album?.id].every(x=>validId(x)))return null;
  return (await db.prepare(READ).bind(actor,album.studioId,album.projectId,album.id).first())??null;
}

/** Internal only, after the caller resolves authorized album and verifies its
 * original sources server-side. Never expose this input shape as an HTTP API.
 * Exact retries reuse the pin; a different approved selection never replaces
 * it silently. Correction or transfer needs a separate product decision.
 */
export async function persistApprovedAlbumSelection(input={}) {
  const draft=await prepareApprovedAlbumDraft(input);
  const {db,actor,album,manifest}=input;
  const approvedAt=manifest.approvedAt;
  const sha=await selectionDigest(draft,approvedAt);
  await db.prepare(PIN).bind(draft.albumId,sha,actor,draft.studioId,draft.projectId,
    draft.galleryId,draft.revision,draft.approvalId,approvedAt,
    JSON.stringify(draft.photos.map(p=>p.assetId))).run();
  const row=await readAlbumSelectionPin({db,actor,album});
  if(!row)throw fail('ALBUM_SOURCE_UNAVAILABLE');
  if(row.galleryId!==draft.galleryId||row.revision!==draft.revision||
     row.approvalId!==draft.approvalId||row.approvedAt!==approvedAt||
     row.selectionSha256!==sha)throw fail('ALBUM_SELECTION_CONFLICT');
  return row;
}
