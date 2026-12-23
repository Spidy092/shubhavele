// Optional integration command: needs tested Python/NumPy/scikit-learn. Never
// executed from the web app or a production worker. No embeddings or images.
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {fileURLToPath} from 'node:url';
import {collectSyntheticCandidates} from '../candidate-scan.mjs';
import {evaluateSyntheticQueries} from '../accuracy-evidence.mjs';
import {openSyntheticReviewStore} from '../synthetic-review-store.mjs';
const exec=promisify(execFile);
const worker=fileURLToPath(new URL('./fixtures/synthetic-glyph-worker.py',import.meta.url));
const env={PATH:process.env.PATH,LANG:'C.UTF-8',OPENBLAS_NUM_THREADS:'1',OMP_NUM_THREADS:'1',MKL_NUM_THREADS:'1'};
test('isolated CPU inference of generated tiles → exhaustive scan → private atomic store → independent labels',async t=>{
  const {stdout}=await exec(process.env.PYTHON_BIN||'python',['-I',worker],{env,timeout:60000,maxBuffer:1024*1024});
  const fixture=JSON.parse(stdout);assert.equal(fixture.fixtureOnly,true);assert.match(fixture.trainingFixtureDigest,/^[a-f0-9]{64}$/);
  assert.ok(fixture.heldoutInferenceNs>0);const db=openSyntheticReviewStore();t.after(()=>db.close());
  const rows=fixture.rows;assert.equal(rows.length,156);
  const qs=[];
  for(const motif of [0,1,2,3]) {
    const stamp={scope:{workspace:'fixture-studio',project:'fixture-project',event:'fixture-glyph-exhibit'},mode:'local',
      profile:'fixture-knn-glyph',generation:0,subject:'fixture-motif-'+motif,syntheticOnly:true,permittedAdult:true,
      purpose:'event-private-discovery',consentRevision:'fixture-consent-v1',indexRevision:'fixture-tiles-v1',notice:'fixture-notice-v1'};
    const manifest={stamp,assetIds:rows.map(r=>r.asset)};
    assert.equal(db.putManifest(null,manifest),'current');
    const res=await collectSyntheticCandidates({enabled:true,manifest,readGate:()=>db.readCurrent(stamp)?.stamp,
      readPage:cursor=>{const tail=cursor==='fixture-tail';return {stamp,
        rows:(tail?rows.slice(100):rows.slice(0,100)).map(r=>({asset:r.asset,candidate:r.inferred.includes(motif)})),next:tail?null:'fixture-tail'};}});
    assert.equal(res.examined,156);assert.equal(db.commitCandidates(res),'recorded-for-review');
    const expected=rows.filter(r=>r.expected.includes(motif)).map(r=>r.asset);
    qs.push({query:'fixture-query-'+motif,cohort:motif===3?'fixture-absent':'fixture-present',state:res.state,expected,
      permitted:[],released:[],candidates:db.readPrivateCandidates(stamp)});
    if(motif===0)assert.ok(qs.at(-1).candidates.length>100);
    assert.equal(db.withdraw(stamp),'erased');assert.equal(db.readPrivateCandidates(stamp),undefined);
  }
  const score=evaluateSyntheticQueries(qs);
  assert.equal(score.overall.queries,4);assert.equal(score.overall.absent,1);
  assert.equal(score.overall.missed,2);assert.equal(score.overall.incorrectCandidates,2);
  assert.equal(score.overall.unauthorizedReleases,0);assert.equal(score.status,'not-production-qualified');
  t.diagnostic(fixture.runtime+'; generated glyphs only. Training fixture SHA256 '+fixture.trainingFixtureDigest+'; inference-only '+(fixture.heldoutInferenceNs/1e6).toFixed(1)+' ms for 156 synthetic rows on this machine. Not camera or face evidence.');
});
test('worker rejects external inputs rather than opening a file or arbitrary model',async()=>{
  await assert.rejects(exec(process.env.PYTHON_BIN||'python',['-I',worker,'forbidden-input'],{env,timeout:60000}),/accepts no inputs/);
});
