// Private browser guest intake. No fetch, storage, server upload or matching.
export const LOCAL_IMAGE_ACCEPT = 'image/jpeg,image/png,image/webp';
export const LOCAL_IMAGE_LIMITS = Object.freeze({
  count: 4, fileBytes: 8 * 1024 ** 2, totalBytes: 20 * 1024 ** 2,
  side: 8192, filePixels: 14_000_000, totalPixels: 24_000_000
});
const MIME = LOCAL_IMAGE_ACCEPT.split(',');
const PNG = [137, 80, 78, 71, 13, 10, 26, 10];
const SOF = [192, 193, 194, 195, 197, 198, 199, 201, 202, 203, 205, 206, 207];

export class LocalImageError extends Error {
  constructor(code, index = null) {
    super(code);
    this.name = 'LocalImageError';
    this.code = code;
    this.index = index;
  }
}
function fail(code, index) { throw new LocalImageError(code, index); }

function inspect(buffer, index) {
  const v = new DataView(buffer);
  const a = new Uint8Array(buffer);
  const n = a.length;
  const u32 = i => v.getUint32(i);
  const le32 = i => v.getUint32(i, true);
  const le24 = i => a[i] | (a[i + 1] << 8) | (a[i + 2] << 16);
  const key = i => String.fromCharCode(...a.subarray(i, i + 4));
  const bad = () => fail('INVALID_IMAGE', index);
  const result = (type, width, height) => {
    if (!width || !height) bad();
    return { type, width, height };
  };
  if (PNG.every((b, i) => a[i] === b)) {
    if (n < 45 || u32(8) !== 13 || key(12) !== 'IHDR') bad();
    let data = false;
    for (let i = 33, chunks = 0; i + 12 <= n && chunks < 1024; chunks++) {
      const size = u32(i), kind = key(i + 4), end = i + size + 12;
      if (end > n) bad();
      if (['acTL', 'fcTL', 'fdAT'].includes(kind)) fail('ANIMATED_IMAGE', index);
      if (kind === 'IDAT') data = true;
      if (kind === 'IEND') {
        if (!data || end !== n || size !== 0) bad();
        return result('image/png', u32(16), u32(20));
      }
      i = end;
    }
    bad();
  }
  if (a[0] === 255 && a[1] === 216 && a[2] === 255) {
    // Chromium's decoder can return dimensions even for a partially decoded
    // JPEG. Validate a complete marker/scan structure through the real EOI;
    // APP/COM metadata may itself contain embedded JPEGs or marker bytes.
    // Stop at the primary EOI, preserving legitimate trailer/padding bytes.
    let i = 2, markers = 0, dims = null, scanning = false, sawScan = false, entropy = false;
    while (i < n) {
      if (scanning) {
        // Entropy-coded segments have ordinary bytes, FF00 stuffed data and
        // restart markers. Only a non-stuffed structural marker ends a scan.
        while (i < n && a[i] !== 255) { i++; entropy = true; }
      }
      if (i >= n || a[i++] !== 255) bad();
      while (i < n && a[i] === 255) i++;
      if (i >= n) bad();
      const marker = a[i++];
      if (scanning && marker === 0) { entropy = true; continue; }
      if (scanning && ((marker >= 208 && marker <= 215) || marker === 1)) continue;
      if (scanning) {
        if (!entropy) bad();
        scanning = false;
      }
      if (++markers > 1024) bad();
      if (marker === 217) {
        if (!dims || !sawScan) bad();
        return result('image/jpeg', ...dims);
      }
      if (!marker || marker === 216 || (marker >= 208 && marker <= 215)) bad();
      if (marker === 1) continue; // standalone TEM (arithmetic coding)
      if (i + 2 > n) bad();
      const size = v.getUint16(i);
      if (size < 2 || i + size > n) bad();
      if (SOF.includes(marker)) {
        if (size < 11 || size !== 8 + a[i + 7] * 3) bad();
        const height = v.getUint16(i + 3), width = v.getUint16(i + 5);
        if (!width || !height) bad();
        if (!dims) dims = [width, height];
      }
      if (marker === 218) {
        if (!dims || size < 8 || size !== 6 + a[i + 2] * 2) bad();
        scanning = true; sawScan = true; entropy = false;
      }
      i += size;
    }
    bad(); // a truncated scan or missing primary EOI
  }
  if (n >= 12 && key(0) === 'RIFF' && key(8) === 'WEBP') {
    if (le32(4) + 8 !== n) bad();
    let dims = null, canvas = null;
    let i = 12;
    for (let chunks = 0; i + 8 <= n && chunks < 1024; chunks++) {
      const kind = key(i), size = le32(i + 4), p = i + 8;
      const end = p + size + (size % 2);
      if (end > n) bad();
      if (kind === 'ANIM' || kind === 'ANMF') fail('ANIMATED_IMAGE', index);
      if (kind === 'VP8X') {
        if (i !== 12 || size !== 10) bad();
        if (a[p] & 2) fail('ANIMATED_IMAGE', index);
        canvas = [1 + le24(p + 4), 1 + le24(p + 7)];
      }
      if (kind === 'VP8 ' || kind === 'VP8L') {
        if (dims) bad();
        if (kind === 'VP8 ') {
          if (size < 10 || (a[p] & 1) || a[p + 3] !== 157 || a[p + 4] !== 1 || a[p + 5] !== 42) bad();
          dims = [v.getUint16(p + 6, true) & 16383, v.getUint16(p + 8, true) & 16383];
        } else {
          if (size < 5 || a[p] !== 47) bad();
          const bits = le32(p + 1);
          if (bits >>> 29) bad();
          dims = [1 + (bits & 16383), 1 + ((bits >>> 14) & 16383)];
        }
      }
      i = end;
    }
    if (i !== n || !dims || (canvas && canvas.some((x, j) => x !== dims[j]))) bad();
    return result('image/webp', ...dims);
  }
  fail('UNSUPPORTED_TYPE', index);
}

async function browserDecode(url, signal) {
  const image = new Image();
  const abort = () => image.removeAttribute('src');
  if (signal.aborted) return null;
  signal.addEventListener('abort', abort, { once: true });
  try {
    image.src = url;
    await image.decode();
    return { width: image.naturalWidth, height: image.naturalHeight };
  } finally {
    signal.removeEventListener('abort', abort);
    image.removeAttribute('src');
  }
}

export function createLocalImageSelection({
  limits = {}, urlApi = globalThis.URL, decode = browserDecode
} = {}) {
  const cap = { ...LOCAL_IMAGE_LIMITS, ...limits };
  for (const [k, max] of Object.entries(LOCAL_IMAGE_LIMITS)) {
    if (!Number.isSafeInteger(cap[k]) || cap[k] < 1 || cap[k] > max) {
      throw new RangeError('Invalid or unbounded local image limit: ' + k);
    }
  }
  let active = [], pending = null;

  function revoke(urls) {
    for (const url of urls) urlApi.revokeObjectURL(url);
    urls.clear();
  }
  function supersede() {
    if (!pending) return;
    const task = pending;
    pending = null;
    task.controller.abort();
    revoke(task.urls);
  }
  function snapshot() { return active.slice(); }
  function discard() {
    supersede();
    const urls = new Set(active.map(x => x.url));
    active = [];
    revoke(urls);
  }

  async function select(files) {
    const list = [];
    for (const file of files) {
      if (list.length === cap.count) {
        supersede();
        fail('TOO_MANY', list.length);
      }
      list.push(file);
    }
    if (!list.length) return { status: 'unchanged', previews: snapshot() };
    supersede();
    const task = { controller: new AbortController(), urls: new Set() };
    pending = task;
    const stillCurrent = () => pending === task;
    const stale = () => ({ status: 'superseded', previews: [] });
    try {
      let bytes = 0, pixels = 0;
      for (const [i, file] of list.entries()) {
        if (!(file instanceof Blob) || !file.size) fail('EMPTY_OR_INVALID_FILE', i);
        if (file.size > cap.fileBytes) fail('FILE_TOO_LARGE', i);
        bytes += file.size;
        if (bytes > cap.totalBytes) fail('TOTAL_BYTES_TOO_LARGE', i);
        const declared = file.type.toLowerCase();
        if (declared && declared !== 'application/octet-stream' && !MIME.includes(declared)) {
          fail('UNSUPPORTED_TYPE', i);
        }
      }

      const checked = [];
      for (const [i, file] of list.entries()) {
        let raw;
        try { raw = await file.arrayBuffer(); } catch { fail('UNREADABLE_FILE', i); }
        if (!stillCurrent()) return stale();
        if (raw.byteLength !== file.size) fail('UNREADABLE_FILE', i);
        const meta = inspect(raw, i);
        const declared = file.type.toLowerCase();
        if (declared && declared !== 'application/octet-stream' && declared !== meta.type) {
          fail('TYPE_MISMATCH', i);
        }
        const area = meta.width * meta.height;
        if (meta.width > cap.side || meta.height > cap.side || area > cap.filePixels) {
          fail('DIMENSIONS_TOO_LARGE', i);
        }
        if ((pixels += area) > cap.totalPixels) fail('TOTAL_PIXELS_TOO_LARGE', i);
        // Preview precisely the bytes we inspected, independent of the file input's lifetime.
        checked.push({ file:new Blob([raw],{type:meta.type}), ...meta });
      }

      const next = [];
      for (const [i, { file, ...meta }] of checked.entries()) {
        const url = urlApi.createObjectURL(file);
        task.urls.add(url);
        let decoded;
        try { decoded = await decode(url, task.controller.signal); } catch { fail('DECODE_FAILED', i); }
        if (!stillCurrent()) return stale();
        const pairs = [[meta.width, meta.height], [meta.height, meta.width]];
        if (!decoded || !pairs.some(([w, h]) => decoded.width === w && decoded.height === h)) {
          fail('DECODE_DIMENSIONS_MISMATCH', i);
        }
        next.push(Object.freeze({ url, type: meta.type, width: decoded.width, height: decoded.height,
          byteLength: file.size }));
      }
      revoke(new Set(active.map(x => x.url)));
      active = next;
      task.urls.clear();
      return { status: 'selected', previews: snapshot() };
    } catch (error) {
      if (!stillCurrent()) return stale();
      throw error;
    } finally {
      revoke(task.urls);
      if (stillCurrent()) pending = null;
    }
  }

  return { select, snapshot, discard };
}
