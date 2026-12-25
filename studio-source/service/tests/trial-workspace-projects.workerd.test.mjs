import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
import {readTrialProjectUsage,insertTrialProject} from '../trial-workspace-projects.mjs';

test('native trial project persistence, exact scope, immutable identity and atomic last slot', {timeout:60000},async()=>{
 const mf=new Miniflare(convertV4MiniflareOptions({host:'127.0.0.1',workers:[
  {name:'trial-data-only',compatibilityDate:'2026-12-01',modules:true,d1Databases:['DB'],outboundService:'offline',script:'export default {fetch(){return new Response("unavailable",{status:405})}}'},
  {name:'offline',compatibilityDate:'2026-12-01',modules:true,script:'export default {fetch(){return new Response("offline",{status:503})}}'}]}));
 try{
  const db=await mf.getD1Database('DB','trial-data-only');
  const sql=await readFile(new URL('../proposed/0013_trial_workspace_projects.sql',import.meta.url),'utf8');
  await db.batch(sql.replace(/^\s*--.*$/gm,'').split(/;[ \t]*(?:\r?\n|$)/).map(s=>s.trim()).filter(Boolean).map(s=>db.prepare(s)));
  const run=(sql,...args)=>db.prepare(sql).bind(...args).run();
  const scope=(id)=>({workspaceId:id,requestId:'request-'+id});
  const start=1800000000000, end=start+7*86400000;
  const seed=(w,r,delta=0,limit=1)=>run('INSERT INTO studio_trial_workspaces VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)',w,r,'fictional-owner',start-30,start-20,start-10,start,end+delta,7,1000000000,100,1,limit);
  await seed('a','request-a');await seed('b','request-b');await seed('c','request-c');
  await assert.rejects(seed('bad','request-bad',1));await assert.rejects(seed('bad','request-bad',0,0));
  await assert.rejects(seed('other','request-a'));
  await assert.rejects(run('UPDATE studio_trial_workspaces SET project_limit=2 WHERE workspace_id=?','a'));
  await assert.rejects(run('INSERT OR REPLACE INTO studio_trial_workspaces SELECT * FROM studio_trial_workspaces WHERE workspace_id=?','a'));
  assert.deepEqual(await readTrialProjectUsage(db,scope('a')),{ok:true,projectCount:0,projectLimit:1,ownerSeatCount:1,seatLimit:1});
  assert.deepEqual(await readTrialProjectUsage(db,{workspaceId:'a',requestId:'request-b'}),{ok:false,reason:'workspace_unavailable'});
  assert.deepEqual(await insertTrialProject(db,{workspaceId:'a',requestId:'request-b'},{projectId:'wrong',name:'Wrong'},start),{ok:false,reason:'workspace_unavailable'});
  assert.equal((await insertTrialProject(db,scope('c'),{projectId:'early',name:'Early'},start-1)).ok,false);
  assert.equal((await insertTrialProject(db,scope('c'),{projectId:'late',name:'Late'},end)).ok,false);
  const concurrent=await Promise.all([insertTrialProject(db,scope('a'),{projectId:'p1',name:'Same name'},start),insertTrialProject(db,scope('a'),{projectId:'p2',name:'Same name'},start)]);
  const winner=concurrent.find(r=>r.created);assert.ok(winner);
  assert.equal(concurrent.filter(r=>r.created).length,1);assert.equal(concurrent.filter(r=>!r.ok).length,1);
  assert.equal((await readTrialProjectUsage(db,scope('a'))).projectCount,1);
  assert.deepEqual(await insertTrialProject(db,scope('a'),{projectId:winner.project.projectId,name:'Same name'},end),{ok:true,created:false,project:winner.project});
  assert.equal((await insertTrialProject(db,scope('a'),{projectId:winner.project.projectId,name:'Changed'},start)).reason,'project_conflict');
  assert.equal((await insertTrialProject(db,scope('b'),{projectId:winner.project.projectId,name:'Same name'},start)).ok,false);
  assert.equal((await insertTrialProject(db,scope('b'),{projectId:'p3',name:'Same name'},end-1)).created,true);
  assert.equal((await readTrialProjectUsage(db,scope('b'))).projectCount,1);
  assert.equal((await readTrialProjectUsage(db,scope('c'))).projectCount,0);
  await assert.rejects(run('INSERT INTO studio_trial_projects VALUES(?,?,?,?)','extra','a','Extra',start));
  await assert.rejects(run('INSERT INTO studio_trial_projects VALUES(?,?,?,?)','expired','c','Expired',end));
  await assert.rejects(run('UPDATE studio_trial_projects SET workspace_id=? WHERE project_id=?','b',winner.project.projectId));
  await assert.rejects(run('INSERT OR REPLACE INTO studio_trial_projects SELECT * FROM studio_trial_projects WHERE project_id=?',winner.project.projectId));
  const rows=await db.prepare('SELECT workspace_id,project_id FROM studio_trial_projects ORDER BY workspace_id').all();
  assert.deepEqual(rows.results,[{workspace_id:'a',project_id:winner.project.projectId},{workspace_id:'b',project_id:'p3'}]);
 }finally{await mf.dispose();}
});
