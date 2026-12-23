import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {DatabaseSync} from 'node:sqlite';
import {test} from 'node:test';
import {prepareApprovedAlbumDraft} from '../album-source.mjs';

const studioId='studio-a',projectId='project-a',galleryId='gallery-a',actor='member-a';
const approvedAt='2026-12-22T11:00:00.000Z';
const photo=(c,ceremony)=>({assetId:'sha256:'+c.repeat(64),fileName:'same.jpg',ceremony});
const a=photo('a','Mehendi'), b=photo('b','Reception'), family=photo('f','Family only');
const firstVersion=[a,b,family], laterVersion=[{...a,fileName:'later.jpg'},b,family];

function scenario(t){
 const sqlite=new DatabaseSync(':memory:');
 t.after(()=>sqlite.close());
 for(const file of ['0001_photo_studio.sql','0002_private_review.sql']){
  sqlite.exec(readFileSync(new URL('../migrations/'+file,import.meta.url),'utf8'));
 }
 const run=(sql,...args)=>sqlite.prepare(sql).run(...args);
 for(const [s,m] of [[studioId,actor],['studio-b','member-b']]){
  run('INSERT INTO photo_studios VALUES(?,?,?,?,?,?)',s,s,'purchase-'+s,m,'fixture',approvedAt);
  run('INSERT INTO photo_studio_memberships VALUES(?,?,1,?,?)',s,m,'fixture',approvedAt);
 }
 run('INSERT INTO photo_clients VALUES(?,?,?,?)','client-a',studioId,'Fixture',approvedAt);
 for(const p of [projectId,'project-other']){
  run('INSERT INTO photo_projects VALUES(?,?,?,?,?)',p,studioId,'client-a','Fixture',approvedAt);
 }
 run('INSERT INTO photo_galleries VALUES(?,?,?,?,?)',galleryId,studioId,projectId,'Fixture',approvedAt);
 for(const [v,items] of [[7,firstVersion],[8,laterVersion]]){
  run('INSERT INTO photo_gallery_revisions VALUES(?,?,?,?,?,?)',studioId,galleryId,v,JSON.stringify(items),actor,approvedAt);
 }
 const grant=(key,version,role,picks)=>{
  run('INSERT INTO photo_review_grants(id,token_digest,studio_id,gallery_id,version,role,created_by,expires_at,picks_json) VALUES(?,?,?,?,?,?,?,?,?)',
      key,'fixture-'+key,studioId,galleryId,version,role,actor,1,JSON.stringify(picks));
 };
 const winner='couple-pass-7', picks=[b.assetId,a.assetId];
 grant(winner,7,'couple',picks);
 grant('family-pass-7',7,'family',[family.assetId]);
 run('INSERT INTO photo_couple_final VALUES(?,?,?,?,?,?)',studioId,galleryId,7,winner,JSON.stringify(picks),approvedAt);
 run('INSERT INTO photo_gallery_approvals VALUES(?,?,?,?,?,?)',studioId,galleryId,8,JSON.stringify([a.assetId]),actor,approvedAt);
 const db={prepare:sql=>({bind:(...args)=>({first:async()=>sqlite.prepare(sql).get(...args)??null})})};
 const manifest={studio:studioId,project:projectId,gallery:galleryId,revision:7,approvedAt,
   records:[b,a].map(x=>({...x,sourceSHA256:x.assetId.slice(7)}))};
 const originals=firstVersion.map(x=>({studioId,projectId,assetId:x.assetId,versionId:x.assetId,
   kind:'verified-original',sha256:x.assetId.slice(7),sourceRef:'fixture:'+x.assetId}));
 return {run,input:{db,actor,album:{id:'album-a',studioId,projectId},galleryId,version:7,manifest,originals}};
}

test('loads exact earlier couple approval and original source versions, not the current gallery or family picks',async t=>{
 const {input,run}=scenario(t);
 run("UPDATE photo_review_grants SET revoked=1 WHERE id='couple-pass-7'");
 const draft=await prepareApprovedAlbumDraft(input);
 assert.equal(draft.state,'draft');
 assert.equal(draft.revision,7);
 assert.equal(draft.approvalId,'couple-pass-7');
 assert.deepEqual(draft.photos.map(x=>[x.assetId,x.versionId,x.fileName]),
   [[b.assetId,b.assetId,'same.jpg'],[a.assetId,a.assetId,'same.jpg']]);
 assert.deepEqual(await prepareApprovedAlbumDraft(input),draft);
});

test('denies other studio staff, recipient identifiers, revoked staff, wrong project and wrong gallery',async t=>{
 const {input,run}=scenario(t);
 for(const overrides of [{actor:'member-b'},{actor:'couple-pass-7'},{actor:'family-pass-7'},
   {album:{...input.album,projectId:'project-other'}},{galleryId:'foreign-gallery'}]){
  await assert.rejects(prepareApprovedAlbumDraft({...input,...overrides}),{code:'ALBUM_SOURCE_UNAVAILABLE'});
 }
 run('UPDATE photo_studio_memberships SET active=0 WHERE studio_id=? AND subject=?',studioId,actor);
 await assert.rejects(prepareApprovedAlbumDraft(input),{code:'ALBUM_SOURCE_UNAVAILABLE'});
});

test('staff confirmation and a fabricated manifest cannot stand in for a final couple approval',async t=>{
 const {input}=scenario(t);
 await assert.rejects(prepareApprovedAlbumDraft({...input,version:8,manifest:{...input.manifest,revision:8}}),
   {code:'ALBUM_SOURCE_UNAVAILABLE'});
});

test('rejects inconsistent manifest metadata and unavailable verified originals before composing a draft',async t=>{
 const {input}=scenario(t);
 const records=[input.manifest.records[0],{...input.manifest.records[1],fileName:'later.jpg'}];
 await assert.rejects(prepareApprovedAlbumDraft({...input,manifest:{...input.manifest,records}}),{code:'MANIFEST_CHANGED'});
 await assert.rejects(prepareApprovedAlbumDraft({...input,originals:input.originals.slice(1)}),{code:'ORIGINAL_UNAVAILABLE'});
});

test('a private proof descriptor cannot stand in for a verified original even with the same asset ID',async t=>{
 const {input,run}=scenario(t);
 const proofRef='proofs/synthetic-preview';
 run('INSERT INTO photo_proofs VALUES(?,?,?,?,?)',studioId,galleryId,b.assetId,proofRef,48);
 const absent=input.originals.filter(x=>x.assetId!==b.assetId);
 await assert.rejects(prepareApprovedAlbumDraft({...input,originals:absent}),{code:'ORIGINAL_UNAVAILABLE'});
 const proof={...input.originals.find(x=>x.assetId===b.assetId),sourceRef:proofRef,kind:'review-preview'};
 await assert.rejects(prepareApprovedAlbumDraft({...input,originals:[...absent,proof]}),{code:'ORIGINAL_UNAVAILABLE'});
});
