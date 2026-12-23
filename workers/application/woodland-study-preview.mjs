// Only the independently gated local owner-study route uses this namespace.
// Never store the proposed version in the shared checkout/publication revisions.
import {
  freezeWoodlandStudyDraft, PROPOSED_WOODLAND_PINS, renderWoodlandStorybookStudy,
} from '../../src/studio/woodland-storybook-study.mjs';

const KIND = 'private-woodland-study-v2';
const prefix = 'private-studies/woodland/1-2-2/';
const issue = (status, code) => Object.assign(new Error(code), { status, code });
export const isStudyVersion = value => Number.isSafeInteger(value) && value > 0;
const objectKey = (row, version) => prefix + encodeURIComponent(row.owner_id) + '/' + row.id + '/' + version + '.json';

export function privateWoodlandSnapshot(row) {
  try { return freezeWoodlandStudyDraft(JSON.parse(row.draft)); }
  catch (error) {
    if (error instanceof TypeError || error instanceof RangeError || error instanceof SyntaxError) {
      throw issue(409, 'woodland_study_unsupported_draft');
    }
    throw error;
  }
}

export function renderPrivateWoodlandSnapshot(snapshot) {
  return renderWoodlandStorybookStudy(snapshot, { preview: true });
}

async function readExactObject(bucket, row, version) {
  const object = await bucket.get(objectKey(row, version));
  if (!object) return null;
  try {
    const record = await object.json();
    if (record?.kind !== KIND || record.ownerId !== row.owner_id || record.invitationId !== row.id || record.version !== version) {
      throw new TypeError('Unexpected private snapshot scope');
    }
    return record;
  } catch {
    throw issue(503, 'woodland_study_snapshot_unavailable');
  }
}

export async function savePrivateWoodlandSnapshot(bucket, row, version) {
  if (version !== row.draft_version) throw issue(409, 'woodland_study_version_changed');
  const snapshot = privateWoodlandSnapshot(row);
  const record = { kind: KIND, ownerId: row.owner_id, invitationId: row.id, version, snapshot };
  const value = JSON.stringify(record);
  const created = await bucket.put(objectKey(row, version), value, {
    onlyIf: new Headers({ 'If-None-Match': '*' }),
    httpMetadata: { contentType: 'application/json' },
  });
  if (!created) {
    const existing = await readExactObject(bucket, row, version);
    if (!existing || JSON.stringify(existing) !== value) throw issue(409, 'woodland_study_frozen_conflict');
  }
  return {
    created: Boolean(created),
    receipt: {
      version, templateId: snapshot.templateId, _versions: PROPOSED_WOODLAND_PINS,
      url: '/preview/' + row.id + '/woodland-storybook/frozen/' + version + '/',
    },
  };
}

export async function renderFrozenWoodlandSnapshot(bucket, row, version) {
  const record = await readExactObject(bucket, row, version);
  if (!record) return null;
  try { return renderPrivateWoodlandSnapshot(record.snapshot); }
  catch { throw issue(503, 'woodland_study_snapshot_unavailable'); }
}
