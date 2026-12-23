import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync,mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {test} from 'node:test';
import {persistApprovedAlbumSelection,readAlbumSelectionPin} from '../album-selection-pin.mjs';

const stamp='2026-12-22T11:00:00Z', studioId='s', projectId='p', galleryId='g', actor='member';
const album={id:'album',studioId,projectId};
const photo=c=>({assetId:'sha256:'+c.repeat(64),fileName:'same.jpg',ceremony:'Wedding'});
const [a,b,c]=['a','b','c'].map(photo);
const approval=v=>'couple-'+v;
const json=JSON.stringify;
const api=(sqlite,pauseBeforeWrite=()=>{})=>({prepare:sql=>({bind:(...args)=>({
  first:async()=>sqlite.prepare(sql).get(...args)??null,
  run:async()=>{pauseBeforeWrite();return sqlite.prepare(sql).run(...args);}
})})});
function arrangement(t){
  const dir=mkdtempSync(join(tmpdir(),'shubhavele-pin-')), path=join(dir,'fixture.sqlite');
  const open=()=>{const s=new DatabaseSync(path);s.exec('PRAGMA foreign_keys=ON');handles.add(s);return s};
  const handles=new Set(), sqlite=open();
  t.after(()=>{for(const s of handles)s.close();rmSync(dir,{force:true,recursive:true})});
  for(const schema of ['migrations/0001_photo_studio.sql','migrations/0002_private_review.sql',
                        'review-schema/album-selection-pins.sql']){
    sqlite.exec(readFileSync(new URL('../'+schema,import.meta.url),'utf8'));
  }
  const run=(s,...args)=>sqlite.prepare(s).run(...args);
  for(const [id,subject] of [[studioId,actor],['other-studio','other-member']]){
    run('INSERT INTO photo_studios VALUES(?,?,?,?,?,?)',id,id,'buy-'+id,subject,'staff',stamp);
    run('INSERT INTO photo_studio_memberships VALUES(?,?,1,?,?)',id,subject,'staff',stamp);
  }
  run('INSERT INTO photo_clients VALUES(?,?,?,?)','client',studioId,'client',stamp);
  for(const id of [projectId,'other-project'])
    run('INSERT INTO photo_projects VALUES(?,?,?,?,?)',id,studioId,'client',id,stamp);
  run('INSERT INTO photo_galleries VALUES(?,?,?,?,?)',galleryId,studioId,projectId,galleryId,stamp);
  for(const [v,items,picks] of [[1,[a,b],[b,a]],[2,[a,b,c],[c,b]]]){
    const ids=json(picks.map(x=>x.assetId));
    run('INSERT INTO photo_gallery_revisions VALUES(?,?,?,?,?,?)',studioId,galleryId,v,json(items),actor,stamp);
    run('INSERT INTO photo_review_grants(id,token_digest,studio_id,gallery_id,version,role,created_by,expires_at,picks_json) VALUES(?,?,?,?,?,?,?,?,?)',
      approval(v),'test-'+v,studioId,galleryId,v,'couple',actor,1,ids);
    run('INSERT INTO photo_couple_final VALUES(?,?,?,?,?,?)',studioId,galleryId,v,approval(v),ids,stamp);
  }
  const input=(version,db=api(sqlite))=>({db,actor,album,galleryId,version,
    manifest:{studio:studioId,project:projectId,gallery:galleryId,revision:version,approvedAt:stamp,
      records:(version===1?[b,a]:[c,b]).map(p=>({...p,sourceSHA256:p.assetId.slice(7)}))},
    originals:[a,b,c].map(p=>({studioId,projectId,assetId:p.assetId,versionId:p.assetId,
      kind:'verified-original',sha256:p.assetId.slice(7),sourceRef:'private-test-locator:'+p.assetId}))});
  const count=()=>sqlite.prepare('SELECT COUNT(*) AS n FROM photo_album_selection_pins').get().n;
  return {sqlite,open,run,input,count,close:s=>{s.close();handles.delete(s)}};
}

test('persists the exact earlier selection, survives reopening and retries without file locators',async t=>{
 const f=arrangement(t), first=f.input(1), saved=await persistApprovedAlbumSelection(first);
 const canonical=['shubhavele.album-selection.v1',studioId,projectId,galleryId,1,approval(1),stamp,
   [b,a].map(p=>[p.assetId,p.assetId,p.assetId.slice(7),p.fileName])];
 assert.equal(saved.selectionSha256,createHash('sha256').update(json(canonical)).digest('hex'));
 assert.equal(saved.revision,1);assert.equal(saved.approvalId,approval(1));assert.equal(f.count(),1);
 const columns=f.sqlite.prepare('SELECT * FROM photo_album_selection_pins').get();
 assert.deepEqual(Object.keys(columns).sort(),['studio_id','project_id','album_id','gallery_id','version','approval_id','approved_at','selection_sha256'].sort());
 f.close(f.sqlite);
 const fresh=api(f.open()), request=f.input(1,fresh);
 assert.deepEqual(await readAlbumSelectionPin(request),saved);
 for(const p of request.originals)p.sourceRef='moved-private-test-original:'+p.assetId;
 assert.deepEqual(await persistApprovedAlbumSelection(request),saved);
});

test('two contenders on different connections freeze just one approved revision',async t=>{
 const f=arrangement(t), left=f.input(1), right=f.input(2,api(f.open()));
 const results=await Promise.allSettled([persistApprovedAlbumSelection(left),persistApprovedAlbumSelection(right)]);
 const won=results.filter(r=>r.status==='fulfilled'),lost=results.filter(r=>r.status==='rejected');
 assert.equal(won.length,1);assert.equal(lost.length,1);assert.equal(lost[0].reason.code,'ALBUM_SELECTION_CONFLICT');
 assert.equal(f.count(),1);assert.deepEqual(await readAlbumSelectionPin(left),won[0].value);
 assert.deepEqual(await persistApprovedAlbumSelection(won[0].value.revision===1?left:right),won[0].value);
 assert.throws(()=>f.run('UPDATE photo_album_selection_pins SET version=version+1'),/immutable/);
});

test('exact simultaneous retries converge to one pin',async t=>{
 const f=arrangement(t);
 const [r1,r2]=await Promise.all([persistApprovedAlbumSelection(f.input(1)),persistApprovedAlbumSelection(f.input(1,api(f.open())))]);
 assert.deepEqual(r1,r2);assert.equal(f.count(),1);
});

test('revocation between selection validation and the write creates no pin',async t=>{
 const f=arrangement(t);
 const db=api(f.sqlite,()=>f.run('UPDATE photo_studio_memberships SET active=0 WHERE studio_id=? AND subject=?',studioId,actor));
 await assert.rejects(persistApprovedAlbumSelection(f.input(1,db)),{code:'ALBUM_SOURCE_UNAVAILABLE'});
 assert.equal(f.count(),0);
});

test('pins do not disclose another project or tenant and are invisible after staff revocation',async t=>{
 const f=arrangement(t), req=f.input(1);
 await persistApprovedAlbumSelection(req);
 for(const other of [{actor:'other-member'},{actor:approval(1)},{album:{...album,projectId:'other-project'}},
   {actor:'other-member',album:{...album,studioId:'other-studio'}}]){
   assert.equal(await readAlbumSelectionPin({...req,...other}),null);
 }
 f.run('UPDATE photo_studio_memberships SET active=0 WHERE studio_id=? AND subject=?',studioId,actor);
 assert.equal(await readAlbumSelectionPin(req),null);
 await assert.rejects(persistApprovedAlbumSelection(req),{code:'ALBUM_SOURCE_UNAVAILABLE'});
});

test('review proofs cannot become originals and a modified client manifest does not create a pin',async t=>{
 const f=arrangement(t), req=f.input(1);
 req.originals[1]={...req.originals[1],kind:'review-preview'};
 await assert.rejects(persistApprovedAlbumSelection(req),{code:'ORIGINAL_UNAVAILABLE'});
 const altered=f.input(1);altered.manifest.records.reverse();
 await assert.rejects(persistApprovedAlbumSelection(altered),{code:'MANIFEST_CHANGED'});
 assert.equal(f.count(),0);
});
