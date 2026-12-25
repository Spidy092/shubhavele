import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {Miniflare, convertV4MiniflareOptions} from 'miniflare';

// Data-only receipt: native disposable D1 with exact base Studio schema.
// No app Worker, identity binding, membership/role endpoint or activation flow.
test('persisted Studio project and active-membership counts are separate scoped measurements', {timeout:60000}, async () => {
  const mf = new Miniflare(convertV4MiniflareOptions({
    host:'127.0.0.1', workers:[{name:'usage-data-fixture',compatibilityDate:'2026-12-01',
      modules:true,script:'export default {fetch(){return new Response("not available",{status:405})}}',
      d1Databases:['DB'],outboundService:'offline'},
      {name:'offline',compatibilityDate:'2026-12-01',modules:true,
        script:'export default {fetch(){return new Response("offline",{status:503})}}'}]
  }));
  try {
    const db = await mf.getD1Database('DB','usage-data-fixture');
    const schema = await readFile(new URL('../migrations/0001_photo_studio.sql',import.meta.url),'utf8');
    await db.batch(schema.replace(/^\s*--.*$/gm,'').split(/;[ \t]*(?:\r?\n|$)/).map(s=>s.trim()).filter(Boolean).map(s=>db.prepare(s)));
    const run=(sql,...values)=>db.prepare(sql).bind(...values).run();
    const stamp='2026-12-25T00:00:00Z';
    // Fictional already-recorded data in the base schema, never a service grant.
    for(const [id,owner] of [['a','owner-a'],['b','owner-b'],['empty','owner-empty']]){
      await run('INSERT INTO photo_studios VALUES(?,?,?,?,?,?)',id,'Fictional '+id,'reference-'+id,owner,'historical-fixture',stamp);
      await run('INSERT INTO photo_studio_memberships VALUES(?,?,?,?,?)',id,owner,1,'historical-fixture',stamp);
      await run('INSERT INTO photo_clients VALUES(?,?,?,?)','client-'+id,id,'Fictional client',stamp);
    }
    await run('INSERT INTO photo_studio_memberships VALUES(?,?,?,?,?)','a','fictional-active',1,'historical-fixture',stamp);
    await run('INSERT INTO photo_studio_memberships VALUES(?,?,?,?,?)','a','fictional-inactive',0,'historical-fixture',stamp);
    await run('INSERT INTO photo_studio_memberships VALUES(?,?,?,?,?)','b','fictional-active',1,'historical-fixture',stamp);
    for(const [id,studio] of [['p1','a'],['p2','a'],['p3','b']])
      await run('INSERT INTO photo_projects VALUES(?,?,?,?,?)',id,studio,'client-'+studio,'Same project title',stamp);
    for(const [id,project] of [['g1','p1'],['g2','p1'],['g3','p2']])
      await run('INSERT INTO photo_galleries VALUES(?,?,?,?,?)',id,'a',project,'Same gallery title',stamp);
    const counts = await Promise.all(['a','b','empty'].map(id=>db.prepare(`
      SELECT s.id AS studioId,
        (SELECT COUNT(*) FROM photo_projects p WHERE p.studio_id=s.id) AS projectRows,
        (SELECT COUNT(*) FROM photo_studio_memberships m WHERE m.studio_id=s.id AND m.active=1) AS activeMembershipRows,
        (SELECT COUNT(*) FROM photo_studio_memberships m WHERE m.studio_id=s.id AND m.active=1 AND m.subject=s.owner_subject) AS activeOwnerRows,
        (SELECT COUNT(*) FROM photo_studio_memberships m WHERE m.studio_id=s.id AND m.active=0) AS inactiveMembershipRows,
        (SELECT COUNT(*) FROM photo_galleries g WHERE g.studio_id=s.id) AS galleryRows
      FROM photo_studios s WHERE s.id=?`).bind(id).first()));
    assert.deepEqual(counts, [
      {studioId:'a',projectRows:2,activeMembershipRows:2,activeOwnerRows:1,inactiveMembershipRows:1,galleryRows:3},
      {studioId:'b',projectRows:1,activeMembershipRows:2,activeOwnerRows:1,inactiveMembershipRows:0,galleryRows:0},
      {studioId:'empty',projectRows:0,activeMembershipRows:1,activeOwnerRows:1,inactiveMembershipRows:0,galleryRows:0}
    ]);
    // Missing workspace must not be interpreted as a valid zero-usage account.
    assert.equal(await db.prepare('SELECT id FROM photo_studios WHERE id=?').bind('missing').first(),null);
    console.log('Persisted base-schema measurements:', JSON.stringify(counts));
  } finally { await mf.dispose(); }
});
