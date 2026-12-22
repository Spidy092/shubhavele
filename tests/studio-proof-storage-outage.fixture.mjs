import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {deflateSync} from 'node:zlib';

const origin='https://photo-journey.fixture.invalid';
const owner='proof-store-rehearsal-owner';
const operator='proof-store-rehearsal-operator';
const fixtureWorker='journey-photo';

function proofFixture(){
 const chunk=(type,data)=>{
  const content=Buffer.concat([Buffer.from(type),data]),len=Buffer.alloc(4),sum=Buffer.alloc(4);let crc=0xffffffff;
  for(const byte of content){crc^=byte;for(let i=0;i<8;i++)crc=crc&1?0xedb88320^(crc>>>1):crc>>>1;}
  len.writeUInt32BE(data.length);sum.writeUInt32BE((crc^0xffffffff)>>>0);
  return Buffer.concat([len,content,sum]);
 };
 return Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),
  chunk('IHDR',Buffer.from([0,0,0,1,0,0,0,1,8,2,0,0,0])),
  chunk('IDAT',deflateSync(Buffer.from([0,10,125,190]))),chunk('IEND',Buffer.alloc(0))]);
}

export async function studioOutageWorker(outboundService){
 const modules=await Promise.all(['worker.mjs','review.mjs','images.mjs','recipient.mjs','desk.mjs','owner-activation.mjs'].map(async path=>({
  type:'ESModule',path,contents:await fs.readFile(new URL('../studio-source/service/'+path,import.meta.url),'utf8')
 })));
 return {name:fixtureWorker,compatibilityDate:'2026-12-01',routes:[new URL(origin).hostname+'/*'],outboundService,
  modules:[{type:'ESModule',path:'fixture.mjs',contents:`
   import studio from './worker.mjs';
   let available=true;
   export default {fetch(request,env){
    const url=new URL(request.url);
    if(url.pathname==='/__fixture/restore-proofs'){available=true;return new Response(null,{status:204});}
    if(url.pathname==='/__fixture/isolate-proofs'){available=false;return new Response(null,{status:204});}
    const storage=available?env.PROOFS:{
     get(){throw new Error('Synthetic private proof read interruption')},
     put(){throw new Error('Synthetic private proof write interruption')}
    };
    return studio.fetch(request,{...env,PROOFS:storage});
   }};
  `},...modules],d1Databases:{DB:'journey-photo-db'},r2Buckets:{PROOFS:'journey-photo-proofs'},
  bindings:{AUTH_ORIGIN:origin},serviceBindings:{IDENTITY(request){
   assert.equal(request.url,origin+'/api/auth/get-session');
   const id=new Map([['fixture=proof-owner',owner],['fixture=proof-operator',operator]]).get(request.headers.get('cookie'));
   if(!id)return Response.json(null);
   return Response.json({user:{id,emailVerified:true},session:{userId:id,expiresAt:'2099-01-01T00:00:00.000Z'}});
  }}};
}

export async function preparePrivateProof(mf){
 const db=await mf.getD1Database('DB',fixtureWorker), bucket=await mf.getR2Bucket('PROOFS',fixtureWorker);
 for(const name of ['0001_photo_studio.sql','0002_private_review.sql','0003_owner_activation.sql']){
  const source=await fs.readFile(new URL('../studio-source/service/migrations/'+name,import.meta.url),'utf8');
  const statements=source.replace(/^\s*--.*$/gm,'').split(/;[ \t]*(?:\r?\n|$)/).map(s=>s.trim()).filter(Boolean);
  await db.batch(statements.map(sql=>db.prepare(sql)));
 }
 const purchase='fixture-operations-purchase';
 await db.prepare('INSERT INTO photo_team_operators VALUES (?,1)').bind(operator).run();
 await db.prepare('INSERT INTO photo_verified_purchases VALUES (?,?,1)').bind(purchase,owner).run();
 const png=proofFixture();
 async function send(path,{method='GET',body,raw,pass,actor='owner'}={}){
  return mf.dispatchFetch(origin+path,{method,redirect:'manual',headers:{origin,
   ...(pass?{Authorization:'Bearer '+pass}:{Cookie:'fixture=proof-'+actor}),
   ...(raw?{'Content-Type':'image/png'}:body?{'Content-Type':'application/json'}:{})},
  body:raw??(body===undefined?undefined:JSON.stringify(body))});
 }
 async function posted(path,body,actor='owner',status=201){
  const r=await send(path,{method:'POST',body,actor});
  assert.equal(r.status,status,path+' '+(await r.clone().text()).slice(0,250));
  return r.json();
 }
 const team='/api/team/studios';
 const studio=await posted(team,{name:'Fictional rehearsal studio',purchaseReference:purchase,ownerSubject:owner},'operator');
 const link=await posted(team+'/'+studio.id+'/activation',{expectedGeneration:0},'operator');
 const token=new URLSearchParams(link.activationPath.split('#')[1]).get('activation');
 await posted('/api/studio-activation/consume',{token},'owner',200);
 const path='/api/studios/'+studio.id;
 const client=await posted(path+'/clients',{name:'Fictional rehearsal client'});
 const project=await posted(path+'/projects',{clientId:client.id,name:'Synthetic private event'});
 const gallery=await posted(path+'/galleries',{projectId:project.id,name:'Synthetic private gallery'});
 const galleryPath=path+'/galleries/'+gallery.id;
 await posted(galleryPath+'/revisions',{expectedVersion:0,items:[
  {assetId:'existing',fileName:'private-proof.png'},{assetId:'waiting',fileName:'not-yet-saved.png'}
 ]});
 const upload=asset=>send(galleryPath+'/proofs/'+asset,{method:'PUT',raw:png});
 assert.equal((await upload('existing')).status,201);
 const grant=await posted(galleryPath+'/grants',{role:'couple',version:1,expiresInHours:1});
 const requestProof=()=>send('/api/review/proofs/existing',{pass:grant.token});
 const first=await requestProof();
 assert.equal(first.status,200);assert.match(first.headers.get('cache-control'),/private, no-store/);
 const exact=Buffer.from(await first.arrayBuffer());
 async function proveRestored(){
  assert.equal((await send('/__fixture/restore-proofs')).status,204);
  const actual=await requestProof();
  assert.equal(actual.status,200);assert.match(actual.headers.get('cache-control'),/private, no-store/);
  assert.deepEqual(Buffer.from(await actual.arrayBuffer()),exact,'the same private pass recovers the exact previously stored proof bytes');
  assert.equal((await upload('waiting')).status,201,'the failed upload can be retried explicitly');
  assert.equal((await bucket.list()).objects.length,2);
  assert.equal((await db.prepare('SELECT COUNT(*) AS n FROM photo_review_grants').first()).n,1);
 }
 async function proveUnavailable(){
  assert.equal((await send('/__fixture/isolate-proofs')).status,204);
  const [read,write]=await Promise.all([requestProof(),upload('waiting')]);
  assert.ok(read.status>=500,'proof store failure is not a proof response');
  assert.match(read.headers.get('cache-control'),/private, no-store/);
  assert.doesNotMatch(await read.text(),/Synthetic private proof read interruption|private-proof\.png/);
  assert.equal(write.status,503);
  assert.equal((await db.prepare("SELECT COUNT(*) AS n FROM photo_proofs WHERE asset_id='waiting'").first()).n,0);
  assert.equal((await bucket.list()).objects.length,1);
  assert.equal((await send('/api/review',{pass:grant.token})).status,200,'the scoped gallery is still readable');
 }
 return {proveUnavailable,proveRestored};
}
