import assert from 'node:assert/strict';
import {test} from 'node:test';
import {mkdtemp,open,writeFile,rm,chmod} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {spawn,spawnSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {openLocalCaptureJournal} from '../local-capture-journal.mjs';
import {reconcileCaptureReceipts} from '../receipt-reconciliation.mjs';

const scope = {workspace:'synthetic-shop',project:'synthetic-job',event:'synthetic-wedding'};
const ref = (source, other={}) => ({...scope,device:'cam-1',function:'morning',source,...other});
async function fixture(t) {
  const dir = await mkdtemp(join(tmpdir(),'synthetic-photo-journal-'));
  t.after(()=>rm(dir,{recursive:true,force:true}));
  const openDb = () => {
    const db=openLocalCaptureJournal(dir); t.after(()=>db.close()); return db;
  };
  async function file(name,bytes) {
    const path=join(dir,name);
    await writeFile(path,bytes,{mode:0o600});
    const fh=await open(path,'r'); t.after(()=>fh.close()); return fh;
  }
  return {dir,openDb,file};
}

test('byte fingerprint spans chunks and does not consume the file descriptor; no guest/cloud state',async t=>{
  const {openDb,file}=await fixture(t), db=openDb();
  const data=Buffer.alloc(280_001,97); data[1]=98;
  const fh=await file('frame',data);
  assert.equal((await fh.read(Buffer.alloc(1),0,1,null)).bytesRead,1);
  const r=await db.recordCompleted(ref('id-A'),fh); assert.equal(r.inserted,true);
  const [row]=db.pendingReferences(scope);
  assert.equal(row.sha,createHash('sha256').update(data).digest('hex'));
  assert.equal(row.byteSize,data.length); assert.equal(row.status,'pending');
  const b=Buffer.alloc(1);
  assert.equal((await fh.read(b,0,1,null)).bytesRead,1);
  assert.equal(b[0],98);
  const report=reconcileCaptureReceipts({scope,manifest:null,receipts:[row],inventory:[]});
  assert.equal(report.expectedSourceCount,null);
  assert.deepEqual(report.counts,{verified:0,rejected:0,excluded:0,unresolved:1});
});

test('completed references survive abrupt process termination, and a lost response retries once',async t=>{
  const {dir,openDb,file}=await fixture(t);
  const fh=await file('frame','synthetic bytes');
  const src = `
    import {openLocalCaptureJournal} from ${JSON.stringify(new URL('../local-capture-journal.mjs',import.meta.url).href)};
    import {open} from 'node:fs/promises';
    const db=openLocalCaptureJournal(process.argv[1]);
    await db.recordCompleted(JSON.parse(process.argv[3]),await open(process.argv[2],'r'));
    process.kill(process.pid,'SIGKILL');`;
  const child=spawnSync(process.execPath,['--input-type=module','-e',src,dir,join(dir,'frame'),JSON.stringify(ref('source-1'))],{encoding:'utf8'});
  assert.equal(child.signal,'SIGKILL',child.stderr);
  const db=openDb();
  const [before]=db.pendingReferences(scope);
  assert.equal(before.source,'source-1');
  assert.deepEqual(await db.recordCompleted(ref('source-1'),fh),{sequence:before.sequence,inserted:false});
  assert.equal(db.pendingReferences(scope).length,1);
  assert.equal((await db.checkForRetry(ref('source-1'),fh)).sha,before.sha);
});

test('concurrent journal handles deduplicate exact replays without collapsing distinct sources',async t=>{
  const {openDb,file}=await fixture(t), a=openDb(), b=openDb();
  const fh=await file('IMG_0001','first');
  const results=await Promise.all([a.recordCompleted(ref('frame'),fh),b.recordCompleted(ref('frame'),fh)]);
  assert.equal(results.filter(x=>x.inserted).length,1);
  await b.recordCompleted(ref('frame',{device:'cam-2'}),fh);
  await a.recordCompleted(ref('frame',{function:'evening'}),fh);
  assert.equal(a.pendingReferences(scope).length,3);
});

test('overwritten source is not acknowledged; explicitly versioned edits keep both byte records',async t=>{
  const {openDb,file}=await fixture(t), db=openDb();
  const before=await file('original','same-length-A'), changed=await file('edit','same-length-B');
  await db.recordCompleted(ref('frame-v1'),before);
  const [original]=db.pendingReferences(scope);
  await assert.rejects(db.checkForRetry(ref('frame-v1'),changed),{code:'SOURCE_VERSION_CONFLICT'});
  await assert.rejects(db.recordCompleted(ref('frame-v1'),changed),{code:'SOURCE_VERSION_CONFLICT'});
  assert.deepEqual(db.pendingReferences(scope),[original]);
  await db.recordCompleted(ref('frame-v2'),changed);
  assert.equal(db.pendingReferences(scope).length,2);
});

test('recovery pagination is event-scoped and can resume with no skipped older IDs in the event',async t=>{
  const {openDb,file}=await fixture(t), db=openDb(), fh=await file('proof','synthetic');
  await db.recordCompleted(ref('a'),fh);
  await db.recordCompleted(ref('z',{project:'other'}),fh);
  await db.recordCompleted(ref('b'),fh);
  await db.recordCompleted(ref('c'),fh);
  const [a,b]=db.pendingReferences(scope,{limit:2});
  assert.deepEqual([a.source,b.source],['a','b']);
  assert.deepEqual(db.pendingReferences(scope,{after:b.sequence,limit:2}).map(x=>x.source),['c']);
  assert.equal(db.pendingReferences({...scope,event:'other'}).length,0);
  await assert.rejects(db.checkForRetry(ref('a',{event:'other'}),fh),{code:'UNKNOWN_CAPTURE_REFERENCE'});
  assert.throws(()=>db.pendingReferences(scope,{limit:-1}),{code:'INVALID_CAPTURE_PAGE'});
});

test('empty, changed-during-read and ambiguous sources leave the journal empty',async t=>{
  const {openDb,file}=await fixture(t), db=openDb(), empty=await file('unfinished','');
  await assert.rejects(db.recordCompleted(ref('empty'),empty),{code:'NOT_A_COMPLETED_NONEMPTY_FILE'});
  const full=await file('finished','the captured bytes');
  const stat=await full.stat({bigint:true}); let calls=0;
  const changed={read:full.read.bind(full),stat:async()=>++calls===1?stat:{...stat,mtimeNs:stat.mtimeNs+1n}};
  await assert.rejects(db.recordCompleted(ref('changing'),changed),{code:'CAPTURE_BYTES_CHANGED_DURING_READ'});
  await assert.rejects(db.recordCompleted(ref(''),full),{code:'INVALID_CAPTURE_REFERENCE'});
  assert.deepEqual(db.pendingReferences(scope),[]);
});

test('journal refuses a group-readable location on the local test platform',async t=>{
  const {dir}=await fixture(t); await chmod(dir,0o750);
  assert.throws(()=>openLocalCaptureJournal(dir),{code:'PRIVATE_CAPTURE_DIRECTORY_REQUIRED'});
});

test('two live laptop processes recording a conflicting reference never replace the first bytes',async t=>{
  const {dir,file,openDb}=await fixture(t);
  await file('a','bytes-of-A'); await file('b','bytes-of-B');
  const script=`
    import {openLocalCaptureJournal} from ${JSON.stringify(new URL('../local-capture-journal.mjs',import.meta.url).href)};
    import {open} from 'node:fs/promises';
    const db=openLocalCaptureJournal(process.argv[1]);
    const input=await open(process.argv[2],'r');
    process.stdout.write('ready\\n');
    process.stdin.once('data',async()=>{
      try{ console.log(JSON.stringify(await db.recordCompleted(JSON.parse(process.argv[3]),input))); }
      catch(e){ console.log(JSON.stringify({error:e.code})); }
      finally{ db.close(); await input.close(); process.stdin.destroy(); }
    });`;
  function runner(name){
    const p=spawn(process.execPath,['--input-type=module','-e',script,dir,join(dir,name),JSON.stringify(ref('racing'))]);
    t.after(()=>p.kill());
    let output='',stderr='';
    p.stdout.setEncoding('utf8'); p.stderr.setEncoding('utf8');
    p.stdout.on('data',s=>{output+=s;});
    p.stderr.on('data',s=>{stderr+=s;});
    const end=new Promise((res,rej)=>{
      p.once('error',rej);
      p.once('close',code=>{if(code!==0) rej(Error('child failed: '+stderr)); else res(output);});
    });
    const ready=Promise.race([new Promise(res=>p.stdout.once('data',res)),end.then(()=>{throw Error('early exit')})]);
    return {p,ready,end};
  }
  const left=runner('a'),right=runner('b');
  await Promise.all([left.ready,right.ready]); left.p.stdin.end('go'); right.p.stdin.end('go');
  const results=await Promise.all([left.end,right.end]);
  const parsed=results.map(out=>JSON.parse(out.trim().split('\n').at(-1)));
  assert.equal(parsed.filter(x=>x.inserted).length,1);
  assert.equal(parsed.filter(x=>x.error==='SOURCE_VERSION_CONFLICT').length,1);
  const [row]=openDb().pendingReferences(scope);
  const winner=parsed[0].inserted?'bytes-of-A':'bytes-of-B';
  assert.equal(row.sha,createHash('sha256').update(winner).digest('hex'));
});

test('LP laptop restart: stopping mid-fingerprint leaves no receipt; explicit replay keeps the prior sibling and pins only complete bytes', {
  skip:process.platform!=='linux' && 'Linux process interruption rehearsal', timeout:10000
}, async t=>{
  const {dir,openDb,file}=await fixture(t);
  const data=Buffer.alloc(320_013,0x41);
  data[0]=0x43; data[data.length-1]=0x42;
  const original=await file('fixture-in-flight',data);
  const healthy=await file('fixture-healthy','earlier completed synthetic bytes');
  const first=openLocalCaptureJournal(dir);
  let before;
  try {
    await first.recordCompleted(ref('earlier'),healthy);
    before=first.pendingReferences(scope);
  } finally { first.close(); }

  // The child's first real read completes. At the next positional read it
  // signals the parent and waits. No sleep or assumed transfer speed is used.
  const script=`
    import {openLocalCaptureJournal} from ${JSON.stringify(new URL('../local-capture-journal.mjs',import.meta.url).href)};
    import {open} from 'node:fs/promises';
    const [dir,path,encoded]=process.argv.slice(1);
    const live=openLocalCaptureJournal(dir), file=await open(path,'r');
    const partialHandle={
      stat:options=>file.stat(options),
      read:async(buffer,offset,length,position)=>{
        if(position>0){
          process.send({consumed:position});
          await new Promise(resolve=>process.once('message',resolve));
        }
        return file.read(buffer,offset,length,position);
      },
    };
    try { await live.recordCompleted(JSON.parse(encoded),partialHandle); }
    finally { await file.close(); live.close(); }
  `;
  const child=spawn(process.execPath,['--input-type=module','-e',script,dir,
    join(dir,'fixture-in-flight'),JSON.stringify(ref('interrupted'))],
    {stdio:['ignore','ignore','inherit','ipc']});
  const exited=new Promise((resolve,reject)=>{
    child.once('close',(code,signal)=>resolve({code,signal}));
    child.once('error',reject);
  });
  try {
    let timer;
    const message=await Promise.race([
      new Promise(resolve=>child.once('message',resolve)),
      exited.then(()=>{throw Error('Fixture ended before the mid-read checkpoint');}),
      new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('No mid-read checkpoint')),6000);}),
    ]).finally(()=>clearTimeout(timer));
    assert.ok(Number.isSafeInteger(message.consumed) && message.consumed>0 && message.consumed<data.length);
    assert.equal(child.kill('SIGKILL'),true);
    assert.deepEqual(await exited,{code:null,signal:'SIGKILL'});
  } finally {
    if(child.exitCode===null && child.signalCode===null)child.kill('SIGKILL');
    await exited;
  }

  const resumed=openDb();
  assert.deepEqual(resumed.pendingReferences(scope),before); // No partial reference after restart.
  await assert.rejects(resumed.checkForRetry(ref('interrupted'),original),{code:'UNKNOWN_CAPTURE_REFERENCE'});
  const added=await resumed.recordCompleted(ref('interrupted'),original);
  assert.equal(added.inserted,true);
  assert.deepEqual(await resumed.recordCompleted(ref('interrupted'),original),{...added,inserted:false});
  const [prior,restored]=resumed.pendingReferences(scope);
  assert.deepEqual(prior,before[0]);
  assert.equal(restored.sequence,added.sequence);
  assert.equal(restored.sha,createHash('sha256').update(data).digest('hex'));
  assert.equal(restored.byteSize,data.length);
  const report=reconcileCaptureReceipts({scope,manifest:[ref('earlier'),ref('interrupted')],
    receipts:resumed.pendingReferences(scope),inventory:[]});
  assert.deepEqual(report.counts,{verified:0,rejected:0,excluded:0,unresolved:2});
});
