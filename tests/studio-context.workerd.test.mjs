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

test('two purchased studios and a dual-role customer keep identity, proof bytes and revocation scoped',async()=>{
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
  d1Databases:{DB:'invitation-private-fixture'},outboundService:'context-no-egress'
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
  await migrate(inviteDb,['../workers/application/migrations/0002_invitations.sql']);
  const invite=createApp({getIdentity:async request=>{
   const id=identityFor(request);return id?{id,emailVerified:true,membershipEmailVerified:true}:null;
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
  const staffIds=async who=>(await studioJson('/api/session',{who})).studios.map(s=>s.id).sort();
  const asBytes=async r=>Buffer.from(await r.arrayBuffer());
  const teamRoute='/api/team/studios';
  const localDraft=await invite.fetch(new Request(inviteOrigin+'/api/invitations',requestOptions(inviteOrigin,'dual','POST',{templateId:'naadu'})),{DB:inviteDb,APP_ORIGIN:inviteOrigin,APP_ENV:'development'});
  assert.equal(localDraft.status,201);
  const invitation=await localDraft.json();
  assert.equal(invitation.templateId,'naadu');
  assert.deepEqual(await staffIds('dual'),[]);
  await photoDb.prepare('INSERT INTO photo_team_operators VALUES (?,1)').bind(ids.team).run();
  async function createStudio(who){
   const ref='fixture-purchased-'+who;
   await photoDb.prepare('INSERT INTO photo_verified_purchases VALUES (?,?,1)').bind(ref,ids[who]).run();
   const post=(path,body,actor=who,status=201)=>studioJson(path,{who:actor,method:'POST',body,status});
   const s=await post(teamRoute,{name:'Synthetic '+who,purchaseReference:ref,ownerSubject:ids[who]},'team');
   const link=await post(teamRoute+'/'+s.id+'/activation',{expectedGeneration:0},'team');
   await post('/api/studio-activation/consume',{token:new URLSearchParams(link.activationPath.split('#')[1]).get('activation')},who,200);
   const path='/api/studios/'+s.id;
   const c=await post(path+'/clients',{name:'Same fictional client name'});
   const p=await post(path+'/projects',{clientId:c.id,name:'Same event name'});
   const g=await post(path+'/galleries',{projectId:p.id,name:'Same gallery name'});
   const gallery=path+'/galleries/'+g.id;
   await post(gallery+'/revisions',{expectedVersion:0,items:[{assetId:'same-id',fileName:'same.png'},...(who==='b'?[{assetId:'only-b',fileName:'extra.png'}]:[])]});
   return {id:s.id,gallery,galleryId:g.id};
  }
  const a=await createStudio('a'),b=await createStudio('b');
  const aPath=a.gallery+'/proofs/same-id',bPath=b.gallery+'/proofs/same-id',third=b.gallery+'/proofs/only-b';
  const grantMember=s=>studioJson(teamRoute+'/'+s.id+'/members',{who:'team',method:'POST',body:{subject:ids.dual}});
  const openPass=(s,who)=>studioJson(s.gallery+'/grants',{who,method:'POST',status:201,body:{version:1,role:'family',expiresInHours:24}});
  const pngA=fixturePNG(180,30,40),pngB=fixturePNG(40,90,180);
  await studio(aPath,{who:'a',method:'PUT',raw:pngA,status:201});
  await studio(bPath,{who:'b',method:'PUT',raw:pngB,status:201});
  await studio(third,{who:'b',method:'PUT',raw:pngB,status:201});
  await studio(aPath,{who:'dual',status:404});
  await studio(bPath,{who:'team',status:404});
  await grantMember(a);
  assert.deepEqual(await staffIds('dual'),[a.id]);
  const dualA=await openPass(a,'dual'),ownerA=await openPass(a,'a');
  const bytesA=await asBytes(await studio(aPath,{who:'dual'}));
  await studio(bPath,{who:'dual',status:404});
  await studio(bPath,{who:'dual',method:'PUT',raw:pngA,status:404});
  await studio(aPath,{who:'b',status:404});
  await grantMember(b);
  assert.deepEqual(await staffIds('dual'),[a.id,b.id].sort());
  const dualB=await openPass(b,'dual');
  const bytesB=await asBytes(await studio(bPath,{who:'dual'}));
  assert.notDeepEqual(bytesA,bytesB,'same asset ID and filename resolve to different approved scope bytes');
  const recipient=async(pass,asset='same-id',status=200)=>asBytes(await studio('/api/review/proofs/'+asset,{pass,status}));
  assert.deepEqual(await recipient(dualA.token),bytesA);
  assert.deepEqual(await recipient(dualB.token),bytesB);
  await recipient(dualA.token,'only-b',404);
  await studio(aPath,{pass:ownerA.token,status:401});
  const proofRows=(await photoDb.prepare('SELECT studio_id,gallery_id,asset_id,storage_key FROM photo_proofs').all()).results;
  assert.equal(proofRows.length,3);
  const aRow=proofRows.find(r=>r.studio_id===a.id&&r.gallery_id===a.galleryId&&r.asset_id==='same-id');
  const bRow=proofRows.find(r=>r.studio_id===b.id&&r.gallery_id===b.galleryId&&r.asset_id==='same-id');
  assert.ok(aRow&&bRow&&aRow.storage_key!==bRow.storage_key);
  assert.deepEqual(Buffer.from(await (await bucket.get(aRow.storage_key)).arrayBuffer()),bytesA);
  assert.deepEqual(Buffer.from(await (await bucket.get(bRow.storage_key)).arrayBuffer()),bytesB);
  assert.equal((await bucket.list()).objects.length,3,'a denied request did not create a proof object');
  await studio(teamRoute+'/'+a.id+'/members/'+ids.dual,{who:'team',method:'DELETE',status:204});
  assert.deepEqual(await staffIds('dual'),[b.id]);
  await studio(aPath,{who:'dual',status:404});
  await recipient(dualA.token,'same-id',404);
  assert.deepEqual(await recipient(ownerA.token),bytesA);
  assert.deepEqual(await recipient(dualB.token),bytesB);
  assert.deepEqual(await asBytes(await studio(bPath,{who:'dual'})),bytesB);
  assert.equal((await bucket.list()).objects.length,3,'access revocation did not mutate physical proof objects');
  const inviteRead=await invite.fetch(new Request(inviteOrigin+'/api/invitations/'+invitation.id,requestOptions(inviteOrigin,'dual','GET')),{DB:inviteDb,APP_ORIGIN:inviteOrigin,APP_ENV:'development'});
  assert.equal(inviteRead.status,200);
  assert.equal((await inviteRead.json()).id,invitation.id);
  assert.equal((await photoDb.prepare("SELECT 1 FROM sqlite_master WHERE name='invitations'").first()),null);
  assert.equal((await inviteDb.prepare("SELECT 1 FROM sqlite_master WHERE name='photo_studios'").first()),null);
  assert.deepEqual(outgoing,[]);
 }finally{await mf.dispose();}
});

