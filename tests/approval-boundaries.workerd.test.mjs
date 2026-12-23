import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {deflateSync} from 'node:zlib';
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
import {createApp} from '../workers/application/index.mjs';

const photoOrigin='https://photo-context.fixture.invalid';
const inviteOrigin='https://invite-context.fixture.invalid';
const authOrigin='https://identity-context.fixture.invalid';
const ids=Object.freeze({team:'fixture-operator',a:'fixture-owner-a',b:'fixture-owner-b',dual:'fixture-dual-customer'});
const identityFor=request=>{
 const who=/^fixture=([a-z]+)$/.exec(request.headers.get('cookie')??'')?.[1];
 return Object.hasOwn(ids,who)?ids[who]:null;
};
function fixturePNG(red,green,blue){
 const chunk=(type,data)=>{
  const content=Buffer.concat([Buffer.from(type),data]),len=Buffer.alloc(4),sum=Buffer.alloc(4);let crc=0xffffffff;
  for(const byte of content){crc^=byte;for(let i=0;i<8;i++)crc=crc&1?0xedb88320^(crc>>>1):crc>>>1}
  len.writeUInt32BE(data.length);sum.writeUInt32BE((crc^0xffffffff)>>>0);
  return Buffer.concat([len,content,sum]);
 };
 return Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),
  chunk('IHDR',Buffer.from([0,0,0,1,0,0,0,1,8,2,0,0,0])),
  chunk('IDAT',deflateSync(Buffer.from([0,red,green,blue]))),chunk('IEND',Buffer.alloc(0))]);
}
async function migrate(db,files){
 for(const path of files){
  const source=await readFile(new URL(path,import.meta.url),'utf8');
  const statements=source.replace(/^\s*--.*$/gm,'').split(/;[ \t]*(?:\r?\n|$)/).map(s=>s.trim()).filter(Boolean);
  await db.batch(statements.map(sql=>db.prepare(sql)));
 }
}

test('photo approval recovery and invitation stale-save recovery use independent revision histories',async()=>{
 const outgoing=[];
 const modules=await Promise.all(['worker.mjs','review.mjs','images.mjs','recipient.mjs','desk.mjs','owner-activation.mjs'].map(async path=>({
  type:'ESModule',path,contents:await readFile(new URL('../studio-source/service/'+path,import.meta.url),'utf8')
 })));
 const mf=new Miniflare(convertV4MiniflareOptions({workers:[{
  name:'photo-context',compatibilityDate:'2026-12-01',modules,d1Databases:{DB:'photo-tenant-fixture'},
  r2Buckets:{PROOFS:'photo-private-fixture'},bindings:{AUTH_ORIGIN:authOrigin},outboundService:'context-no-egress',
  serviceBindings:{IDENTITY(request){
   assert.equal(request.url,authOrigin+'/api/auth/get-session');
   const id=identityFor(request);
   return Response.json(id?{user:{id,emailVerified:true},session:{userId:id,expiresAt:'2099-01-01T00:00:00.000Z'}}:null);
  }}
 },{
  name:'invite-context',compatibilityDate:'2026-12-01',modules:true,
  script:'export default {fetch(){return new Response("Bindings only")}}',
  d1Databases:{DB:'invitation-private-fixture'},r2Buckets:{DRAFTS:'invitation-private-drafts',PUBLISHED_HTML:'invitation-delivery-fixture'},outboundService:'context-no-egress'
 },{
  name:'context-no-egress',compatibilityDate:'2026-12-01',modules:true,
  script:'export default {fetch(request,env){return env.CAPTURE.fetch(request)}}',
  serviceBindings:{CAPTURE(request){outgoing.push(new URL(request.url).hostname);return new Response('Not permitted in fixture',{status:502})}}
 }]}));
 try{
  const photoDb=await mf.getD1Database('DB','photo-context');
  const inviteDb=await mf.getD1Database('DB','invite-context');
  const bucket=await mf.getR2Bucket('PROOFS','photo-context');
  await migrate(photoDb,['../studio-source/service/migrations/0001_photo_studio.sql','../studio-source/service/migrations/0002_private_review.sql','../studio-source/service/migrations/0003_owner_activation.sql']);
  await migrate(inviteDb,['../workers/application/migrations/0002_invitations.sql','../workers/application/migrations/0003_payments.sql','../workers/application/migrations/0004_publication.sql']);
  const invite=createApp({getIdentity:async request=>{
   const id=identityFor(request);return id?{id,email:id+'@fixture.invalid',emailVerified:true,membershipEmailVerified:true}:null;
  }});
  const requestOptions=(origin,who,method,body,raw,pass)=>({method,redirect:'manual',headers:{
   ...(who?{Cookie:'fixture='+who}:{}),...(pass?{Authorization:'Bearer '+pass}:{}),Origin:origin,
   ...(raw?{'Content-Type':'image/png'}:body===undefined?{}:{'Content-Type':'application/json'})
  },...(raw?{body:raw}:body===undefined?{}:{body:JSON.stringify(body)})});
  async function studio(path,{who,method='GET',body,raw,pass,status=200}={}){
   const response=await mf.dispatchFetch(photoOrigin+path,requestOptions(photoOrigin,who,method,body,raw,pass));
   assert.equal(response.status,status,method+' '+path+' '+(who??'scoped recipient')+
    (response.status!==status&&response.status>=400?' '+(await response.clone().text()).slice(0,240):''));
   assert.match(response.headers.get('cache-control')??'',/no-store/);
   return response;
  }
  const studioJson=async(path,options)=>(await studio(path,options)).json();
  const asBytes=async r=>Buffer.from(await r.arrayBuffer());
  const previewPolicy={scope:'account',recipientVerification:'verified-email',ownerCounts:false,
   pendingReserves:true,replacements:false,clock:'issuance',replenish:false};
  const inviteEnv={DB:inviteDb,DRAFTS:await mf.getR2Bucket('DRAFTS','invite-context'),
   PUBLISHED_HTML:await mf.getR2Bucket('PUBLISHED_HTML','invite-context'),
   APP_ORIGIN:inviteOrigin,APP_ENV:'development',SHARED_PREVIEW_POLICY:JSON.stringify(previewPolicy)};
  async function invitation(path,{method='GET',body,status=200}={}){
   const response=await invite.fetch(new Request(inviteOrigin+path,requestOptions(inviteOrigin,'dual',method,body)),inviteEnv);
   assert.equal(response.status,status,method+' '+path+
    (response.status!==status&&response.status>=400?' '+(await response.clone().text()).slice(0,240):''));
   assert.match(response.headers.get('cache-control')??'',/no-store/);
   return response;
  }
  const iJson=async(path,options)=>(await invitation(path,options)).json();
  const initial=await iJson('/api/invitations',{method:'POST',body:{templateId:'naadu'},status:201});
  const draftRoute='/api/invitations/'+initial.id;
  const save=(row,draft,status=200)=>iJson(draftRoute,{method:'PUT',status,body:{version:row.version,draft}});
  const first=await save(initial,{...initial.draft,title:'First synthetic invitation',eventDate:'2027-02-05',venue:'First venue'});
  const issued=await iJson(draftRoute+'/previews',{method:'POST',status:201,
   body:{idempotencyKey:'phase3-private-fixture',memberEmails:['fixture-recipient@example.test']}});
  const firstPreview=await (await invitation(issued.url)).text();
  assert.match(firstPreview,/First synthetic invitation/);
  const inviteState=async()=>({
   draft:await iJson(draftRoute),
   frozen:await (await invitation(issued.url)).text(),
   grants:await iJson(draftRoute+'/previews'),
   publication:await iJson(draftRoute+'/publication'),
   revisions:(await inviteDb.prepare('SELECT id,draft_version,snapshot FROM revisions WHERE invitation_id=? ORDER BY draft_version').bind(initial.id).all()).results,
  });
  const firstState=await inviteState();
  assert.equal(firstState.grants.previews.length,1);
  assert.equal(firstState.revisions.length,1);
  assert.equal(firstState.publication.url,null);
  assert.equal(firstState.publication.entitled,false);

  await photoDb.prepare('INSERT INTO photo_team_operators VALUES (?,1)').bind(ids.team).run();
  await photoDb.prepare('INSERT INTO photo_verified_purchases VALUES (?,?,1)').bind('phase3-verified-fixture',ids.dual).run();
  const post=(path,body,who='dual',status=201)=>studioJson(path,{who,method:'POST',body,status});
  const photoStudio=await post('/api/team/studios',{name:'Synthetic studio',purchaseReference:'phase3-verified-fixture',ownerSubject:ids.dual},'team');
  const activatedLink=await post('/api/team/studios/'+photoStudio.id+'/activation',{expectedGeneration:0},'team');
  const activationToken=new URLSearchParams(new URL(activatedLink.activationPath,photoOrigin).hash.slice(1)).get('activation');
  await post('/api/studio-activation/consume',{token:activationToken},'dual',200);
  const photoPath='/api/studios/'+photoStudio.id;
  const client=await post(photoPath+'/clients',{name:'Fictional client'});
  const project=await post(photoPath+'/projects',{clientId:client.id,name:'Photo-workspace project'});
  const photoGallery=await post(photoPath+'/galleries',{projectId:project.id,name:'Fictional ceremony'});
  const g=photoPath+'/galleries/'+photoGallery.id;
  const oldPhoto={assetId:'photo-a',fileName:'first.png',ceremony:'Mehendi'};
  const nextPhoto={assetId:'photo-b',fileName:'second.png',ceremony:'Sangeet'};
  const revise=(expectedVersion,items)=>post(g+'/revisions',{expectedVersion,items});
  const proof=(item,raw,status=201)=>studio(g+'/proofs/'+item.assetId,{method:'PUT',who:'dual',raw,status});
  const couplePass=version=>post(g+'/grants',{version,role:'couple',expiresInHours:24});
  const pick=(pass,assetId)=>studioJson('/api/review/picks',{
   pass:pass.token,method:'PUT',body:{expectedEdition:0,selectedAssetIds:[assetId]}});
  const approve=(pass,edition,status=201)=>studioJson('/api/review/approve',{
   pass:pass.token,method:'POST',body:{expectedEdition:edition},status});
  const final=async version=>(await studioJson(g+'/couple-approval'+(version===undefined?'':'/'+version),{who:'dual'})).approval;
  assert.equal((await revise(0,[oldPhoto])).version,1);
  await proof(oldPhoto,fixturePNG(101,51,20));
  const pass1=await couplePass(1), selected1=await pick(pass1,oldPhoto.assetId);
  const firstFinal=(await approve(pass1,selected1.edition)).approval;
  assert.equal(firstFinal.version,1);
  assert.deepEqual(firstFinal.assetIds,['photo-a']);
  assert.deepEqual(await inviteState(),firstState,'photo creation, upload and approval cannot change invitation state');

  const saved=await save(first,{...first.draft,title:'New invitation title'});
  const conflict=await save(first,{...first.draft,venue:'Recovered venue'},409);
  assert.equal(conflict.error,'version_conflict');
  assert.equal(conflict.version,saved.version);
  assert.equal(conflict.draft.title,'New invitation title');
  assert.equal(conflict.draft.venue,'First venue');
  const repaired=await save(conflict,{...conflict.draft,venue:'Recovered venue'});
  assert.equal(repaired.version,saved.version+1);
  assert.equal(repaired.draft.title,'New invitation title');
  assert.equal(repaired.draft.venue,'Recovered venue');
  assert.deepEqual(await final(),firstFinal,'invitation edits do not change current photo approval');
  assert.deepEqual(await final(1),firstFinal);
  const fixedInvitationState=await inviteState();
  assert.equal(fixedInvitationState.frozen,firstPreview);
  assert.deepEqual(fixedInvitationState.grants,firstState.grants);
  assert.deepEqual(fixedInvitationState.revisions,firstState.revisions);
  assert.equal(fixedInvitationState.publication.url,null);

  // An existing photo ID cannot silently swap bytes under a frozen proof.
  const oldBytes=await asBytes(await studio(g+'/proofs/'+oldPhoto.assetId,{who:'dual'}));
  await proof(oldPhoto,fixturePNG(30,120,255),409);
  assert.deepEqual(await asBytes(await studio(g+'/proofs/'+oldPhoto.assetId,{who:'dual'})),oldBytes);
  const next=await revise(1,[oldPhoto,nextPhoto]);
  assert.equal(next.version,2);
  await approve(pass1,selected1.edition,404);
  assert.equal(await final(),null);
  assert.deepEqual(await final(1),firstFinal,'archive still contains the exact result approved for version 1');
  const oldRevision=await studioJson(g+'/revisions/1',{who:'dual'});
  assert.deepEqual(oldRevision.items,[oldPhoto]);
  assert.deepEqual(await inviteState(),fixedInvitationState,'a photo-only change does not invalidate invitation state or consume a preview');

  await proof(nextPhoto,fixturePNG(3,18,90));
  const pass2=await couplePass(2), selected2=await pick(pass2,nextPhoto.assetId);
  const secondFinal=(await approve(pass2,selected2.edition)).approval;
  assert.equal(secondFinal.version,2);
  assert.deepEqual(secondFinal.assetIds,['photo-b']);
  assert.deepEqual(await final(),secondFinal);
  assert.deepEqual(await final(1),firstFinal);
  assert.deepEqual(await inviteState(),fixedInvitationState,'recovering the photo final cannot publish or reissue an invitation');
  assert.deepEqual(outgoing,[]);
 }finally{await mf.dispose();}
});
