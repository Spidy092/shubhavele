import assert from 'node:assert/strict';
import {test} from 'node:test';
import {mkdtemp,open,writeFile,rm} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {openLocalCaptureJournal} from '../local-capture-journal.mjs';

const scope={workspace:'retry-fixture-workspace',project:'retry-fixture-project',event:'retry-fixture-event'};
const reference=(source,extra={})=>({...scope,device:'fixture-card',function:'reception',source,...extra});
const opts={skip:process.platform!=='linux' && 'local retry reports qualified on Linux',timeout:10000};

async function fixture(t) {
  const dir=await mkdtemp(join(tmpdir(),'synthetic-local-retry-'));
  const journal=openLocalCaptureJournal(dir), files=[];
  t.after(async()=>{
    try {for(const file of files)await file.close(); journal.close();}
    finally {await rm(dir,{recursive:true,force:true});}
  });
  async function file(name,bytes) {
    const path=join(dir,name);
    await writeFile(path,bytes,{mode:0o600});
    const fh=await open(path,'r');files.push(fh);return fh;
  }
  const expected=await file('synthetic-expected-original','ABCDEFGH');
  return {file,journal,expected};
}
const present=(ref,handle)=>({ref,observation:'present',handle});

test('local retry report distinguishes missing, unchecked, short, changed, unstable and matching sources without exposing paths or hashes',opts,async t=>{
  const {journal,file,expected}=await fixture(t);
  const refs=Object.fromEntries(['missing','unchecked','short','empty','changed','larger','unstable','unreadable','closed','match']
    .map(name=>[name,reference(name)]));
  for (const ref of Object.values(refs)) await journal.recordCompleted(ref,expected);
  const before=journal.pendingReferences(scope);
  const short=await file('synthetic-shorter', 'ABCD');
  const empty=await file('synthetic-empty','');
  const changed=await file('synthetic-changed','abcdefgh');
  const larger=await file('synthetic-larger','ABCDEFGHI');
  const closed=await file('synthetic-closed','ABCDEFGH');
  await closed.close();
  const stat=await expected.stat({bigint:true});
  const fluctuating={read:expected.read.bind(expected),stat:null};
  const repeatable=()=>{let calls=0; fluctuating.stat=async()=>++calls===1?stat:{...stat,size:stat.size+1n};};
  const probes=[
    {ref:refs.missing,observation:'missing'}, present(refs.short,short),present(refs.empty,empty),
    present(refs.changed,changed),present(refs.larger,larger),present(refs.unstable,fluctuating),
    {ref:refs.unreadable,observation:'unreadable'},present(refs.closed,closed),present(refs.match,expected),
  ];
  repeatable();
  const report=await journal.retryReport(scope,[...probes].reverse());
  repeatable();
  assert.deepEqual(await journal.retryReport(scope,probes),report);
  assert.equal(report.kind,'local-retry-only');
  assert.deepEqual(report.scope,scope);
  assert.equal(report.cursor,before.at(-1).sequence);
  assert.deepEqual(report.counts,{
    'ready-local':1,'missing-local':1,'shorter-local':2,'changed-local':2,
    'changing-local':1,'unreadable-local':2,'not-checked':1,
  });
  assert.deepEqual(report.entries.map(x=>[x.source,x.status,x.expectedBytes,x.observedBytes]),[
    ['missing','missing-local',8,null],['unchecked','not-checked',8,null],
    ['short','shorter-local',8,4],['empty','shorter-local',8,0],['changed','changed-local',8,8],
    ['larger','changed-local',8,9],['unstable','changing-local',8,null],
    ['unreadable','unreadable-local',8,null],['closed','unreadable-local',8,null],['match','ready-local',8,8],
  ]);
  assert.match(report.entries[0].nextAction,/Locate the original/);
  assert.match(report.entries[1].nextAction,/Select the corresponding/);
  assert.match(report.entries[2].message,/shorter/);
  assert.match(report.entries[4].nextAction,/separate source version/);
  assert.doesNotMatch(JSON.stringify(report),/synthetic-expected-original|[a-f0-9]{64}|cloud|EBADF/);
  assert.deepEqual(journal.pendingReferences(scope),before); // diagnostic never writes or acknowledges transfer.
  await assert.rejects(journal.recordCompleted(reference('blank'),empty),{code:'NOT_A_COMPLETED_NONEMPTY_FILE'});
});

test('off-page, mixed scope and duplicate probes are rejected before touching any handle',opts,async t=>{
  const {journal,expected}=await fixture(t);
  const a=reference('a'),b=reference('b'),c=reference('c');
  for(const ref of [a,b,c])await journal.recordCompleted(ref,expected);
  let reads=0;
  const tracked={stat:(...args)=>{reads++;return expected.stat(...args);},read:expected.read.bind(expected)};
  const unavailable=ref=>({ref,observation:'missing'});
  for(const bad of [reference('b',{event:'other-event'}),reference('b',{workspace:'other-workspace'}),c]){
    await assert.rejects(journal.retryReport(scope,[present(a,tracked),unavailable(bad)],{limit:2}),
      {code:'CAPTURE_RETRY_PROBE_OUTSIDE_PAGE'});
  }
  await assert.rejects(journal.retryReport(scope,[present(a,tracked),unavailable(a)],{limit:2}),
    {code:'INVALID_CAPTURE_RETRY_PROBE'});
  assert.equal(reads,0);
  const selectedScope={...scope};
  const changingContext={
    read:expected.read.bind(expected),
    async stat(...args){
      selectedScope.event='newly-selected-event';
      return await expected.stat(...args);
    }
  };
  const first=await journal.retryReport(selectedScope,[present(a,changingContext)],{limit:2});
  assert.deepEqual(first.scope,scope,'an operator switching events during the read cannot relabel the prior report');
  assert.deepEqual(first.entries.map(x=>x.source),['a','b']);
  assert.equal(first.entries[1].status,'not-checked');
  const next=await journal.retryReport(scope,[unavailable(c)],{after:first.cursor,limit:2});
  assert.deepEqual(next.entries.map(x=>[x.source,x.status]),[['c','missing-local']]);
  assert.equal((await journal.retryReport(scope,[],{after:next.cursor})).cursor,null);
});
