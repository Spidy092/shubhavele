// Test-only adapter. It never watches, walks, or changes a directory.
// It must only receive a disposable synthetic directory and fixture-issued IDs.
import {constants, open, stat} from 'node:fs/promises';
import {isAbsolute, resolve} from 'node:path';

const fields = (row, names) => Object.fromEntries(names.map(name => {
  const val = row?.[name];
  if (typeof val !== 'string' || !val.length || val !== val.trim() || val.includes('\0'))
    throw Object.assign(new Error('INVALID_FIXTURE_REFERENCE'),{code:'INVALID_FIXTURE_REFERENCE'});
  return [name,val];
}));
const error = code => Object.assign(new Error(code),{code});

export async function recordSyntheticFolderDrop({dropDir,scope,producer,drop,journal}) {
  // File-descriptor anchored lookup (Linux only) plus no-follow leaf opens.
  // The temporary directory parent and fixture producer must be trusted.
  if (process.platform !== 'linux' || !constants.O_NOFOLLOW || !constants.O_DIRECTORY)
    throw error('LINUX_FIXTURE_REQUIRED');
  if (typeof dropDir !== 'string' || !isAbsolute(dropDir)) throw error('ABSOLUTE_FIXTURE_DIRECTORY_REQUIRED');
  const {token,source} = fields(drop,['token','source']);
  if (!/^[a-z0-9][a-z0-9_-]{0,63}$/.test(token)) throw error('INVALID_FIXTURE_TOKEN');
  const ref = {...fields(scope,['workspace','project','event']),
    ...fields(producer,['device','function']),source};
  const dir = await open(resolve(dropDir),constants.O_RDONLY|constants.O_DIRECTORY|constants.O_NOFOLLOW);
  try {
    const d = await dir.stat();
    if (d.uid !== process.getuid() || (d.mode & 0o077))
      throw error('PRIVATE_FIXTURE_DIRECTORY_REQUIRED');
    const anchor = '/proc/self/fd/'+dir.fd;
    const pinned = await stat(anchor);
    if (d.dev !== pinned.dev || d.ino !== pinned.ino) throw error('FIXTURE_DIRECTORY_MISMATCH');
    let file;
    try {
      file = await open(anchor+'/'+token+'.ready',
        constants.O_RDONLY|constants.O_NOFOLLOW|constants.O_NONBLOCK);
    } catch (e) {
      if (e.code === 'ENOENT') return {state:'not-ready'};
      throw e;
    }
    try {
      const s = await file.stat();
      if (!s.isFile() || s.nlink !== 1 || s.uid !== d.uid || (s.mode & 0o077))
        throw error('PRIVATE_FIXTURE_FILE_REQUIRED');
      const {sequence,inserted} = await journal.recordCompleted(ref,file);
      return {state:'pending',sequence,inserted}; // Not an upload or verified receipt.
    } finally { await file.close(); }
  } finally { await dir.close(); }
}
