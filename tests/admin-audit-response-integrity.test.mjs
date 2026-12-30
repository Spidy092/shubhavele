import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
import {createOperatorAccessWorker} from '../workers/operator-access/index.mjs';

// Exercise the exact existing two legacy audit route bodies and their actual
// scoped service authorization in a disposable fixture. The outer Cloudflare
// Access JWT and native-owner route selection are intentionally not mounted.
const source=readFileSync(new URL('../workers/application/admin.mjs',import.meta.url),'utf8');
const piece=(start,end)=>{
 const i=source.indexOf(start),j=source.indexOf(end,i);
 assert.ok(i>=0&&j>i,start);return source.slice(i,j);
};
const dispatch=new Function(
 piece('const escapeHtml','export function superAdminEnabled')+
 piece('export async function authorizeOperator','async function readSummary').replace('export ','')+
 piece('function renderAuditHtml','// Native Better Auth')+
 '\nreturn async (request,env,user)=>{const path=new URL(request.url).pathname;const read=[\'GET\',\'HEAD\'].includes(request.method);const wantsHtml=(request.headers.get(\'accept\')||\'\').includes(\'text/html\');'+
 piece("  if (path === '/admin/audit'","  if (path === '/api/super-admin/summary')")+
 piece("  if (path === '/api/super-admin/audit')","  if (path === '/api/super-admin/operators/revoke')")+
 '\n};'
)();
async function ddl(db,path){let buf='',trigger=false;for(const line of readFileSync(path,'utf8').split(/\r?\n/)){
 const s=line.trim();if(!s||s.startsWith('--'))continue;buf+=s+'\n';if(/^CREATE TRIGGER\b/i.test(s))trigger=true;
 if(s.endsWith(';')&&(!trigger||/\bEND;$/i.test(s))){await db.prepare(buf).run();buf='';trigger=false;}
 }assert.equal(buf,'');}
const digest=async v=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(v))),n=>n.toString(16).padStart(2,'0')).join('');
const correctEvent={id:1,event_type:'authorize_allow',actor_subject:'fictional-auditor',target_subject:null,action:'audit.read',reason:'fictional reason',recorded_at:1700000000000};
const malformed={
 missing:()=>Response.json({}),
 null:()=>Response.json({events:null}),
 wrong:()=>Response.json({events:{}}),
 invalidJson:()=>new Response('{',{status:200,headers:{'content-type':'application/json'}}),
 extra:()=>Response.json({events:[],unexpected:'fictional-extra-private-marker'}),
 invalidRow:()=>Response.json({events:[{...correctEvent,unexpected:'fictional-extra-private-marker'}]}),
 missingRow:()=>Response.json({events:[{id:1,event_type:'authorize_allow'}]}),
 oversized:()=>Response.json({events:Array(101).fill(correctEvent)}),
 unavailable:()=>Response.json({error:'operator_audit_unavailable'},{status:503})
};
test('existing scoped Admin audit routes distinguish authentic history from malformed/unavailable service response',{timeout:60000},async t=>{
 const mf=new Miniflare(convertV4MiniflareOptions({cf:false,workers:[{name:'fictional-audit-consumer',modules:true,compatibilityDate:'2026-12-10',script:'export default {fetch(){return new Response()}}',d1Databases:['DB']}]}));
 t.after(()=>mf.dispose());const DB=await mf.getD1Database('DB','fictional-audit-consumer');
 await ddl(DB,'workers/operator-access/migrations/0001_operator_access.sql');
 const now=Date.now(),owner='fictional-auditor',cookie='fictional-local-audit-read-session';
 await DB.prepare("INSERT INTO operator_subjects(subject,role,active,mfa_enrolled_at,enrolled_by,created_at) VALUES(?,'auditor',1,?,'fixture',?)").bind(owner,now-2000,now-3000).run();
 await DB.prepare("INSERT INTO operator_grants(id,subject,action,session_digest,mfa_verified,issued_by,issued_at,expires_at) VALUES('fictional-grant',?,'audit.read',?,1,'fixture',?,?)").bind(owner,await digest(cookie),now-1000,now+60000).run();
 const worker=createOperatorAccessWorker(),origin='https://fictional.invalid';
 let auditReads=0;
 const get=(html,mode='native',user={id:owner,emailVerified:true})=>dispatch(new Request(origin+(html?'/admin/audit/':'/api/super-admin/audit'),{headers:{accept:html?'text/html':'application/json',cookie:'better-auth.session_token='+cookie}}),{
  APP_ORIGIN:origin,OPERATOR_ACCESS:{async fetch(request){
   if(new URL(request.url).pathname==='/audit'){
    auditReads++;
    if(mode==='empty')return Response.json({events:[]});
    if(Object.hasOwn(malformed,mode))return malformed[mode]();
   }
   return worker.fetch(request,{DB});
  }}
 },user);
 await t.test('actual granted producer history and legitimate explicit empty remain truthful',async()=>{
  const html=await get(true);assert.equal(html.status,200);const text=await html.text();
  assert.match(text,/Operator audit log/);assert.match(text,/grant_verified/);assert.doesNotMatch(text,/No audit entries recorded/);
  const api=await get(false);assert.equal(api.status,200);const payload=await api.json();
  assert.deepEqual(Object.keys(payload),['events']);assert.ok(payload.events.length>=2);
  assert.deepEqual(Object.keys(payload.events[0]).sort(),['action','actor_subject','event_type','id','reason','recorded_at','target_subject']);
  const empty=await get(true,'empty');assert.equal(empty.status,200);assert.match(await empty.text(),/No audit entries recorded/);
 });
 for(const mode of Object.keys(malformed))await t.test(mode+' service response never renders false empty or forwards unknown data',async()=>{
  const html=await get(true,mode);assert.equal(html.status,503);const text=await html.text();
  assert.match(text,/Audit history unavailable/);assert.doesNotMatch(text,/No audit entries recorded|fictional-extra-private-marker/);
  assert.match(html.headers.get('cache-control'),/private, no-store/);
  const api=await get(false,mode);assert.equal(api.status,503);assert.deepEqual(await api.json(),{error:'operator_service_unavailable'});
 });
 await t.test('unchanged missing scope denies before audit data fetch',async()=>{
  const before=auditReads;
  const denied=await get(true,'extra',{id:'unrelated-fixture',emailVerified:true});assert.equal(denied.status,403);
  assert.doesNotMatch(await denied.text(),/fictional-extra-private-marker|grant_verified/);assert.equal(auditReads,before);
 });
});
