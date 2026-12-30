import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
import {createOperatorAccessWorker} from '../workers/operator-access/index.mjs';

async function ddl(db,path){
 let buf='',trigger=false;
 for(const line of readFileSync(path,'utf8').split(/\r?\n/)){
  const s=line.trim();if(!s||s.startsWith('--'))continue;buf+=s+'\n';
  if(/^CREATE TRIGGER\b/i.test(s))trigger=true;
  if(s.endsWith(';')&&(!trigger||/\bEND;$/i.test(s))){await db.prepare(buf).run();buf='';trigger=false;}
 }assert.equal(buf,'');
}
const digest=async v=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(v))),n=>n.toString(16).padStart(2,'0')).join('');

test('existing scoped operator audit reader distinguishes actual empty history from unavailable D1 result', {timeout:60000},async t=>{
 const mf=new Miniflare(convertV4MiniflareOptions({cf:false,workers:[{name:'fictional-operator-db',modules:true,compatibilityDate:'2026-12-10',script:'export default {fetch(){return new Response()}}',d1Databases:['DB']}]}));
 t.after(()=>mf.dispose());const db=await mf.getD1Database('DB','fictional-operator-db');
 await ddl(db,'workers/operator-access/migrations/0001_operator_access.sql');
 const now=1700000000000,subject='fictional-auditor',cookie='fictional-local-session-only';
 await db.prepare("INSERT INTO operator_subjects(subject,role,active,mfa_enrolled_at,enrolled_by,created_at) VALUES(?,'auditor',1,?,'fixture',?)").bind(subject,now-2000,now-3000).run();
 await db.prepare("INSERT INTO operator_grants(id,subject,action,session_digest,mfa_verified,issued_by,issued_at,expires_at) VALUES('fictional-read',?,'audit.read',?,1,'fixture',?,?)").bind(subject,await digest(cookie),now-1000,now+1000).run();
 const worker=createOperatorAccessWorker({nowFn:()=>now});
 const request=(DB=db,{known=true,withCookie=true}={})=>worker.fetch(new Request('https://operator.internal/audit?subject='+encodeURIComponent(known?subject:'unrelated-fixture'),{headers:withCookie?{cookie:'better-auth.session_token='+cookie}:{}}),{DB});
 const count=async()=>(await db.prepare('SELECT COUNT(*) n FROM operator_audit_log').first()).n;
 let faultReads=0;
 function fault(mode){
  return new Proxy(db,{get(target,key){
   const original=Reflect.get(target,key,target);
   if(key!=='prepare')return typeof original==='function'?original.bind(target):original;
   return sql=>{
    if(!sql.includes('FROM operator_audit_log ORDER BY id DESC LIMIT 100'))return original.call(target,sql);
    return {async all(){
     faultReads++;
     if(mode==='throw')throw Error('fictional audit storage unavailable');
     if(mode==='failed')return {success:false,results:[]};
     if(mode==='missing')return {success:true};
     return {success:true,results:null};
    }};
   };
  }});
 }
 await t.test('actual successful empty is explicit array, not an unavailable estimate',async()=>{
  const result=await request();assert.equal(result.status,200);
  assert.deepEqual(await result.json(),{events:[]});assert.equal(await count(),0);
 });
 await db.batch(Array.from({length:105},(_,i)=>db.prepare("INSERT INTO operator_audit_log(event_type,actor_subject,target_subject,action,reason,recorded_at) VALUES('authorize_allow',?,NULL,'audit.read',?,?)").bind(subject,'fictional-'+i,now-i)));
 await t.test('true populated response retains exact latest100 fields/order and no read mutation',async()=>{
  const result=await request();assert.equal(result.status,200);
  const payload=await result.json();assert.deepEqual(Object.keys(payload),['events']);assert.equal(payload.events.length,100);
  assert.deepEqual(payload.events.map(x=>x.id),Array.from({length:100},(_,i)=>105-i));
  assert.deepEqual(Object.keys(payload.events[0]).sort(),['action','actor_subject','event_type','id','reason','recorded_at','target_subject']);
  assert.equal(await count(),105);
 });
 for(const mode of ['failed','missing','null','throw'])await t.test('explicit '+mode+' audit SELECT failure is 503, never empty history',async()=>{
  const response=await request(fault(mode));assert.equal(response.status,503);
  assert.deepEqual(await response.json(),{error:'operator_audit_unavailable'});
  assert.match(response.headers.get('cache-control'),/private, no-store/);
  assert.equal(await count(),105);
 });
 await t.test('unchanged unauthorized paths do not read the audit result',async()=>{
  const before=faultReads;
  const missing=await request(fault('failed'),{withCookie:false});assert.equal(missing.status,403);
  const denied=await request(fault('failed'),{known:false});assert.equal(denied.status,403);
  assert.equal(faultReads,before);
  // Existing unauthorized grant check records a denial; no new result read.
  assert.equal(await count(),106);
 });
});
