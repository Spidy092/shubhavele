// Laptop-only capture intake. Caller has already authorized the event/source and
// established that the producer finished writing the open file. No network I/O.
import {createHash} from 'node:crypto';
import {constants, openSync, closeSync, fstatSync, lstatSync, statfsSync} from 'node:fs';
import {join, resolve} from 'node:path';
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


const retryGuidance = Object.freeze({
  'ready-local': ['Matches the saved local reference.', 'Retry transfer using this completed source.'],
  'missing-local': ['The selected source file is missing.', 'Locate the original on the source card or backup, then check again.'],
  'shorter-local': ['The selected file is shorter than the saved reference.', 'Recover or reselect the complete source, then check again.'],
  'changed-local': ['The selected file has different bytes from the saved reference.', 'Reselect the original. Treat an intentional edit as a separate source version.'],
  'changing-local': ['The file changed while it was being checked.', 'Wait for the producer to finish writing, then check again.'],
  'unreadable-local': ['The selected source could not be read as a completed file.', 'Check access to the original and reselect a readable file.'],
  'not-checked': ['No source file was checked.', 'Select the corresponding completed source or record that it is missing.'],
});

// Positional reads leave the caller's descriptor/offset intact. A stable stat
// during a read is a consistency check, NOT proof a producer finished writing.
async function fingerprint(handle, allowEmpty=false) {
  const before = await handle.stat({bigint:true});
  if (!before.isFile() || before.size < 0n || (!allowEmpty && before.size === 0n) || before.size > BigInt(Number.MAX_SAFE_INTEGER))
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


function readStorageBudget(budget){
  if(budget===undefined)return null;
  const {plannedBytes,reserveBytes}=budget??{};
  if(!Number.isSafeInteger(plannedBytes)||plannedBytes<1||
     !Number.isSafeInteger(reserveBytes)||reserveBytes<0)fail('INVALID_LOCAL_CAPTURE_BUDGET');
  return {plannedBytes,reserveBytes,totalRequestedBytes:String(BigInt(plannedBytes)+BigInt(reserveBytes))};
}

// Only the already trusted journal directory's filesystem. An anchored Linux
// descriptor avoids measuring a new directory substituted at the old path.
function measureJournalVolume(dir,initial,safe){
  if(process.platform!=='linux'||!constants.O_NOFOLLOW||!constants.O_DIRECTORY)return null;
  let handle;
  try {
    handle=openSync(dir,constants.O_RDONLY|constants.O_DIRECTORY|constants.O_NOFOLLOW);
    const current=fstatSync(handle,{bigint:true});
    if(!current.isDirectory()||!safe(current)||current.dev!==initial.dev||current.ino!==initial.ino)return null;
    const v=statfsSync('/proc/self/fd/'+handle,{bigint:true});
    if(v.bsize<=0n||v.bavail<0n||v.blocks<v.bavail)return null;
    return {availableBytes:String(v.bavail*v.bsize),volumeBytes:String(v.blocks*v.bsize)};
  } catch {return null;}
  finally {if(handle!==undefined)closeSync(handle);}
}

export function openLocalCaptureJournal(privateDir) {
  // An app-owned local directory, never a camera-supplied path or network share.
  privateDir=resolve(privateDir);
  const uid = process.getuid?.();
  if (uid === undefined) fail('LOCAL_FILE_PERMISSIONS_NOT_QUALIFIED');
  const safe = stat => stat.uid === BigInt(uid) && !(stat.mode & 0o077n);
  const dirStat = lstatSync(privateDir,{bigint:true});
  if (!dirStat.isDirectory() || !safe(dirStat)) fail('PRIVATE_CAPTURE_DIRECTORY_REQUIRED');
  const path = join(privateDir,'capture-journal-v1.sqlite3');
  const fd = openSync(path, constants.O_RDWR | constants.O_CREAT | (constants.O_NOFOLLOW || 0), 0o600);
  try {
    const fileStat = fstatSync(fd,{bigint:true});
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
    const scopeCount=db.prepare('SELECT COUNT(*) AS referenceCount FROM capture_source_v1 WHERE workspace=? AND project=? AND event=?');
    const page = db.prepare('SELECT seq,'+keys.join(',')+',sha,byteSize FROM capture_source_v1 WHERE workspace=? AND project=? AND event=? AND seq>? ORDER BY seq LIMIT ?');
    function pendingPage(scope, {after=0, limit=100}={}) {
      const args = values(scope, scopeKeys);
      if (!Number.isSafeInteger(after) || after < 0 ||
          !Number.isSafeInteger(limit) || limit < 1 || limit > 500)
        fail('INVALID_CAPTURE_PAGE');
      return page.all(...args,after,limit).map(({seq,...ref})=>({...ref,sequence:seq,status:'pending'}));
    }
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
      pendingReferences:pendingPage,

      // A point-in-time operator check only. It neither reserves capacity nor
      // counts source-file bytes as bytes stored on the journal filesystem.
      localDiskPreflight(scope,budget){
        const keys=values(scope,scopeKeys);
        const reportScope=Object.fromEntries(scopeKeys.map((k,i)=>[k,keys[i]]));
        const input=readStorageBudget(budget);
        const observed=measureJournalVolume(privateDir,dirStat,safe);
        const {referenceCount}=scopeCount.get(...keys);
        let status,nextAction;
        if(!observed){
          status='capacity-unknown';
          nextAction='Check the approved local journal directory before starting the batch.';
        } else if(!input){
          status='budget-not-set';
          nextAction='Set the planned bytes and reserve before deciding whether to continue.';
        } else if(BigInt(observed.availableBytes)<BigInt(input.totalRequestedBytes)){
          status='insufficient-local-space';
          nextAction='Pause this batch. Keep the originals on their source and free space or choose an approved local disk.';
        } else {
          status='meets-requested-budget';
          nextAction='The current measurement meets this budget. Recheck before a new batch; space is not reserved.';
        }
        return {kind:'local-capture-disk-preflight',scope:reportScope,recordedLocalReferences:referenceCount,
          status,budget:input,volume:observed,nextAction};
      },
      // Caller already authorizes this scope. A probe is a caller-selected file
      // handle or an explicit observation; never infer a missing file from silence.
      async retryReport(scope, probes=[], options) {
        const scopeValues=values(scope,scopeKeys);
        const reportScope=Object.fromEntries(scopeKeys.map((key,i)=>[key,scopeValues[i]]));
        const rows=pendingPage(reportScope,options);
        if (!Array.isArray(probes) || probes.length>rows.length) fail('INVALID_CAPTURE_RETRY_PROBES');
        const pageKeys=new Set(rows.map(row=>JSON.stringify(values(row,keys))));
        const byRef=new Map();
        for (const probe of probes) {
          const key=JSON.stringify(values(probe?.ref,keys));
          if (!pageKeys.has(key)) fail('CAPTURE_RETRY_PROBE_OUTSIDE_PAGE');
          const {observation,handle}=probe;
          if (byRef.has(key) || !['present','missing','unreadable'].includes(observation) ||
              (observation==='present'
                ? typeof handle?.stat!=='function' || typeof handle?.read!=='function'
                : handle!==undefined))
            fail('INVALID_CAPTURE_RETRY_PROBE');
          byRef.set(key,{observation,handle});
        }
        const counts=Object.fromEntries(Object.keys(retryGuidance).map(status=>[status,0]));
        const entries=[];
        for (const row of rows) {
          const {sha,byteSize,status:_pending,...ref}=row;
          const probe=byRef.get(JSON.stringify(values(ref,keys)));
          let status='not-checked', observedBytes=null;
          if (probe?.observation==='missing') status='missing-local';
          else if (probe?.observation==='unreadable') status='unreadable-local';
          else if (probe?.observation==='present') {
            try {
              const checked=await fingerprint(probe.handle,true);
              observedBytes=checked.byteSize;
              status=checked.byteSize<byteSize?'shorter-local':
                checked.byteSize!==byteSize || checked.sha!==sha?'changed-local':'ready-local';
            } catch (e) {
              status=e?.code==='CAPTURE_BYTES_CHANGED_DURING_READ'?'changing-local':'unreadable-local';
            }
          }
          const [message,nextAction]=retryGuidance[status];
          entries.push({...ref,status,expectedBytes:byteSize,observedBytes,message,nextAction});
          counts[status]++;
        }
        return {scope:reportScope,kind:'local-retry-only',counts,cursor:rows.at(-1)?.sequence??null,entries};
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
