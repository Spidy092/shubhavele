import assert from 'node:assert/strict';
import test from 'node:test';
import { deflateSync } from 'node:zlib';
import { createLocalImageSelection, LOCAL_IMAGE_ACCEPT, LocalImageError } from '../src/studio/local-guest-images.mjs';

const crc32 = b => {
  let c = -1;
  for (const byte of b) {
    c ^= byte;
    for (let i = 0; i < 8; i++) c = (c >>> 1) ^ ((c & 1) ? 0xedb88320 : 0);
  }
  return (c ^ -1) >>> 0;
};
function chunk(name, bytes = Buffer.alloc(0)) {
  const b = Buffer.concat([Buffer.from(name), bytes]);
  const len = Buffer.alloc(4), crc = Buffer.alloc(4);
  len.writeUInt32BE(bytes.length);
  crc.writeUInt32BE(crc32(b));
  return Buffer.concat([len, b, crc]);
}
function png({ type = 'image/png', width = 2, height = 1, animated = false } = {}) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; ihdr[9] = 2;
  return new Blob([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr),
    ...(animated ? [chunk('acTL', Buffer.from([0, 0, 0, 1, 0, 0, 0, 0]))] : []),
    chunk('IDAT', deflateSync(Buffer.alloc(7))), chunk('IEND')], { type });
}
const jpegHeader = () => new Blob([new Uint8Array([
  255, 216, 255, 192, 0, 11, 8, 0, 1, 0, 2, 1, 1, 17, 0,
  255, 218, 0, 8, 1, 1, 0, 0, 63, 0, 42, 255, 217
])], { type: 'image/jpeg' });
function webpHeader(animated = false) {
  const content = animated ? Buffer.concat([Buffer.from('VP8X'), Buffer.from([10, 0, 0, 0, 2, 0, 0, 0, 1, 0, 0, 0, 0, 0])])
    : Buffer.concat([Buffer.from('VP8L'), Buffer.from([5, 0, 0, 0, 47, 1, 0, 0, 0, 0])]);
  const length = Buffer.alloc(4);
  length.writeUInt32LE(4 + content.length);
  return new Blob([Buffer.from('RIFF'), length, Buffer.from('WEBP'), content], { type: 'image/webp' });
}
function setup(options = {}) {
  let i = 0;
  const registered = new Map(), revoked = [];
  const urlApi = {
    createObjectURL(b) {
      const key = 'blob:test/' + ++i;
      registered.set(key, b); return key;
    },
    revokeObjectURL(url) { registered.delete(url); revoked.push(url); }
  };
  return { registered, revoked, ledger: createLocalImageSelection({
    urlApi, decode: async () => ({ width: 2, height: 1 }), ...options
  }) };
}
function expectCode(code, index) {
  return e => e instanceof LocalImageError && e.code === code && e.index === index;
}

test('header validation recognizes JPEG, PNG and WebP; canonical preview MIME, no file/name in UI', async () => {
  const { ledger, registered } = setup();
  const r = await ledger.select([jpegHeader(), png({ type: '' }), webpHeader()]);
  assert.equal(r.status, 'selected');
  assert.equal(r.previews.map(p => p.type).join(','), LOCAL_IMAGE_ACCEPT);
  assert.deepEqual([...registered.values()].map(b => b.type), LOCAL_IMAGE_ACCEPT.split(','));
  assert.deepEqual(Object.keys(r.previews[0]), ['url', 'type', 'width', 'height', 'byteLength']);
  assert(Object.isFrozen(r.previews[0]));
});

test('reject SVG even with blank type, bad PNG bytes, and a declared JPEG with PNG bytes', async () => {
  const { ledger, registered } = setup();
  await assert.rejects(ledger.select([new Blob(['<svg/>'])]), expectCode('UNSUPPORTED_TYPE', 0));
  await assert.rejects(ledger.select([new Blob([new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10])])]), expectCode('INVALID_IMAGE', 0));
  await assert.rejects(ledger.select([png({ type: 'image/jpeg' })]), expectCode('TYPE_MISMATCH', 0));
  assert.equal(registered.size, 0);
});

test('reject APNG and animated WebP before allocating any preview', async () => {
  const { ledger, registered } = setup();
  await assert.rejects(ledger.select([png({ animated: true })]), expectCode('ANIMATED_IMAGE', 0));
  await assert.rejects(ledger.select([webpHeader(true)]), expectCode('ANIMATED_IMAGE', 0));
  assert.equal(registered.size, 0);
});

test('limits reject empty input file, too many files, per-file bytes and batch bytes', async () => {
  await assert.rejects(setup().ledger.select([new Blob([])]), expectCode('EMPTY_OR_INVALID_FILE', 0));
  await assert.rejects(setup({ limits: { count: 1 } }).ledger.select([png(), png()]), expectCode('TOO_MANY', 1));
  await assert.rejects(setup({ limits: { fileBytes: 4 } }).ledger.select([png()]), expectCode('FILE_TOO_LARGE', 0));
  await assert.rejects(setup({ limits: { totalBytes: png().size + 4 } }).ledger.select([png(), png()]), expectCode('TOTAL_BYTES_TOO_LARGE', 1));
  assert.throws(() => setup({ limits: { count: Infinity } }), RangeError);
});

test('oversize dimensions and aggregate pixels are blocked before decode', async () => {
  const { ledger, registered } = setup({ limits: { totalPixels: 3 },
    decode: () => assert.fail('decoder should never run') });
  await assert.rejects(ledger.select([png({ width: 100_000 })]), expectCode('DIMENSIONS_TOO_LARGE', 0));
  await assert.rejects(ledger.select([png(), png()]), expectCode('TOTAL_PIXELS_TOO_LARGE', 1));
  assert.equal(registered.size, 0);
});

test('bad file decode preserves active preview and revokes only uncommitted URLs', async () => {
  let decoded = 0;
  const { ledger, registered, revoked } = setup({
    decode: async () => { if (++decoded === 3) throw Error('cannot decode'); return { width: 2, height: 1 }; }
  });
  const old = (await ledger.select([png()])).previews[0].url;
  await assert.rejects(ledger.select([png(), png()]), expectCode('DECODE_FAILED', 1));
  assert.deepEqual([...registered.keys()], [old]);
  assert.equal(revoked.length, 2);
  assert.equal((await ledger.select([])).status, 'unchanged');
  const newPreview = (await ledger.select([png()])).previews[0];
  assert.equal(registered.size, 1);
  assert(!registered.has(old));
  ledger.discard(); ledger.discard();
  assert(!registered.has(newPreview.url));
  assert.deepEqual(ledger.snapshot(), []);
});

test('reject decoded mismatched dimensions but allow auto-orientation swapping sides', async () => {
  const impossible = setup({ decode: async () => ({ width: 100, height: 1 }) });
  await assert.rejects(impossible.ledger.select([png()]), expectCode('DECODE_DIMENSIONS_MISMATCH', 0));
  const rotated = setup({ decode: async () => ({ width: 1, height: 2 }) });
  const p = (await rotated.ledger.select([png()])).previews[0];
  assert.equal(p.width, 1);
  assert.equal(p.height, 2);
});

test('discard cancels a pending decode without resurrecting object URLs', async () => {
  let finish, started, observedSignal;
  const ready = new Promise(resolve => { started = resolve; });
  const { ledger, registered, revoked } = setup({
    decode: (_, signal) => { observedSignal = signal; started(); return new Promise(resolve => { finish = resolve; }); }
  });
  const pending = ledger.select([png()]);
  await ready;
  assert.equal(registered.size, 1);
  ledger.discard();
  assert.equal(observedSignal.aborted, true);
  assert.equal(registered.size, 0);
  finish({ width: 2, height: 1 });
  assert.equal((await pending).status, 'superseded');
  assert.deepEqual(ledger.snapshot(), []);
  assert.equal(revoked.length, 1);
});

test('newer choice wins and older decode may not replace it', async () => {
  let firstDone, started;
  const ready = new Promise(resolve => { started = resolve; });
  let calls = 0;
  const { ledger, registered } = setup({
    decode: async () => {
      if (++calls === 1) {
        started();
        return new Promise(resolve => { firstDone = resolve; });
      }
      return { width: 2, height: 1 };
    }
  });
  const old = ledger.select([png()]);
  await ready;
  const current = await ledger.select([png()]);
  firstDone({ width: 2, height: 1 });
  assert.equal((await old).status, 'superseded');
  assert.deepEqual([...registered.keys()], [current.previews[0].url]);
});

test('previews retain the inspected bytes even when the original file handle becomes unavailable',async()=>{
  const {ledger,registered}=setup();
  const original=png();
  const expected=await original.arrayBuffer();
  original.slice=()=>{throw new Error('file input was cleared');};
  const result=await ledger.select([original]);
  assert.equal(result.status,'selected');
  const preview=registered.get(result.previews[0].url);
  assert.notEqual(preview,original);
  assert.deepEqual(await preview.arrayBuffer(),expected);
  ledger.discard();
  assert.equal(registered.size,0);
});

test('JPEG requires primary EOI after an actual scan, not an embedded APP marker or truncated header', async () => {
  const {ledger,registered}=setup();
  const actual=new Uint8Array(await jpegHeader().arrayBuffer());
  const accepted=await ledger.select([jpegHeader()]);
  const previous=accepted.previews[0].url;
  await assert.rejects(ledger.select([new Blob([actual.slice(0,-2)],{type:'image/jpeg'})]),expectCode('INVALID_IMAGE',0));
  const falseMarker=new Uint8Array([255,225,0,6,255,216,255,217]);
  await assert.rejects(ledger.select([new Blob([actual.slice(0,2),falseMarker,actual.slice(2,-2)],{type:'image/jpeg'})]),expectCode('INVALID_IMAGE',0));
  await assert.rejects(ledger.select([new Blob([actual.slice(0,15),new Uint8Array([255,217])],{type:'image/jpeg'})]),expectCode('INVALID_IMAGE',0));
  assert.deepEqual([...registered.keys()],[previous]);
  const entropy=new Uint8Array([1,255,0,4,255,208,5,255,217,0,255,0]);
  const replacement=await ledger.select([new Blob([actual.slice(0,-3),entropy],{type:'image/jpeg'})]);
  assert.equal(replacement.status,'selected');assert.equal(registered.size,1);assert.ok(!registered.has(previous));
});
