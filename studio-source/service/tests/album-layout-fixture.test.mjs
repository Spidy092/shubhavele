import assert from 'node:assert/strict';
import {readFileSync,mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {test} from 'node:test';
import {album as makeAlbum,draftSnapshot,setFrame,spread,setLayout} from '../../album/model.mjs';
import {persistApprovedAlbumSelection} from '../album-selection-pin.mjs';
import {approveFixtureAlbumLayout,readFixtureAlbumLayout,saveFixtureAlbumLayout} from '../album-layout-fixture.mjs';

const studioId='fixture-studio',actor='fixture-editor',approver='fixture-reviewer',stamp='2026-12-22T12:00:00Z';
const id=c=>'sha256:'+c.repeat(64);
const [a,b,c]=['a','b','c'].map(id);
const adapter=(s,prewrite=()=>{})=>({prepare:sql=>({bind:(...args)=>({
  first:async()=>s.prepare(sql).get(...args)??null,
  run:async()=>{prewrite();return s.prepare(sql).run(...args)}
})})});

async function fixture(t){
 const dir=mkdtempSync(join(tmpdir(),'shubhavele-layout-')),file=join(dir,'fixture.sqlite');
 const handles=new Set(),open=()=>{const s=new DatabaseSync(file);handles.add(s);return s};
 const s=open();
 t.after(()=>{for(const h of handles)h.close();rmSync(dir,{force:true,recursive:true})});
 const run=(sql,...args)=>s.prepare(sql).run(...args);
 for(const fname of ['migrations/0001_photo_studio.sql','migrations/0002_private_review.sql',
   'review-schema/album-selection-pins.sql','review-schema/album-layout-fixture.sql'])
  s.exec(readFileSync(new URL('../'+fname,import.meta.url),'utf8'));
 for(const [studio,subjects] of [[studioId,[actor,approver,'member-no-assignment']],['other-studio',['foreign-actor']]]){
  run('INSERT INTO photo_studios VALUES(?,?,?,?,?,?)',studio,'fixture','buy:'+studio,subjects[0],'fixture-admin',stamp);
  for(const subject of subjects)run('INSERT INTO photo_studio_memberships VALUES(?,?,1,?,?)',studio,subject,'fixture-admin',stamp);
 }
 run('INSERT INTO photo_clients VALUES(?,?,?,?)','client',studioId,'fixture client',stamp);
 async function seed(projectId,ids){
  const galleryId='gallery-'+projectId,grant='grant-'+projectId;
  const album={id:'same-album-id',studioId,projectId},version=1;
  const items=ids.map(assetId=>({assetId,fileName:'same.jpg',ceremony:'Fixture ceremony'}));
  const pickJson=JSON.stringify(ids);
  run('INSERT INTO photo_projects VALUES(?,?,?,?,?)',projectId,studioId,'client','fixture project',stamp);
  run('INSERT INTO photo_galleries VALUES(?,?,?,?,?)',galleryId,studioId,projectId,'fixture gallery',stamp);
  run('INSERT INTO photo_gallery_revisions VALUES(?,?,?,?,?,?)',studioId,galleryId,version,JSON.stringify(items),actor,stamp);
  run("INSERT INTO photo_review_grants(id,token_digest,studio_id,gallery_id,version,role,created_by,expires_at,picks_json) VALUES(?,?,?,?,1,'couple',?,1,?)",
    grant,'fixture:'+grant,studioId,galleryId,actor,pickJson);
  run('INSERT INTO photo_couple_final VALUES(?,?,1,?,?,?)',studioId,galleryId,grant,pickJson,stamp);
  const db=adapter(s);
  await persistApprovedAlbumSelection({db,actor,album,galleryId,version,
    manifest:{studio:studioId,project:projectId,gallery:galleryId,revision:version,approvedAt:stamp,
      records:items.map(p=>({...p,sourceSHA256:p.assetId.slice(7)}))},
    originals:ids.map(assetId=>({studioId,projectId,assetId,versionId:assetId,sha256:assetId.slice(7),
      kind:'verified-original',sourceRef:'synthetic:original:'+assetId}))});
  return {db,actor,album};
 }
 const primary=await seed('project-one',[a,b]),other=await seed('project-two',[c]);
 run('INSERT INTO fixture_album_layout_authority VALUES(?,?,?,1,0)',studioId,'project-one',actor);
 run('INSERT INTO fixture_album_layout_authority VALUES(?,?,?,0,1)',studioId,'project-one',approver);
 const current=makeAlbum('ಮದುವೆ album');
 current.spreads[0].title='Mehendi · ಮೆಹೆಂದಿ';
 setFrame(current.spreads[0].left,0,a,20,60);
 setFrame(current.spreads[0].right,0,b,80,40);
 // A photo on an inactive page doesn't sneak into this persisted snapshot.
 setFrame(current.spreads[0].panorama,0,c);
 const visible=draftSnapshot(current);
 const save=(expectedRevision=0,layout=visible,extra={})=>saveFixtureAlbumLayout({...primary,expectedRevision,layout,...extra});
 const approve=(row,extra={})=>approveFixtureAlbumLayout({...primary,actor:approver,
   revision:row.revision,layoutSha256:row.layoutSha256,...extra});
 return {s,run,open,primary,other,visible,save,approve,close:s=>{s.close();handles.delete(s)}};
}

test('existing editor snapshot round-trips and approved history survives newer edits and database reopen',async t=>{
 const f=await fixture(t),one=await f.save();
 assert.deepEqual(one.layout,f.visible);assert.equal(one.approvedAt,null);
 assert.ok(!JSON.stringify(one).includes(c));assert.ok(!JSON.stringify(one).includes('synthetic:original'));
 const approved=await f.approve(one);
 assert.ok(approved.approvedAt);assert.equal((await f.approve(one)).approvedAt,approved.approvedAt);
 const changed=structuredClone(f.visible);
 changed.spreads[0].left.boxes[0].x=33;
 const two=await f.save(1,changed);
 assert.equal(two.revision,2);assert.equal(two.approvedAt,null);assert.notEqual(two.layoutSha256,one.layoutSha256);
 await assert.rejects(f.approve(one),{code:'ALBUM_LAYOUT_STALE'});
 // Exact replay after a lost response is identified as an older save, not a head replacement.
 const replay=await f.save();assert.equal(replay.isCurrent,false);assert.equal(replay.revision,1);
 f.close(f.s);
 const request={...f.primary,db:adapter(f.open())};
 const latest=await readFixtureAlbumLayout(request),frozen=await readFixtureAlbumLayout({...request,revision:1});
 assert.equal(latest.layout.spreads[0].left.boxes[0].x,33);assert.equal(latest.isCurrent,true);
 assert.equal(frozen.layout.spreads[0].left.boxes[0].x,20);assert.equal(frozen.approvedAt,approved.approvedAt);
 assert.equal(frozen.isCurrent,false);
});

test('concurrent saves on two connections cannot silently overwrite a revision, but exact retries converge',async t=>{
 const f=await fixture(t),changed={...f.visible,title:'Another edit'},second=adapter(f.open());
 const contest=await Promise.allSettled([f.save(),f.save(0,changed,{db:second})]);
 assert.equal(contest.filter(x=>x.status==='fulfilled').length,1);
 assert.equal(contest.find(x=>x.status==='rejected').reason.code,'ALBUM_LAYOUT_CONFLICT');
 const head=contest.find(x=>x.status==='fulfilled').value;
 const next=await Promise.all([f.save(1,head.layout),f.save(1,head.layout,{db:second})]);
 assert.deepEqual(next[0],next[1]);assert.equal(next[0].revision,2);
 assert.throws(()=>f.run("UPDATE fixture_album_layout_revisions SET layout_json='{}'"),/immutable/);
});

test('an approval racing a new revision is rejected atomically, including forged digests and missing photos',async t=>{
 const f=await fixture(t),one=await f.save();
 await assert.rejects(f.approve({...one,layoutSha256:'f'.repeat(64)}),{code:'ALBUM_LAYOUT_STALE'});
 const revised={...f.visible,title:'Changed while open'};
 const db={prepare:sql=>({bind:(...args)=>{
   const bound=f.primary.db.prepare(sql).bind(...args);
   return {...bound,run:async()=>{await f.save(1,revised);return bound.run()}};
 }})};
 await assert.rejects(f.approve(one,{db}),{code:'ALBUM_LAYOUT_STALE'});
 const partial=structuredClone(f.visible);partial.spreads[0].right.boxes[0].id='';
 const draft=await f.save(2,partial);
 await assert.rejects(f.approve(draft),{code:'ALBUM_LAYOUT_INCOMPLETE'});
 assert.equal(f.s.prepare('SELECT COUNT(*) AS n FROM fixture_album_layout_approvals').get().n,0);
});

test('explicit permissions scope both actors and projects even for the same album ID',async t=>{
 const f=await fixture(t),one=await f.save();
 for(const input of [{...f.primary,actor:'member-no-assignment'},{...f.primary,actor:'foreign-actor'},f.other]){
  assert.equal(await readFixtureAlbumLayout(input),null);
  await assert.rejects(saveFixtureAlbumLayout({...input,expectedRevision:0,layout:f.visible}),{code:'ALBUM_LAYOUT_UNAVAILABLE'});
 }
 await assert.rejects(f.approve(one,{actor}),{code:'ALBUM_LAYOUT_UNAVAILABLE'});
 await assert.rejects(f.save(1,f.visible,{actor:approver}),{code:'ALBUM_LAYOUT_UNAVAILABLE'});
 f.run('INSERT INTO fixture_album_layout_authority VALUES(?,?,?,1,0)',studioId,f.other.album.projectId,actor);
 const changed=structuredClone(f.visible);
 changed.spreads[0].left.boxes[0].id=c;changed.spreads[0].right.boxes[0].id=c;
 const separate=await saveFixtureAlbumLayout({...f.other,expectedRevision:0,layout:changed});
 assert.equal(separate.revision,1);assert.notEqual(separate.selectionSha256,one.selectionSha256);
 await assert.rejects(f.approve(separate,{album:f.other.album}),{code:'ALBUM_LAYOUT_UNAVAILABLE'});
});

test('revoked assignment or studio membership between read and write prevents that revision',async t=>{
 const f=await fixture(t);
 const veto=adapter(f.s,()=>f.run('UPDATE fixture_album_layout_authority SET may_edit=0 WHERE subject=?',actor));
 await assert.rejects(f.save(0,f.visible,{db:veto}),{code:'ALBUM_LAYOUT_UNAVAILABLE'});
 f.run('UPDATE fixture_album_layout_authority SET may_edit=1 WHERE subject=?',actor);
 const revoke=adapter(f.s,()=>f.run('UPDATE photo_studio_memberships SET active=0 WHERE subject=?',actor));
 await assert.rejects(f.save(0,f.visible,{db:revoke}),{code:'ALBUM_LAYOUT_UNAVAILABLE'});
 assert.equal(f.s.prepare('SELECT COUNT(*) AS n FROM fixture_album_layout_revisions').get().n,0);
});

test('rejects off-selection photos, locators, malformed crops and hidden fields; accepts existing panorama layouts',async t=>{
 const f=await fixture(t);
 for(const [mutate,code] of [
  [x=>{x.spreads[0].left.boxes[0].id=c},'ALBUM_LAYOUT_ASSET_OUTSIDE_PIN'],
  [x=>{x.spreads[0].left.boxes[0].id='https://fixture.invalid/original.jpg'},'ALBUM_LAYOUT_ASSET_OUTSIDE_PIN'],
  [x=>{x.spreads[0].left.boxes[0].sourceRef='proof/private'},'ALBUM_LAYOUT_INVALID'],
  [x=>{x.spreads[0].left.boxes[0].x=Infinity},'ALBUM_LAYOUT_INVALID'],
  [x=>{x.spreads[0].right.boxes[0].y=-0.01},'ALBUM_LAYOUT_INVALID'],
  [x=>{x.spreads[0].panorama=x.spreads[0].left},'ALBUM_LAYOUT_INVALID'],
  [x=>{x.spreads[0].left.boxes=Array(1)},'ALBUM_LAYOUT_INVALID'],
  [x=>{x.format=['square']},'ALBUM_LAYOUT_INVALID']
 ]){
  const bad=structuredClone(f.visible);mutate(bad);await assert.rejects(f.save(0,bad),{code});
 }
 assert.equal(await readFixtureAlbumLayout(f.primary),null);
 const panorama=spread();panorama.mode='panorama';setLayout(panorama,'panorama','diptych');
 setFrame(panorama.panorama,0,b);setFrame(panorama.panorama,1,a);
 const design=draftSnapshot({...makeAlbum(),spreads:[panorama]});
 const result=await f.save(0,design);assert.deepEqual(result.layout,design);
 await f.approve(result);
 assert.throws(()=>f.run('UPDATE fixture_album_layout_approvals SET approved_at=?',stamp),/immutable/);
});

test('frozen frame transformations round-trip and invalid rotations stay out of storage',async t=>{
 const f=await fixture(t),layout=structuredClone(f.visible),box=layout.spreads[0].left.boxes[0];
 box.rotation=90;box.zoom=125;
 assert.deepEqual((await f.save(0,layout)).layout,layout);
 box.rotation=91;
 await assert.rejects(f.save(1,layout),{code:'ALBUM_LAYOUT_INVALID'});
});
