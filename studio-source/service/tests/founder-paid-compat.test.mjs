import {test} from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
import {setup,A,O,P} from './founder-qa-fixture.mjs';
const rows=f=>JSON.parse(execFileSync('python3',['-c','import sqlite3,sys,json\nout=[];s=""\nfor l in sys.stdin:\n s+=l\n if sqlite3.complete_statement(s):out.append(s.strip());s=""\nassert not s.strip();print(json.dumps(out))'],{input:readFileSync(new URL('../migrations/'+f,import.meta.url)),encoding:'utf8'}));
test('preexisting paid workspace is unchanged before, during and after founder lease',async t=>{
 const x=await setup(t);
 for(const s of rows('0001_photo_studio.sql'))await x.paid.prepare(s).run();
 for(const s of rows('0002_private_review.sql'))if(!s.includes('CREATE TABLE photo_team_operators'))await x.paid.prepare(s).run();
 await x.paid.prepare("INSERT INTO photo_studios VALUES ('commercial-fixture','Commercial fixture','legacy-fixture-ref','owner-id','fixture-admin','test')").run();
 await x.paid.prepare("INSERT INTO photo_studio_memberships VALUES ('commercial-fixture','owner-id',1,'fixture-admin','test')").run();
 await x.paid.prepare("INSERT INTO photo_clients VALUES ('commercial-client','commercial-fixture','Commercial fixture client','test')").run();
 for(const s of rows('0003_owner_activation.sql'))await x.paid.prepare(s).run();
 async function paid(){
  const s=await x.req('fixture=owner',O+'/api/session');assert.equal(s.status,200,await s.clone().text());
  assert.deepEqual(await s.json(),{subject:'owner-id',teamAdmin:false,studios:[{id:'commercial-fixture',name:'Commercial fixture'}]});
  const c=await x.req('fixture=owner',O+'/api/studios/commercial-fixture/clients');assert.equal(c.status,200,await c.clone().text());assert.deepEqual((await c.json()).clients.map(r=>r.id),['commercial-client']);
 }
 await paid();await x.grant(A);const url=O+P+'workspace/'+A+'/clients';
 const first=await x.req('fixture=owner',url);assert.deepEqual((await first.json()).clients,[]);
 const c=await x.req('fixture=owner',url,{method:'POST',headers:{origin:O,'content-type':'application/json'},body:JSON.stringify({name:'Synthetic founder client'})});assert.equal(c.status,201,await c.clone().text());
 await paid();assert.equal((await x.req('fixture=other',url)).status,404);await x.revoke(A);await paid();
 assert.equal((await x.req('fixture=owner',url)).status,404);
 assert.equal((await x.paid.prepare('SELECT COUNT(*) AS n FROM photo_verified_purchases').first()).n,0);
});
