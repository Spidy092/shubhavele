import test from 'node:test';
import assert from 'node:assert/strict';
import {O,P,A,B,setup} from './founder-qa-fixture.mjs';
test('off by default even when a real-format synthetic grant exists',async t=>{
  const x=await setup(t,false);await x.grant(A);assert.equal((await x.req()).status,404);
});
test('verified immutable subject and current grant required; no granting, sharing, upload or guest endpoints',async t=>{
  const x=await setup(t);assert.equal((await x.req()).status,404);await x.grant(A);
  for(const c of ['','fixture=unverified','fixture=expired'])assert.equal((await x.req(c)).status,401);
  assert.equal((await x.req('fixture=other')).status,404);
  for(const url of [O+P+'issue',O+P+'share',O+P+'proof',O+P+'?grant='+A,'https://live.shubhavele.life'+P])assert.equal((await x.req(undefined,url)).status,404);
  assert.equal((await x.post(A,0,'trio',{origin:'https://other.invalid'})).status,403);
  const res=await x.req();assert.equal(res.status,200);assert.match(res.headers.get('cache-control'),/no-store/);assert.match(await res.text(),/Try an album layout/);
});
test('saves exact model layout, limits edits, rejects stale versions, retains auditable revisions',async t=>{
  const x=await setup(t);await x.grant(A,2);assert.equal((await x.post(A,0,'diptych')).status,303);assert.equal((await x.post(A,0)).status,409);
  const res=await x.req();assert.match(await res.text(),/Current layout: <b>Side by side/);
  const concurrent=await Promise.all([x.post(A,1,'hero'),x.post(A,1,'contact')]);assert.deepEqual(concurrent.map(r=>r.status).sort(),[303,409]);
  assert.equal((await x.post(A,2)).status,409);assert.equal((await x.post(A,0,'unknown-layout')).status,400);
  const rows=await x.db.prepare('SELECT revision,actor FROM founder_qa_layout_edits ORDER BY revision').all();
  assert.deepEqual(rows.results,[{revision:1,actor:'owner-id'},{revision:2,actor:'owner-id'}]);
  await assert.rejects(x.db.prepare("UPDATE founder_qa_grants SET max_edits=99").run());
  assert.equal((await x.paid.prepare('SELECT count(*) AS n FROM photo_team_operators').first()).n,0);
});
test('expired / revoked leases reject reads and writes; stale browser cannot edit newly issued grant',async t=>{
  const x=await setup(t);await x.grant(A,1,-90,-30);assert.equal((await x.req()).status,404);assert.equal((await x.post(A,0)).status,404);
  await x.grant(B,1);assert.equal((await x.post(A,0)).status,409);await x.revoke(B);assert.equal((await x.req()).status,404);
  assert.equal((await x.post(B,0)).status,404);assert.equal((await x.db.prepare('SELECT count(*) n FROM founder_qa_layout_edits').first()).n,0);
});
function workspace(x,id=A,cookie='fixture=owner'){
 return (endpoint,body,more={})=>x.req(cookie,O+P+'workspace/'+id+'/'+endpoint,{method:body?'POST':'GET',headers:body?{origin:O,'content-type':'application/json',...more}:{...more},...(body?{body:JSON.stringify(body)}:{})});
}
test('real Studio service creates client/project/gallery, freezes a revision and approves it without touching paid D1',async t=>{
 const x=await setup(t);await x.grant(A);const go=workspace(x);
 async function create(k,v){const r=await go(k,v);assert.equal(r.status,201,await r.clone().text());return r.json();}
 const c=await create('clients',{name:'Synthetic couple'});const p=await create('projects',{clientId:c.id,name:'Sample wedding'});
 const g=await create('galleries',{projectId:p.id,name:'Sample gallery'});const key='galleries/'+g.id;
 assert.equal((await (await go('clients')).json()).clients[0].id,c.id);assert.equal((await (await go('projects')).json()).projects[0].clientId,c.id);
 assert.equal((await (await go('galleries')).json()).galleries[0].projectId,p.id);
 await create(key+'/revisions',{expectedVersion:0,items:[{assetId:'sample-portrait',fileName:'sample-portrait.png'}]});
 assert.equal((await (await go(key+'/revisions')).json()).revisions[0].version,1);assert.equal((await (await go(key+'/revisions/1')).json()).items[0].assetId,'sample-portrait');
 const a=await go(key+'/approvals',{version:1,selectedAssetIds:['sample-portrait']});assert.equal(a.status,201,await a.clone().text());
 const detail=await (await go(key)).json();assert.equal(detail.currentVersion,1);assert.deepEqual(detail.approvals[0].selectedAssetIds,['sample-portrait']);
 const hist=await x.db.prepare('SELECT kind FROM founder_qa_workspace_log ORDER BY seq').all();assert.deepEqual(hist.results.map(r=>r.kind),['clients','projects','galleries','gallery_revisions','gallery_approvals']);
 assert.equal((await x.paid.prepare("SELECT count(*) n FROM sqlite_schema WHERE name LIKE 'founder_qa%' OR name='photo_clients'").first()).n,0);
 for(const endpoint of ['team','operators','payments','bookings','guest','albums',key+'/grants',key+'/proofs/sample-portrait',key+'/downloads',key+'/face-match']) for(const body of [undefined,{}])assert.equal((await go(endpoint,body)).status,404,endpoint);
 assert.equal((await workspace(x,B)('clients')).status,404);assert.equal((await workspace(x,A,'fixture=other')('clients')).status,404);
 await x.revoke(A);for(const path of ['clients','projects','galleries',key,key+'/revisions',key+'/revisions/1'])assert.equal((await go(path)).status,404);
 for(const target of ['clients','projects','galleries',key+'/revisions',key+'/approvals'])assert.equal((await go(target,{})).status,404);
});
test('workspace caps concurrent writes inside D1; payload, expired and withdrawn rows are rejected',async t=>{
 const x=await setup(t);await x.grant(A,1,-5,1000,1,60);const go=workspace(x);
 assert.equal((await go('clients',{name:'a'.repeat(100)})).status,413);
 assert.equal((await go('clients',{name:'test'},{origin:'https://other.invalid'})).status,403);
 const r=await Promise.all([go('clients',{name:'one'}),go('clients',{name:'two'})]);assert.deepEqual(r.map(q=>q.status).sort(),[201,409]);
 assert.equal((await (await go('clients')).json()).clients.length,1);
 await x.revoke(A);await x.grant(B,1,-90,-30);
 assert.equal((await workspace(x,B)('clients')).status,404);
 await assert.rejects(x.db.prepare("INSERT INTO photo_clients VALUES('red','x','x','y')").run());
 assert.equal((await x.db.prepare("SELECT count(*) n FROM photo_clients").first()).n,1);
});
test('storage failure during a delegated workspace request is a private retryable 503',async()=>{
 const {founderRequest}=await import('../optional/founder-qa/entry.mjs');
 const fake={prepare(sql){const stmt={bind(){return this;},async first(){
   if(sql.includes('COUNT(*) AS n FROM sqlite_schema'))return {n:1};
   if(sql.includes('SELECT type FROM sqlite_schema'))return {type:'view'};
   if(sql.includes('AS layout'))return {id:A,actions:0,max_workspace_actions:1,max_payload_bytes:200};
   throw Error('fixture storage interrupted');
 }};return stmt;}};
 const r=await founderRequest(new Request(O+P+'workspace/'+A+'/clients'),{AUTH_ORIGIN:O,STUDIO_ENV:'production',STUDIO_FOUNDER_QA:'enabled',STUDIO_FOUNDER_SUBJECT:'owner-id',FOUNDER_STUDIO_DB:fake},async()=>({subject:'owner-id'}));
 assert.equal(r.status,503);assert.match(r.headers.get('cache-control'),/no-store/);assert.doesNotMatch(await r.text(),/fixture storage/);
});
test('album forms obey the grant byte limit even when the global 192-byte cap would allow them',async t=>{
  const x=await setup(t);await x.grant(A,2,-5,1000,5,12);
  const r=await x.post(A,0,'diptych');assert.equal(r.status,413);assert.equal((await x.db.prepare('SELECT COUNT(*) AS n FROM founder_qa_layout_edits').first()).n,0);
  assert.equal((await x.req()).status,200);
});
