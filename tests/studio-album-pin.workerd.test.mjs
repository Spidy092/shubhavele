import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';

test('workerd and D1 store the same internal pin across requests, without egress',async()=>{
  const base=new URL('../studio-source/service/',import.meta.url), actor='studio-owner',studioId='s',projectId='p',galleryId='g';
  const assetId='sha256:'+('a'.repeat(64)),stamp='2026-12-22T09:00:00Z';
  const item={assetId,fileName:'one.jpg',ceremony:'Wedding'};
  const input={actor,album:{id:'album-fixture',studioId,projectId},galleryId,version:1,
    manifest:{studio:studioId,project:projectId,gallery:galleryId,revision:1,approvedAt:stamp,records:[{...item,sourceSHA256:assetId.slice(7)}]},
    originals:[{studioId,projectId,assetId,versionId:assetId,sha256:assetId.slice(7),kind:'verified-original',sourceRef:'synthetic:original-a'}]};
  // Entire harness, including fixture input, stays inside the synthetic Worker.
  // It does not expose the trusted adapter or accept album data from the client.
  const entry={type:'ESModule',path:'harness.mjs',contents:`
    import {persistApprovedAlbumSelection,readAlbumSelectionPin} from './album-selection-pin.mjs';
    const fixture=${JSON.stringify(input)};
    export default {async fetch(req,env){
      const input={...fixture,db:env.DB};
      const value=req.method==='POST'?await persistApprovedAlbumSelection(input):await readAlbumSelectionPin(input);
      return Response.json(value);
    }};`};
  const modules=[entry,...await Promise.all(['album-selection-pin.mjs','album-source.mjs','approved-album-intake.mjs']
    .map(async path=>({type:'ESModule',path,contents:await readFile(new URL(path,base),'utf8')})))];
  const outgoing=[];
  const mf=new Miniflare(convertV4MiniflareOptions({workers:[{
    name:'album-pin',compatibilityDate:'2026-12-01',modules,d1Databases:{DB:'pin-fixture'},outboundService:'no-egress'
  },{name:'no-egress',compatibilityDate:'2026-12-01',modules:true,script:
    'export default {fetch(req,env){return env.CAPTURE.fetch(req)}}',
    serviceBindings:{CAPTURE(req){outgoing.push(req.url);return new Response('Denied',{status:502})}}}]}));
  try{
    const db=await mf.getD1Database('DB','album-pin');
    for(const file of ['migrations/0001_photo_studio.sql','migrations/0002_private_review.sql','review-schema/album-selection-pins.sql']){
      const source=await readFile(new URL(file,base),'utf8');
      const statements=source.replace(/^\s*--.*$/gm,'').split(/;[ \t]*(?:\r?\n|$)/).map(s=>s.trim()).filter(Boolean);
      await db.batch(statements.map(s=>db.prepare(s)));
    }
    const run=(sql,...args)=>db.prepare(sql).bind(...args).run();
    await run('INSERT INTO photo_studios VALUES(?,?,?,?,?,?)',studioId,'studio','purchase-a',actor,'team',stamp);
    await run('INSERT INTO photo_studio_memberships VALUES(?,?,1,?,?)',studioId,actor,'team',stamp);
    await run('INSERT INTO photo_clients VALUES(?,?,?,?)','c',studioId,'client',stamp);
    await run('INSERT INTO photo_projects VALUES(?,?,?,?,?)',projectId,studioId,'c','project',stamp);
    await run('INSERT INTO photo_galleries VALUES(?,?,?,?,?)',galleryId,studioId,projectId,'gallery',stamp);
    await run('INSERT INTO photo_gallery_revisions VALUES(?,?,?,?,?,?)',studioId,galleryId,1,JSON.stringify([item]),actor,stamp);
    const picks=JSON.stringify([assetId]),grant='approved';
    await run("INSERT INTO photo_review_grants(id,token_digest,studio_id,gallery_id,version,role,created_by,expires_at,picks_json) VALUES(?,?,?,?,1,'couple',?,1,?)",
      grant,'test-only',studioId,galleryId,actor,picks);
    await run('INSERT INTO photo_couple_final VALUES(?,?,1,?,?,?)',studioId,galleryId,grant,picks,stamp);
    const request=async(method)=>{const response=await mf.dispatchFetch('https://fixture.invalid/',{method});assert.equal(response.status,200);return response.json()};
    assert.equal(await request('GET'),null);
    const first=await request('POST');
    assert.equal(first.revision,1);assert.equal(first.approvalId,grant);assert.match(first.selectionSha256,/^[a-f0-9]{64}$/);
    assert.deepEqual(await request('POST'),first);assert.deepEqual(await request('GET'),first);
    await run('UPDATE photo_studio_memberships SET active=0 WHERE studio_id=? AND subject=?',studioId,actor);
    assert.equal(await request('GET'),null);
    assert.deepEqual(outgoing,[]);
  }finally{await mf.dispose()}
});
