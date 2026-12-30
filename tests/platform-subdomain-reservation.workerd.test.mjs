import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
import {configureAliasNamespace,resolveAlias} from '../workers/application/hosting-alias-ledger.mjs';
import {platformSubdomainRehearsalNamespace,reserveLocalPlatformSubdomain as reserve,retireLocalPlatformSubdomain as retire,readLocalPlatformSubdomain as read,checkLocalPlatformSubdomainAvailability as check} from '../tools/rehearsal/platform-subdomain-reservation.mjs';

const base='fictional-platform.test',version='fictional-reservation-policy';
const ns=platformSubdomainRehearsalNamespace(base);
const A={id:'fictional-invitation-a',owner:'fictional-owner-a',publicId:'fictional-public-id-a'}, B={id:'fictional-invitation-b',owner:'fictional-owner-b',publicId:'fictional-public-id-b'};
const C={id:'fictional-invitation-c',owner:'fictional-owner-c',publicId:'fictional-public-id-c'};
const unavailable={status:'unavailable'},notApplied={status:'not-applied'};
const host=slug=>slug+'.'+base;
async function schema(db,path){
 const source=(await fs.readFile(path,'utf8')).replace(/^\s*--.*$/gm,'');
 await db.batch(source.split(';').map(s=>s.trim()).filter(Boolean).map(s=>db.prepare(s)));
}
test('actual disposable D1 existing alias ledger + atomic current owner/public-ID reservation, race, terminal no-reuse', {timeout:120000},async t=>{
 const worker=(name,database='fictional-subdomain-reservation')=>({name,modules:true,compatibilityDate:'2026-12-10',script:'export default {fetch(){return new Response(null,{status:404})}}',d1Databases:{DB:database},outboundService:'denied'});
 const mf=new Miniflare(convertV4MiniflareOptions({workers:[worker('reserve-a'),worker('reserve-b'),worker('empty','fictional-empty-schema'),{name:'denied',modules:true,compatibilityDate:'2026-12-10',script:'export default {fetch(){throw Error("fixture egress denied")}}'}]}));
 t.after(()=>mf.dispose());
 const db=await mf.getD1Database('DB','reserve-a'),db2=await mf.getD1Database('DB','reserve-b');assert.notEqual(db,db2);
 await schema(db,'workers/application/migrations/0002_invitations.sql');
 await schema(db,'tools/rehearsal/hosting-alias.sql');
 for(const i of [A,B,C])await db.prepare("INSERT INTO invitations(id,owner_id,public_id,template_id,draft,draft_version,created_at,updated_at) VALUES(?,?,?,'naadu','{}',1,1,1)").bind(i.id,i.owner,i.publicId).run();
 const policy={namespace:ns,version,syntax:'lowercase-ascii-label',retirement:'hold-no-reuse',rename:'disabled',minLength:3,maxLength:63,reserved:['fixture-admin','fixture-app','fixture-www','fixture-api']};
 // Existing explicit control-plane configuration; no default or actual
 // platform hostname inventory is inferred. Policy remains immutable via
 // current configureAliasNamespace contract; no production path.
 assert.deepEqual(await configureAliasNamespace(db,policy),{status:'configured'});
 assert.deepEqual(await configureAliasNamespace(db,{...policy,reserved:[]}),{status:'policy-conflict'});
 const emptyBase='empty-policy.test',emptyNs=platformSubdomainRehearsalNamespace(emptyBase);
 assert.deepEqual(await configureAliasNamespace(db,{...policy,namespace:emptyNs,reserved:[]}),{status:'configured'});
 const env={DB:db,APP_ENV:'development',AUTH_LOCAL_DEV:'true',TEST_PLATFORM_SUBDOMAIN_RESERVATION_D1:'enabled',
 TEST_PLATFORM_SUBDOMAIN_BASE_HOST:base,TEST_PLATFORM_SUBDOMAIN_POLICY_VERSION:version};
 const env2={...env,DB:db2};
 const emptyDB=await mf.getD1Database('DB','empty');
 const command=(i,slug,operationId=crypto.randomUUID())=>({invitationId:i.id,hostname:host(slug),operationId});
 const ownerRead=(e,i)=>read(e,i.owner,{invitationId:i.id});
 const rows=async()=>((await db.prepare('SELECT * FROM rehearsal_alias_event ORDER BY site_id,revision').all()).results);
 const invitationRows=async()=>((await db.prepare('SELECT * FROM invitations ORDER BY id').all()).results);
 const originalInvites=await invitationRows();
 assert.equal(ns,'platform-host-fictional-platform-test');
 for(const bad of ['shubhavele.life','localhost','a.b.test','Upper.test','xn--fake.test','test','-a.test','a-.test'])assert.equal(platformSubdomainRehearsalNamespace(bad),null,bad);
 const qA=command(A,'fixture-celebration'),qB=command(B,'fixture-celebration');
 assert.deepEqual(await reserve({...env,APP_ENV:'production'},A.owner,qA),unavailable);
 assert.deepEqual(await reserve({...env,TEST_PLATFORM_SUBDOMAIN_BASE_HOST:'shubhavele.life'},A.owner,qA),unavailable);
 assert.deepEqual(await reserve({...env,TEST_PLATFORM_SUBDOMAIN_RESERVATION_D1:'disabled'},A.owner,qA),unavailable);
 assert.deepEqual(await reserve({...env,TEST_PLATFORM_SUBDOMAIN_POLICY_VERSION:'unregistered'},A.owner,qA),notApplied);
 assert.deepEqual(await reserve({...env,TEST_PLATFORM_SUBDOMAIN_BASE_HOST:emptyBase},A.owner,{...qA,hostname:'story.'+emptyBase}),notApplied);
 assert.deepEqual(await reserve(env,B.owner,qA),notApplied);
 assert.deepEqual(await reserve(env,A.owner,{...qA,publicId:B.publicId}),notApplied);
 assert.deepEqual(await read(env,B.owner,{invitationId:A.id}),unavailable);
 for(const slug of ['fixture-admin','fixture-app','fixture-www','fixture-api','ab','UPPER','nested.name','xn--fake','-first','last-','a'.repeat(64)])assert.deepEqual(await reserve(env,A.owner,command(A,slug)),notApplied,slug);
 for(const hostname of [base,host('fixture-celebration')+':443',host('fixture-celebration')+'.','https://'+host('fixture-celebration'),'fixture-celebration.shubhavele.life'])assert.deepEqual(await reserve(env,A.owner,{...qA,hostname}),notApplied,hostname);
 const available={status:'available'},chooseAnother={status:'choose-another',reason:'name-unavailable'},invalidName={status:'choose-another',reason:'invalid-name'};
 const checkName=(e,i,slug)=>check(e,i.owner,{invitationId:i.id,hostname:host(slug)});
 const checkA={invitationId:A.id,hostname:host('fixture-celebration')};
 assert.deepEqual(await check({...env,APP_ENV:'production'},A.owner,checkA),unavailable);
 assert.deepEqual(await check({...env,TEST_PLATFORM_SUBDOMAIN_RESERVATION_D1:'disabled'},A.owner,checkA),unavailable);
 assert.deepEqual(await check({...env,TEST_PLATFORM_SUBDOMAIN_POLICY_VERSION:'unregistered'},A.owner,checkA),unavailable);
 assert.deepEqual(await check({...env,TEST_PLATFORM_SUBDOMAIN_BASE_HOST:emptyBase},A.owner,{...checkA,hostname:'story.'+emptyBase}),unavailable);
 assert.deepEqual(await check({...env,DB:emptyDB},A.owner,checkA),unavailable);
 let primaryCalls=[];
 assert.deepEqual(await check({...env,DB:{withSession(mode){primaryCalls.push(mode);throw Error('fictional read failure')}}},A.owner,checkA),unavailable);
 assert.deepEqual(primaryCalls,['first-primary']);
 assert.deepEqual(await check(env,B.owner,checkA),unavailable);
 assert.deepEqual(await check(env,A.owner,{...checkA,publicId:A.publicId}),unavailable);
 assert.deepEqual(await check(env,A.owner,{...checkA,invitationId:'missing-invitation'}),unavailable);
 for(const slug of ['fixture-admin','fixture-app','fixture-www','fixture-api','ab'])assert.deepEqual(await checkName(env,A,slug),chooseAnother,slug);
 for(const slug of ['UPPER','Fixture-celebration','nested.name','xn--fake','-first','last-','a'.repeat(64)])assert.deepEqual(await checkName(env,A,slug),invalidName,slug);
 for(const hostname of [base,host('fixture-celebration')+':443',host('fixture-celebration')+'.','https://'+host('fixture-celebration'),'fixture-celebration.shubhavele.life'])assert.deepEqual(await check(env,A.owner,{...checkA,hostname}),invalidName,hostname);
 // Both owners can observe the same name as momentarily available, but
 // availability is advisory and does not reserve or return any owner detail.
 assert.deepEqual(await Promise.all([checkName(env,A,'fixture-celebration'),checkName(env2,B,'fixture-celebration')]),[available,available]);
 assert.deepEqual(await invitationRows(),originalInvites);
 assert.deepEqual(await rows(),[]);
 const [a,b]=await Promise.all([reserve(env,A.owner,qA),reserve(env2,B.owner,qB)]);
 assert.deepEqual([a.status,b.status].sort(),['not-applied','recorded']);
 const [winner,loser,winnerCmd,winning,loserEnv,winnerEnv]=a.status==='recorded'?[A,B,qA,a,env2,env]:[B,A,qB,b,env,env2];
 const expected={schema:1,hostname:host('fixture-celebration'),bindingId:winnerCmd.operationId,publicId:winner.publicId,mappingVersion:1,state:'reserved'};
 assert.deepEqual(winning,{status:'recorded',replayed:false,receipt:expected});
 assert.deepEqual(await rows(),[{namespace:ns,site_id:winner.publicId,revision:1,request_id:winnerCmd.operationId,verb:'claim',slug:'fixture-celebration'}]);
 assert.deepEqual(await ownerRead(winnerEnv,winner),{status:'current',reservation:expected});
 assert.deepEqual(await ownerRead(loserEnv,loser),unavailable);
 const afterRace=await rows();
 assert.deepEqual(await checkName(loserEnv,loser,'fixture-celebration'),chooseAnother);
 assert.deepEqual(await checkName(loserEnv,loser,'Fixture-celebration'),invalidName);
 assert.deepEqual(await checkName(loserEnv,loser,'fixture-other'),available);
 assert.deepEqual(await checkName(winnerEnv,winner,'fixture-other'),unavailable);
 assert.deepEqual(await rows(),afterRace);
 assert.deepEqual(await read(loserEnv,loser.owner,{invitationId:winner.id}),unavailable);
 assert.deepEqual(await reserve(winnerEnv,winner.owner,winnerCmd),{status:'recorded',replayed:true,receipt:expected});
 assert.deepEqual(await reserve(loserEnv,loser.owner,{...winnerCmd,invitationId:loser.id}),notApplied);
 assert.deepEqual(await reserve(winnerEnv,winner.owner,{...winnerCmd,hostname:host('different-name')}),notApplied);
 assert.deepEqual(await reserve(winnerEnv,winner.owner,command(winner,'different-name')),notApplied);
 assert.deepEqual(await resolveAlias(db,ns,'fixture-celebration'),{status:'canonical',site:winner.publicId});
 const stop={invitationId:winner.id,bindingId:expected.bindingId,expectedMappingVersion:1,operationId:crypto.randomUUID()};
 assert.deepEqual(await retire(loserEnv,loser.owner,stop),notApplied);
 assert.deepEqual(await retire(winnerEnv,winner.owner,{...stop,bindingId:crypto.randomUUID()}),notApplied);
 assert.deepEqual(await retire(winnerEnv,winner.owner,{...stop,expectedMappingVersion:2}),notApplied);
 const ended={...expected,mappingVersion:2,state:'retired'};
 assert.deepEqual(await retire(winnerEnv,winner.owner,stop),{status:'recorded',replayed:false,receipt:ended});
 assert.deepEqual(await retire(winnerEnv,winner.owner,stop),{status:'recorded',replayed:true,receipt:ended});
 assert.deepEqual(await ownerRead(winnerEnv,winner),{status:'current',reservation:ended});
 // An old exact receipt acknowledges history only. Current state is retired,
 // and neither this prior owner nor another invitation can recycle the name.
 assert.deepEqual(await reserve(winnerEnv,winner.owner,winnerCmd),{status:'recorded',replayed:true,receipt:expected});
 assert.deepEqual(await reserve(loserEnv,loser.owner,command(loser,'fixture-celebration')),notApplied);
 assert.deepEqual(await reserve(env,C.owner,command(C,'fixture-celebration')),notApplied);
 assert.deepEqual(await reserve(winnerEnv,winner.owner,command(winner,'another-name')),notApplied);
 assert.deepEqual(await resolveAlias(db,ns,'fixture-celebration'),unavailable);
 assert.deepEqual(await rows(),[
  {namespace:ns,site_id:winner.publicId,revision:1,request_id:winnerCmd.operationId,verb:'claim',slug:'fixture-celebration'},
  {namespace:ns,site_id:winner.publicId,revision:2,request_id:stop.operationId,verb:'retire',slug:null}
 ]);
 const afterRetirement=await rows();
 assert.deepEqual(await checkName(loserEnv,loser,'fixture-celebration'),chooseAnother);
 assert.deepEqual(await checkName(env,C,'fixture-celebration'),chooseAnother);
 assert.deepEqual(await checkName(winnerEnv,winner,'fixture-other'),unavailable);
 assert.deepEqual(await checkName(loserEnv,loser,'fixture-other'),available);
 assert.deepEqual(await rows(),afterRetirement);
 // Independent namespace and different exact hostname still use current
 // underlying ledger. No active publication or actual customer grant.
 const second=await reserve(loserEnv,loser.owner,command(loser,'fixture-other'));
 assert.equal(second.status,'recorded');assert.equal(second.receipt.publicId,loser.publicId);assert.equal(second.receipt.state,'reserved');
 assert.deepEqual(await checkName(env,C,'fixture-other'),chooseAnother);
 assert.deepEqual(await checkName(env,C,'third-fictional'),available);
 for(const x of [expected,ended,second.receipt])for(const k of ['publicationGeneration','accessRevision','expiresAt','active','ownerId'])assert.equal(Object.hasOwn(x,k),false);
 assert.deepEqual(await invitationRows(),originalInvites);
 assert.equal((await rows()).length,3);
 t.diagnostic('Existing actual invitations + alias ledger, separate local owner-scoped adapter; primary advisory availability before/after race, strict lowercase/blocked alternative, concurrent local D1 writers, terminal no reuse; no public materialization or network.');
});
