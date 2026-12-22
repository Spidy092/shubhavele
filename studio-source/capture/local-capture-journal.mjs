// Laptop-only capture intake. Caller has already authorized the event/source and
// established that the producer finished writing the open file. No network I/O.
import {createHash} from 'node:crypto';
import {constants, openSync, closeSync, fstatSync, lstatSync} from 'node:fs';
import {join} from 'node:path';
import {DatabaseSync} from 'node:sqlite';

const fail = code => { throw Object.assign(new Error(code), {code}); };
const scopeKeys = ['workspace', 'project', 'event'];
const keys = [...scopeKeys, 'device', 'function', 'source'];
function values(row, fields) {
  return fields.map(k => {
    const v = row?.[k];
    if (typeof v !== 'string' || !v || v !== v.trim() || v.includes('\0'))
      fail('INVALID_CAPTURE_REFERENCE');
    return v;
  });
}

// Positional reads leave the caller's descriptor/offset intact. A stable stat
// during a read is a consistency check, NOT proof a producer finished writing.
async function fingerprint(handle) {
  const before = await handle.stat({bigint:true});
  if (!before.isFile() || before.size <= 0n || before.size > BigInt(Number.MAX_SAFE_INTEGER))
    fail('NOT_A_COMPLETED_NONEMPTY_FILE');
  const size = Number(before.size);
  const buf = Buffer.allocUnsafe(Math.min(size, 128 * 1024));
  const hash = createHash('sha256');
  let offset = 0;
  while (offset < size) {
    const {bytesRead} = await handle.read(buf, 0, Math.min(buf.length, size-offset), offset);
    if (!bytesRead) fail('CAPTURE_BYTES_CHANGED_DURING_READ');
    hash.update(buf.subarray(0, bytesRead));
    offset += bytesRead;
  }
  const after = await handle.stat({bigint:true});
  if (['dev','ino','size','mtimeNs','ctimeNs'].some(k => before[k] !== after[k]))
    fail('CAPTURE_BYTES_CHANGED_DURING_READ');
  return {sha:hash.digest('hex'), byteSize:size};
}

export function openLocalCaptureJournal(privateDir) {
  // An app-owned local directory, never a camera-supplied path or network share.
  const uid = process.getuid?.();
  if (uid === undefined) fail('LOCAL_FILE_PERMISSIONS_NOT_QUALIFIED');
  const safe = stat => stat.uid === uid && !(stat.mode & 0o077);
  const dirStat = lstatSync(privateDir);
  if (!dirStat.isDirectory() || !safe(dirStat)) fail('PRIVATE_CAPTURE_DIRECTORY_REQUIRED');
  const path = join(privateDir,'capture-journal-v1.sqlite3');
  const fd = openSync(path, constants.O_RDWR | constants.O_CREAT | (constants.O_NOFOLLOW || 0), 0o600);
  try {
    const fileStat = fstatSync(fd);
    if (!fileStat.isFile() || !safe(fileStat)) fail('PRIVATE_CAPTURE_DATABASE_REQUIRED');
  } finally { closeSync(fd); }
  const db = new DatabaseSync(path);
  try {
    db.exec(`
      PRAGMA busy_timeout=5000;
      PRAGMA synchronous=FULL;
      CREATE TABLE IF NOT EXISTS capture_source_v1 (
        seq INTEGER PRIMARY KEY,
        workspace TEXT NOT NULL, project TEXT NOT NULL, event TEXT NOT NULL,
        device TEXT NOT NULL, function TEXT NOT NULL, source TEXT NOT NULL,
        sha TEXT NOT NULL, byteSize INTEGER NOT NULL CHECK(byteSize > 0),
        UNIQUE(workspace,project,event,device,function,source)
      ) STRICT;
      CREATE INDEX IF NOT EXISTS capture_source_replay_v1
        ON capture_source_v1(workspace,project,event,seq);
    `);
    const where = keys.map(k => k+'=?').join(' AND ');
    const one = db.prepare('SELECT seq,sha,byteSize FROM capture_source_v1 WHERE '+where);
    const insert = db.prepare('INSERT INTO capture_source_v1('+keys.join(',')+',sha,byteSize) VALUES (?,?,?,?,?,?,?,?) ON CONFLICT('+keys.join(',')+') DO NOTHING');
    const page = db.prepare('SELECT seq,'+keys.join(',')+',sha,byteSize FROM capture_source_v1 WHERE workspace=? AND project=? AND event=? AND seq>? ORDER BY seq LIMIT ?');
    return {
      async recordCompleted(ref, handle) {
        const args = values(ref, keys);
        const {sha, byteSize} = await fingerprint(handle);
        // One atomic unique insert. Replays never change the pinned bytes.
        const {changes} = insert.run(...args,sha,byteSize);
        const row = one.get(...args);
        if (row.sha !== sha || row.byteSize !== byteSize) fail('SOURCE_VERSION_CONFLICT');
        return {sequence:row.seq, inserted:changes === 1};
      },
      pendingReferences(scope, {after=0, limit=100}={}) {
        const args = values(scope, scopeKeys);
        if (!Number.isSafeInteger(after) || after < 0 ||
            !Number.isSafeInteger(limit) || limit < 1 || limit > 500)
          fail('INVALID_CAPTURE_PAGE');
        return page.all(...args,after,limit).map(({seq,...ref})=>({...ref,sequence:seq,status:'pending'}));
      },
      async checkForRetry(ref, handle) {
        const row = one.get(...values(ref, keys));
        if (!row) fail('UNKNOWN_CAPTURE_REFERENCE');
        const {sha, byteSize} = await fingerprint(handle);
        if (row.sha !== sha || row.byteSize !== byteSize) fail('SOURCE_VERSION_CONFLICT');
        return {sequence:row.seq,sha,byteSize}; // local read only, not a cloud receipt
      },
      close() { db.close(); }
    };
  } catch (e) { db.close(); throw e; }
}
