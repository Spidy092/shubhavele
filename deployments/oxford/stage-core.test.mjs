import test from 'node:test'
import assert from 'node:assert/strict'
import {staticAssetConfiguration,staticGuestTag,staticGuestMessage} from './static-guest-candidate.mjs'
import {stageCore,freezeActivation,gate,trust,workers,inventory,bindings,versionId,publicRequestHeaders} from './stage-core.mjs'
const ids=['11111111-1111-1111-1111-111111111111','22222222-2222-2222-2222-222222222222','33333333-3333-3333-3333-333333333333']
const fresh=['aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa','bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb','cccccccc-cccc-cccc-cccc-cccccccccccc']
function fixture(){const active=[...ids],uploads=[],verified=[],provider={
 inventory:async()=>{},active:async i=>active[i],verifyVersion:async(i,id)=>verified.push([i,id]),schedules:async()=>[],publicGate:async()=>{},
 upload:async i=>{uploads.push(i);return fresh[i]}
};return {provider,active,uploads,verified}}
test('verify no uploads; inactive stage reads back all new ids, never changes predecessor',async()=>{const f=fixture();assert.deepEqual(await stageCore({operation:'verify',current:ids,provider:f.provider}),[]);assert.deepEqual(f.uploads,[]);assert.deepEqual(await stageCore({operation:'stage',current:ids,provider:f.provider}),fresh);assert.deepEqual(f.active,ids);assert.deepEqual(f.uploads,[0,1,2]);for(let i=0;i<3;i++)assert(f.verified.some(x=>x[0]===i&&x[1]===fresh[i]))})
test('duplicate run only stages inactive, never traffic, conflicting predecessor refuses',async()=>{const f=fixture();await stageCore({operation:'stage',current:ids,provider:f.provider});await stageCore({operation:'stage',current:ids,provider:f.provider});assert.deepEqual(f.active,ids);f.active[1]=fresh[1];await assert.rejects(stageCore({operation:'stage',current:ids,provider:f.provider}),/changed/);assert.deepEqual(f.uploads,[0,1,2,0,1,2])})
test('ambiguous upload stops, no retry or unrelated stage/traffic changes',async()=>{const f=fixture();f.provider.upload=async i=>{f.uploads.push(i);throw Error('uncertain')};await assert.rejects(stageCore({operation:'stage',current:ids,provider:f.provider}),/uncertain/);assert.deepEqual(f.uploads,[0]);assert.deepEqual(f.active,ids)})
test('concurrent change after upload or missing readback denies subsequent upload',async()=>{const f=fixture();f.provider.upload=async i=>{f.uploads.push(i);f.active[2]=fresh[2];return fresh[i]};await assert.rejects(stageCore({operation:'stage',current:ids,provider:f.provider}),/changed/);assert.deepEqual(f.uploads,[0]);const g=fixture();g.provider.verifyVersion=async(i,id)=>{if(id===fresh[i])throw Error('not verified')};await assert.rejects(stageCore({operation:'stage',current:ids,provider:g.provider}),/not verified/);assert.deepEqual(g.uploads,[0])})
test('no active or rollback entry point, missing branch trust and schedule deny writes',async()=>{const f=fixture();await assert.rejects(stageCore({operation:'publish',current:ids,provider:f.provider}),/blocked/);await assert.rejects(stageCore({operation:'rollback',current:ids,provider:f.provider}),/blocked/);f.provider.schedules=async()=>['* * * * *'];await assert.rejects(stageCore({operation:'stage',current:ids,provider:f.provider}),/inactive/);assert.deepEqual(f.uploads,[]);assert.throws(()=>trust({protected:false},{name:'oxford-production'}));assert.throws(()=>trust({protected:true},{name:'oxford-production',deployment_branch_policy:null}));trust({protected:true},{name:'oxford-production',deployment_branch_policy:{protected_branches:true,custom_branch_policies:false}});assert.throws(()=>gate({},'x'))})
test('actual bindings and route inventory validate exact identity',()=>{const zone='fake-zone';const r=[{script:workers[0],pattern:'shubhavele.life/i/oxford-crescendo-2027/*'}],d=[{service:workers[1],hostname:'oxford-crescendo-2027.shubhavele.life',zone_id:zone,environment:'production'}];inventory(r,d,zone);assert.throws(()=>inventory([...r,{script:workers[0],pattern:'*'}],d,zone));const v={id:ids[0],resources:{script_runtime:{compatibility_date:'2025-10-01'},bindings:[{name:'PUBLISHED_HTML',type:'r2_bucket',bucket_name:'html'},{name:'ASSETS_R2',type:'r2_bucket',bucket_name:'assets'}]}};bindings(v,ids[0],0,'html','assets');assert.throws(()=>bindings(v,ids[0],0,'wrong','assets'))})

test('active version is the newest deployment, independent of API list order',()=>{
 const old={created_on:'2026-12-29T10:17:29.898Z',versions:[{version_id:ids[0],percentage:100}]},next={created_on:'2026-12-30T04:32:17.160Z',versions:[{version_id:fresh[0],percentage:100}]}
 assert.equal(versionId({deployments:[old,next]}),fresh[0]);assert.equal(versionId({deployments:[next,old]}),fresh[0]);assert.throws(()=>versionId({deployments:[old,{...next,created_on:old.created_on}]}),/Ambiguous/);assert.throws(()=>versionId({deployments:[old,{...next,created_on:'invalid'}]}),/timestamp/);assert.throws(()=>versionId({deployments:[old,{...next,versions:[{version_id:fresh[0],percentage:90},{version_id:ids[0],percentage:10}]}]}),/distribution/)
})
test('public preflight requests identity encoding to prevent compressed weak ETags',()=>{assert.equal(publicRequestHeaders['Accept-Encoding'],'identity');assert.equal(publicRequestHeaders['Cache-Control'],'no-cache');assert(Object.isFrozen(publicRequestHeaders))})

test('shared exact forward/rollback activation minute retains original bounds and absolute UTC date',()=>{
 const now=Date.parse('2026-12-31T07:00:00.000Z'),iso='2026-12-31T07:15:00.000Z'
 assert.deepEqual(freezeActivation('forward',iso,now),{operation:'forward',scheduledTime:Date.parse(iso)})
 assert(Object.isFrozen(freezeActivation('forward',iso,now)))
 assert.equal(freezeActivation('rollback',iso,now).operation,'rollback')
 for(const invalid of [undefined,'2026-12-31T07:01:00.000Z','2026-12-31T07:31:00.000Z','2026-12-31T07:15:01.000Z','2026-12-31T07:15:00+00:00','2026-02-30T07:15:00.000Z'])assert.throws(()=>freezeActivation('forward',invalid,now))
 assert.throws(()=>freezeActivation('inactive',iso,now))
 assert.equal(freezeActivation('forward','2026-12-31T07:02:00.000Z',now).scheduledTime,now+2*60000)
 assert.equal(freezeActivation('forward','2026-12-31T07:30:00.000Z',now).scheduledTime,now+30*60000)
})
const forwardMinute=()=>new Date(Math.floor(Date.now()/60000)*60000+15*60000).toISOString()
test('protected inactive forward stage validates existing trust plus explicit minute, never accepts active or rollback operation',()=>{
 const env={GITHUB_REPOSITORY:'Spidy092/shubhavele',GITHUB_EVENT_NAME:'workflow_dispatch',GITHUB_REF:'refs/heads/main',GITHUB_REF_PROTECTED:'true',OXFORD_CD_ENABLED:'true',OXFORD_RELEASE_DIGEST:'reviewed',OXFORD_APEX_VERSION:ids[0],OXFORD_SUBDOMAIN_VERSION:ids[1],OXFORD_PUBLISHER_VERSION:ids[2],OXFORD_OPERATION:'stage-forward-publisher',OXFORD_FORWARD_MINUTE:forwardMinute()}
 assert.deepEqual(gate(env,'reviewed'),ids)
 for(const wrong of [{GITHUB_REF_PROTECTED:'false'},{GITHUB_REF:'refs/heads/other'},{OXFORD_RELEASE_DIGEST:'wrong'},{OXFORD_PUBLISHER_VERSION:'unknown'},{OXFORD_FORWARD_MINUTE:''},{OXFORD_OPERATION:'publish'},{OXFORD_OPERATION:'rollback'},{OXFORD_OPERATION:'stage'}])assert.throws(()=>gate({...env,...wrong},'reviewed'))
})
test('forward inactive stage uploads only publisher, binds exact minute, checks all current versions and public gate before/after',async()=>{
 const f=fixture(),minute=forwardMinute(),events=[]
 f.provider.publicGate=async()=>events.push('public')
 f.provider.upload=async(i,activation)=>{events.push('upload');f.uploads.push(i);assert.deepEqual(activation,{operation:'forward',scheduledTime:Date.parse(minute)});assert(Object.isFrozen(activation));return fresh[i]}
 assert.deepEqual(await stageCore({operation:'stage-forward-publisher',current:ids,provider:f.provider,forwardMinute:minute}),[fresh[2]])
 assert.deepEqual(f.uploads,[2]);assert.deepEqual(events,['public','upload','public']);assert.deepEqual(f.active,ids)
 assert(f.verified.some(x=>x[0]===2&&x[1]===fresh[2]))
 for(let i=0;i<3;i++)assert.equal(f.verified.filter(x=>x[0]===i&&x[1]===ids[i]).length,3)
})
test('forward stage rejects invalid minute, active schedule, generation mismatch and uncertain upload without retry',async()=>{
 const f=fixture(),minute=forwardMinute(),args={operation:'stage-forward-publisher',current:ids,provider:f.provider,forwardMinute:minute}
 await assert.rejects(stageCore({...args,forwardMinute:'2020-01-01T00:00:00.000Z'}),/2-30/)
 f.provider.schedules=async()=>['* * * * *'];await assert.rejects(stageCore(args),/inactive/)
 f.provider.schedules=async()=>[];f.provider.publicGate=async()=>{throw Error('previous bytes mismatch')};await assert.rejects(stageCore(args),/mismatch/)
 f.provider.publicGate=async()=>{};f.active[0]=fresh[0];await assert.rejects(stageCore(args),/changed/);assert.deepEqual(f.uploads,[])
 f.active[0]=ids[0];f.provider.upload=async i=>{f.uploads.push(i);throw Error('uncertain')};await assert.rejects(stageCore(args),/uncertain/);assert.deepEqual(f.uploads,[2])
 const g=fixture();g.provider.upload=async i=>{g.uploads.push(i);g.active[1]=fresh[1];return fresh[i]};await assert.rejects(stageCore({...args,provider:g.provider}),/changed/);assert.deepEqual(g.uploads,[2])
})

test('protected static mode uploads only existing readers, exact config readback, preserves all three current active identities',async()=>{
 const f=fixture(),events=[]
 const env={GITHUB_REPOSITORY:'Spidy092/shubhavele',GITHUB_EVENT_NAME:'workflow_dispatch',GITHUB_REF:'refs/heads/main',GITHUB_REF_PROTECTED:'true',OXFORD_CD_ENABLED:'true',OXFORD_RELEASE_DIGEST:'reviewed',OXFORD_APEX_VERSION:ids[0],OXFORD_SUBDOMAIN_VERSION:ids[1],OXFORD_PUBLISHER_VERSION:ids[2],OXFORD_OPERATION:'stage-static-readers'}
 assert.deepEqual(gate(env,'reviewed'),ids);assert.throws(()=>gate({...env,OXFORD_FORWARD_MINUTE:forwardMinute()},'reviewed'))
 f.provider.upload=async()=>assert.fail('ordinary or publisher upload')
 f.provider.uploadStaticReader=async i=>{events.push('upload'+i);return fresh[i]}
 f.provider.verifyStaticVersion=async(i,id)=>{assert.equal(id,fresh[i]);events.push('readback'+i)}
 f.provider.publicGate=async()=>events.push('public')
 const result=await stageCore({operation:'stage-static-readers',current:ids,provider:f.provider})
 assert.deepEqual(result,[fresh[0],fresh[1]]);assert.deepEqual(events,['public','upload0','readback0','upload1','readback1','public']);assert.deepEqual(f.active,ids)
 for(let i=0;i<3;i++)assert.equal(f.verified.filter(x=>x[0]===i&&x[1]===ids[i]).length,5)
})
test('static inactive stage refuses missing config readback, existing schedule, stale predecessor or uncertain upload',async()=>{
 for(const mode of ['missing','config','schedule','stale','uncertain']){
  const f=fixture(),attempts=[]
  f.provider.uploadStaticReader=async i=>{attempts.push(i);if(mode==='uncertain')throw Error('uncertain static upload');return fresh[i]}
  if(mode!=='missing')f.provider.verifyStaticVersion=async()=>{if(mode==='config')throw Error('static assets config not verified')}
  if(mode==='schedule')f.provider.schedules=async()=>['* * * * *']
  if(mode==='stale')f.active[2]=fresh[2]
  await assert.rejects(stageCore({operation:'stage-static-readers',current:ids,provider:f.provider}))
  assert.deepEqual(attempts,(mode==='config'||mode==='uncertain')?[0]:[])
 }
})
test('legacy bindings and modern exact-version configuration both fail closed without worker-first asset routing',()=>{
 const html='html',assets='assets',release='reviewed',rows=[{name:'PUBLISHED_HTML',type:'r2_bucket',bucket_name:html},{name:'ASSETS_R2',type:'r2_bucket',bucket_name:assets},{name:'SOURCE',type:'assets'}]
 const legacy={id:fresh[0],resources:{script_runtime:{compatibility_date:'2025-10-01'},bindings:rows}}
 bindings(legacy,fresh[0],0,html,assets,{staticReader:true});assert.throws(()=>bindings(legacy,fresh[0],0,html,assets))
 assert.throws(()=>bindings(legacy,fresh[0],2,html,assets,{staticReader:true}))
 const modern={id:fresh[0],compatibility_date:'2025-10-01',bindings:rows,assets:{config:{base_path:'/',html_handling:'none',not_found_handling:'none',run_worker_first:['/*']}},annotations:{'workers/tag':staticGuestTag,'workers/message':staticGuestMessage(release)}}
 const verify=v=>staticAssetConfiguration(v,fresh[0],html,assets,release)
 verify(modern);verify({...modern,assets:{config:{...modern.assets.config,run_worker_first:true}}})
 for(const v of [
  {...modern,id:fresh[1]},{...modern,assets:undefined},{...modern,assets:{config:{...modern.assets.config,base_path:'/foo/'}}},
  {...modern,assets:{config:{...modern.assets.config,run_worker_first:false}}},{...modern,assets:{config:{...modern.assets.config,run_worker_first:['/*','!/og-social.jpeg']}}},
  {...modern,assets:{config:{...modern.assets.config,html_handling:'auto-trailing-slash'}}},
  {...modern,assets:{config:{...modern.assets.config,not_found_handling:'single-page-application'}}},
  {...modern,bindings:rows.slice(0,2)},{...modern,annotations:{}}
 ])assert.throws(()=>verify(v))
})
