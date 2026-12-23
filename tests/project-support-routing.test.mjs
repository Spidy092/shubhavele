import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {ProjectSupportRouter} from '../tools/rehearsal/project-support-routing.mjs';
const q={tenant:1,project:2},ref='CASE-AB0001',req={...q,reference:ref,topic:'hosting',expectedPolicy:17,command:5};
const denied={status:'unavailable'};
function setup(t){
 const dir=mkdtempSync(join(tmpdir(),'case-route-demo-')),file=join(dir,'r.db'),now=123456;
 const state={active:true,topics:['hosting','creative','privacy'],mapping:[{topic:'hosting',destination:'platform'},{topic:'creative',destination:'studio'},{topic:'privacy',destination:'studio'},{topic:'billing',destination:'platform'}],version:17};
 const authorize=(session,c)=>session==='scope-verified'&&state.active&&c.tenant===1&&c.project===2?{actor:5,id:7,tenant:1,project:2,reference:ref,action:c.action,until:now+5,topics:state.topics}:null;
 const cfg={file,authorize,resolvePolicy:()=>({...q,version:state.version,routes:state.mapping}),clock:()=>now};
 const a=new ProjectSupportRouter(cfg),db=new DatabaseSync(file);
 db.prepare('INSERT INTO support_fixture_assigned VALUES(1,1,2,?),(2,1,3,?),(3,2,2,?)').run(ref,ref,ref);
 t.after(()=>{a.close();db.close();rmSync(dir,{recursive:true,force:true})});
 return {a,db,state,cfg};
}
test('view only explicitly assigned topics with their offered destinations, no automatic contact, names or transport',t=>{
 const {a,state,db}=setup(t);const r=a.options('scope-verified',q);
 assert.deepEqual(r,{status:'available',version:17,options:state.mapping.slice(0,3)});
 assert.deepEqual(a.options('scope-verified',{...q,tenant:2}),denied);
 assert.deepEqual(a.options('unrelated',q),denied);
 assert.equal(db.prepare('SELECT count(*) n FROM support_fixture_route').get().n,0);
});
test('exact receipt per authorized person/project/case; wrong scope, topic, free-form data or unassigned reference cannot be routed',t=>{
 const {a,db,state,cfg}=setup(t);const s='scope-verified',ok={status:'recorded',topic:'hosting',destination:'platform',version:17};
 assert.deepEqual(a.route(s,req),ok);const b=new ProjectSupportRouter(cfg);
 try{assert.deepEqual(b.route(s,req),ok);}finally{b.close();}
 for(const args of [{...req,tenant:2},{...req,project:3},{...req,reference:'CASE-MISS00'},{...req,topic:'billing'},{...req,url:'private'}])assert.deepEqual(a.route(s,args),denied);
 assert.deepEqual(a.route(s,{...req,topic:'creative'}),{status:'conflict'});
 state.active=false;assert.deepEqual(a.route(s,req),denied);
 const rows=db.prepare('SELECT topic,destination,actor,grant_id,created_at FROM support_fixture_route').all();
 assert.equal(rows.length,1);assert.deepEqual({...rows[0]},{topic:'hosting',destination:'platform',actor:5,grant_id:7,created_at:123456});
});
test('different offer/version shows its new mapping only after refresh, no silent retarget of an earlier request',t=>{
 const {a,state,db}=setup(t);const s='scope-verified';a.route(s,req);state.version=18;state.mapping[0].destination='studio';
 assert.deepEqual(a.route(s,req),{status:'policy-changed'});
 assert.deepEqual(a.route(s,{...req,expectedPolicy:18}),{status:'conflict'});
 assert.deepEqual(a.route(s,{...req,expectedPolicy:18,command:6}),{status:'recorded',version:18,topic:'hosting',destination:'studio'});
 assert.deepEqual(db.prepare('SELECT destination FROM support_fixture_route ORDER BY id').all().map(x=>x.destination),['platform','studio']);
});
test('no default policy or inferred responsible party: fail closed on bad mappings and external policy errors',t=>{
 const {a,state,cfg}=setup(t);const s='scope-verified';
 state.mapping=[{topic:'privacy',destination:'studio'},{topic:'privacy',destination:'platform'}];
 assert.deepEqual(a.options(s,q),denied);state.mapping=[{topic:'wrong-match',destination:'real-person@example.com'}];assert.deepEqual(a.options(s,q),denied);
 const rows=[{}, {...cfg,authorize:()=>{throw Error('hidden-secret')}},{...cfg,resolvePolicy:()=>null}];
 for(const conf of rows){const c=new ProjectSupportRouter({file:cfg.file,...conf});try{assert.deepEqual(c.route(s,req),denied);}finally{c.close();}}
});

test('wrong-match and removal requests can reach the explicitly assigned Studio desk without sending a photo, guest or private note',t=>{
 const {a,state,db}=setup(t);
 state.topics=['wrong-match','removal']; state.mapping=state.topics.map(topic=>({topic,destination:'studio'}));
 assert.deepEqual(a.options('scope-verified',q).options,state.mapping);
 for(const [i,topic] of state.topics.entries()){
   const v={...req,topic,command:31+i};
   assert.deepEqual(a.route('scope-verified',{...v,guest:'do not store'}),denied);
   assert.equal(a.route('scope-verified',v).destination,'studio');
 }
 assert.deepEqual(db.prepare('SELECT topic FROM support_fixture_route ORDER BY id').all().map(x=>x.topic),state.topics);
});
