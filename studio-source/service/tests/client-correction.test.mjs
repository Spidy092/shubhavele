import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync,mkdtempSync,rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { emptyInvitation } from '../../../workers/shared/invitations.mjs';
import { createClientCorrections } from '../client-correction.mjs';

const file=s=>readFileSync(new URL(s,import.meta.url),'utf8');
const baseUrl='https://local.invalid/__review/s1/p1/i1/corrections';
const payload=(changes,base=1,requestKey='edit-1')=>({base,requestKey,changes});
function fixture(t) {
  const dir=mkdtempSync(join(tmpdir(),'client-correction-'));const name=join(dir,'test.sqlite');
  const db=new DatabaseSync(name),db2=new DatabaseSync(name);
  t.after(()=>{db2.close();db.close();rmSync(dir,{recursive:true,force:true});});
  for(const c of [db,db2])c.exec('PRAGMA foreign_keys=ON;PRAGMA busy_timeout=0;');
  for(const name of ['0002_invitations','0004_publication'])db.exec(file('../../../workers/application/migrations/'+name+'.sql'));
  db.exec(file('../review-schema/client-correction.sql'));
  const initial={...emptyInvitation('naadu'),title:'Fictional story',venue:'First Hall',description:'Private line',futureArt:{crop:[1,2,1,2]},coverImageAssetId:'private_img_1'};
  const put=db.prepare('INSERT INTO invitations VALUES(?,?,?,?,?,?,?,?)');
  put.run('i1','o1','public1','naadu',JSON.stringify(initial),1,1,1);
  put.run('i2','o2','public2','naadu',JSON.stringify({...initial,title:'Other studio'}),1,1,1);
  db.exec("INSERT INTO correction_scope VALUES('s1','p1','i1'),('s2','p2','i2')");
  db.prepare('INSERT INTO revisions VALUES(?,?,?,?,?)').run('frozen','i1',1,JSON.stringify(initial),1);
  db.exec("INSERT INTO publication_live VALUES('i1','public1',1,'frozen','live',NULL,1)");
  function grant(field,who='client1',s='s1',p='p1',i='i1',start=10,end=90) {
    db.prepare('INSERT INTO correction_field VALUES(?,?,?,?,?,?,?,NULL)').run(s,p,i,who,field,start,end);
  }
  function request({path=baseUrl,changes,as='client1',verified=true,method=changes?'POST':'GET',raw,headers={},clock=50,conn=db}={}){
    // Synthetic trusted session here; request fields or headers cannot change this actor.
    const svc=createClientCorrections({db:conn,identity:async()=>({subject:as,verified}),now:()=>clock});
    return svc.fetch(new Request(path,{method,headers:{'content-type':'application/json',...headers},body:raw??(changes?JSON.stringify(changes):undefined)}));
  }
  const state=()=>db.prepare("SELECT draft,draft_version FROM invitations WHERE id='i1'").get();
  return {db,db2,initial,grant,request,state};
}
test('no implicit staff, guest, unverified, other studio, project or invitation rights; output includes only listed facts',async t=>{
 const {request,grant}=fixture(t);const generic=await(await request()).json();assert.deepEqual(generic,{error:'Not available'});
 grant('venue');grant('privatePhoto');grant('title','client2','s2','p2','i2');
 for(const options of [{as:'gallery-pass'},{as:'staff'},{verified:false},{path:baseUrl.replace('s1','s2')},
 {path:baseUrl.replace('p1','p2')},{path:baseUrl.replace('i1','i2')},{clock:9},{clock:90},{as:'guest',headers:{'x-studio-user':'client1'}}]){
  const r=await request(options);assert.equal(r.status,404);assert.deepEqual(await r.json(),generic);
 }
 const q=await request();assert.equal(q.status,200);assert.equal(q.headers.get('cache-control'),'private, no-store');assert.deepEqual(await q.json(),{revision:1,fields:{venue:'First Hall'}});
});
test('permitted correction preserves original, extra design data and frozen proof/publication; no silent changes to other fields',async t=>{
 const {request,grant,state,initial,db}=fixture(t);grant('venue');grant('title');
 const op=payload({venue:'  Two Halls  ',title:'Second fictional invitation'});
 const r=await request({changes:op});assert.equal(r.status,200);assert.deepEqual(await r.json(),{state:'draft',revision:2,replay:false});
 const edit=JSON.parse(state().draft);assert.deepEqual(edit,{...initial,title:'Second fictional invitation',venue:'Two Halls'});
 const source=db.prepare('SELECT original,corrected,recorded FROM correction_receipt').get();
 assert.deepEqual(JSON.parse(source.original),{title:initial.title,venue:initial.venue});
 assert.deepEqual(JSON.parse(source.corrected),{title:'Second fictional invitation',venue:'Two Halls'});assert.equal(source.recorded,50);
 assert.equal(db.prepare('SELECT snapshot FROM revisions').get().snapshot,JSON.stringify(initial));
 assert.equal(db.prepare('SELECT revision_id FROM publication_live').get().revision_id,'frozen');
 assert.equal(db.prepare('SELECT count(*) AS n FROM publication_jobs').get().n,0);
});
test('ambiguous retry is idempotent; changed request, expired or revoked grants cannot replay',async t=>{
 const {request,grant,state,db}=fixture(t);grant('venue');const cmd=payload({venue:'Other Hall'});
 await request({changes:cmd});const again=await request({changes:cmd});assert.deepEqual(await again.json(),{state:'draft',revision:2,replay:true});
 assert.equal((await request({changes:payload({venue:'Different'})})).status,409);
 assert.equal((await request({changes:cmd,clock:99})).status,404);
 db.exec('UPDATE correction_field SET revoked=52');assert.equal((await request({changes:cmd})).status,404);
 assert.equal(state().draft_version,2);assert.equal(db.prepare('SELECT count(*) AS n FROM correction_receipt').get().n,1);
});
test('conflicting editors may not overwrite; explicit fresh revision necessary after re-read',async t=>{
 const {request,grant,state,db2}=fixture(t);grant('venue');grant('venue','client2');
 const rows=await Promise.all([request({changes:payload({venue:'A'})}),request({as:'client2',conn:db2,changes:payload({venue:'B'})})]);assert.deepEqual(rows.map(r=>r.status).sort(),[200,409]);
 const conflict=rows.find(r=>r.status===409);assert.deepEqual(Object.keys(await conflict.json()),['error']);
 const current=await(await request({as:'client2'})).json();assert.equal(current.revision,2);assert.deepEqual(Object.keys(current.fields),['venue']);
 assert.equal((await request({as:'client2',changes:payload({venue:'Agreed venue'},2,'reviewed-2')})).status,200);
 assert.equal(state().draft_version,3);assert.equal(JSON.parse(state().draft).venue,'Agreed venue');
});
test('whole request denied on out-of-scope or schema-invalid field; oversize bodies and unchanged resubmissions make no writes',async t=>{
 const {request,grant,state,db}=fixture(t);grant('venue');grant('eventDate');
 const r=await request({changes:payload({title:'denied',venue:'would change'})});assert.equal(r.status,404);
 for(const changes of [{description:'no'}, {venue:'x'.repeat(400)}, {eventDate:'not a date'}, {sections:[]}, {coverImageAssetId:'private_img_1'}, {venue:'First Hall'}, {'celebrants.full':'no'},JSON.parse('{"__proto__":"no"}')]){
  const status=(await request({changes:payload(changes)})).status;assert([404,422].includes(status));
 }
 for(const options of [{raw:'{',method:'POST'},{raw:'x'.repeat(20000),method:'POST'},{changes:{...payload({venue:'Changed'}),subject:'other'}},{changes:payload({venue:'X'}),headers:{'content-type':'text/plain'}}]){
  assert.equal((await request(options)).status,422);
 }
 assert.equal(state().draft_version,1);assert.equal(db.prepare('SELECT count(*) AS n FROM correction_receipt').get().n,0);
});
test('write lock or interrupted provenance rolls back; retry same submission after recovery',async t=>{
 const {request,grant,state,db,db2}=fixture(t);grant('venue');const operation=payload({venue:'Recovered'});
 db2.exec('BEGIN IMMEDIATE');const busy=await request({changes:operation});assert.equal(busy.status,503);db2.exec('ROLLBACK');assert.equal(state().draft_version,1);
 db.exec("CREATE TRIGGER fail_receipt BEFORE INSERT ON correction_receipt BEGIN SELECT RAISE(ABORT,'fixture failure'); END;");
 assert.equal((await request({changes:operation})).status,503);assert.equal(state().draft_version,1);
 db.exec('DROP TRIGGER fail_receipt');assert.equal((await request({changes:operation})).status,200);assert.equal(state().draft_version,2);
});
