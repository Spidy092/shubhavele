import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
import {makeInvitationPasswordVerifier,handleControlledInvitation,resolveControlledInvitationAuthority} from '../workers/delivery/optional/private-invitation/entry.mjs';

const base='https://invitation-fixture.example.invalid',a='synthetic-site-a_001',b='synthetic-site-b_002',c='synthetic-link-c_003',d='synthetic-short-d_004';
const pass='Synthetic long invitation passphrase 34!';
const calendarAsset='fixturecalendar',calendarDate='2030-01-02',calendarStart='20300102T040000Z';
const calendar=['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//Fictional fixture//EN','BEGIN:VEVENT','UID:fictional-calendar-fixture@example.invalid','DTSTAMP:20291231T000000Z','DTSTART:'+calendarStart,'SUMMARY:Fictional invitation event','END:VEVENT','END:VCALENDAR',''].join('\r\n');
const table='controlled_invitation_access';
const source='workers/delivery/optional/private-invitation/';
const exec=(db,q,...args)=>db.prepare(q).bind(...args).run();
const first=(db,q,...args)=>db.prepare(q).bind(...args).first();
async function migrate(db){
 let buf='',trigger=false;
 for(const line of (await fs.readFile(source+'0001.sql','utf8')).split(/\r?\n/)){
  const s=line.trim();if(!s||s.startsWith('--'))continue;
  buf+=line+'\n';if(/^CREATE TRIGGER\b/i.test(s))trigger=true;
  if(s.endsWith(';')&&(!trigger||/\bEND;$/i.test(s))){await db.prepare(buf).run();buf='';trigger=false;}
 }assert.equal(buf,'');
}
test('optional private invitation uses native password verification, access revocation, scoped proof and fail-closed delivery',async t=>{
 const bindings={PRIVATE_INVITATION_ACCESS:'enabled',PRIVATE_INVITATION_POLICY_APPROVED:'true',PRIVATE_INVITATION_ORIGIN:base,
 PRIVATE_INVITATION_RATE_KEY:'synthetic-fixture-dedicated-rate-key-only',PRIVATE_INVITATION_RATE_WINDOW_MS:'600000',PRIVATE_INVITATION_RATE_PER_CLIENT:'2',PRIVATE_INVITATION_RATE_PER_SITE:'20'};
 const script=await fs.readFile(source+'entry.mjs','utf8');
 const mf=new Miniflare(convertV4MiniflareOptions({workers:[{name:'privacy',modules:true,compatibilityDate:'2026-12-10',script,bindings,d1Databases:['INVITATION_ACCESS_DB'],r2Buckets:['PUBLISHED_HTML','CONTROLLED_INVITATION_MEDIA']}]}));t.after(()=>mf.dispose());
 const db=await mf.getD1Database('INVITATION_ACCESS_DB','privacy'),html=await mf.getR2Bucket('PUBLISHED_HTML','privacy'),media=await mf.getR2Bucket('CONTROLLED_INVITATION_MEDIA','privacy');
 await migrate(db);
 const verifier=await makeInvitationPasswordVerifier(pass),verifierB=await makeInvitationPasswordVerifier(pass);
 assert.notEqual(verifier.passwordSalt,verifierB.passwordSalt);assert.notEqual(verifier.passwordHash,verifierB.passwordHash);
 const write=async(id,mode,generation=1,vr=verifier,ttl=120000,expiry=Date.now()+3600000)=>exec(db,`INSERT INTO ${table}(public_id,access_revision,publication_generation,mode,expires_ms,password_salt,password_hash,session_ttl_ms,updated_by)
 VALUES(?,1,?,?,?,?,?,?,?)`,id,generation,mode,expiry,mode==='password'?vr.passwordSalt:null,mode==='password'?vr.passwordHash:null,mode==='password'?ttl:null,'synthetic-operator');
 const publish=async(id,generation=1)=>html.put('live/'+id+'/index.html','<html><title>Confidential '+id+'</title><meta property="og:title" content="Secret couple"><p>Private body</p>'+(id===a&&generation===1?'<p>'+calendarDate+'</p><a href="/i/'+a+'/assets/'+calendarAsset+'">Add to calendar</a>':'')+'</html>',{customMetadata:{kind:'live',publicId:id,generation:String(generation),expiresAt:String(Date.now()+3600000)}});
 await write(a,'password');await write(b,'password',1,verifierB);await write(c,'link');await write(d,'password',1,verifier,50);
 for(const id of [a,b,c,d])await publish(id);
 const asset='samplepic';await media.put('live/'+a+'/1/assets/'+asset,new Uint8Array([1,2,3]),{customMetadata:{kind:'guest-media',publicId:a,generation:'1',assetId:asset},httpMetadata:{contentType:'image/png'}});
 await media.put('live/'+a+'/1/assets/'+calendarAsset,calendar,{customMetadata:{kind:'guest-media',publicId:a,generation:'1',assetId:calendarAsset},httpMetadata:{contentType:'text/calendar'}});
 const calendarPath='/i/'+a+'/assets/'+calendarAsset;
 const assertCalendarUnavailable=async response=>{
  assert.equal(response.status,404);
  assert.equal(response.headers.get('content-disposition'),null);
  assert.match(response.headers.get('cache-control'),/no-store/);
  const body=await response.text();
  assert.ok(!body.includes(calendarStart)&&!body.includes(calendarDate)&&!body.includes('BEGIN:VCALENDAR'));
 };
 const call=(path,opts={})=>mf.dispatchFetch(base+path,opts);
 const login=(id,p=pass,ip='192.0.2.10',origin=base)=>call('/i/'+id+'/access',{method:'POST',headers:{origin,'content-type':'application/x-www-form-urlencoded','cf-connecting-ip':ip},body:new URLSearchParams({password:p}),redirect:'manual'});
 const cookie=resp=>resp.headers.get('set-cookie').split(';')[0];
 let auth;
 await t.test('locked invitation returns neutral page; old ETag, HEAD/range, provider host and unrelated assets cannot reveal secrets',async()=>{
  const locked=await call('/i/'+a+'/',{headers:{'if-none-match':'*','range':'bytes=0-100'}});
  assert.equal(locked.status,200);assert.match(await locked.text(),/Enter the invitation password/);assert.doesNotMatch(await (await call('/i/'+a+'/')).text(),/Secret couple|Confidential|Private body/);
  assert.match(locked.headers.get('cache-control'),/no-store/);assert.equal(locked.headers.get('etag'),null);
  const head=await call('/i/'+a+'/',{method:'HEAD'});assert.equal(await head.text(),'');
  assert.equal((await call('/i/'+a+'/assets/'+asset)).status,404);
  const neutral=await (await call('/i/'+a+'/')).text();
  assert.ok(!neutral.includes(calendarDate)&&!neutral.includes(calendarAsset)&&!neutral.includes('Add to calendar'));
  await assertCalendarUnavailable(await call(calendarPath));
  await assertCalendarUnavailable(await call(calendarPath,{method:'HEAD'}));
  assert.equal((await call('/i/'+a+'/?password=secret')).status,404);
  assert.equal((await call('/i/'+a+'/guest-photos')).status,404);
  assert.equal((await call('/live/'+a+'/index.html')).status,404);
  assert.equal((await mf.dispatchFetch('https://alternate-fixture.example.invalid/i/'+a+'/')).status,404);
  const off={...bindings,PRIVATE_INVITATION_ACCESS:'disabled',INVITATION_ACCESS_DB:db,PUBLISHED_HTML:html,CONTROLLED_INVITATION_MEDIA:media};
  assert.equal((await handleControlledInvitation(new Request(base+'/i/'+a+'/'),off)).status,404);
  await assertCalendarUnavailable(await handleControlledInvitation(new Request(base+calendarPath),off));
  await assertCalendarUnavailable(await handleControlledInvitation(new Request(base+calendarPath),{...off,PRIVATE_INVITATION_ACCESS:'enabled',PRIVATE_INVITATION_POLICY_APPROVED:undefined}));
 });
 await t.test('cross-origin login denied, password never returned or recorded, native correct password mints scoped secure opaque cookie',async()=>{
  assert.equal((await login(a,pass,'192.0.2.11','https://cross-site.example.invalid')).status,404);
  assert.equal((await login(a,'Incorrect synthetic password 1','192.0.2.12')).status,404);
  const r=await login(a);assert.equal(r.status,303,await r.clone().text());
  const set=r.headers.get('set-cookie');assert.match(set,/Secure; HttpOnly; SameSite=Lax/);assert.match(set,new RegExp('Path=/i/'+a+'/'));assert.doesNotMatch(set,/Domain=|Max-Age=/i);
  assert.equal(r.headers.get('location'),'/i/'+a+'/');assert.doesNotMatch(await r.text(),/password|Synthetic/);
  auth=cookie(r);const raw=auth.split('=')[1];
  const s=await first(db,'SELECT token_digest,public_id FROM controlled_invitation_sessions WHERE public_id=?',a);
  assert.equal(s.public_id,a);assert.match(s.token_digest,/^[0-9a-f]{64}$/);assert.notEqual(s.token_digest,raw);
  assert.equal((await first(db,'SELECT count(*) n FROM controlled_invitation_login_attempts')).n,2);
  assert.equal(JSON.stringify((await db.prepare('SELECT * FROM controlled_invitation_login_attempts').all()).results).includes('192.0.2.'),false);
 });
 await t.test('cookie is exact-site scoped, private metadata/cache headers, exact approved derivative only and no guest-photo access',async()=>{
  const r=await call('/i/'+a+'/',{headers:{cookie:auth,'if-none-match':'*','range':'bytes=0-1'}});
  assert.equal(r.status,200);assert.match(await r.text(),/Secret couple/);assert.match(r.headers.get('cache-control'),/private, no-store/);assert.equal(r.headers.get('etag'),null);
  assert.equal((await call('/i/'+b+'/',{headers:{cookie:auth.replace(a,b)}})).status,200);
  assert.doesNotMatch(await (await call('/i/'+b+'/',{headers:{cookie:auth.replace(a,b)}})).text(),/Secret couple|Confidential/);
  assert.doesNotMatch(await (await call('/i/'+a+'/',{headers:{cookie:auth+'; '+auth}})).text(),/Secret couple|Confidential/);
  const unlocked=await (await call('/i/'+a+'/',{headers:{cookie:auth}})).text();
  assert.ok(unlocked.includes(calendarDate)&&unlocked.includes(calendarPath));
  const download=await call(calendarPath,{headers:{cookie:auth}});
  assert.equal(download.status,200);
  assert.equal(download.headers.get('content-type'),'text/calendar');
  assert.equal(download.headers.get('content-disposition'),'attachment; filename="invitation.ics"');
  assert.match(download.headers.get('cache-control'),/private, no-store/);
  assert.deepEqual(new Uint8Array(await download.arrayBuffer()),new TextEncoder().encode(calendar));
  const headCalendar=await call(calendarPath,{method:'HEAD',headers:{cookie:auth}});
  assert.equal(headCalendar.status,200);assert.equal(await headCalendar.text(),'');
  assert.equal(headCalendar.headers.get('content-disposition'),'attachment; filename="invitation.ics"');
  const picture=await call('/i/'+a+'/assets/'+asset,{headers:{cookie:auth}});assert.equal(picture.status,200);assert.deepEqual([...new Uint8Array(await picture.arrayBuffer())],[1,2,3]);
  assert.equal((await call('/i/'+b+'/assets/'+asset,{headers:{cookie:auth}})).status,404);
  assert.equal((await call('/api/events/guest/photo',{headers:{cookie:auth}})).status,404);
  const e={...bindings,INVITATION_ACCESS_DB:db,PUBLISHED_HTML:html,CONTROLLED_INVITATION_MEDIA:media};
  const resolve=(path,id=a,generation=1)=>resolveControlledInvitationAuthority(new Request(base+path,{headers:{cookie:auth}}),e,id,generation);
  assert.deepEqual(await resolve('/i/'+a+'/rsvp/'),{publicId:a,accessRevision:1,publicationGeneration:1,mode:'password'});
  assert.equal(await resolve('/api/rsvp/'),null);assert.equal(await resolve('/i/'+b+'/rsvp/'),null);assert.equal(await resolve('/i/'+a+'/rsvp/',a,2),null);

  assert.equal((await call('/i/'+a+'/assets/'+asset,{headers:{cookie:auth},method:'HEAD'})).status,200);
 });
 await t.test('distributed D1 attempt gate limits wrong passwords, and short approved session expires on database time',async()=>{
  assert.equal((await login(b,'Incorrect synthetic password 1','192.0.2.50')).status,404);
  assert.equal((await login(b,'Incorrect synthetic password 2','192.0.2.50')).status,404);
  assert.equal((await login(b,pass,'192.0.2.50')).status,429);
  const short=await login(d,pass,'192.0.2.51');assert.equal(short.status,303);
  await new Promise(r=>setTimeout(r,100));
  const expired=await call('/i/'+d+'/',{headers:{cookie:cookie(short)}});
  assert.doesNotMatch(await expired.text(),/Secret couple|Confidential/);
  assert.equal((await first(db,'SELECT count(*) n FROM controlled_invitation_sessions WHERE public_id=? AND expires_ms<=CAST(unixepoch(\'subsec\')*1000 AS INTEGER)',d)).n,1);
  const race=await Promise.all([1,2,3].map(()=>login(b,'Incorrect synthetic password 3','192.0.2.52')));assert.deepEqual(race.map(r=>r.status).sort(),[404,404,429]);
 });
 await t.test('link-to-password transition closes previously controlled bytes, revoked session denies, stale R2 generation and unpublish cannot reopen',async()=>{
  const raw=await call('/i/'+c+'/');assert.match(await raw.text(),/Secret couple/);assert.match(raw.headers.get('cache-control'),/no-store/);
  await exec(db,`UPDATE ${table} SET access_revision=2,mode='password',password_salt=?,password_hash=?,session_ttl_ms=120000 WHERE public_id=?`,verifier.passwordSalt,verifier.passwordHash,c);
  assert.doesNotMatch(await (await call('/i/'+c+'/',{headers:{'if-none-match':'*'}})).text(),/Secret couple/);
  await exec(db,'UPDATE controlled_invitation_sessions SET revoked_ms=CAST(unixepoch(\'subsec\')*1000 AS INTEGER) WHERE public_id=?',a);
  assert.doesNotMatch(await (await call('/i/'+a+'/',{headers:{cookie:auth}})).text(),/Secret couple/);
  await assertCalendarUnavailable(await call(calendarPath,{headers:{cookie:auth}}));
  await assert.rejects(exec(db,'UPDATE controlled_invitation_sessions SET revoked_ms=NULL WHERE public_id=?',a),/cannot be reactivated/);
  const fresh=await login(a,pass,'192.0.2.61');assert.equal(fresh.status,303);
  await exec(db,`UPDATE ${table} SET access_revision=2,publication_generation=2 WHERE public_id=?`,a);
  assert.doesNotMatch(await (await call('/i/'+a+'/',{headers:{cookie:cookie(fresh)}})).text(),/Secret couple/);
  const newCookie=await login(a,pass,'192.0.2.62');assert.equal(newCookie.status,303);
  assert.equal((await call('/i/'+a+'/',{headers:{cookie:cookie(newCookie)}})).status,404); // still old generation object
  await publish(a,2);assert.match(await (await call('/i/'+a+'/',{headers:{cookie:cookie(newCookie)}})).text(),/Secret couple/);
  assert.equal((await call('/i/'+a+'/assets/'+asset,{headers:{cookie:cookie(newCookie)}})).status,404);
  await assertCalendarUnavailable(await call(calendarPath,{headers:{cookie:cookie(newCookie)}}));
  await exec(db,`UPDATE ${table} SET access_revision=3,mode='unpublished',password_salt=NULL,password_hash=NULL,session_ttl_ms=NULL WHERE public_id=?`,a);
  assert.equal((await call('/i/'+a+'/',{headers:{cookie:cookie(newCookie)}})).status,404);
  await assert.rejects(exec(db,`UPDATE ${table} SET access_revision=4,mode='link' WHERE public_id=?`,a),/Stale access/);
  await assert.rejects(exec(db,'DELETE FROM controlled_invitation_access_events WHERE public_id=?',a),/immutable/);
 });
 await t.test('revocation while fetching R2 cancels response and never sends the previous private bytes',async()=>{
  const r=await login(c,pass,'192.0.2.71');assert.equal(r.status,303);
  const delayed={get:async key=>{const obj=await html.get(key);
    await exec(db,`UPDATE ${table} SET access_revision=3,mode='unpublished',password_salt=NULL,password_hash=NULL,session_ttl_ms=NULL WHERE public_id=?`,c);return obj}};
  const read=await handleControlledInvitation(new Request(base+'/i/'+c+'/',{headers:{cookie:cookie(r)}}),{...bindings,INVITATION_ACCESS_DB:db,PUBLISHED_HTML:delayed,CONTROLLED_INVITATION_MEDIA:media});
  assert.equal(read.status,404);assert.doesNotMatch(await read.text(),/Secret couple|Confidential/);
 });
});
