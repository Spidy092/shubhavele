import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {test} from 'node:test';
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
import {createProjectReadFixture} from '../studio-source/service/project-read-fixture.mjs';

const base='https://studio-assignment.fixture.invalid', authOrigin='https://identity-assignment.fixture.invalid';
const identities=Object.freeze({operator:'team-operator',staff:'approved-staff',owner:'studio-owner',other:'regular-account',unverified:'unverified'});
const paths='/__review/studios';
const rows=(studio,project='')=>paths+'/'+studio+'/projects'+(project?'/'+project:'');
const source=`import studio from './worker.mjs';
import {createProjectReadFixture} from './project-read-fixture.mjs';
const scoped=createProjectReadFixture({async resolveIdentity(request,env) {
 const cookie=request.headers.get('cookie');
 if(!cookie)return null;
 const check=await studio.fetch(new Request(new URL('/api/session',request.url),{headers:{cookie}}),env);
 return check.status===200?await check.json():null;
}});
export default {fetch(request,env){
  return scoped.fetch(request,env);
}};`;
const directory=new URL('../studio-source/service/',import.meta.url);
async function install(db,files){
 for(const file of files){
  const sql=await readFile(new URL(file,directory),'utf8');
  const statements=sql.replace(/^\s*--.*$/gm,'').split(/;[ \t]*(?:\r?\n|$)/)
   .map(q=>q.trim()).filter(Boolean);
  await db.batch(statements.map(q=>db.prepare(q)));
 }
}

test('review schema and trusted identity adapter are never inferred when unavailable',async()=>{
 const path=new Request(base+rows('studio-a'));
 assert.equal((await createProjectReadFixture().fetch(path,{DB:{}})).status,503);
 const input={async resolveIdentity(){return {subject:'approved-staff'};}};
 assert.equal((await createProjectReadFixture(input).fetch(path,{})).status,503);
 assert.equal((await createProjectReadFixture(input).fetch(new Request(base+'/api/session'),{DB:{}})).status,404);
});

test('staff read assignments scope native D1 project enumeration and exact reads without granting other operations',async t=>{
 const files=['worker.mjs','owner-activation.mjs','desk.mjs','recipient.mjs','review.mjs','images.mjs','project-read-fixture.mjs'];
 const modules=await Promise.all(files.map(async path=>({type:'ESModule',path,contents:await readFile(new URL(path,directory),'utf8')})));
 const egress=[];
 const mf=new Miniflare(convertV4MiniflareOptions({workers:[
  {name:'project-review',compatibilityDate:'2026-12-01',
   modules:[{type:'ESModule',path:'fixture.mjs',contents:source},...modules],d1Databases:{DB:'assignments'},
   bindings:{AUTH_ORIGIN:authOrigin},serviceBindings:{IDENTITY(request){
    assert.equal(request.url,authOrigin+'/api/auth/get-session');
    const key=request.headers.get('cookie')?.slice(2);
    const id=Object.hasOwn(identities,key)?identities[key]:null;
    return Response.json(id?{user:{id,emailVerified:id!=='unverified'},
     session:{userId:id,expiresAt:'2099-01-01T00:00:00.000Z'}}:null);
   }},outboundService:'no-egress'},
  {name:'no-egress',compatibilityDate:'2026-12-01',modules:true,
   script:'export default {fetch(request,env){return env.CAPTURE.fetch(request)}}',
   serviceBindings:{CAPTURE(request){egress.push(new URL(request.url).hostname);return new Response(null,{status:502});}}},
 ]}));
 t.after(async()=>{await mf.dispose();assert.deepEqual(egress,[]);});
 const studio=await mf.getD1Database('DB','project-review');
 const run=(sql,...v)=>studio.prepare(sql).bind(...v).run();
 await install(studio,['migrations/0001_photo_studio.sql','migrations/0002_private_review.sql']);
 await run('INSERT INTO photo_team_operators VALUES(?,1)',identities.operator);
 for(const s of ['studio-a','studio-b']){
  await run("INSERT INTO photo_studios VALUES(?,?,?,?,?,'2026-12-22')",s,s,'purchase-'+s,identities.owner,identities.operator);
  for(const actor of [identities.owner,identities.staff])await run("INSERT INTO photo_studio_memberships VALUES(?,?,1,?,'2026-12-22')",s,actor,identities.operator);
  await run("INSERT INTO photo_clients VALUES(?,?,'Same client name','2026-12-22')",'client-'+s,s);
 }
 await install(studio,['migrations/0003_owner_activation.sql']);
 const uninstalled=await mf.dispatchFetch(base+rows('studio-a'),{headers:{cookie:'s=staff'}});
 assert.equal(uninstalled.status,503,'a missing opt-in schema cannot fall back to broad membership');
 assert.deepEqual(await uninstalled.json(),{error:'Review unavailable'});
 await install(studio,['review-schema/project-read-fixture.sql']);
 await run("INSERT INTO photo_clients VALUES('unassigned-client','studio-a','Unassigned sensitive label','2026-12-22')");
 for(const [sid,pid,cid] of [
  ['studio-a','allowed','client-studio-a'],['studio-a','left-sibling','client-studio-a'],['studio-a','other-client','unassigned-client'],
  ['studio-a','early','client-studio-a'],['studio-a','expired','client-studio-a'],['studio-b','foreign','client-studio-b'],
 ])await run("INSERT INTO photo_projects VALUES(?,?,?,?, '2026-12-22')",pid,sid,cid,'Named project '+pid);
 const at=Math.floor(Date.now()/1000);
 const seed=(s,p,subject,from,until,approvedBy=identities.operator)=>run(
  'INSERT INTO fixture_project_read_assignments VALUES(?,?,?,?,?,?,NULL)',s,p,subject,approvedBy,from,until);
 await seed('studio-a','allowed',identities.staff,at-10,at+600);
 await seed('studio-a','early',identities.staff,at+600,at+1200);
 await seed('studio-a','expired',identities.staff,at-200,at-100);
 await assert.rejects(seed('studio-a','left-sibling',identities.other,at-10,at+600),/active operator and studio membership/);
 await assert.rejects(seed('studio-a','left-sibling',identities.staff,at-10,at+600,identities.owner),/active operator and studio membership/);
 await assert.rejects(seed('studio-b','allowed',identities.staff,at-10,at+600),/FOREIGN KEY/);
 const call=async(path,who,status=200,options={})=>{
  const result=await mf.dispatchFetch(base+path,{method:options.method??'GET',
   headers:{...(who?{cookie:'s='+who}:{}),...options.headers}});
  assert.equal(result.status,status,path);
  assert.match(result.headers.get('cache-control'),/private, no-store/);
  return result.json();
 };
 const visible={id:'allowed',name:'Named project allowed'};
 assert.deepEqual(await call(rows('studio-a'),'staff'),{projects:[visible]});
 assert.deepEqual(await call(rows('studio-a','allowed'),'staff'),visible);
 assert.deepEqual(await call(rows('studio-b'),'staff'),{projects:[]});
 for(const project of ['left-sibling','other-client','early','expired','missing']){
  assert.deepEqual(await call(rows('studio-a',project),'staff',404),{error:'Not found'});
 }
 await call(rows('studio-b','allowed'),'staff',404);
 await call(rows('studio-b','foreign'),'staff',404);
 for(const who of ['owner','operator','other']){
  assert.deepEqual(await call(rows('studio-a'),who),{projects:[]});
  await call(rows('studio-a','allowed'),who,404);
 }
 for(const who of [undefined,'unverified']){
  await call(rows('studio-a','allowed'),who,401,{headers:{'x-subject':identities.staff,'x-role':'team',authorization:'Bearer not-a-studio-session'}});
 }
 for(const path of ['/api/studios/studio-a/clients','/api/studios/studio-a/projects','/api/team/studios','/api/review','/api/billing']){
  await call(path,'staff',404);
  await call(path,'staff',404,{method:'POST'});
 }
 await call(rows('studio-a','allowed'),'staff',405,{method:'PATCH'});
 await run('UPDATE photo_studio_memberships SET active=0 WHERE studio_id=? AND subject=?','studio-a',identities.staff);
 assert.deepEqual(await call(rows('studio-a'),'staff'),{projects:[]});
 await call(rows('studio-a','allowed'),'staff',404);
 // Independent cases: restore only the fixture’s original membership, then revoke its assignment.
 await run('UPDATE photo_studio_memberships SET active=1 WHERE studio_id=? AND subject=?','studio-a',identities.staff);
 await run('UPDATE fixture_project_read_assignments SET revoked_at=? WHERE studio_id=? AND project_id=? AND subject=?',at,'studio-a','allowed',identities.staff);
 assert.deepEqual(await call(rows('studio-a'),'staff'),{projects:[]});
 await call(rows('studio-a','allowed'),'staff',404);
});
