import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';
import { build } from 'esbuild';
import { Miniflare, convertV4MiniflareOptions } from 'miniflare';
import { readAuthEmail } from '../workers/application/auth-email.mjs';

// Fixture transport only: the synthetic browser origin routes account/invitation requests
// through the application Worker and Studio requests through the Studio Worker. The latter
// uses the same app service binding for identity; no hosted route or external provider is used.
const origin = 'https://localhost:8788';
const root = fileURLToPath(new URL('..', import.meta.url));
const binding = {
  APP_ORIGIN: origin, APP_ENV: 'development', AUTH_LOCAL_DEV: 'true', AUTH_EMAIL_MODE: 'capture',
  AUTH_EMAIL_OUTBOX_KEY: randomBytes(36).toString('hex'), BETTER_AUTH_SECRET: randomBytes(36).toString('hex'),
  MAX_UPLOAD_BYTES:'500000', MAX_IMAGE_DIMENSION:'1000', MAX_IMAGES_PER_INVITATION:'3',
  SHARED_PREVIEW_POLICY:JSON.stringify({scope:'account',recipientVerification:'verified-email',ownerCounts:false,
    pendingReserves:true,replacements:false,clock:'issuance',replenish:false}),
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
  if (path.startsWith('/api/auth/') || path==='/api/invitations' || path.startsWith('/api/invitations/') ||
      path.startsWith('/preview/') || path.startsWith('/share-preview/')) return env.IDENTITY.fetch(request);
  return studio.fetch(request,env);
}};`;
const customer = `export { default } from './workers/application/index.mjs';`;

async function migrate(db, directory, files) {
  for (const file of files) {
    const sql = await readFile(new URL(directory+file, import.meta.url), 'utf8');
    await db.batch(sql.replace(/^\s*--.*$/gm,'').split(/;[ \t]*(?:\r?\n|$)/)
      .map(s=>s.trim()).filter(Boolean).map(s=>db.prepare(s)));
  }
}

async function checkActivationDashboards(t, locals, personal, owner, link, studioId) {
  const { chromium, expect } = await import('@playwright/test');
  const files = new Map([['/app/','app/index.html'],['/app/studio.js','app/studio.js'],['/app/studio.css','app/studio.css']]);
  const types = { '.js':'text/javascript', '.css':'text/css', '.html':'text/html; charset=utf-8',
    '.svg':'image/svg+xml', '.webp':'image/webp', '.png':'image/png', '.woff2':'font/woff2' };
  const instance = await chromium.launch({ executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE||undefined,
    args:['--no-sandbox','--disable-dev-shm-usage','--renderer-process-limit=2'] });
  t.after(() => instance.close());
  const offOrigin=[], pageErrors=[], posts=[];
  async function pageAs(actor) {
    const ctx=await instance.newContext({viewport:{width:390,height:844},reducedMotion:'reduce'});
    const cookie=actor.sessionCookie();
    assert.ok(cookie);
    await ctx.addCookies([{name:cookie.slice(0,cookie.indexOf('=')),value:cookie.slice(cookie.indexOf('=')+1),
      url:origin+'/',httpOnly:true,sameSite:'Lax',secure:true}]);
    await ctx.route('**/*',async route=>{
      const request=route.request(),url=new URL(request.url());
      if(url.origin!==origin){offOrigin.push(url.origin);return route.abort();}
      // Serve only the compiled app page/its public assets and exact Worker routes.
      const publicFile=files.get(url.pathname)??(/^\/(?:_astro|brand)\/[a-z0-9_.-]+$/i.test(url.pathname)
        ?url.pathname.slice(1):null);
      if(publicFile){
        const body=await readFile(new URL('../dist/'+publicFile,import.meta.url)).catch(error=>{
          if(error.code==='ENOENT'&&!files.has(url.pathname))return null;
          throw error;
        });
        return body?route.fulfill({status:200,body,contentType:types[publicFile.slice(publicFile.lastIndexOf('.'))]})
          :route.fulfill({status:404,body:''});
      }
      if(!/^(?:\/api\/|\/desk\/|\/activate\/)/.test(url.pathname))return route.fulfill({status:404,body:''});
      const method=request.method(), body=request.postDataBuffer();
      if(method==='POST')posts.push(url.pathname);
      const result=await locals.dispatchFetch(url,{method,headers:await request.allHeaders(),redirect:'manual',
        ...(body?{body}:{})});
      return route.fulfill({status:result.status,headers:Object.fromEntries(result.headers),body:Buffer.from(await result.arrayBuffer())});
    });
    const page=await ctx.newPage();
    page.on('pageerror',error=>pageErrors.push(error.name));
    return page;
  }
  const customerPage=await pageAs(personal);
  await customerPage.goto(origin+'/app/');
  await expect(customerPage.getByRole('heading',{name:'Your invitations'})).toBeVisible();
  await expect(customerPage.getByRole('heading',{name:'Start a design'})).toBeVisible();
  await expect(customerPage.getByRole('heading',{name:'Gallery delivery'})).toHaveCount(0);
  await customerPage.goto(origin+'/activate/team/');
  await expect(customerPage.locator('#result')).toContainText('Only the Shubhavele fulfilment team can issue studio links.');
  await expect(customerPage.locator('#team')).toBeHidden();
  await customerPage.context().close();

  const ownerPage=await pageAs(owner);
  await ownerPage.goto(origin+link);
  const activate=ownerPage.getByRole('button',{name:'Activate my studio'});
  await expect(activate).toBeEnabled();
  assert.equal(Boolean(new URL(ownerPage.url()).hash),false,'before redemption the browser removes the fragment from its URL');
  assert.deepEqual(posts,[],'visiting either page must not create a Studio or activate it');
  await activate.click();
  await expect(ownerPage.locator('#status')).toContainText('Your Photo Studio is active');
  await ownerPage.getByRole('link',{name:'Open studio desk'}).click();
  await expect(ownerPage.getByRole('heading',{name:'Gallery delivery'})).toBeVisible();
  await expect(ownerPage.getByLabel('Your studio')).toHaveValue(studioId);
  await expect(ownerPage.getByRole('link',{name:'Manage studio owner activation'})).toBeHidden();
  await expect(ownerPage.getByRole('heading',{name:'Your invitations'})).toHaveCount(0);
  assert.deepEqual(posts,['/api/studio-activation/consume']);
  assert.deepEqual(offOrigin,[]);
  assert.deepEqual(pageErrors,[]);
}

test('verified Photo Studio activation and team withdrawal leave the owner\'s frozen personal invitation intact', {timeout:120_000}, async t => {
  const { outputFiles } = await build({stdin:{contents:customer,resolveDir:root},bundle:true,write:false,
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
      modules:[{type:'ESModule',path:'application.mjs',contents:outputFiles[0].text}],
      d1Databases:{DB:'empty-auth-fixture'},r2Buckets:{DRAFTS:'empty-invitation-fixture'},bindings:binding,outboundService:'disabled-egress'},
    {name:'disabled-egress',compatibilityDate:'2026-12-10',modules:true,
      script:'export default {fetch(request,env){return env.RECORD.fetch(request)}}',
      serviceBindings:{RECORD(req){egress.push(new URL(req.url).hostname);return new Response(null,{status:502});}}},
  ]}));
  t.after(async()=>{await locals.dispose();assert.deepEqual(egress,[]);});
  const authDb=await locals.getD1Database('DB','auth-service');
  const studioDb=await locals.getD1Database('DB','studio-entry');
  await migrate(authDb,'../workers/application/migrations/',['0001_auth.sql','0002_invitations.sql','0003_payments.sql','0004_publication.sql']);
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
      const data=opts.binary?Buffer.from(await result.arrayBuffer()):type.includes('application/json')?await result.json():await result.text();
      if(opts.status!==undefined)assert.equal(result.status,opts.status,path);
      const value=result.headers.getSetCookie().find(x=>x.startsWith('__Secure-better-auth.session_token='));
      if(value){
        assert.match(value,/;\s*Secure/i);assert.match(value,/;\s*HttpOnly/i);
        assert.match(value,/;\s*SameSite=Lax/i);assert.doesNotMatch(value,/;\s*Domain=/i);
        cookie=value.split(';')[0];
      }
      return {result,data};
    }
    return {email,fetch,sessionCookie:()=>cookie,signup:(profile={})=>fetch('/api/auth/sign-up/email',{name:label,email,password,...profile}, {status:200}),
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
  const opId=await make(operator), ownerId=await make(owner);
  // A public signup that carries an unsupported role field remains a personal account.
  const personalAccount=(await personal.signup({role:'studio-admin'})).data.user;
  assert.equal(Object.hasOwn(personalAccount,'role'),false);
  const personalId=personalAccount.id;
  assert.notEqual(ownerId,personalId);
  await operator.fetch('/api/session',undefined,{status:401});
  await verify(operator.email); await verify(personal.email);
  for(const actor of [operator,personal]){
    const result=await actor.login({status:200});assert.ok(!Object.hasOwn(result.data,'token'));
    assert.ok((await actor.fetch('/api/auth/get-session')).data.user.emailVerified);
    assert.deepEqual((await actor.fetch('/api/session',undefined,{status:200})).data.studios,[]);
  }
  assert.deepEqual((await personal.fetch('/api/session',undefined,{status:200})).data,
    {subject:personalId,teamAdmin:false,studios:[]});
  assert.equal((await personal.fetch('/api/invitations',{templateId:'classic-ivory'},{status:201})).data.templateId,'classic-ivory');
  assert.equal(await studioDb.prepare('SELECT COUNT(*) AS n FROM photo_team_operators WHERE subject=?').bind(personalId).first('n'),0);
  await studioDb.prepare('INSERT INTO photo_team_operators VALUES(?,1)').bind(opId).run();
  const buying={name:'Fictional purchased workspace',purchaseReference:'synthetic-verification-only',ownerSubject:ownerId};
  await studioDb.prepare('INSERT INTO photo_verified_purchases VALUES(?,?,1)').bind(buying.purchaseReference,ownerId).run();
  await personal.fetch('/api/team/studios',buying,{status:403});
  // Two operator requests may both start before the team receives the first
  // success reply. The intentional duplicate may only find the same pending
  // Studio, never create another one or mint a link.
  const preparePair=await Promise.all([
    operator.fetch('/api/team/studios',buying),
    operator.fetch('/api/team/studios',buying),
  ]);
  assert.deepEqual(preparePair.map(r=>r.result.status).sort((x,y)=>x-y),[200,201]);
  const s=preparePair.find(r=>r.result.status===201).data;
  assert.deepEqual(s,{id:s.id,name:buying.name,activationStatus:'pending',generation:0,expiresAt:null});
  assert.deepEqual(preparePair.find(r=>r.result.status===200).data,s);
  const conflict=await operator.fetch('/api/team/studios',{...buying,name:'Fictional inconsistent name'},{status:409});
  assert.deepEqual(conflict.data,{error:'Purchase reference already recorded with different details'});
  const replay=await operator.fetch('/api/team/studios',buying,{status:200});
  assert.deepEqual(replay.data,s);
  assert.deepEqual((await studioDb.prepare('SELECT id,name,purchase_reference,owner_subject,provisioned_by FROM photo_studios').all()).results,
    [{id:s.id,name:buying.name,purchase_reference:buying.purchaseReference,owner_subject:ownerId,provisioned_by:opId}]);
  assert.deepEqual((await studioDb.prepare('SELECT generation,expires_at,token_digest FROM photo_owner_activations WHERE studio_id=?')
    .bind(s.id).first()),{generation:0,expires_at:null,token_digest:null});
  assert.equal(await studioDb.prepare('SELECT COUNT(*) AS n FROM photo_studio_memberships WHERE studio_id=?').bind(s.id).first('n'),0);
  assert.equal(await studioDb.prepare('SELECT COUNT(*) AS n FROM photo_owner_activation_events WHERE studio_id=?').bind(s.id).first('n'),0);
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

  // This is the same verified subject's ordinary *personal* invitation, stored
  // by the actual customer app before they activate the separately purchased Studio.
  const direct=(await owner.fetch('/api/invitations',{templateId:'classic-ivory'},{status:201})).data;
  const directPath='/api/invitations/'+direct.id;
  const personalPng=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGOQy9sHAAH4AUsjwV/pAAAAAElFTkSuQmCC','base64');
  const image=(await owner.fetch(directPath+'/uploads',personalPng,{status:201,raw:true,headers:{'Content-Type':'image/png'}})).data;
  const savePersonal=async(row,title)=>(await owner.fetch(directPath,{version:row.version,draft:{...row.draft,title,
    eventDate:'2028-02-29',coverImageAssetId:image.id,coverImageAlt:'Fictional personal illustration'}},{method:'PUT',status:200})).data;
  const frozenDraft=await savePersonal(direct,'Fictional personal frozen invitation');
  const preview=(await owner.fetch(directPath+'/previews',{idempotencyKey:'personal-freeze-before-activation',memberEmails:[]},{status:201})).data;
  const personalDraft=await savePersonal(frozenDraft,'Fictional later private edits');
  const previewMedia=preview.url+'media/'+image.id;
  const personalSnapshot=async()=>{
    const grant=await owner.fetch(preview.url,undefined,{status:200});
    const photo=await owner.fetch(previewMedia,undefined,{status:200,binary:true});
    assert.match(grant.result.headers.get('cache-control'),/private, no-store/);
    assert.match(photo.result.headers.get('cache-control'),/private, no-store/);
    return {
      draft:(await owner.fetch(directPath,undefined,{status:200})).data,
      grants:(await owner.fetch(directPath+'/previews',undefined,{status:200})).data.previews,
      html:grant.data,
      image:photo.data,
      stored:(await authDb.prepare('SELECT owner_id,revision_id,expires_at,html_key FROM preview_grants WHERE invitation_id=? AND id=?').bind(direct.id,preview.id).first()),
    };
  };
  const preActivation=await personalSnapshot();
  assert.deepEqual(preActivation.draft,personalDraft);
  assert.match(preActivation.html,/Fictional personal frozen invitation/);
  assert.doesNotMatch(preActivation.html,/Fictional later private edits/);
  assert.deepEqual(preActivation.image,personalPng);
  assert.equal(preActivation.grants.length,1);
  assert.equal(preActivation.stored.owner_id,ownerId);
  assert.equal(preActivation.stored.expires_at,preview.expiresAt);
  // A separate, previously eligible fictional purchase can be withdrawn
  // before its owner activates. Link status is historical, not purchase proof.
  const withdrawnPurchase={name:'Fictional withdrawn purchase',purchaseReference:'synthetic-withdrawal-only',ownerSubject:ownerId};
  await studioDb.prepare('INSERT INTO photo_verified_purchases VALUES(?,?,1)').bind(withdrawnPurchase.purchaseReference,ownerId).run();
  const barredStudio=(await operator.fetch('/api/team/studios',withdrawnPurchase,{status:201})).data;
  const barredPath='/api/team/studios/'+barredStudio.id+'/activation';
  const {data:barredLink}=await operator.fetch(barredPath,{expectedGeneration:0},{status:201});
  const barredToken=new URLSearchParams(barredLink.activationPath.split('#')[1]).get('activation');
  assert.ok(barredToken?.startsWith('sa1_'));
  await studioDb.prepare('UPDATE photo_verified_purchases SET active=0 WHERE purchase_reference=? AND owner_subject=?')
    .bind(withdrawnPurchase.purchaseReference,ownerId).run();

  const staleLinkStatus=(await operator.fetch(barredPath,undefined,{status:200})).data;
  assert.deepEqual(staleLinkStatus,{activationStatus:'issued',generation:1,expiresAt:barredLink.expiresAt});
  await operator.fetch('/api/team/studios',withdrawnPurchase,{status:409});
  const reissue=await operator.fetch(barredPath,{expectedGeneration:1},{status:409});
  assert.equal(Object.hasOwn(reissue.data,'activationPath'),false);
  const deniedOwner=await owner.fetch('/api/studio-activation/consume',{token:barredToken},{status:409});
  assert.equal(Object.hasOwn(deniedOwner.data,'id'),false);
  assert.deepEqual((await owner.fetch('/api/session',undefined,{status:200})).data.studios,[]);
  await owner.fetch('/api/studios/'+barredStudio.id+'/clients',undefined,{status:404});
  assert.deepEqual(await studioDb.prepare('SELECT generation,used_at FROM photo_owner_activations WHERE studio_id=?')
    .bind(barredStudio.id).first(),{generation:1,used_at:null});
  assert.deepEqual((await studioDb.prepare('SELECT generation,kind FROM photo_owner_activation_events WHERE studio_id=?')
    .bind(barredStudio.id).all()).results,[{generation:1,kind:'issued'}]);
  assert.equal(await studioDb.prepare('SELECT COUNT(*) AS n FROM photo_studio_memberships WHERE studio_id=?')
    .bind(barredStudio.id).first('n'),0);
  assert.deepEqual(await personalSnapshot(),preActivation,'the fictional purchase hold must not affect the owner’s personal assets');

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
  // Owning a Studio is not a fulfilment-operator grant, even for that Studio.
  await owner.fetch('/api/team/studios',buying,{status:403});
  await owner.fetch('/api/team/studios/'+s.id+'/members',{subject:personalId},{status:403});
  assert.equal(await studioDb.prepare('SELECT COUNT(*) AS n FROM photo_studio_memberships WHERE subject=?').bind(personalId).first('n'),0);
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
  assert.deepEqual(await personalSnapshot(),preActivation,'activating Studio does not mutate the existing personal preview');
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
  assert.deepEqual(await personalSnapshot(),preActivation,'withdrawing Studio must leave the personal draft, frozen HTML, image and expiry unchanged');
  assert.equal(await authDb.prepare('SELECT count(*) AS n FROM payment_orders').first('n'),0);
  const {data:withdrawn}=await operator.fetch(activationPath,undefined,{status:200});
  assert.equal(withdrawn.activationStatus,'revoked');
  assert.equal((await studioDb.prepare('SELECT count(*) AS n FROM photo_proofs WHERE studio_id=? AND gallery_id=?')
    .bind(s.id,gallery.id).first()).n,1,'normal access withdrawal does not delete the protected proof');

  // The formal local scenario checks two separate denial paths on unused links,
  // distinct from losing a response, superseding an old link or revoking an
  // already active membership. An aged synthetic row represents 24h passing.
  const issueFixture=async tag=>{
    const purchase={name:'Fixture '+tag,purchaseReference:'synthetic-at-g01-'+tag,ownerSubject:ownerId};
    await studioDb.prepare('INSERT INTO photo_verified_purchases VALUES(?,?,1)').bind(purchase.purchaseReference,ownerId).run();
    const studio=(await operator.fetch('/api/team/studios',purchase,{status:201})).data;
    const statusPath='/api/team/studios/'+studio.id+'/activation';
    const issued=(await operator.fetch(statusPath,{expectedGeneration:0},{status:201})).data;
    return {studio,statusPath,path:issued.activationPath,
      token:new URLSearchParams(issued.activationPath.split('#')[1]).get('activation')};
  };
  const expired=await issueFixture('expired-before-use');
  await studioDb.prepare('UPDATE photo_owner_activations SET issued_at=unixepoch()-86401,expires_at=unixepoch()-1 WHERE studio_id=?')
    .bind(expired.studio.id).run();
  assert.equal((await operator.fetch(expired.statusPath,undefined,{status:200})).data.activationStatus,'expired');
  await owner.fetch('/api/studio-activation/consume',{token:expired.token},{status:409});
  const cancelled=await issueFixture('revoked-before-use');
  await operator.fetch('/api/team/studios/'+cancelled.studio.id+'/members/'+encodeURIComponent(ownerId),undefined,{status:204,method:'DELETE'});
  assert.equal((await operator.fetch(cancelled.statusPath,undefined,{status:200})).data.activationStatus,'revoked');
  await owner.fetch('/api/studio-activation/consume',{token:cancelled.token},{status:409});
  for(const {studio} of [expired,cancelled]){
    assert.equal(await studioDb.prepare('SELECT COUNT(*) AS n FROM photo_studio_memberships WHERE studio_id=?').bind(studio.id).first('n'),0);
    assert.equal(await studioDb.prepare("SELECT COUNT(*) AS n FROM photo_owner_activation_events WHERE studio_id=? AND kind='consumed'")
      .bind(studio.id).first('n'),0);
  }
  assert.deepEqual((await owner.fetch('/api/session',undefined,{status:200})).data.studios,[]);
  if(process.env.SHUBHAVELE_AT_G01_BROWSER==='1'){
    const valid=await issueFixture('browser-redemption');
    await checkActivationDashboards(t,locals,personal,owner,valid.path,valid.studio.id);
    assert.equal((await operator.fetch(valid.statusPath,undefined,{status:200})).data.activationStatus,'activated');
    await owner.fetch('/api/studio-activation/consume',{token:valid.token},{status:409});
    assert.deepEqual((await studioDb.prepare('SELECT generation,kind,actor FROM photo_owner_activation_events WHERE studio_id=? ORDER BY kind DESC')
      .bind(valid.studio.id).all()).results,[{generation:1,kind:'issued',actor:opId},{generation:1,kind:'consumed',actor:ownerId}]);
    assert.deepEqual(await personalSnapshot(),preActivation,'the browser activation does not touch the invitation');
  }

});
