import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
import {readCurrentOwnerProjectRelationContext} from '../project-relation-context.mjs';
const NOW=1800000000000;
const unavailable={ok:false,reason:'unavailable'};
test('actual existing core Studio records yield only the exact current owner-directory tuple, with no data changes',{timeout:60000},async t=>{
 const mf=new Miniflare(convertV4MiniflareOptions({host:'127.0.0.1',workers:[
  {name:'project-tuple-data-only',compatibilityDate:'2026-12-01',modules:true,d1Databases:['DB'],
   outboundService:'offline',script:'export default {fetch(){return new Response("unavailable",{status:405})}}'},
  {name:'offline',compatibilityDate:'2026-12-01',modules:true,script:'export default {fetch(){return new Response("offline",{status:503})}}'}]}));
 t.after(()=>mf.dispose());
 const db=await mf.getD1Database('DB','project-tuple-data-only');
 const sql=await readFile(new URL('../migrations/0001_photo_studio.sql',import.meta.url),'utf8');
 // Precisely four existing core metadata table declarations. No activation,
 // grant/authority route, full migration, gallery or proof operation.
 for(const name of ['photo_studios','photo_studio_memberships','photo_clients','photo_projects']){
  const defs=[...sql.matchAll(new RegExp('^CREATE TABLE '+name+' \\([\\s\\S]*?^\\);','gm'))];
  assert.equal(defs.length,1);await db.prepare(defs[0][0]).run();
 }
 const put=(sql,...args)=>db.prepare(sql).bind(...args).run();
 const date='2000-01-01T00:00:00Z';
 for(const s of ['a','b','inactive','missing']){
  // Purely fictional inert records imported into disposable metadata schema.
  const owner='fictional-owner-'+s;
  await put('INSERT INTO photo_studios VALUES(?,?,?,?,?,?)',s,'Same studio name','fixture-'+s,owner,'fixture',date);
  if(s!=='missing')await put('INSERT INTO photo_studio_memberships VALUES(?,?,?,?,?)',s,owner,s==='inactive'?0:1,'fixture',date);
  for(const n of ['one','two']){
   await put('INSERT INTO photo_clients VALUES(?,?,?,?)',s+'-client-'+n,s,'Same client name',date);
   await put('INSERT INTO photo_projects VALUES(?,?,?,?,?)',s+'-project-'+n,s,s+'-client-'+n,'Same project name',date);
  }
 }
 await put('INSERT INTO photo_studio_memberships VALUES(?,?,?,?,?)','a','fictional-staff',1,'fixture',date);
 const all=async()=>{
  const out={};for(const table of ['photo_studios','photo_studio_memberships','photo_clients','photo_projects'])out[table]=(await db.prepare('SELECT * FROM '+table).all()).results;return out;
 };
 const before=await all();
 const scope=(s,n='one')=>({verifiedOwnerSubject:'fictional-owner-'+s,studioId:s,clientId:s+'-client-'+n,projectId:s+'-project-'+n});
 const read=input=>readCurrentOwnerProjectRelationContext(db,input,NOW);
 assert.deepEqual(await read(scope('a')),{ok:true,studioId:'a',clientId:'a-client-one',projectId:'a-project-one',scopeKind:'owner-directory-record',observedAt:NOW});
 assert.deepEqual(await read(scope('a','two')),{ok:true,studioId:'a',clientId:'a-client-two',projectId:'a-project-two',scopeKind:'owner-directory-record',observedAt:NOW});
 assert.deepEqual(await read(scope('b')),{ok:true,studioId:'b',clientId:'b-client-one',projectId:'b-project-one',scopeKind:'owner-directory-record',observedAt:NOW});
 for(const value of [
  {...scope('a'),clientId:'a-client-two'}, {...scope('a'),clientId:'b-client-one'},
  {...scope('a'),projectId:'b-project-one'}, {...scope('a'),studioId:'b'},
  {...scope('a'),verifiedOwnerSubject:'fictional-owner-b'}, {...scope('a'),verifiedOwnerSubject:'fictional-staff'},
  scope('inactive'),scope('missing'),{...scope('a'),projectId:'nonexistent'},
  {...scope('a'),clientId:''},{...scope('a'),studioId:' a'},{...scope('a'),verifiedOwnerSubject:'\u0000bad'},
  {studioId:'a',clientId:'a-client-one',projectId:'a-project-one'},null,
 ])assert.deepEqual(await read(value),unavailable);
 assert.deepEqual(await readCurrentOwnerProjectRelationContext(db,scope('a'),NaN),unavailable);
 assert.deepEqual(await all(),before);
 assert.equal((await db.prepare("SELECT count(*) AS n FROM sqlite_master WHERE type='trigger'").first()).n,0);
});
