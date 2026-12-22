import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';
import { build } from 'esbuild';
import { Miniflare, convertV4MiniflareOptions } from 'miniflare';
import { readAuthEmail } from '../workers/application/auth-email.mjs';

// Fixture transport only: the synthetic browser origin sends auth requests through a
// Worker service binding and studio requests to the actual studio Worker. No hosted route,
// cookie Domain, sign-in UI, email provider, or resource ID comes from this test.
const origin = 'https://localhost:8788';
const root = fileURLToPath(new URL('..', import.meta.url));
const binding = {
  APP_ORIGIN: origin, APP_ENV: 'development', AUTH_LOCAL_DEV: 'true', AUTH_EMAIL_MODE: 'capture',
  AUTH_EMAIL_OUTBOX_KEY: randomBytes(36).toString('hex'), BETTER_AUTH_SECRET: randomBytes(36).toString('hex'),
};
const files = ['worker.mjs', 'owner-activation.mjs', 'desk.mjs', 'recipient.mjs', 'review.mjs', 'images.mjs'];
const entry = `import studio from './worker.mjs';
export default {fetch(request,env) {
  if (new URL(request.url).origin !== ${JSON.stringify(origin)}) return new Response(null,{status:404});
  const path=new URL(request.url).pathname;
  if (path==='/__fixture/binding-missing' || path==='/__fixture/origin-not-canonical') {
    const req=new Request(new URL('/api/session',request.url),request);
    return studio.fetch(req,path.endsWith('missing')?{DB:env.DB,AUTH_ORIGIN:env.AUTH_ORIGIN}:
      {DB:env.DB,IDENTITY:env.IDENTITY,AUTH_ORIGIN:env.AUTH_ORIGIN+'/'});
  }
  if (path.startsWith('/api/auth/')) return env.IDENTITY.fetch(request);
  return studio.fetch(request,env);
}};`;
const auth = `import {handleAuth} from './workers/application/auth.mjs';export default {fetch:handleAuth};`;

async function migrate(db, directory, files) {
  for (const file of files) {
    const sql = await readFile(new URL(directory+file, import.meta.url), 'utf8');
    await db.batch(sql.replace(/^\s*--.*$/gm,'').split(/;[ \t]*(?:\r?\n|$)/)
      .map(s=>s.trim()).filter(Boolean).map(s=>db.prepare(s)));
  }
}

test('actual Better Auth email verification and host-only session gate purchased Photo Studio activation', async t => {
  const { outputFiles } = await build({stdin:{contents:auth,resolveDir:root},bundle:true,write:false,
    platform:'browser',format:'esm',conditions:['workerd','worker','module'],external:['node:*','cloudflare:*']});
  const modules = await Promise.all(files.map(async path=>({type:'ESModule',path,
    contents:await readFile(new URL('../studio-source/service/'+path, import.meta.url),'utf8')})));
  const egress = [];
  const locals = new Miniflare(convertV4MiniflareOptions({workers:[
    {name:'studio-entry',compatibilityDate:'2026-12-10',
      modules:[{type:'ESModule',path:'fixture.mjs',contents:entry},...modules],
      d1Databases:{DB:'empty-studio-fixture'},r2Buckets:{PROOFS:'empty-proof-fixture'},
      bindings:{AUTH_ORIGIN:origin},serviceBindings:{IDENTITY:'auth-service'},outboundService:'disabled-egress'},
    {name:'auth-service',compatibilityDate:'2026-12-10',compatibilityFlags:['nodejs_compat'],
      modules:[{type:'ESModule',path:'auth.mjs',contents:outputFiles[0].text}],
      d1Databases:{DB:'empty-auth-fixture'},bindings:binding,outboundService:'disabled-egress'},
    {name:'disabled-egress',compatibilityDate:'2026-12-10',modules:true,
      script:'export default {fetch(request,env){return env.RECORD.fetch(request)}}',
      serviceBindings:{RECORD(req){egress.push(new URL(req.url).hostname);return new Response(null,{status:502});}}},
  ]}));
  t.after(async()=>{await locals.dispose();assert.deepEqual(egress,[]);});
  const authDb=await locals.getD1Database('DB','auth-service');
  const studioDb=await locals.getD1Database('DB','studio-entry');
  await migrate(authDb,'../workers/application/migrations/',['0001_auth.sql']);
  await migrate(studioDb,'../studio-source/service/migrations/',['0001_photo_studio.sql','0002_private_review.sql','0003_owner_activation.sql']);

  function browser(label) {
    const email=label+'@example.invalid', password='Fixture only passphrase '+randomBytes(12).toString('hex');
    let cookie;
    async function fetch(path,body,opts={}){
      const url=new URL(path,origin);
      assert.equal(url.origin,origin,'Fixture never transfers a session to a different browser origin');
      const method=opts.method??(body===undefined?'GET':'POST');
      const result=await locals.dispatchFetch(url,{method,
        redirect:'manual',headers:{...(method==='GET'?{}:{Origin:origin}),...(body===undefined||opts.raw?{}:{'content-type':'application/json'}),
        ...(cookie?{cookie}:{}),...opts.headers},...(body===undefined?{}:{body:opts.raw?body:JSON.stringify(body)})});
      const type=result.headers.get('content-type')??'';
      const data=type.includes('application/json')?await result.json():await result.text();
      if(opts.status!==undefined)assert.equal(result.status,opts.status,path);
      const value=result.headers.getSetCookie().find(x=>x.startsWith('__Secure-better-auth.session_token='));
      if(value){
        assert.match(value,/;\s*Secure/i);assert.match(value,/;\s*HttpOnly/i);
        assert.match(value,/;\s*SameSite=Lax/i);assert.doesNotMatch(value,/;\s*Domain=/i);
        cookie=value.split(';')[0];
      }
      return {result,data};
    }
    return {email,fetch,signup:()=>fetch('/api/auth/sign-up/email',{name:label,email,password}, {status:200}),
      login:(opts)=>fetch('/api/auth/sign-in/email',{email,password},opts)};
  }
  async function verify(email){
    const rows=await authDb.prepare("SELECT * FROM auth_email_outbox WHERE purpose='verify' AND ciphertext IS NOT NULL").all();
    for(const row of rows.results){
      const data=await readAuthEmail(binding,row);
      if(data.email!==email)continue;
      assert.equal(new URL(data.url).origin,origin);
      const r=await locals.dispatchFetch(data.url,{redirect:'manual'});
      assert.ok([302,303].includes(r.status),'captured local verification completes');
      assert.equal(new URL(r.headers.get('location'),origin).pathname,'/app/');
      return;
    }
    assert.fail('Expected a local verification message');
  }
  const operator=browser('fulfilment'), owner=browser('owner'), personal=browser('personal');
  const make=async actor=>(await actor.signup()).data.user.id;
  const opId=await make(operator), ownerId=await make(owner), personalId=await make(personal);
  assert.notEqual(ownerId,personalId);
  await operator.fetch('/api/session',undefined,{status:401});
  await verify(operator.email); await verify(personal.email);
  for(const actor of [operator,personal]){
    const result=await actor.login({status:200});assert.ok(!Object.hasOwn(result.data,'token'));
    assert.ok((await actor.fetch('/api/auth/get-session')).data.user.emailVerified);
    assert.deepEqual((await actor.fetch('/api/session',undefined,{status:200})).data.studios,[]);
  }
  await studioDb.prepare('INSERT INTO photo_team_operators VALUES(?,1)').bind(opId).run();
  const buying={name:'Fictional purchased workspace',purchaseReference:'synthetic-verification-only',ownerSubject:ownerId};
  await studioDb.prepare('INSERT INTO photo_verified_purchases VALUES(?,?,1)').bind(buying.purchaseReference,ownerId).run();
  await personal.fetch('/api/team/studios',buying,{status:403});
  const s=(await operator.fetch('/api/team/studios',buying,{status:201})).data;
  assert.equal(s.activationStatus,'pending');
  const activationPath='/api/team/studios/'+s.id+'/activation';
  const issueConcurrently=async expectedGeneration=>{
    const attempts=await Promise.all([
      operator.fetch(activationPath,{expectedGeneration}),
      operator.fetch(activationPath,{expectedGeneration}),
    ]);
    assert.deepEqual(attempts.map(a=>a.result.status).sort((a,b)=>a-b),[201,409]);
    const won=attempts.find(a=>a.result.status===201).data;
    const conflict=attempts.find(a=>a.result.status===409).data;
    assert.equal(Object.hasOwn(conflict,'activationPath'),false);
    const {data:status}=await operator.fetch(activationPath,undefined,{status:200});
    assert.deepEqual(status,{activationStatus:'issued',generation:expectedGeneration+1,expiresAt:won.expiresAt});
    const timing=await studioDb.prepare('SELECT issued_at,expires_at FROM photo_owner_activations WHERE studio_id=?')
      .bind(s.id).first();
    assert.equal(timing.expires_at-timing.issued_at,86_400,'the approved 24 hours applies to the winning link');
    const issuedToken=new URLSearchParams(won.activationPath.split('#')[1]).get('activation');
    assert.ok(issuedToken?.startsWith('sa1_'));
    return issuedToken;
  };
  const originalToken=await issueConcurrently(0);
  const token=await issueConcurrently(1);
  assert.ok(token!==originalToken,'explicit reissue replaces the older link');
  assert.equal((await owner.login()).result.status,403,'unverified owner receives no session');
  await owner.fetch('/api/studio-activation/consume',{token},{status:401});
  await personal.fetch('/api/studio-activation/consume',{token},{status:409});
  await verify(owner.email); await owner.login({status:200});
  assert.deepEqual((await owner.fetch('/api/session',undefined,{status:200})).data.studios,[]);
  await owner.fetch('/api/studios/'+s.id+'/clients',undefined,{status:404});
  await owner.fetch('/api/studio-activation/consume',{token:originalToken},{status:409});
  const confirmations=await Promise.all([
    owner.fetch('/api/studio-activation/consume',{token}),
    owner.fetch('/api/studio-activation/consume',{token}),
  ]);
  assert.deepEqual(confirmations.map(c=>c.result.status).sort((a,b)=>a-b),[200,409]);
  assert.deepEqual(confirmations.find(c=>c.result.status===200).data,{id:s.id,activationStatus:'activated'});
  const membership=await studioDb.prepare('SELECT count(*) AS n FROM photo_studio_memberships WHERE studio_id=? AND subject=? AND active=1')
    .bind(s.id,ownerId).first();
  assert.equal(membership.n,1);
  const activationRecord=await studioDb.prepare('SELECT used_at,token_digest FROM photo_owner_activations WHERE studio_id=?')
    .bind(s.id).first();
  assert.equal(typeof activationRecord.used_at,'number');
  assert.equal(activationRecord.token_digest,null);
  const audit=await studioDb.prepare('SELECT generation,kind,actor FROM photo_owner_activation_events WHERE studio_id=? ORDER BY generation,kind DESC')
    .bind(s.id).all();
  assert.deepEqual(audit.results,[
    {generation:1,kind:'issued',actor:opId},
    {generation:2,kind:'issued',actor:opId},
    {generation:2,kind:'consumed',actor:ownerId},
  ]);
  const access=(await owner.fetch('/api/session',undefined,{status:200})).data;
  assert.deepEqual(access.studios,[{id:s.id,name:s.name}]);assert.equal(access.teamAdmin,false);
  await owner.fetch('/__fixture/binding-missing',undefined,{status:401});
  await owner.fetch('/__fixture/origin-not-canonical',undefined,{status:401});
  await personal.fetch('/api/studios/'+s.id+'/clients',undefined,{status:404});
  await owner.fetch('/api/studio-activation/consume',{token},{status:409});
  await owner.fetch('/api/auth/sign-out',{}, {status:200});
  await owner.fetch('/api/session',undefined,{status:401});
  await owner.login({status:200}); // Activation is durable; a new session needs no magic link.
  assert.deepEqual((await owner.fetch('/api/session',undefined,{status:200})).data.studios,access.studios);

  // Legitimate review pass issued by the activated Studio owner. Revoking only
  // their Studio membership must withdraw it without deleting their identity/proof.
  const studioPath='/api/studios/'+s.id;
  const client=(await owner.fetch(studioPath+'/clients',{name:'Fictional review client'},{status:201})).data;
  const project=(await owner.fetch(studioPath+'/projects',{name:'Fictional project',clientId:client.id},{status:201})).data;
  const gallery=(await owner.fetch(studioPath+'/galleries',{name:'Fictional review gallery',projectId:project.id},{status:201})).data;
  const galleryPath=studioPath+'/galleries/'+gallery.id;
  const assetId='local-revocation-proof';
  const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGOYxmMIAAIPANQ6RS4dAAAAAElFTkSuQmCC','base64');
  await owner.fetch(galleryPath+'/revisions',{expectedVersion:0,items:[{assetId,fileName:'synthetic.png'}]},{status:201});
  await owner.fetch(galleryPath+'/proofs/'+assetId,png,{status:201,method:'PUT',raw:true,headers:{'Content-Type':'image/png'}});
  const {data:grant}=await owner.fetch(galleryPath+'/grants',{role:'couple',version:1,expiresInHours:1},{status:201});
  const reviewPath='/api/review', proofPath=reviewPath+'/proofs/'+assetId;
  const review=path=>locals.dispatchFetch(origin+path,{headers:{Authorization:'Bearer '+grant.token}});
  const reviewed=await review(reviewPath);
  assert.equal(reviewed.status,200);
  assert.equal((await reviewed.json()).items[0].assetId,assetId);
  const proof=await review(proofPath);
  assert.equal(proof.status,200);
  assert.match(proof.headers.get('cache-control'),/private, no-store/);
  const received=Buffer.from(await proof.arrayBuffer());
  assert.deepEqual(received.subarray(0,8),png.subarray(0,8));
  assert.equal(received.readUInt32BE(16),1);
  assert.equal(received.readUInt32BE(20),1);

  await operator.fetch('/api/team/studios/'+s.id+'/members/'+encodeURIComponent(ownerId),undefined,{status:204,method:'DELETE'});
  assert.equal((await owner.fetch('/api/auth/get-session',undefined,{status:200})).data.user.id,ownerId,
    'normal Studio revocation must not revoke the personal Better Auth session');
  assert.deepEqual((await owner.fetch('/api/session',undefined,{status:200})).data.studios,[]);
  await owner.fetch(galleryPath,undefined,{status:404});
  await owner.fetch(galleryPath+'/proofs/'+assetId,undefined,{status:404});
  for (const path of [reviewPath,proofPath]) {
    const result=await review(path);
    assert.equal(result.status,404);
    assert.match(result.headers.get('cache-control'),/private, no-store/);
    assert.doesNotMatch(await result.text(),/Fictional review gallery|synthetic\.png/);
  }
  const {data:withdrawn}=await operator.fetch(activationPath,undefined,{status:200});
  assert.equal(withdrawn.activationStatus,'revoked');
  assert.equal((await studioDb.prepare('SELECT count(*) AS n FROM photo_proofs WHERE studio_id=? AND gallery_id=?')
    .bind(s.id,gallery.id).first()).n,1,'normal access withdrawal does not delete the protected proof');

});
