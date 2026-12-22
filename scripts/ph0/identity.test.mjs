import { test } from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import worker from '../../studio-source/service/worker.mjs';
const db=new DatabaseSync(':memory:');
for (const migration of ['0001_photo_studio','0002_private_review']) db.exec(readFileSync('studio-source/service/migrations/'+migration+'.sql','utf8'));
db.exec("INSERT INTO photo_studios VALUES('a','Event','refA','alice','op','time'),('b','Event','refB','bob','op','time'); INSERT INTO photo_studio_memberships VALUES('a','alice',1,'op','time'),('b','bob',1,'op','time'),('a','former',0,'op','time'); INSERT INTO photo_clients VALUES ('ca','a','A','time'),('cb','b','B','time');");
const DB={prepare:sql=>({bind:(...args)=>({first:()=>db.prepare(sql).get(...args),all:()=>({results:db.prepare(sql).all(...args)})})})};
function req(key,path='/api/session',bound=true){
 const env={DB,AUTH_ORIGIN:'https://auth.example.test'};
 if(bound)env.IDENTITY={fetch:async request=>{
  if(request.url!=='https://auth.example.test/api/auth/get-session'||request.headers.get('cookie')!=='synthetic='+key)throw Error('contract');
  return Response.json({user:{id:key,emailVerified:key!=='unverified'},session:{userId:key==='wrong'?'another':key,expiresAt:new Date(Date.now()+(key==='expired'?-1:1)*60000).toISOString()}})
 }};
 return worker.fetch(new Request('https://studio.example.test'+path,{headers:key?{Cookie:'synthetic='+key}:{}}),env);
}
for(const key of ['','unverified','wrong','expired'])test('reject '+(key||'missing cookie'),async()=>assert.equal((await req(key)).status,401));
test('binding required',async()=>assert.equal((await req('alice','/api/session',false)).status,401));
test('personal user lacks memberships',async()=>assert.deepEqual((await (await req('personal')).json()).studios,[]));
test('same actor sees only linked studio',async()=>assert.deepEqual((await (await req('alice')).json()).studios.map(s=>s.id),['a']));
test('client isolation across two studios',async()=>{
 for(const [user,studio] of [['alice','a'],['bob','b']]){
  const r=await req(user,'/api/studios/'+studio+'/clients');assert.equal(r.status,200);assert.deepEqual((await r.json()).clients.map(x=>x.id),['c'+studio]);
  assert.equal((await req(user,'/api/studios/'+(studio==='a'?'b':'a')+'/clients')).status,404);
 }
});
test('revoked user denied',async()=>assert.equal((await req('former','/api/studios/a/clients')).status,404));
test('membership is not operator access',async()=>assert.equal((await req('alice','/api/team/studios')).status,403));
