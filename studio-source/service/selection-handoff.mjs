// Pure, dependency-free handoff helpers. Callers must load an authorized,
// immutable project revision from trusted storage. This module does not grant
// access, fetch originals, or turn a proof selection into an approval.
const snapshots = new WeakSet();

const nonEmptyText = (value, label) => {
  if (typeof value !== 'string' || value.trim() === '') {
    throw new TypeError(label + ' must be a non-empty string');
  }
  return value;
};

/**
 * Copy the selected records from one exact revision. Selections are a set:
 * order is the revision's asset order, and duplicate IDs are rejected rather
 * than silently discarded. An empty selection is valid, but not an approval.
 */
export function freezeSelection(revision, selectedAssetIds) {
  if (!revision || typeof revision !== 'object' || !Array.isArray(revision.assets)) {
    throw new TypeError('A revision with an assets array is required');
  }
  if (!Array.isArray(selectedAssetIds)) {
    throw new TypeError('selectedAssetIds must be an array');
  }
  const projectId = nonEmptyText(revision.projectId, 'projectId');
  const revisionId = nonEmptyText(revision.revisionId, 'revisionId');

  const assets = new Map();
  for (const asset of revision.assets) {
    if (!asset || typeof asset !== 'object') {
      throw new TypeError('Each revision asset must be a record');
    }
    const assetId = nonEmptyText(asset.assetId, 'Asset assetId');
    if (assets.has(assetId)) {
      throw new RangeError('Duplicate asset ID in revision: ' + JSON.stringify(assetId));
    }
    assets.set(assetId, {
      assetId,
      ceremony: nonEmptyText(asset.ceremony, 'Asset ceremony'),
      fileName: nonEmptyText(asset.fileName, 'Asset fileName'),
      // Opaque reference to the original, not a public URL or a basename.
      sourceRef: nonEmptyText(asset.sourceRef, 'Asset sourceRef')
    });
  }

  const selected = new Set();
  for (const id of selectedAssetIds) {
    const assetId = nonEmptyText(id, 'Selected asset ID');
    if (selected.has(assetId)) {
      throw new RangeError('Duplicate selected asset ID: ' + JSON.stringify(assetId));
    }
    if (!assets.has(assetId)) {
      throw new RangeError('Selected asset ID not found in revision: ' + JSON.stringify(assetId));
    }
    selected.add(assetId);
  }

  const records = [];
  for (const record of assets.values()) {
    if (selected.has(record.assetId)) records.push(Object.freeze(record));
  }
  const snapshot = Object.freeze({ projectId, revisionId, records: Object.freeze(records) });
  snapshots.add(snapshot);
  return snapshot;
}

function requireSnapshot(value) {
  if (!snapshots.has(value)) {
    throw new TypeError('Expected an immutable selection created by freezeSelection');
  }
}

/** Compare membership by stable ID, then detect changed handoff metadata. */
export function diffSelections(before, after) {
  requireSnapshot(before);
  requireSnapshot(after);
  if (before.projectId !== after.projectId) {
    throw new RangeError('Selections must belong to the same project');
  }
  const beforeById = new Map(before.records.map(asset => [asset.assetId, asset]));
  const afterIds = new Set(after.records.map(({ assetId }) => assetId));
  const changed = [];
  for (const asset of after.records) {
    const previous = beforeById.get(asset.assetId);
    if (previous && (previous.ceremony !== asset.ceremony ||
      previous.fileName !== asset.fileName || previous.sourceRef !== asset.sourceRef)) {
      changed.push(asset.assetId);
    }
  }
  return {
    projectId: before.projectId,
    beforeRevisionId: before.revisionId,
    afterRevisionId: after.revisionId,
    added: [...afterIds].filter(id => !beforeById.has(id)),
    removed: [...beforeById.keys()].filter(id => !afterIds.has(id)),
    changed
  };
}

const textPrefix = 'text:';
const invisibleControl = /[\p{Cc}\p{Cf}\p{Cs}\p{Zl}\p{Zp}]/u;
const spreadsheetPrefix = /^[=+\-@'"\p{White_Space}]/u;

function encodeText(value) {
  // JSON does not escape every invisible code point. Keep direction control,
  // line/paragraph separators, etc. as visible Unicode escapes in the CSV.
  const escaped = JSON.stringify(value).replace(new RegExp(invisibleControl, 'gu'),
    character => character.split('').map(unit =>
      '\\u' + unit.charCodeAt(0).toString(16).padStart(4, '0')).join(''));
  return textPrefix + escaped;
}

function csvCell(value) {
  // Quoting alone does not neutralize spreadsheet formulas. An ASCII text
  // marker with JSON encoding is reversible and cannot be stripped like an
  // apostrophe. Also check compatibility forms (e.g. full-width equals).
  const needsText = value.slice(0, textPrefix.length).toLowerCase() === textPrefix ||
    invisibleControl.test(value) || spreadsheetPrefix.test(value.normalize('NFKC'));
  const plainText = needsText ? encodeText(value) : value;
  return '"' + plainText.replaceAll('"', '""') + '"';
}

/** Decode a value after it has been parsed as an RFC 4180 field. */
export function decodeCsvText(value) {
  if (typeof value !== 'string') throw new TypeError('A parsed CSV string is required');
  if (!value.startsWith(textPrefix)) return value;
  const decoded = JSON.parse(value.slice(textPrefix.length));
  if (typeof decoded !== 'string') throw new TypeError('Invalid encoded CSV text');
  return decoded;
}

/**
 * Produce RFC 4180 CSV for an authorized studio-side handoff. Do not share
 * this export with review-only clients. Use the frozen snapshot for machine
 * integrations; spreadsheet applications may coerce even safe text to dates
 * or numbers if the sheet is subsequently saved.
 */
export function selectionToCsv(snapshot) {
  requireSnapshot(snapshot);
  const header = 'project_id,revision_id,asset_id,ceremony,filename,source_ref';
  const rows = snapshot.records.map(asset =>
    [snapshot.projectId, snapshot.revisionId, asset.assetId, asset.ceremony, asset.fileName, asset.sourceRef]
      .map(csvCell)
      .join(','));
  return [header, ...rows].join('\r\n') + '\r\n';
}
