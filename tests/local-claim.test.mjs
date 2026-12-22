import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFileSync} from 'node:fs';
import {DatabaseSync} from 'node:sqlite';
import {createApp} from '../workers/application/index.mjs';
const origin='https://fixture.invalid', endpoint='/api/invitations/claim-local';
const a={id:'owner-a',emailVerified:true}, b={id:'owner-b',emailVerified:true}, c={id:'owner-c',emailVerified:false};
const initial={templateId:'naadu',title:'ಮನೆಗೆ ಸ್ವಾಗತ',sections:[{id:'one',type:'text',title:'Hidden rehearsal',enabled:false}]};
const payload={templateId:'naadu',localDraftId:'9ccc4a33-1285-46d7-b5d6-cc1ccc501234',expectedOwnerId:a.id,draft:initial};
async function fixture(fn){
 const db=new DatabaseSync(':memory:');
 try{
  db.exec(readFileSync(new URL('../workers/application/migrations/0002_invitations.sql',import.meta.url),'utf8'));
  const app=createApp({getIdentity:async r=>({a,b,c})[r.headers.get('cookie')]});
  const env={APP_ORIGIN:origin,APP_ENV:'development',DB:{prepare(sql){const q=db.prepare(sql);return {bind(...v){return {first:async()=>q.get(...v)??null,run:async()=>({meta:{changes:Number(q.run(...v).changes)}})};}};}}};
  const call=(opts={})=>{const {path=endpoint,who='a',method='POST',body=payload}=opts;return app.fetch(new Request(origin+path,{method,headers:{Cookie:who,Origin:origin,'Content-Type':'application/json'},body:method==='GET'?undefined:JSON.stringify(body)}),env);};
  await fn(call,db);
 }finally{db.close();}
}
test('concurrent claims and lost-response retry save once and cannot overwrite later edits',()=>fixture(async(call,db)=>{
 const replies=await Promise.all([call(),call()]);
 assert.deepEqual(replies.map(x=>x.status).sort(),[200,201]);await replies[0].body.cancel();
 const first=await replies[1].json();assert.equal(first.draft.title,initial.title);assert.equal(first.draft.sections[0].enabled,false);
 const replay=await call();assert.equal(replay.status,200);assert.deepEqual(await replay.json(),first);
 const edited=await call({path:'/api/invitations/'+first.id,method:'PUT',body:{version:1,draft:{...first.draft,title:'Edited in the account'}}});
 assert.equal(edited.status,200);assert.equal((await (await call()).json()).draft.title,'Edited in the account');
 assert.equal(db.prepare('select count(*) as n from invitations').get().n,1);
 for(const table of ['revisions','preview_grants','media'])assert.equal(db.prepare('select count(*) as n from '+table).get().n,0);
}));
test('the account must match the verified session; incomplete or unsupported drafts are not imported',()=>fixture(async(call,db)=>{
 assert.equal((await call({who:''})).status,401);
 assert.equal((await call({who:'c',body:{...payload,expectedOwnerId:c.id}})).status,403);
 assert.equal((await call({who:'b'})).status,409);
 for(const draft of [{...initial,title:''},{...initial,coverImageAssetId:'synthetic-media'},{...initial,templateId:'classic-ivory'}]){
  assert.equal((await call({body:{...payload,draft}})).status,400);
 }
 assert.equal(db.prepare('select count(*) as n from invitations').get().n,0);
}));
