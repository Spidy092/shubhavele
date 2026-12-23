import test from 'node:test';
import assert from 'node:assert/strict';
import {
  decodeCsvText,
  diffSelections,
  freezeSelection,
  selectionToCsv
} from '../selection-handoff.mjs';

function revision(assets = [
  {
    assetId: 'asset-first',
    ceremony: 'Ceremony A',
    fileName: 'FRAME_001.jpg',
    sourceRef: 'originals/fake-ceremony-a/FRAME_001.jpg'
  },
  {
    assetId: 'asset-second',
    ceremony: 'Ceremony B',
    fileName: 'FRAME_001.jpg',
    sourceRef: 'originals/fake-ceremony-b/FRAME_001.jpg'
  }
]) {
  return { projectId: 'fixture-project', revisionId: 'fixture-r1', assets };
}

// The encoder must eliminate raw line breaks within fields; reading these
// controlled rows with a quoted RFC 4180 parser verifies escape boundaries.
function readFixtureRow(line) {
  const matches = [...line.matchAll(/(?:^|,)"((?:[^"]|"")*)"(?=,|$)/gu)];
  assert.equal(matches.map(match => match[0]).join(''), line);
  return matches.map(match => match[1].replaceAll('""', '"'));
}

test('freezes the exact project and revision in asset order, preserving same-name originals', () => {
  const r1 = revision();
  const ids = ['asset-second', 'asset-first'];
  const snapshot = freezeSelection(r1, ids);
  assert.deepEqual(snapshot, {
    projectId: r1.projectId,
    revisionId: r1.revisionId,
    records: r1.assets
  });
  assert.ok(Object.isFrozen(snapshot));
  assert.ok(Object.isFrozen(snapshot.records));
  assert.ok(snapshot.records.every(Object.isFrozen));
  assert.notStrictEqual(snapshot.records[0], r1.assets[0]);
  r1.assets[1].sourceRef = 'changed';
  r1.assets.reverse();
  ids.splice(0, ids.length);
  assert.equal(snapshot.records[1].sourceRef, 'originals/fake-ceremony-b/FRAME_001.jpg');
  assert.throws(() => { snapshot.records[0].sourceRef = 'misdirected'; }, TypeError);
  const [heading, first, second, tail] = selectionToCsv(snapshot).split('\r\n');
  assert.equal(heading, 'project_id,revision_id,asset_id,ceremony,filename,source_ref');
  assert.deepEqual(readFixtureRow(first), [
    'fixture-project', 'fixture-r1', 'asset-first', 'Ceremony A',
    'FRAME_001.jpg', 'originals/fake-ceremony-a/FRAME_001.jpg'
  ]);
  assert.deepEqual(readFixtureRow(second), [
    'fixture-project', 'fixture-r1', 'asset-second', 'Ceremony B',
    'FRAME_001.jpg', 'originals/fake-ceremony-b/FRAME_001.jpg'
  ]);
  assert.equal(tail, '');
});

test('rejects unknown, duplicate selected, and duplicate input revision IDs', () => {
  assert.throws(() => freezeSelection(revision(), ['asset-first', 'unknown']), /not found in revision: "unknown"/u);
  assert.throws(() => freezeSelection(revision(), ['asset-first', 'asset-first']), /Duplicate selected asset ID/u);
  const ambiguous = revision();
  ambiguous.assets[1].assetId = ambiguous.assets[0].assetId;
  assert.throws(() => freezeSelection(ambiguous, []), /Duplicate asset ID in revision/u);
  assert.throws(() => freezeSelection(revision(), [1]), /non-empty string/u);
  assert.throws(() => freezeSelection(revision(), 'asset-first'), /must be an array/u);
});

test('keeps unusual IDs and original paths as opaque exact strings', () => {
  const r1 = revision([{ assetId: '__proto__', ceremony: 'Photo set',
    fileName: 'fixture.jpg', sourceRef: 'originals/cafe\u0301/../literal%2Fpath.jpg ' }]);
  const snapshot = freezeSelection(r1, ['__proto__']);
  assert.equal(snapshot.records[0].sourceRef, r1.assets[0].sourceRef);
  assert.throws(() => freezeSelection(r1, ['constructor']), /not found/u);
  assert.throws(() => freezeSelection(r1, [' __proto__']), /not found/u);
  assert.equal(readFixtureRow(selectionToCsv(snapshot).split('\r\n')[1])[5], r1.assets[0].sourceRef);
});

test('rejects malformed and missing revision metadata instead of importing partial records', () => {
  assert.throws(() => freezeSelection({}, []), /assets array/u);
  assert.throws(() => freezeSelection({ ...revision(), projectId: ' ' }, []), /projectId/u);
  assert.throws(() => freezeSelection({ ...revision(), revisionId: undefined }, []), /revisionId/u);
  assert.throws(() => freezeSelection(revision([null]), []), /must be a record/u);
  assert.throws(() => freezeSelection(revision([{ ...revision().assets[0], sourceRef: '' }]), []), /sourceRef/u);
});

test('compares exact revisions by IDs and flags changed metadata without changing membership', () => {
  const r1 = revision();
  const r2 = {
    projectId: r1.projectId,
    revisionId: 'fixture-r2',
    assets: [
      { ...r1.assets[1], fileName: 'renamed.jpg' },
      { ...r1.assets[0], assetId: 'asset-added' }
    ]
  };
  const before = freezeSelection(r1, ['asset-first', 'asset-second']);
  const after = freezeSelection(r2, ['asset-second', 'asset-added']);
  assert.deepEqual(diffSelections(before, after), {
    projectId: 'fixture-project',
    beforeRevisionId: 'fixture-r1',
    afterRevisionId: 'fixture-r2',
    added: ['asset-added'],
    removed: ['asset-first'],
    changed: ['asset-second']
  });
  assert.throws(() =>
    diffSelections(before, freezeSelection({ ...r2, projectId: 'other' }, [])), /same project/u);
  assert.throws(() =>
    diffSelections({ ...before }, after), /immutable selection/u);
  assert.throws(() => selectionToCsv({ ...before }), /immutable selection/u);
});

test('accepts an empty selection without losing its identity in the snapshot', () => {
  const empty = freezeSelection(revision(), []);
  assert.deepEqual(empty, { projectId: 'fixture-project', revisionId: 'fixture-r1', records: [] });
  assert.equal(selectionToCsv(empty), 'project_id,revision_id,asset_id,ceremony,filename,source_ref\r\n');
  assert.deepEqual(diffSelections(empty, empty).added, []);
  assert.deepEqual(diffSelections(empty, empty).removed, []);
});

test('quotes embedded separators and protects every field from spreadsheet formula interpretation', () => {
  const r1 = {
    projectId: '=1+1',
    revisionId: '+1',
    assets: [{
      assetId: '-2',
      ceremony: '@demo',
      fileName: 'Cue,",comma\r\n=2+2.jpg',
      sourceRef: '\t\uFF1D2+2'
    }]
  };
  const csv = selectionToCsv(freezeSelection(r1, ['-2']));
  assert.equal(csv.split('\r\n').length, 3);
  const cells = readFixtureRow(csv.split('\r\n')[1]);
  assert.ok(cells.every(cell => cell.startsWith('text:')));
  assert.deepEqual(cells.map(decodeCsvText), [
    '=1+1', '+1', '-2', '@demo', 'Cue,",comma\r\n=2+2.jpg', '\t\uFF1D2+2'
  ]);

  const other = revision([{
    ...revision().assets[0],
    fileName: 'Quotes "and, comma".jpg',
    ceremony: 'text:literal prefix',
    sourceRef: '\uFF1D1+1'
  }]);
  const second = readFixtureRow(selectionToCsv(freezeSelection(other, ['asset-first'])).split('\r\n')[1]);
  assert.deepEqual(second.slice(3).map(decodeCsvText),
    ['text:literal prefix', 'Quotes "and, comma".jpg', '\uFF1D1+1']);
  assert.throws(() => decodeCsvText('text:123'), /Invalid encoded CSV text/u);
});

test('escapes embedded invisible Unicode but preserves it in exact round trips', () => {
  const sourceRef = 'originals/fictional/\u202e\u2028frame.jpg';
  const input = revision([{ ...revision().assets[0], sourceRef }]);
  const csv = selectionToCsv(freezeSelection(input, ['asset-first']));
  assert.doesNotMatch(csv, /[\u202e\u2028]/u);
  assert.match(csv, /text:.*\\u202e\\u2028/u);
  assert.equal(decodeCsvText(readFixtureRow(csv.split('\r\n')[1])[5]), sourceRef);
});

test('treats each handoff metadata field as a material change for a selected stable ID', () => {
  const r1 = revision();
  const before = freezeSelection(r1, ['asset-first']);
  for (const [field, replacement] of Object.entries({
    ceremony: 'Different ceremony',
    fileName: 'different.jpg',
    sourceRef: 'different/path/FRAME_001.jpg'
  })) {
    const after = freezeSelection({
      ...r1, revisionId: 'fixture-r2',
      assets: [{ ...r1.assets[0], [field]: replacement }, r1.assets[1]]
    }, ['asset-first']);
    const diff = diffSelections(before, after);
    assert.deepEqual(diff.changed, ['asset-first'], field);
    assert.deepEqual(diff.added, []);
    assert.deepEqual(diff.removed, []);
  }
  assert.deepEqual(diffSelections(before, freezeSelection({
    ...r1, revisionId: 'fixture-r2',
    assets: [r1.assets[0], { ...r1.assets[1], sourceRef: 'different/unselected.jpg' }]
  }, ['asset-first'])).changed, []);
});
