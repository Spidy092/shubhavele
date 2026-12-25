import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
import {readTrialWorkspaceContinuity} from '../trial-workspace-continuity.mjs';

const START=1800000000000, END=START+7*86400000;
const scope=id=>({workspaceId:id,requestId:'request-'+id});
const unavailable={ok:false,reason:'workspace_unavailable'};
async function fixture(t) {
  const mf=new Miniflare(convertV4MiniflareOptions({host:'127.0.0.1',workers:[
    {name:'trial-continuity-data',compatibilityDate:'2026-12-01',modules:true,d1Databases:['DB'],
     outboundService:'offline',script:'export default {fetch(){return new Response("unavailable",{status:405})}}'},
    {name:'offline',compatibilityDate:'2026-12-01',modules:true,
     script:'export default {fetch(){return new Response("offline",{status:503})}}'}]}));
  t.after(()=>mf.dispose());
  const db=await mf.getD1Database('DB','trial-continuity-data');
  const sql=await readFile(new URL('../proposed/0013_trial_workspace_projects.sql',import.meta.url),'utf8');
  await db.batch(sql.replace(/^\s*--.*$/gm,'').split(/;[ \t]*(?:\r?\n|$)/).map(s=>s.trim()).filter(Boolean).map(s=>db.prepare(s)));
  const run=(sql,...args)=>db.prepare(sql).bind(...args).run();
  for (const id of ['a','b','empty']) await run(
    'INSERT INTO studio_trial_workspaces VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)',
    id,'request-'+id,'fictional-owner-'+id,START-30,START-20,START-10,START,END,
    7,1000000000,100,1,1);
  await run('INSERT INTO studio_trial_projects VALUES(?,?,?,?)','project-a','a','Fictional same name',START);
  await run('INSERT INTO studio_trial_projects VALUES(?,?,?,?)','project-b','b','Fictional same name',END-1);
  return db;
}
const persisted = async db => ({
  workspaces:(await db.prepare('SELECT * FROM studio_trial_workspaces ORDER BY workspace_id').all()).results,
  projects:(await db.prepare('SELECT * FROM studio_trial_projects ORDER BY project_id').all()).results,
});

test('exact cutoff preserves stable project identities and does not mutate stored rows',async t=>{
  const db=await fixture(t);
  const before=await persisted(db);
  const expected={ok:true,workspaceId:'a',requestId:'request-a',startedAt:START,expiresAt:END,
    phase:'active',projectIds:['project-a']};
  for (const now of [START,END-1]) assert.deepEqual(await readTrialWorkspaceContinuity(db,scope('a'),now),expected);
  for (const now of [END,END+86400000]) assert.deepEqual(await readTrialWorkspaceContinuity(db,scope('a'),now),
    {...expected,phase:'expired'});
  assert.deepEqual(await readTrialWorkspaceContinuity(db,scope('b'),END),{
    ...expected,workspaceId:'b',requestId:'request-b',phase:'expired',projectIds:['project-b']});
  assert.deepEqual(await persisted(db),before);
});
test('empty stored workspace distinguishes before start, active, and expiry; scope mismatch is unavailable',async t=>{
  const db=await fixture(t);
  for (const [now,phase] of [[START-1,'not_started'],[START,'active'],[END,'expired']]) {
    assert.deepEqual(await readTrialWorkspaceContinuity(db,scope('empty'),now),{
      ok:true,workspaceId:'empty',requestId:'request-empty',startedAt:START,expiresAt:END,phase,projectIds:[]});
  }
  for (const [s,now] of [[{workspaceId:'a',requestId:'request-b'},END],[scope('missing'),END],
    [scope('a'),NaN],[scope('a'),8640000000000001],[scope('a'),START-11],
    [scope('b'),START],[{workspaceId:'a',requestId:''},END]]) {
    assert.deepEqual(await readTrialWorkspaceContinuity(db,s,now),unavailable);
  }
});
