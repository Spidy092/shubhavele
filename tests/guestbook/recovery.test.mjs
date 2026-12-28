import test from 'node:test';
import assert from 'node:assert/strict';
import {fixture} from './harness.mjs';
import {recoverGuestbook} from '../../workers/application/guestbook/recovery.mjs';

test('offline restore replays independent history, survives retries and preserves unrelated wishes',async t=>{
 const {db:source,archive,call}=await fixture(t);
 const {db:restored}=await fixture(t);
 const owner='/api/invitations/a/guestbook',guest='/i/card-a/guestbook';
 const key=()=>crypto.randomUUID();
 await call(owner,{key:key(),enabled:true,generation:1,version:0});
 const {noticeRef}=await call(guest);
 for(const body of ['one','two','keep']){
   const result=await call(guest,{key:key(),version:1,consent:true,body,noticeRef});
   assert.equal(result.status,202);
 }
 for(const table of ['gb_books','gb_messages']){
   for(const row of (await source.prepare('SELECT * FROM '+table).all()).results)
     await restored.prepare('INSERT INTO '+table+' VALUES ('+Object.keys(row).map(()=>'?').join(',')+')').bind(...Object.values(row)).run();
 }
 const rows=(await source.prepare('SELECT id,version FROM gb_messages ORDER BY seq').all()).results;
 for(const {id,version} of rows.slice(0,2))
   assert.equal((await call(owner,{key:key(),version:1,state:'rejected',expected:version,id})).status,200);
 const input={source,archive,restored,pageSize:1};
 await assert.rejects(recoverGuestbook({...input,archive:source}));
 await assert.rejects(recoverGuestbook({...input,archive:{}}));
 const bodies=async db=>(await db.prepare('SELECT body FROM gb_messages ORDER BY seq').all()).results.map(r=>r.body);
 assert.deepEqual(await bodies(restored),['one','two','keep']);
 const first=await recoverGuestbook(input);
 assert.ok(first.archiveCursor>=2);
 assert.deepEqual(await bodies(restored),[null,null,'keep']);
 assert.deepEqual(await recoverGuestbook(input),first);
 assert.deepEqual(await bodies(restored),[null,null,'keep']);
 const cleanup=await recoverGuestbook({...input,now:Date.now()+4000000});
 assert.equal(cleanup.expired,3);
 assert.deepEqual(await bodies(restored),[]);
 assert.deepEqual(await bodies(source),[null,null,'keep']);
});
