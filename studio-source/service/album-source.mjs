import { approvedAlbumIntake } from './approved-album-intake.mjs';

const unavailable = () => Object.assign(
  new Error('Approved album source is unavailable'), {code:'ALBUM_SOURCE_UNAVAILABLE'},
);
const id = (value,max=128) => typeof value==='string' && value.length>0 &&
  value.length<=max && value.trim()===value && !/[\u0000-\u001f\u007f]/u.test(value);

// A single consistent read binds gallery, historical revision, and its winning
// final to active staff in the same studio and the album's authorized project.
const SOURCE_SQL = [
  'SELECT r.items_json AS itemsJson, f.picks_json AS picksJson,',
  '       f.grant_id AS approvalId, f.approved_at AS approvedAt',
  'FROM photo_galleries g',
  'JOIN photo_gallery_revisions r ON r.studio_id=g.studio_id AND r.gallery_id=g.id',
  'JOIN photo_couple_final f ON f.studio_id=r.studio_id AND f.gallery_id=r.gallery_id AND f.version=r.version',
  'JOIN photo_review_grants c ON c.studio_id=f.studio_id AND c.gallery_id=f.gallery_id',
  '  AND c.version=f.version AND c.id=f.grant_id AND c.role=\'couple\'',
  'WHERE g.studio_id=? AND g.project_id=? AND g.id=? AND r.version=?',
  '  AND EXISTS (SELECT 1 FROM photo_studio_memberships m',
  '    WHERE m.studio_id=g.studio_id AND m.subject=? AND m.active=1)',
].join('\n');

/**
 * Internal composition helper, deliberately not a browser HTTP API.
 * The service must authorize the album operation for the verified actor and
 * load the album record and verified original metadata server-side. The pick
 * list and approval are read only from the private Photo Studio database.
 * This neither verifies source bytes nor persists/shares an album.
 */
export async function prepareApprovedAlbumDraft({db,actor,album,galleryId,version,manifest,originals}={}) {
  const {id:albumId,studioId,projectId}=album??{};
  if(![albumId,studioId,projectId,galleryId].every(x=>id(x))||!id(actor,300)||
     !Number.isSafeInteger(version)||version<1)throw unavailable();
  const row=await db.prepare(SOURCE_SQL).bind(studioId,projectId,galleryId,version,actor).first();
  if(!row)throw unavailable();
  return approvedAlbumIntake({
    scope:{studioId,projectId}, albumId, manifest, originals,
    frozen:{
      studioId,projectId,galleryId,approvalId:row.approvalId,
      revision:{version,items:JSON.parse(row.itemsJson)},
      approval:{version,assetIds:JSON.parse(row.picksJson),approvedAt:row.approvedAt},
    },
  });
}
