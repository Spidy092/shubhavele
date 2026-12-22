import assert from 'node:assert/strict';
import {test} from 'node:test';
import {chmod,mkdir,mkdtemp,open,readFile,rename,rm,symlink,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {recordSyntheticFolderDrop as record} from '../fixtures/completed-folder-drop.mjs';
import {openLocalCaptureJournal} from '../local-capture-journal.mjs';
import {reconcileCaptureReceipts} from '../receipt-reconciliation.mjs';

const scope = {workspace:'synthetic-w',project:'synthetic-p',event:'synthetic-e'};
const producer = {device:'synthetic-card-1',function:'synthetic-ceremony'};
const drop = {source:'producer-version-773',token:'img_0001'};
const fixtureTest = (name,body) => test(name, {
  timeout:8000,
  skip:process.platform !== 'linux' && 'Linux completed-drop fixture'
},body);

async function setup(t) {
  const root=await mkdtemp(join(tmpdir(),'synthetic-folder-drop-'));
  t.after(()=>rm(root,{recursive:true,force:true}));
  const journalDir=join(root,'journal'),dropDir=join(root,'source');
  await Promise.all([journalDir,dropDir].map(dir=>mkdir(dir,{mode:0o700})));
  const handles=new Set();
  t.after(()=>{for (const j of handles) j.close();});
  function connect() {
    const journal=openLocalCaptureJournal(journalDir);
    handles.add(journal);
    return {journal,close(){handles.delete(journal);journal.close();}};
  }
  const put=(name,content)=>writeFile(join(dropDir,name),content,{mode:0o600});
  const publish=token=>rename(join(dropDir,token+'.part'),join(dropDir,token+'.ready'));
  return {root,dropDir,connect,put,publish};
}

fixtureTest('a partial fixture file stays pending outside the journal until an explicit atomic rename',async t=>{
  const {dropDir,connect,publish}=await setup(t);
  const {journal}=connect();
  const options={dropDir,scope,producer,drop,journal};
  const staging=await open(join(dropDir,drop.token+'.part'),'w',0o600);
  try{
    await staging.write('first');
    assert.deepEqual(await record(options),{state:'not-ready'});
    assert.deepEqual(journal.pendingReferences(scope),[]);
    await staging.write(' and last');
    await staging.sync();
  } finally {await staging.close();}
  await publish(drop.token);
  const a=await record(options);
  assert.equal(a.state,'pending');
  assert.equal(a.inserted,true);
  const records=journal.pendingReferences(scope);
  assert.equal(records.length,1);
  assert.equal(records[0].byteSize,14);
  assert.equal(records[0].source,drop.source);
  assert.equal(await readFile(join(dropDir,drop.token+'.ready'),'utf8'),'first and last');
  const report=reconcileCaptureReceipts({scope,manifest:null,receipts:records,inventory:[]});
  assert.equal(report.counts.verified,0);
  assert.equal(report.counts.unresolved,1);
  assert.equal(report.expectedSourceCount,null);
});

fixtureTest('reopen/replay keeps cursor and original bytes, while an explicit new version gets a new row',async t=>{
  const {dropDir,connect,put,publish}=await setup(t);
  const a=connect();
  const options={scope,producer,drop,dropDir};
  await put(drop.token+'.part','photograph A'); await publish(drop.token);
  const first=await record({...options,journal:a.journal});
  a.close(); const b=connect();
  const opts={...options,journal:b.journal};
  assert.deepEqual(await record(opts),{...first,inserted:false});
  assert.deepEqual(b.journal.pendingReferences(scope,{after:first.sequence}),[]);
  const [original]=b.journal.pendingReferences(scope);
  await put(drop.token+'.part','photograph B'); await publish(drop.token);
  await assert.rejects(record(opts),{code:'SOURCE_VERSION_CONFLICT'});
  assert.deepEqual(b.journal.pendingReferences(scope),[original]);
  const v2={...drop,source:'producer-version-774'};
  const second=await record({...opts,drop:v2});
  assert.notEqual(second.sequence,first.sequence);
  assert.deepEqual(b.journal.pendingReferences(scope,{after:first.sequence}).map(row=>row.source),[v2.source]);
});

fixtureTest('two scoped synthetic producers with identical basenames do not share an identity',async t=>{
  const {dropDir,root,connect,put,publish}=await setup(t);
  const {journal}=connect(), otherDir=join(root,'second-drop');
  await mkdir(otherDir,{mode:0o700});
  await put(drop.token+'.part','photo from card one'); await publish(drop.token);
  await writeFile(join(otherDir,drop.token+'.ready'),'photo from card two',{mode:0o600});
  await record({dropDir,scope,producer,drop,journal});
  await record({dropDir:otherDir,scope,producer:{...producer,device:'synthetic-card-2'},drop,journal});
  const result=journal.pendingReferences(scope);
  assert.equal(result.length,2);
  assert.notEqual(result[0].sha,result[1].sha);
  assert.deepEqual(journal.pendingReferences({...scope,event:'unrelated'}),[]);
});

fixtureTest('only explicitly named regular fixture files are considered; no directory listing or chmod effects',async t=>{
  const {dropDir,root,connect,put}=await setup(t);
  const {journal}=connect(), options={dropDir,scope,producer,drop,journal};
  await put('unreferenced.ready','still present');
  assert.deepEqual(await record(options),{state:'not-ready'});
  await symlink(join(dropDir,'unreferenced.ready'),join(dropDir,drop.token+'.ready'));
  await assert.rejects(record(options),{code:'ELOOP'});
  await mkdir(join(dropDir,'invalid-type.ready'),{mode:0o700});
  await assert.rejects(record({...options,drop:{...drop,token:'invalid-type'}}),{code:'PRIVATE_FIXTURE_FILE_REQUIRED'});
  await assert.rejects(record({...options,drop:{...drop,token:'../unreferenced'}}),{code:'INVALID_FIXTURE_TOKEN'});
  await assert.rejects(record({...options,drop:{...drop,source:undefined}}),{code:'INVALID_FIXTURE_REFERENCE'});
  const alias=join(root,'drop-alias');
  await symlink(dropDir,alias);
  await assert.rejects(record({...options,dropDir:alias+'/'}),err=>['ELOOP','ENOTDIR'].includes(err.code));
  await assert.rejects(record({...options,dropDir:'.'}),{code:'ABSOLUTE_FIXTURE_DIRECTORY_REQUIRED'});
  await chmod(dropDir,0o750);
  await assert.rejects(record(options),{code:'PRIVATE_FIXTURE_DIRECTORY_REQUIRED'});
  assert.deepEqual(journal.pendingReferences(scope),[]);
  assert.equal(await readFile(join(dropDir,'unreferenced.ready'),'utf8'),'still present');
});
