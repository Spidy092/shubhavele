import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {test} from 'node:test';
import {build} from 'esbuild';
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
import {readAuthEmail} from '../workers/application/auth-email.mjs';

const origin='https://localhost:8788';
const root=fileURLToPath(new URL('..',import.meta.url));
test('ordinary native Naadu owner save validates newly incomplete event timing without rewriting inherited data',{timeout:90000},async t=>{
 const bindings={APP_ORIGIN:origin,APP_ENV:'development',AUTH_LOCAL_DEV:'true',AUTH_EMAIL_MODE:'capture',
  BETTER_AUTH_SECRET:randomBytes(36).toString('hex'),AUTH_EMAIL_OUTBOX_KEY:randomBytes(36).toString('hex')};
 const {outputFiles}=await build({stdin:{contents:"export {default} from './workers/application/index.mjs';",resolveDir:root},
  bundle:true,write:false,platform:'browser',format:'esm',conditions:['workerd','worker','module'],external:['node:*','cloudflare:*']});
 const outside=[];
 const runtime=new Miniflare(convertV4MiniflareOptions({workers:[
  {name:'app-fixture',compatibilityDate:'2026-12-10',compatibilityFlags:['nodejs_compat'],
   modules:[{type:'ESModule',path:'application.mjs',contents:outputFiles[0].text}],bindings,d1Databases:['DB'],
   r2Buckets:{DRAFTS:'owned',PUBLISHED_HTML:'live',PUBLIC_ASSETS:'assets'},outboundService:'no-egress'},
  {name:'no-egress',compatibilityDate:'2026-12-10',modules:true,
   script:'export default {fetch(request,env){return env.RECORD.fetch(request)}}',
   serviceBindings:{RECORD(request){outside.push(new URL(request.url).hostname);return new Response(null,{status:502});}}}
 ]}));
 t.after(async()=>{await runtime.dispose();assert.deepEqual(outside,[]);});
 const worker=await runtime.getWorker('app-fixture'),db=await runtime.getD1Database('DB','app-fixture');
 for(const name of ['0001_auth.sql','0002_invitations.sql','0003_payments.sql','0004_publication.sql','0005_hosting.sql','0006_commerce.sql']){
  const sql=(await readFile(new URL('../workers/application/migrations/'+name,import.meta.url),'utf8')).replace(/^\s*--.*$/gm,'');
  await db.batch(sql.split(';').map(s=>s.trim()).filter(Boolean).map(s=>db.prepare(s)));
 }
 let cookie='';
 const call=(path,method='GET',data)=>worker.fetch(new URL(path,origin),{method,redirect:'manual',
  headers:{...(cookie?{cookie}:{}),...(data?{origin,'content-type':'application/json'}:{})},...(data?{body:JSON.stringify(data)}:{})});
 const json=async(response,status)=>{const body=await response.json();assert.equal(response.status,status,JSON.stringify(body));return body;};
 const email='fictional-time-pair-owner@example.invalid',password='Fictional-'+randomBytes(20).toString('hex');
 await json(await call('/api/auth/sign-up/email','POST',{name:'Fictional Owner',email,password}),200);
 const mail=await readAuthEmail(bindings,await db.prepare("SELECT * FROM auth_email_outbox WHERE purpose='verify'").first());
 assert.equal(mail.email,email);
 const verified=await worker.fetch(mail.url,{redirect:'manual'});assert.ok([200,302,303].includes(verified.status));await verified.body?.cancel();
 const signed=await call('/api/auth/sign-in/email','POST',{email,password});
 cookie=signed.headers.getSetCookie().find(h=>h.startsWith('__Secure-better-auth.session_token=')).split(';')[0];
 await json(signed,200);assert.equal((await json(await call('/api/auth/get-session'),200)).user.emailVerified,true);
 const path=row=>'/api/invitations/'+row.id;
 const read=row=>call(path(row)).then(r=>json(r,200));
 const save=(row,change,version=row.version)=>call(path(row),'PUT',{version,draft:{...row.draft,...change}});
 async function create(){const row=await json(await call('/api/invitations','POST',{templateId:'naadu'}),201);assert.equal(row.draft.templateId,'naadu');assert.equal(row.draft.eventDate,'');assert.equal(row.draft.eventTime,'');return row;}
 const observe=async(row,change,expectedStatus,version=row.version)=>{
  const before=await read(row),response=await save(row,change,version),body=await response.json(),after=await read(row);
  return {status:response.status,unchanged:JSON.stringify(before)===JSON.stringify(after),error:body.error??null,
   success:response.status===expectedStatus&&(expectedStatus===200?JSON.stringify(body)===JSON.stringify(after)&&after.version===before.version+1:JSON.stringify(before)===JSON.stringify(after)),
   row:after};
 };
 const out={};
 const blank=await create();
 const introduced=await observe(blank,{title:'Fictional newly incomplete',eventTime:'09:30'},400);
 out.introduced={status:introduced.status,unchanged:introduced.unchanged,error:introduced.error};
 const timed=await json(await save(await create(),{title:'Valid timed fixture',eventDate:'2028-02-29',eventTime:'09:30'}),200);
 assert.equal(timed.draft.eventDate,'2028-02-29');assert.equal(timed.draft.eventTime,'09:30');
 const removed=await observe(timed,{eventDate:''},400);
 out.removingDate={status:removed.status,unchanged:removed.unchanged,error:removed.error};
 const current=removed.row;
 const cleared=await json(await save(current,{eventDate:'',eventTime:''}),200);
 assert.equal(cleared.draft.eventDate,'');assert.equal(cleared.draft.eventTime,'');
 const dateOnly=await json(await save(cleared,{eventDate:'2028-02-29'}),200);
 assert.equal(dateOnly.draft.eventDate,'2028-02-29');assert.equal(dateOnly.draft.eventTime,'');
 const preview=await call('/preview/'+dateOnly.id+'/');
 assert.equal(preview.status,200);
 assert.match(await preview.text(),/datetime="2028-02-29"/);
 const nowTimed=await json(await save(dateOnly,{eventTime:'10:30'}),200);
 const stale=await observe(nowTimed,{eventDate:''},409,dateOnly.version);
 out.stale={status:stale.status,unchanged:stale.unchanged,error:stale.error};
 const future=await observe(nowTimed,{eventDate:''},409,nowTimed.version+1);
 out.future={status:future.status,unchanged:future.unchanged,error:future.error};
 // A prior record is seeded only in disposable fixture D1 to represent data
 // that the old normalizer allowed. Ordinary owner GET and PUT are real.
 async function legacy(){
  const row=await create(),old={...row.draft,title:'Legacy fictional fixture',eventTime:'09:30'};
  await db.prepare('UPDATE invitations SET draft=? WHERE id=?').bind(JSON.stringify(old),row.id).run();
  const prior=await read(row);assert.equal(prior.draft.eventDate,'');assert.equal(prior.draft.eventTime,'09:30');
  return prior;
 }
 const inherited=await legacy();
 const edit=await observe(inherited,{title:'Unrelated valid edit'},200);
 out.legacyRetain={status:edit.status,time:edit.row.draft.eventTime,title:edit.row.draft.title};
 const inheritedFuture=await observe(edit.row,{title:'Future unrelated edit'},409,edit.row.version+1);
 out.legacyFuture={status:inheritedFuture.status,unchanged:inheritedFuture.unchanged,error:inheritedFuture.error};
 const inheritedStale=await observe(edit.row,{title:'Stale unrelated edit'},409,edit.row.version-1);
 out.legacyStale={status:inheritedStale.status,unchanged:inheritedStale.unchanged,error:inheritedStale.error};
 const oldChange=await legacy(),changed=await observe(oldChange,{eventTime:'10:30'},400);
 out.legacyChange={status:changed.status,unchanged:changed.unchanged,error:changed.error};
 const repaired=await json(await save(await legacy(),{eventDate:'2028-02-29'}),200);
 assert.equal(repaired.draft.eventDate,'2028-02-29');assert.equal(repaired.draft.eventTime,'09:30');
 const oldCleared=await json(await save(await legacy(),{eventTime:''}),200);
 assert.equal(oldCleared.draft.eventDate,'');assert.equal(oldCleared.draft.eventTime,'');
 assert.deepEqual(outside,[]);
 t.diagnostic(JSON.stringify(out));
 assert.deepEqual(out,{
  introduced:{status:400,unchanged:true,error:'invalid_invitation_content'},
  removingDate:{status:400,unchanged:true,error:'invalid_invitation_content'},
  stale:{status:409,unchanged:true,error:'version_conflict'},
  future:{status:409,unchanged:true,error:'version_conflict'},
  legacyRetain:{status:200,time:'09:30',title:'Unrelated valid edit'},
  legacyFuture:{status:409,unchanged:true,error:'version_conflict'},
  legacyStale:{status:409,unchanged:true,error:'version_conflict'},
  legacyChange:{status:400,unchanged:true,error:'invalid_invitation_content'},
 });
});
