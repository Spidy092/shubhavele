import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
import {readTrialProofUsage,reserveTrialProofMetadata} from '../trial-proof-metadata.mjs';

// Native disposable data-only D1. No product Worker, account, auth, asset,
// object binding, upload, provider, settlement, cleanup or live migration.
test('native separate trial proof metadata preserves current proof and atomically reserves configured tuple/byte capacity',{timeout:60000},async t=>{
  const mf=new Miniflare(convertV4MiniflareOptions({host:'127.0.0.1',workers:[
    {name:'proof-metadata-only',compatibilityDate:'2026-12-01',modules:true,d1Databases:['DB'],outboundService:'offline',script:'export default {fetch(){return new Response("unavailable",{status:405})}}'},
    {name:'offline',compatibilityDate:'2026-12-01',modules:true,script:'export default {fetch(){return new Response("offline",{status:503})}}'}]}));
  try{
    const db=await mf.getD1Database('DB','proof-metadata-only');
    for(const filename of ['0013_trial_workspace_projects.sql','0014_trial_proof_metadata.sql']){
      const sql=await readFile(new URL('../proposed/'+filename,import.meta.url),'utf8');
      await db.batch(sql.replace(/^\s*--.*$/gm,'').split(/;[ \t]*(?:\r?\n|$)/).map(s=>s.trim()).filter(Boolean).map(s=>db.prepare(s)));
    }
    const run=(sql,...args)=>db.prepare(sql).bind(...args).run();
    const start=1800000000000,end=start+7*86400000;
    const scope=w=>({workspaceId:w,requestId:'request-'+w});
    const seed=async w=>{
      await run('INSERT INTO studio_trial_workspaces VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)',
        w,'request-'+w,'fictional-owner',start-30,start-20,start-10,start,end,7,1000000000,100,1,1);
      await run('INSERT INTO studio_trial_projects VALUES(?,?,?,?)','project-'+w,w,'Fictional project',start);
      for(const gallery of ['gallery-1','gallery-2'])await run('INSERT INTO studio_trial_proof_galleries VALUES(?,?,?,?)',w,'project-'+w,gallery,start);
    };
    for(const w of ['a','b','c','d','e','f'])await seed(w);
    const seedProofs=(w,count,byteSize)=>db.batch(Array.from({length:count},(_,i)=>db.prepare('INSERT INTO studio_trial_proofs VALUES(?,?,?,?,?,?,?)')
      .bind(w,'project-'+w,'gallery-1','asset-'+i,'revision-'+i,byteSize,start)));
    await seedProofs('a',99,1000000);await seedProofs('b',100,1000000);await seedProofs('c',1,900000000);await seedProofs('e',1,900000000);
    const request=(w,reservationId,assetId,normalizedBytes,kind='new',expectedRevisionRef=null,galleryId='gallery-1')=>
      ({reservationId,projectId:'project-'+w,galleryId,assetId,kind,expectedRevisionRef,normalizedBytes});
    const read=w=>readTrialProofUsage(db,scope(w));
    const current=(w,assetId)=>db.prepare('SELECT revision_ref,normalized_bytes FROM studio_trial_proofs WHERE workspace_id=? AND project_id=? AND gallery_id=? AND asset_id=?')
      .bind(w,'project-'+w,'gallery-1',assetId).first();

    await t.test('99 stored plus one pending new tuple occupies last photo slot under concurrent reservations',async()=>{
      const inputs=[request('a','reserve-a1','new-a1',3000000),request('a','reserve-a2','new-a2',4000000)];
      const results=await Promise.all(inputs.map(input=>reserveTrialProofMetadata(db,scope('a'),input,start)));
      const i=results.findIndex(r=>r.created===true),winner=results[i];assert.ok(winner);
      assert.equal(results.filter(r=>r.created===true).length,1);
      assert.equal(results.filter(r=>!r.ok).length,1);
      assert.equal(winner.receipt.state,'pending-metadata-only');
      const usage=await read('a');
      assert.equal(usage.settledTuples,99);assert.equal(usage.pendingNewTuples,1);assert.equal(usage.countedTuples,100);
      assert.equal(usage.settledBytes,99000000);assert.equal(usage.reservedBytes,inputs[i].normalizedBytes);
      assert.equal(usage.accountedBytes,99000000+inputs[i].normalizedBytes);
      const replay=await reserveTrialProofMetadata(db,scope('a'),inputs[i],end);
      assert.deepEqual(replay,{ok:true,created:false,receipt:winner.receipt});
      assert.equal((await reserveTrialProofMetadata(db,scope('a'),{...inputs[i],normalizedBytes:1},start)).reason,'reservation_conflict');
      assert.equal((await reserveTrialProofMetadata(db,scope('a'),request('a','reserve-a3','new-a3',1),start)).ok,false);
      assert.equal((await read('a')).pendingNewTuples,1);
    });

    await t.test('100 stored rejects new proof; exact same-gallery replacement reserves bytes but retains prior revision and count',async()=>{
      assert.equal((await read('b')).settledTuples,100);
      assert.equal((await reserveTrialProofMetadata(db,scope('b'),request('b','reserve-b-new','new-asset',1),start)).ok,false);
      const prior=await current('b','asset-0');
      assert.equal((await reserveTrialProofMetadata(db,scope('b'),request('b','reserve-b-stale','asset-0',2000000,'replacement','stale'),start)).ok,false);
      const input=request('b','reserve-b-replace','asset-0',2000000,'replacement','revision-0');
      const pair=await Promise.all([reserveTrialProofMetadata(db,scope('b'),input,start),reserveTrialProofMetadata(db,scope('b'),input,start)]);
      const result=pair.find(r=>r.created===true);assert.ok(result);
      assert.equal(pair.filter(r=>r.created===true).length,1);
      assert.deepEqual(pair.find(r=>r.created===false),{ok:true,created:false,receipt:result.receipt});
      assert.deepEqual(await current('b','asset-0'),prior);
      const usage=await read('b');
      assert.equal(usage.settledTuples,100);assert.equal(usage.pendingNewTuples,0);assert.equal(usage.pendingReplacementTuples,1);assert.equal(usage.countedTuples,100);
      assert.equal(usage.settledBytes,100000000);assert.equal(usage.reservedBytes,2000000);assert.equal(usage.accountedBytes,102000000);
      assert.deepEqual(await reserveTrialProofMetadata(db,scope('b'),input,start+1),{ok:true,created:false,receipt:result.receipt});
      assert.equal((await reserveTrialProofMetadata(db,scope('b'),{...input,reservationId:'reserve-b-other'},start)).ok,false);
      await assert.rejects(run('UPDATE studio_trial_proof_reservations SET normalized_bytes=1 WHERE reservation_id=?','reserve-b-replace'));
      await assert.rejects(run('INSERT OR REPLACE INTO studio_trial_proofs SELECT * FROM studio_trial_proofs WHERE workspace_id=? AND asset_id=?','b','asset-0'));
      assert.deepEqual(await current('b','asset-0'),prior);
    });

    await t.test('exact decimal GB boundary reserves new bytes while old remains and refuses one more byte',async()=>{
      const old=await current('c','asset-0');
      assert.equal((await reserveTrialProofMetadata(db,scope('c'),request('c','reserve-c-over','asset-0',100000001,'replacement','revision-0'),start)).ok,false);
      assert.deepEqual(await current('c','asset-0'),old);
      assert.equal((await read('c')).reservedBytes,0);
      const result=await reserveTrialProofMetadata(db,scope('c'),request('c','reserve-c-exact','asset-0',100000000,'replacement','revision-0'),start);
      assert.equal(result.created,true);
      assert.equal((await read('c')).accountedBytes,1000000000);
      assert.equal((await read('c')).countedTuples,1);
      assert.equal((await reserveTrialProofMetadata(db,scope('c'),request('c','reserve-c-more','new-c',1),start)).ok,false);
      assert.deepEqual(await current('c','asset-0'),old);
      assert.equal((await read('c')).settledBytes,900000000);
      assert.equal((await read('c')).reservedBytes,100000000);
    });

    await t.test('exact existing workspace/request/project/gallery and active window, separate same-asset gallery tuples',async()=>{
      const input=request('d','reserve-d','same-asset',1);
      assert.deepEqual(await readTrialProofUsage(db,{workspaceId:'d',requestId:'request-a'}),{ok:false,reason:'workspace_unavailable'});
      assert.equal((await reserveTrialProofMetadata(db,{workspaceId:'d',requestId:'request-a'},input,start)).ok,false);
      for(const changed of [{...input,projectId:'project-a'},{...input,galleryId:'missing'},{...input,normalizedBytes:'1'},{...input,normalizedBytes:0},{...input,normalizedBytes:1.5}])assert.equal((await reserveTrialProofMetadata(db,scope('d'),changed,start)).ok,false);
      assert.equal((await reserveTrialProofMetadata(db,scope('d'),input,start-1)).ok,false);
      assert.equal((await reserveTrialProofMetadata(db,scope('d'),input,end)).ok,false);
      assert.equal((await read('d')).countedTuples,0);
      assert.equal((await reserveTrialProofMetadata(db,scope('d'),input,end-1)).created,true);
      assert.equal((await reserveTrialProofMetadata(db,scope('d'),request('d','reserve-d2','same-asset',2,'new',null,'gallery-2'),end-1)).created,true);
      assert.equal((await read('d')).pendingNewTuples,2);assert.equal((await read('d')).settledTuples,0);
      assert.equal((await read('d')).reservedBytes,3);
      assert.equal((await reserveTrialProofMetadata(db,scope('a'),{...input,projectId:'project-a'},start)).ok,false);
      assert.equal((await read('b')).settledTuples,100);
      await assert.rejects(run('UPDATE studio_trial_proof_galleries SET gallery_id=? WHERE workspace_id=? AND gallery_id=?','other','d','gallery-1'));
      await assert.rejects(run('INSERT OR REPLACE INTO studio_trial_proof_galleries SELECT * FROM studio_trial_proof_galleries WHERE workspace_id=? AND gallery_id=?','d','gallery-1'));
    });

    await t.test('a later-recorded current proof cannot be treated as prior during an earlier reservation observation',async()=>{
      await run('INSERT INTO studio_trial_proofs VALUES(?,?,?,?,?,?,?)','f','project-f','gallery-1','asset-0','future-revision',100,start+100);
      const input=request('f','reserve-f','asset-0',200,'replacement','future-revision');
      const prior=await current('f','asset-0');
      assert.equal((await reserveTrialProofMetadata(db,scope('f'),input,start+99)).ok,false);
      assert.equal((await read('f')).reservedBytes,0);
      assert.deepEqual(await current('f','asset-0'),prior);
      assert.equal((await reserveTrialProofMetadata(db,scope('f'),input,start+100)).created,true);
      assert.deepEqual(await current('f','asset-0'),prior);
      assert.equal((await read('f')).countedTuples,1);
      assert.equal((await read('f')).accountedBytes,300);
    });

    await t.test('concurrent pending reservations contend for the same remaining decimal bytes',async()=>{
      const results=await Promise.all([
        reserveTrialProofMetadata(db,scope('e'),request('e','reserve-e1','new-e1',100000000),start),
        reserveTrialProofMetadata(db,scope('e'),request('e','reserve-e2','new-e2',100000000),start),
      ]);
      assert.equal(results.filter(r=>r.created===true).length,1);
      assert.equal(results.filter(r=>!r.ok).length,1);
      const usage=await read('e');
      assert.equal(usage.settledTuples,1);assert.equal(usage.pendingNewTuples,1);
      assert.equal(usage.settledBytes,900000000);assert.equal(usage.reservedBytes,100000000);
      assert.equal(usage.accountedBytes,1000000000);
      assert.deepEqual(await current('e','asset-0'),{revision_ref:'revision-0',normalized_bytes:900000000});
    });
  }finally{await mf.dispose();}
});
