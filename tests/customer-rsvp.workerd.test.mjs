import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
import {runPublicationJobs} from '../workers/application/publication.mjs';
import {hashPassword} from 'better-auth/crypto';
import {handleAuth,getIdentity} from '../workers/application/auth.mjs';
import {handleRsvp,resolveRsvpOwnerSession} from '../workers/application/rsvp.mjs';
const base='https://shubhavele.life',owner='fixture-owner',other='fixture-other';
const id=()=>crypto.randomUUID();
const run=(db,q,...a)=>db.prepare(q).bind(...a).run();
async function ddl(db,p){
 let b='',trigger=false;
 for(const line of (await fs.readFile(p,'utf8')).split(/\r?\n/)){
  const s=line.trim();if(!s||s.startsWith('--'))continue;b+=line+'\n';
  if(/^CREATE TRIGGER\b/i.test(s))trigger=true;
  if(s.endsWith(';')&&(!trigger||/\bEND;$/i.test(s))){await db.prepare(b).run();b='';trigger=false;}
 }assert.equal(b,'');
}
test('optional actual RSVP handler: current publication, private guest scopes, immutable versions and atomic capacity on native D1/R2',async t=>{
 const mf=new Miniflare(convertV4MiniflareOptions({workers:[{name:'rsvp',modules:true,compatibilityDate:'2026-12-10',script:'export default {fetch(){return new Response()}}',d1Databases:['DB'],r2Buckets:['PUBLISHED_HTML']}]}));t.after(()=>mf.dispose());
 const DB=await mf.getD1Database('DB','rsvp'),PUBLISHED_HTML=await mf.getR2Bucket('PUBLISHED_HTML','rsvp');
 for(const p of ['0001_auth','0002_invitations','0003_payments','0004_publication'])await ddl(DB,'workers/application/migrations/'+p+'.sql');
 await ddl(DB,'workers/application/optional-migrations/rsvp/0001.sql');
 const env={DB,PUBLISHED_HTML,APP_ORIGIN:base,RSVP_PILOT:'enabled',APP_ENV:'production',APP_PRIMARY_HOST_TARGET:'apex-primary',
 AUTH_PRODUCTION_APPROVED:'true',BETTER_AUTH_SECRET:id()+id(),AUTH_EMAIL_OUTBOX_KEY:id()+id(),RESEND_API_KEY:'fixture-no-external-send',AUTH_FROM:'fixture@example.invalid'};
 const password='Synthetic fixture only Password! 23',cookies={};
 async function loginCookie(who){const login=await handleAuth(new Request(base+'/api/auth/sign-in/email',{method:'POST',headers:{origin:base,'content-type':'application/json','cf-connecting-ip':'192.0.2.112'},body:JSON.stringify({email:who+'@example.invalid',password})}),env);assert.equal(login.status,200,await login.clone().text());return login.headers.getSetCookie().map(c=>c.split(';')[0]).join('; ');}
 for(const who of [owner,other]){
  await run(DB,'INSERT INTO user(id,name,email,emailVerified,createdAt,updatedAt) VALUES(?,?,?,1,?,?)',who,'Synthetic user',who+'@example.invalid',Date.now(),Date.now());
  await run(DB,'INSERT INTO account(id,accountId,providerId,userId,password,createdAt,updatedAt) VALUES(?,?,?,?,?,?,?)',id(),who,'credential',who,await hashPassword(password),Date.now(),Date.now());
  const login=await handleAuth(new Request(base+'/api/auth/sign-in/email',{method:'POST',headers:{origin:base,'content-type':'application/json','cf-connecting-ip':'192.0.2.111'},body:JSON.stringify({email:who+'@example.invalid',password})}),env);
  assert.equal(login.status,200,await login.clone().text());cookies[who===owner?'owner':'other']=login.headers.getSetCookie().map(c=>c.split(';')[0]).join('; ');
  const verified=await getIdentity(new Request(base+'/api/rsvp/owner/',{headers:{cookie:cookies[who===owner?'owner':'other']}}),env);assert.equal(verified.id,who);assert.equal(verified.emailVerified,true);
 }
 const snap={templateId:'naadu',title:'Synthetic wedding',eventDate:'2027-01-20',venue:'Public venue',ceremonies:[{id:'s1',enabled:true,title:'Ceremony',date:'2027-01-21',time:'10:00',timeZone:'Asia/Kolkata',venue:'Hall'},{id:'hidden',enabled:false,title:'Never expose',venue:'Secret'}]};
 async function site(who){
  const site=id(),publicId=id(),revision=id(),order=id(),now=Date.now();
  await run(DB,'INSERT INTO invitations VALUES(?,?,?,?,?,1,?,?)',site,who,publicId,'naadu',JSON.stringify(snap),now,now);
  await run(DB,'INSERT INTO revisions VALUES(?,?,1,?,?)',revision,site,JSON.stringify(snap),now);
  await run(DB,"INSERT INTO payment_orders(id,invitation_id,revision_id,amount_paisa,currency,provider,idempotency_key,state,created_at,expires_at) VALUES(?,?,?,100,'INR','cashfree_sandbox',?,'paid',?,?)",order,site,revision,id(),now-10000,now+3600000);
  await run(DB,'INSERT INTO entitlements VALUES(?,?,?)',site,order,now);
  await run(DB,"INSERT INTO publication_jobs(invitation_id,generation,request_key,revision_id,kind,expires_at,next_attempt_at,created_at) VALUES(?,1,?,?,'live',?,?,?)",site,id(),revision,now+3600000,now-10,now);
  const result=await runPublicationJobs(env,{render:async()=>'<!doctype html><html><body>Synthetic public invitation only</body></html>',limit:1});
  const live=await DB.prepare('SELECT * FROM publication_live WHERE invitation_id=?').bind(site).first();assert.equal(live.kind,'live');
  return {site,publicId,revision};
 }
 const a=await site(owner),b=await site(other),route='/api/rsvp/owner/'+a.site,guest='/api/rsvp/respond/'+a.publicId;
 const resolveIdentity=getIdentity;
 const authorizeGuestSite=async(_r,_e,p)=>[a.publicId,b.publicId].includes(p.publicId)?{kind:'public',...p}:null;
 const adapters={authorizeGuestSite};
 const call=(path,body,opts={})=>handleRsvp(new Request((opts.origin||base)+path,{method:body===undefined?'GET':'POST',headers:{cookie:cookies[opts.cookie??'owner']??'',origin:opts.requestOrigin||base,'content-type':'application/json',...(opts.token?{authorization:'Bearer '+opts.token}:{}),...opts.headers},...(body===undefined?{}:{body:JSON.stringify(body)})}),opts.env||env,opts.adapters||adapters);
 const ok=async(path,body,opts={})=>{const r=await call(path,body,opts);assert.ok([200,201].includes(r.status),r.status+' '+await r.clone().text());return r.json()};
 const question={id:'meal',label:'Meal preference',type:'choice',required:true,when:'attending',options:['Veg','Other']};
 const config=(v=0,patch={})=>({expectedVersion:v,enabled:true,deadlineMs:Date.now()+100000,capacity:2,details:null,questions:[question],...patch});
 const household=(label,v=0,patch={})=>({expectedVersion:v,label,active:true,expiresMs:Date.now()+100000,...patch});
 const member=(id,name)=>({id,name});
 const grant=(name,v=0,patch={})=>({expectedVersion:v,active:true,guests:[member('named',name)],companionLimit:1,...patch});
 const response=(requestId,v=0,cv=1,gv=1,patch={})=>({requestId,expectedVersion:v,configVersion:cv,grantVersion:gv,status:'attending',attendees:['named'],companions:['Guest'],answers:{meal:'Veg'},...patch});
 const count=async table=>(await DB.prepare('SELECT count(*) n FROM '+table).first()).n;
 let A,B,privateA;
 await t.test('off without approvals, wrong owner/origin, no bearer search and no guest authority',async()=>{
  assert.equal((await call(route,undefined,{env:{...env,RSVP_PILOT:'disabled'}})).status,404);
  assert.equal((await call(route,undefined,{cookie:'other'})).status,404);
  assert.equal((await call(route,undefined,{cookie:'unverified'})).status,404);
  await run(DB,'UPDATE user SET emailVerified=0 WHERE id=?',owner);assert.equal((await call(route)).status,404);await run(DB,'UPDATE user SET emailVerified=1 WHERE id=?',owner);
  assert.equal((await call(route+'/events/main',config(),{requestOrigin:'https://elsewhere.invalid'})).status,404);
  assert.equal((await call(route,undefined,{headers:{'sec-fetch-site':'cross-site'}})).status,404);
  assert.equal((await call(guest)).status,404);
  assert.equal((await call(guest+'?name=Synthetic')).status,404);
  assert.equal(await count('rsvp_event_versions'),0);
 });
 await t.test('owner config pinned public event; private event only in RSVP; per-household grants and credentials never listed',async()=>{
  assert.equal((await call(route+'/events/ceremony-hidden',config())).status,400);
  assert.equal((await call(route+'/events/main',config(0,{details:{title:'Override'}}))).status,400);
  assert.equal((await ok(route+'/events/main',config())).event.details.title,snap.title);
  const privateDetails={title:'Private rehearsal',date:'2027-01-19',time:'09:30',timeZone:'Asia/Kolkata',venue:'Private room'};
  await ok(route+'/events/private-rehearsal',config(0,{details:privateDetails,capacity:null,questions:[]}));
  A=(await ok(route+'/households/party-a',household('Household A'))).token;
  B=(await ok(route+'/households/party-b',household('Household B'))).token;
  assert.match(A,/^svr1_[a-f0-9]{64}$/);assert.notEqual(A,B);
  await ok(route+'/households/party-a/events/main',grant('A named'));
  await ok(route+'/households/party-b/events/main',grant('B named'));
  await ok(route+'/households/party-a/events/private-rehearsal',grant('A named',0,{companionLimit:0}));
  const pageA=await ok(guest,undefined,{token:A,cookie:''}),pageB=await ok(guest,undefined,{token:B,cookie:''});
  assert.equal(pageA.forms.length,2);assert.equal(pageB.forms.length,1);assert.doesNotMatch(JSON.stringify(pageB),/Private rehearsal|A named|Household A/);
  const list=await ok(route);assert.doesNotMatch(JSON.stringify(list),/svr1_|token_digest/);
  assert.equal((await call(guest,undefined,{token:A,adapters:{resolveIdentity}})).status,404);
  assert.equal((await call(guest,undefined,{token:A,adapters:{...adapters,authorizeGuestSite:async()=>false}})).status,404);
  assert.equal((await call(guest,undefined,{token:A,adapters:{...adapters,authorizeGuestSite:async(_r,_e,p)=>({kind:'private',...p})}})).status,404);
  assert.equal((await call('/api/rsvp/respond/'+b.publicId,undefined,{token:A})).status,404);
  assert.equal((await call(guest+'/private-rehearsal',response('bad-private-access'),{token:B})).status,404);
  assert.equal((await call(guest,undefined,{token:A,headers:{'sec-fetch-site':'cross-site'}})).status,404);
  const stored=await DB.prepare('SELECT token_digest FROM rsvp_households').all();assert.ok(stored.results.every(x=>/^[a-f0-9]{64}$/.test(x.token_digest)&&!x.token_digest.includes(A)));
  const html=await(await PUBLISHED_HTML.get('live/'+a.publicId+'/index.html')).text();assert.doesNotMatch(html,/Private rehearsal|Household A|RSVP|A named/);
 });
 await t.test('native exact owner session ID fenced at statement time after revocation/expiry',async()=>{
  for(const variant of ['revoked','expired']){
   cookies[variant]=await loginCookie(owner);
   const session=await resolveRsvpOwnerSession(new Request(base+'/api/rsvp/owner/',{headers:{cookie:cookies[variant]}}),env);
   assert.equal(session.id,owner);assert.ok(session.sessionId);
   const row=await DB.prepare('SELECT typeof(expiresAt) AS type FROM session WHERE id=?').bind(session.sessionId).first();assert.equal(row.type,'text');
   let fired=false;
   const delayedDB=new Proxy(DB,{get(target,prop){
    if(prop!=='prepare'){const value=Reflect.get(target,prop,target);return typeof value==='function'?value.bind(target):value;}
    return q=>{
      const s=target.prepare(q);if(!q.startsWith('INSERT INTO rsvp_event_versions'))return s;
      return {bind(...a){const b=s.bind(...a);return {run:async()=>{
        fired=true;
        if(variant==='revoked'){const out=await handleAuth(new Request(base+'/api/auth/sign-out',{method:'POST',headers:{cookie:cookies[variant],origin:base,'content-type':'application/json','cf-connecting-ip':'192.0.2.112'},body:'{}'}),env);assert.equal(out.status,200);}
        else await run(DB,'UPDATE session SET expiresAt=? WHERE id=?',new Date(Date.now()-1000).toISOString(),session.sessionId);
        return b.run();
      }}}};
    };
   }});
   const r=await call(route+'/events/main',config(1),{cookie:variant,env:{...env,DB:delayedDB}});
   assert.equal(fired,true,r.status+' '+await r.clone().text());assert.ok([404,409].includes(r.status),await r.clone().text());
   assert.equal((await ok(route)).events.find(x=>x.eventId==='main').version,1);
  }
 });
 let win,loser,winId,loserId;
 await t.test('two simultaneous final places, distinct exact retry, conditional questions, companions and cancel',async()=>{
  assert.equal((await call(guest+'/main',response('invalid-companions',0,1,1,{companions:['a','b']}),{token:A})).status,400);
  assert.equal((await call(guest+'/main',response('invalid-choice',0,1,1,{answers:{meal:'invalid'}}),{token:A})).status,400);
  assert.equal((await call(guest+'/main',response('invalid-guest',0,1,1,{attendees:['another-id']}),{token:A})).status,400);
  const [ar,br]=await Promise.all([call(guest+'/main',response('request-A'),{token:A}),call(guest+'/main',response('request-B'),{token:B})]);
  assert.deepEqual([ar.status,br.status].sort(),[201,409]);assert.equal(await count('rsvp_responses'),1);
  [win,loser,winId,loserId]=ar.status===201?[A,B,'A','B']:[B,A,'B','A'];
  const reused=await ok(guest+'/main',response('request-'+winId),{token:win});assert.equal(reused.replayed,true);
  assert.equal((await call(guest+'/main',response('request-'+winId,0,1,1,{companions:['Changed']}),{token:win})).status,409);
  assert.equal((await call(route+'/events/main',config(1,{capacity:1}))).status,409);
  const cancelled=await ok(guest+'/main',response('cancel-'+winId,1,1,1,{status:'cancelled',attendees:[],companions:[],answers:{}}),{token:win});assert.equal(cancelled.response.headcount,0);
  await ok(guest+'/main',response('request-'+loserId),{token:loser});
  assert.equal((await ok(route)).events.find(x=>x.eventId==='main').headcount,2);
  const pbody=response('private-idempotent',0,1,1,{companions:[],answers:{}});
  const duplicates=await Promise.all([call(guest+'/private-rehearsal',pbody,{token:A}),call(guest+'/private-rehearsal',pbody,{token:A})]);assert.deepEqual(duplicates.map(x=>x.status).sort(),[200,201]);
  assert.equal((await ok(route)).events.find(x=>x.eventId==='private-rehearsal').headcount,1);
 });
 await t.test('new question version preserves old answer history; stale edit denied and new allowed',async()=>{
  const q={id:'arrival',label:'Arrival confirmed?',type:'boolean',required:true,when:'always',options:[]};
  await ok(route+'/events/main',config(1,{questions:[q]}));
  assert.equal((await call(guest+'/main',response('stale-form',1,1,1),{token:loser})).status,409);
  const latest=await ok(guest+'/main',response('updated-question',1,2,1,{companions:[],answers:{arrival:false}}),{token:loser});
  assert.equal(latest.response.headcount,1);
  const history=await ok(route+'/households/party-'+loserId.toLowerCase()+'/events/main');
  assert.equal(history.configs.length,2);assert.equal(history.responses[0].answers.meal,'Veg');assert.equal(history.responses[1].answers.arrival,false);
  assert.equal((await call(route+'/households/party-'+loserId.toLowerCase()+'/events/main',undefined,{cookie:'other'})).status,404);
 });
 await t.test('grant edit hides old guest response, reserves places until explicit release; revoked/rotated capability denied',async()=>{
  await ok(route+'/households/party-'+loserId.toLowerCase()+'/events/main',grant('New name',1,{guests:[member('different','New name')],companionLimit:0}));
  const restricted=await ok(guest,undefined,{token:loser});const form=restricted.forms.find(x=>x.eventId==='main');
  assert.equal(form.response,null);assert.equal(form.responseVersion,2);assert.doesNotMatch(JSON.stringify(form),/"arrival":false|Guest/);
  assert.equal((await call(guest+'/main',response('stale-grant',2,2,1,{companions:[],answers:{arrival:true}}),{token:loser})).status,409);
  const switched=await ok(route+'/households/party-'+loserId.toLowerCase(),household('Rotated household',1));
  assert.equal((await call(guest,undefined,{token:loser})).status,404);loser=switched.token;
  await ok(route+'/households/party-'+loserId.toLowerCase()+'/events/main',grant('Ignored',2,{active:false,guests:[],companionLimit:0}));
  assert.equal((await ok(guest,undefined,{token:loser})).forms.some(x=>x.eventId==='main'),false);
  assert.equal((await ok(route)).events.find(x=>x.eventId==='main').headcount,0);
  assert.equal((await call(route+'/households/party-'+loserId.toLowerCase()+'/events/main',grant('No resurrection',3))).status,409);
  await ok(route+'/households/party-'+loserId.toLowerCase(),household('Revoked',2,{active:false}));
  assert.equal((await call(guest,undefined,{token:loser})).status,404);
  assert.equal((await call(route+'/households/party-'+loserId.toLowerCase(),household('No resurrection',3))).status,409);
 });
 await t.test('actual statement-time deadline closes delayed request; old and new publication cannot mix',async()=>{
  await run(DB,'UPDATE invitations SET owner_id=? WHERE id=?',other,a.site);
  assert.equal((await call(route,undefined,{cookie:'owner'})).status,404);assert.equal((await call(route,undefined,{cookie:'other'})).status,404);
  assert.equal((await call(guest,undefined,{token:win})).status,404);
  await run(DB,'UPDATE invitations SET owner_id=? WHERE id=?',owner,a.site);
  const stamp=Date.now()+1700;
  await ok(route+'/events/main',config(2,{deadlineMs:stamp,questions:[]}));
  const delayed={...env,DB:{prepare(q){const s=DB.prepare(q);return {bind(...a){const b=s.bind(...a);if(!q.startsWith('INSERT INTO rsvp_responses'))return b;return {run:async()=>{while(Date.now()<=stamp+20)await new Promise(r=>setTimeout(r,10));return b.run()}}}}}}};
  const before=await count('rsvp_responses');
  const blocked=await call(guest+'/main',response('late-request',2,3,1,{companions:[],answers:{}}),{token:win,env:delayed});
  assert.equal(blocked.status,409);assert.equal(await count('rsvp_responses'),before);
  const closed=(await ok(guest,undefined,{token:win})).forms.find(x=>x.eventId==='main');assert.equal(closed.closed,true);
  const fakeR2={get:async()=>null};assert.equal((await call(guest,undefined,{token:win,env:{...env,PUBLISHED_HTML:fakeR2}})).status,404);
  const corruptR2={get:async()=>{const obj=await PUBLISHED_HTML.get('live/'+a.publicId+'/index.html');const metadata=obj.customMetadata;await obj.body.cancel();return {customMetadata:metadata,size:10,bodyUsed:true,text:async()=>'<html>tampered</html>'}}};
  assert.equal((await call(guest,undefined,{token:win,env:{...env,PUBLISHED_HTML:corruptR2}})).status,404);
  const replacement=id(),ts=Date.now();await run(DB,'INSERT INTO revisions VALUES(?,?,2,?,?)',replacement,a.site,JSON.stringify(snap),ts);
  await run(DB,"INSERT INTO publication_jobs(invitation_id,generation,request_key,revision_id,kind,expires_at,next_attempt_at,created_at) VALUES(?,2,?,?,'live',?,?,?)",a.site,id(),replacement,ts+3600000,ts-10,ts);
  assert.equal((await call(guest,undefined,{token:win})).status,404);
  await runPublicationJobs(env,{render:async()=>'<!doctype html><html><body>Updated synthetic invitation</body></html>',limit:1});
  assert.equal((await call(guest,undefined,{token:win})).status,404);
  const fresh=await ok(route);assert.equal(fresh.generation,2);assert.equal(fresh.events.length,0);assert.equal(fresh.households.length,0);
  assert.equal(await count('rsvp_responses'),5);
 });
 await t.test('actual owner session revocation denies later private owner reads',async()=>{
  const out=await handleAuth(new Request(base+'/api/auth/sign-out',{method:'POST',headers:{cookie:cookies.owner,origin:base,'content-type':'application/json','cf-connecting-ip':'192.0.2.111'},body:'{}'}),env);assert.equal(out.status,200);
  assert.equal((await call(route)).status,404);
 });
});
