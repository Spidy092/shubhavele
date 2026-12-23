import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {mkdtemp,mkdir,open,readFile,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {test} from 'node:test';
import {openLocalCaptureJournal} from '../local-capture-journal.mjs';
import {reconcileCaptureReceipts} from '../receipt-reconciliation.mjs';

const sha = b => createHash('sha256').update(b).digest('hex');
const scope = {workspace:'fixture-shop',project:'fixture-project',event:'fixture-event'};
const source = (id) => ({...scope,device:'fixture-card',function:'fixture-reception',source:id});
const name = id => 'capture-'+id+'.bin';

test('LP-17/25 local rehearsal: interrupted byte candidates do not hide healthy siblings, and a repaired candidate replays', {
  skip:process.platform!=='linux' && 'Linux fixture coverage only',timeout:8000
}, async t => {
  const dir=await mkdtemp(join(tmpdir(),'photo-studio-replay-'));
  const dbDir=join(dir,'journal'),acceptedDir=join(dir,'accepted');
  await mkdir(dbDir,{mode:0o700}); await mkdir(acceptedDir,{mode:0o700});
  let journal;
  t.after(async()=>{try { journal?.close(); } finally { await rm(dir,{recursive:true,force:true}); }});
  journal=openLocalCaptureJournal(dbDir);
  const inputs=[
    {id:'01-ok',raw:Buffer.from('healthy synthetic 1')},
    {id:'02-short',raw:Buffer.from('incomplete candidate from an interrupted write')},
    {id:'03-changed',raw:Buffer.from('candidate has a byte flipped, but length is unchanged')},
    {id:'04-ok',raw:Buffer.from('healthy synthetic 4')},
  ];
  const paths=new Map();
  for (const {id,raw} of inputs) {
    const originals=join(dir,'local-'+name(id));
    await writeFile(originals,raw,{mode:0o600});
    const handle=await open(originals,'r');
    try {await journal.recordCompleted(source(id),handle);}
    finally {await handle.close();}
    const candidate=join(dir,'candidate-'+name(id));
    const bytes=Buffer.from(raw);
    if(id==='03-changed') bytes[3]^=1;
    await writeFile(candidate,id==='02-short'?bytes.subarray(0,bytes.length-3):bytes,{mode:0o600});
    paths.set(id,candidate);
  }

  // Reopen to get the expected facts from persisted local records, not the fixture's
  // original buffers or metadata supplied with a candidate. Scope and source IDs
  // are pre-authorized synthetic inputs.
  journal.close();journal=undefined;
  journal=openLocalCaptureJournal(dbDir);
  const local=journal.pendingReferences(scope);
  const observed=new Map(local.map(row=>[row.source,row]));
  const inventory=new Map();
  async function ingest(row, candidate, objectVersion) {
    // Test-only fake staging consumes fixture bytes from an explicit file. No media
    // decoder, provider API or production policy is represented here.
    const staged=await readFile(candidate);
    if(staged.length!==row.byteSize)return 'size-mismatch';
    if(sha(staged)!==row.sha)return 'sha-mismatch';
    const objectId='fixture-object-'+row.source;
    const pinned=join(acceptedDir,objectId+'-'+objectVersion);
    await writeFile(pinned,staged,{flag:'wx',mode:0o600});
    // Independently read the synthetic destination instead of copying expected
    // checksum/size into inventory. A production atomic/versioned store is not used.
    const persisted=await readFile(pinned);
    inventory.set(row.source,{...scope,kind:'immutable-original',objectId,objectVersion,
      sha:sha(persisted),byteSize:persisted.length});
    observed.set(row.source,{...source(row.source),status:'verified',objectId,objectVersion,
      sha:row.sha,byteSize:row.byteSize});
    return 'verified-in-fixture';
  }
  const dispositions=[];
  for(const row of local) {
    dispositions.push(await ingest(row,paths.get(row.source),'initial-fixture-v1'));
  }
  assert.deepEqual(dispositions,['verified-in-fixture','size-mismatch','sha-mismatch','verified-in-fixture']);
  const report=()=>reconcileCaptureReceipts({scope,manifest:inputs.map(({id})=>source(id)),
    receipts:[...observed.values()],inventory:[...inventory.values()]});
  const before=report();
  assert.deepEqual(before.counts,{verified:2,rejected:0,excluded:0,unresolved:2});
  assert.deepEqual(before.classifications.filter(x=>x.status==='unresolved').map(x=>x.source),
    ['02-short','03-changed']);
  assert.equal(inventory.size,2);

  // A fresh explicitly identified candidate repairs just one row. The other bad
  // candidate remains unresolved; its failure must not be presented as completion.
  const corrected=join(dir,'retry-02-short-v2.bin');
  await writeFile(corrected,inputs[1].raw,{mode:0o600});
  assert.equal(await ingest(local.find(x=>x.source==='02-short'),corrected,'retry-fixture-v2'),
    'verified-in-fixture');
  const after=report();
  assert.deepEqual(after.counts,{verified:3,rejected:0,excluded:0,unresolved:1});
  assert.equal(after.classifications.find(x=>x.source==='02-short').objectVersion,'retry-fixture-v2');
  assert.equal(after.classifications.find(x=>x.source==='03-changed').status,'unresolved');
  assert.equal(inventory.get('01-ok').objectVersion,'initial-fixture-v1');
  assert.equal(inventory.get('04-ok').objectVersion,'initial-fixture-v1');
  assert.deepEqual(journal.pendingReferences(scope),local); // Local refs are not cloud state.
});
