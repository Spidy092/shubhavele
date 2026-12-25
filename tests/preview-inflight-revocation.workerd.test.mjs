import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { dirname } from 'node:path';
import { submitStudioTrialRequest, activateApprovedTrial, checkStudioSeatAllocation, CUSTOMER_SHARED_PREVIEW_LIMIT } from '../workers/application/studio-trials.mjs';
import { test } from 'node:test';
import { build } from 'esbuild';
import { Miniflare, convertV4MiniflareOptions } from 'miniflare';
import { readAuthEmail } from '../workers/application/auth-email.mjs';

const origin = 'https://localhost:8788';
const root = fileURLToPath(new URL('..', import.meta.url));
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGOQy9sHAAH4AUsjwV/pAAAAAElFTkSuQmCC', 'base64');
const deferred = () => { let resolve; const promise = new Promise(done => { resolve = done; }); return { promise, resolve }; };
const secondPng=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGO41CMHAAOwAX3z2KkBAAAAAElFTkSuQmCC','base64');

// Explicit DISPOSABLE integration overlay only. Main controller owns index.mjs;
// no runtime router file is changed by this candidate. Red mode exercises the
// actual unmodified entry. After the exact hunk is integrated, no overlay is used.
const oldPreviewBlock="  const grant=await stmt(env,'SELECT g.*,r.snapshot FROM preview_grants g JOIN revisions r ON r.id=g.revision_id WHERE g.id=?',g[1]).first();\n  if(!grant||grant.revoked_at||grant.expires_at<=now())return missing();\n  if(identity.id!==grant.owner_id&&!(identity.membershipEmailVerified===true&&JSON.parse(grant.recipients).includes(identity.email.toLowerCase())))return missing();\n  if(g[2])return assetRefs(JSON.parse(grant.snapshot),true).includes(g[2])?readMedia(env,request,grant.invitation_id,g[2]):missing();\n  const prepared=await env.DRAFTS.get(grant.html_key);\n  if(!prepared)return asJSON({error:'preview_temporarily_unavailable'},503);\n  if(request.method==='HEAD')await prepared.body?.cancel();\n  return html(prepared.body,request);";
const proposedPreviewBlock="  const material=await readSharedPreviewMaterial(env,request,{grantId:g[1],assetId:g[2]??null,identity,refreshIdentity:()=>resolveIdentity(request,env)});\n  if(material.state==='missing')return missing();\n  if(material.state==='unavailable')return asJSON({error:'preview_temporarily_unavailable'},503);\n  if(material.kind==='media')return new Response(material.body,{headers:{...headers,'Content-Type':material.mime,'Content-Length':String(material.bytes),'Content-Disposition':'inline','Accept-Ranges':'none'}});\n  return html(material.body,request);";
const mediaImport="import { boundedBody, imageInfo } from './media.mjs';";
const adapterImport="import { readSharedPreviewMaterial } from './shared-preview-read.mjs';";
const occurrences=(source,fragment)=>source.split(fragment).length-1;
const previewIntegration={
  name:'explicit-disposable-preview-adapter-integration',
  setup(builder){
    builder.onLoad({filter:/workers[\\/]application[\\/]index\.mjs$/},async args=>{
      const source=await readFile(args.path,'utf8');
      if(process.env.SHUBHAVELE_WAVE2_PREVIEW_UNWIRED==='1')return {contents:source,loader:'js',resolveDir:dirname(args.path)};
      if(occurrences(source,proposedPreviewBlock)===1&&occurrences(source,adapterImport)===1&&occurrences(source,oldPreviewBlock)===0)
        return {contents:source,loader:'js',resolveDir:dirname(args.path)};
      if(occurrences(source,oldPreviewBlock)!==1||occurrences(source,mediaImport)!==1||
         occurrences(source,adapterImport)!==0)throw new Error('Preview route changed; review controller integration hunk before testing');
      const candidate=source.replace(mediaImport,mediaImport+'\n'+adapterImport)
        .replace(oldPreviewBlock,proposedPreviewBlock);
      return {contents:candidate,loader:'js',resolveDir:dirname(args.path)};
    });
  }
};


// Only the synthetic fixture owns the controlled clock and post-R2 delay.
// The request flows through real application source, Better Auth and native D1/R2.
const fixture = `
import app from './workers/application/index.mjs';
const actualNow=Date.now.bind(Date);
let fixtureClock;
Date.now=()=>fixtureClock??actualNow();
export default { async fetch(request,env,ctx) {
  const url=new URL(request.url);
  if(url.pathname==='/__fixture-now' && request.method==='POST'){
    const input=await request.json();
    if(input.now!==null && !Number.isSafeInteger(input.now))return new Response(null,{status:500});
    fixtureClock=input.now??undefined;
    return new Response(null,{status:204});
  }
  const fields=new Headers(request.headers);
  const readGate=fields.get('x-fixture-hold-preview-read'),writeGate=fields.get('x-fixture-hold-preview-write');
  const disabled=fields.has('x-fixture-preview-policy-off');
  const gate=readGate??writeGate;
  fields.delete('x-fixture-hold-preview-read');fields.delete('x-fixture-hold-preview-write');fields.delete('x-fixture-preview-policy-off');
  if(disabled)env={...env,SHARED_PREVIEW_POLICY:undefined};
  if(!gate)return app.fetch(new Request(request,{headers:fields}),env,ctx);
  if(readGate&&(!url.pathname.startsWith('/share-preview/')||!['GET','HEAD'].includes(request.method)))return new Response(null,{status:500});
  if(writeGate&&(!url.pathname.endsWith('/previews')||request.method!=='POST'))return new Response(null,{status:500});
  const forwarded=new Request(request,{headers:fields}), bucket=env.DRAFTS;
  const hold=async object=>{
    const response=await env.PAUSE.fetch('https://fixture.test/'+gate);
    if(!response.ok)throw new Error('Synthetic gate unavailable');
    return object;
  };
  const DRAFTS={delete:bucket.delete.bind(bucket),
    async put(key,...args){const object=await bucket.put(key,...args);return writeGate&&key.startsWith('previews/')?hold(object):object;},
    async get(...args){const object=await bucket.get(...args);return readGate?hold(object):object;},
    async head(...args){const object=await bucket.head(...args);return readGate?hold(object):object;},
  };
  return app.fetch(forwarded,{...env,DRAFTS},ctx);
}};
`;

test('D17 connected local preview lifecycle and in-flight R2 authority (explicit disposable integration overlay)',
  {timeout:120_000}, async t => {
  const bindings={APP_ORIGIN:origin,APP_ENV:'development',AUTH_LOCAL_DEV:'true',AUTH_EMAIL_MODE:'capture',
    AUTH_EMAIL_OUTBOX_KEY:randomBytes(36).toString('hex'),BETTER_AUTH_SECRET:randomBytes(36).toString('hex'),
    MAX_UPLOAD_BYTES:'500000',MAX_IMAGE_DIMENSION:'1000',MAX_IMAGES_PER_INVITATION:'3',
    SHARED_PREVIEW_POLICY:JSON.stringify({scope:'account',recipientVerification:'verified-email',ownerCounts:false,
      pendingReserves:true,replacements:false,clock:'issuance',replenish:false})};
  const {outputFiles}=await build({stdin:{contents:fixture,resolveDir:root},bundle:true,write:false,
    platform:'browser',format:'esm',conditions:['workerd','worker','module'],external:['node:*','cloudflare:*'],plugins:[previewIntegration]});
  const gates=new Map(),outbound=[];
  const mf=new Miniflare(convertV4MiniflareOptions({workers:[
    {name:'app-fixture',compatibilityDate:'2026-12-10',compatibilityFlags:['nodejs_compat'],
      modules:[{type:'ESModule',path:'index.mjs',contents:outputFiles[0].text}],bindings,
      d1Databases:['DB'],r2Buckets:['DRAFTS'],outboundService:'disabled-egress',
      serviceBindings:{async PAUSE(request){
        const gate=gates.get(new URL(request.url).pathname.slice(1));
        if(!gate)return new Response(null,{status:500});
        gate.arrived.resolve();await gate.release.promise;
        return new Response(null,{status:204});
      }}},
    {name:'disabled-egress',compatibilityDate:'2026-12-10',modules:true,
      script:'export default {fetch(request,env){return env.RECORD.fetch(request)}}',
      serviceBindings:{RECORD(request){outbound.push(new URL(request.url).hostname);return new Response(null,{status:502});}}},
  ]}));
  t.after(async()=>{for(const gate of gates.values())gate.release.resolve();await mf.dispose();assert.deepEqual(outbound,[]);});
  const db=await mf.getD1Database('DB','app-fixture');
  for(const file of ['0001_auth.sql','0002_invitations.sql','0003_payments.sql','0004_publication.sql']){
    const sql=(await readFile(new URL('../workers/application/migrations/'+file,import.meta.url),'utf8')).replace(/^\s*--.*$/gm,'');
    await db.batch(sql.split(';').map(s=>s.trim()).filter(Boolean).map(s=>db.prepare(s)));
  }
  const call=(route,{cookie,method='GET',data,photo,headers={}}={})=>{
    const url=new URL(route,origin);assert.equal(url.origin,origin);
    return mf.dispatchFetch(url,{method,redirect:'manual',
      headers:{...(cookie?{cookie}:{}),...(['GET','HEAD'].includes(method)?{}:{origin}),
        ...(data?{'content-type':'application/json'}:{}),...(photo?{'content-type':'image/png'}:{}),...headers},
      ...(data?{body:JSON.stringify(data)}:photo?{body:photo}:{})});
  };
  const json=async(response,status)=>{const body=await response.json();assert.equal(response.status,status,JSON.stringify(body));return body;};
  const post=(cookie,path,data,headers)=>call(path,{cookie,method:'POST',data,headers});
  async function account(label){
    const email=label+'@example.invalid',password='Synthetic passphrase '+randomBytes(12).toString('hex');
    const signup=await json(await post(null,'/api/auth/sign-up/email',{name:'Fictional '+label,email,password}),200);
    const mails=await db.prepare("SELECT * FROM auth_email_outbox WHERE purpose='verify' AND ciphertext IS NOT NULL").all();
    const mail=(await Promise.all(mails.results.map(row=>readAuthEmail(bindings,row)))).find(x=>x.email===email);
    assert.ok(mail);assert.ok([302,303].includes((await call(mail.url)).status));
    async function login(){
      const res=await post(null,'/api/auth/sign-in/email',{email,password});
      const value=res.headers.getSetCookie().find(row=>row.startsWith('__Secure-better-auth.session_token='));
      assert.ok(value);await json(res,200);return value.split(';')[0];
    }
    return {id:signup.user.id,email,login,cookie:await login()};
  }
  const owner=await account('inflight-owner'), recipient=await account('inflight-recipient'), outsider=await account('inflight-outsider');
  const unverifiedEmail='inflight-unverified@example.invalid', unverifiedPassword='Synthetic '+randomBytes(18).toString('hex');
  await json(await post(null,'/api/auth/sign-up/email',{name:'Synthetic unverified',email:unverifiedEmail,password:unverifiedPassword}),200);
  assert.equal((await post(null,'/api/auth/sign-in/email',{email:unverifiedEmail,password:unverifiedPassword})).status,403);
  const makeDraft=async (templateId,title,photo=png)=>{
    const row=await json(await post(owner.cookie,'/api/invitations',{templateId}),201);
    const path='/api/invitations/'+row.id;
    const media=await json(await call(path+'/uploads',{cookie:owner.cookie,method:'POST',photo}),201);
    const saved=await json(await call(path,{cookie:owner.cookie,method:'PUT',data:{version:row.version,
      draft:{...row.draft,title,eventDate:'2028-02-29',coverImageAssetId:media.id,coverImageAlt:'Synthetic cover'}}}),200);
    assert.equal(saved.draft.title,title);
    return {row:saved,path,media,title,photo};
  };
  const left=await makeDraft('classic-ivory','Private fictional first-design invitation');
  const right=await makeDraft('midnight-groove','Private fictional second-design invitation',secondPng);
  const input=key=>({idempotencyKey:key,memberEmails:[recipient.email]});
  const issue=(item,key,headers)=>post(owner.cookie,item.path+'/previews',input(key),headers);
  const attach=(grant,item)=>({...grant,item:{...item}});
  const image=grant=>grant.url+'media/'+grant.item.media.id;
  const grants=()=>db.prepare('SELECT * FROM preview_grants WHERE owner_id=? ORDER BY slot').bind(owner.id).all().then(r=>r.results);
  const count=async()=> (await grants()).length;
  const checkValid=async(grant,cookie=recipient.cookie)=>{
    const html=await call(grant.url,{cookie});
    assert.equal(html.status,200);const markup=await html.text();
    assert.ok(markup.includes(grant.item.title));
    assert.ok(markup.includes(image(grant)));
    assert.match(html.headers.get('cache-control'),/private, no-store/);
    const photo=await call(image(grant),{cookie});
    assert.equal(photo.status,200);assert.deepEqual(Buffer.from(await photo.arrayBuffer()),grant.item.photo);
    return markup;
  };
  const strict404=async route=>assert.equal((await call(route,{cookie:outsider.cookie})).status,404);

  const capabilities=await json(await call('/api/templates'),200);
  assert.equal(capabilities.sharedPreviewsEnabled,true);
  assert.equal(capabilities.checkoutEnabled,false,'no synthetic or live payment is enabled');
  assert.equal((await json(await call('/api/templates',{headers:{'x-fixture-preview-policy-off':'1'}}),200)).sharedPreviewsEnabled,false);
  await json(await issue(left,'preview-policy-disabled',{'x-fixture-preview-policy-off':'1'}),503);
  await json(await post(null,left.path+'/previews',input('preview-no-session')),401);
  await json(await post(outsider.cookie,left.path+'/previews',input('preview-wrong-account')),404);
  assert.equal(await count(),0);

  async function held(label,route,method='GET',cookie=recipient.cookie,data,write=false){
    const arrived=deferred(),release=deferred();
    gates.set(label,{arrived,release});
    const response=call(route,{cookie,method,data,headers:{[write?'x-fixture-hold-preview-write':'x-fixture-hold-preview-read']:label}});
    let timer;
    try{await Promise.race([arrived.promise,new Promise((_,reject)=>{timer=setTimeout(()=>reject(new Error('R2 operation did not reach synthetic pause '+label)),15_000);})]);}
    catch(error){release.resolve();throw error;}finally{clearTimeout(timer);}
    return {response,release:release.resolve,method};
  }

  async function heldPair(first,second){
    let one,two;
    try{
      one=await held(...first);two=await held(...second);
      return [one,two];
    }catch(error){one?.release();two?.release();throw error;}
  }

  // A lost response and competing duplicate key have one exact result/credit.
  const duplicate=await heldPair(['duplicate-one',left.path+'/previews','POST',owner.cookie,input('preview-duplicate'),true],
    ['duplicate-two',left.path+'/previews','POST',owner.cookie,input('preview-duplicate'),true]);
  try{assert.equal(await count(),0);}finally{for(const h of duplicate)h.release();}
  const duplicateResults=await Promise.all(duplicate.map(async h=>json(await h.response,201)));
  assert.deepEqual(duplicateResults[0],duplicateResults[1]);
  const a=attach(duplicateResults[0],left);
  assert.equal(await count(),1);
  const aHtml=await checkValid(a);
  assert.deepEqual(await json(await issue(right,'preview-duplicate'),409),{error:'idempotency_key_reused'});
  assert.deepEqual(await json(await post(owner.cookie,left.path+'/previews',
    {idempotencyKey:'preview-duplicate',memberEmails:[outsider.email]}),409),{error:'idempotency_key_reused'});
  assert.equal(await count(),1);

  // A newer edit and image replacement remain private; retry never re-freezes
  // the original spent key into the now-current draft or resets the deadline.
  const replacement=await json(await call(left.path+'/uploads',{cookie:owner.cookie,method:'POST',photo:secondPng}),201);
  const revised=await json(await call(left.path,{cookie:owner.cookie,method:'PUT',data:{version:left.row.version,
    draft:{...left.row.draft,title:'Fictional revised private draft, not shared',coverImageAssetId:replacement.id}}}),200);
  const updatedLeft={...left,row:revised,media:replacement,title:revised.draft.title,photo:secondPng};
  assert.deepEqual(await json(await issue(updatedLeft,'preview-duplicate'),201),duplicateResults[0]);
  assert.equal(await checkValid(a),aHtml);
  assert.equal((await call(a.url+'media/'+replacement.id,{cookie:recipient.cookie})).status,404);
  assert.equal(await count(),1);

  // A distinct customer design spends the same account's second slot.
  const b=attach(await json(await issue(right,'preview-right-second'),201),right);
  assert.deepEqual((await grants()).map(r=>r.slot),[1,2]);

  // Deliberately overlap the two R2 preparations before the D1 last-slot race.
  const contenders=await heldPair(['last-left',updatedLeft.path+'/previews','POST',owner.cookie,input('preview-last-left'),true],
    ['last-right',right.path+'/previews','POST',owner.cookie,input('preview-last-right'),true]);
  try{assert.equal(await count(),2);}finally{for(const h of contenders)h.release();}
  const outcomes=await Promise.all(contenders.map(h=>h.response));
  assert.deepEqual(outcomes.map(r=>r.status).sort(),[201,409]);
  const winner=outcomes[0].status===201?0:1;
  const c=attach(await json(outcomes[winner],201),winner===0?updatedLeft:right);
  assert.deepEqual(await json(outcomes[1-winner],409),{error:'preview_allowance_exhausted'});
  assert.deepEqual((await grants()).map(r=>r.slot),[1,2,3]);
  assert.equal(new Set((await grants()).map(r=>r.invitation_id)).size,2);
  assert.equal((await issue(left,'preview-race-fourth')).status,409);
  for(const grant of [a,b,c]) {
    assert.equal(grant.expiresAt-grant.issuedAt,3600000);
    await checkValid(grant);await checkValid(grant,owner.cookie);
    for(const route of [grant.url,image(grant)]){
      const head=await call(route,{cookie:recipient.cookie,method:'HEAD'});assert.equal(head.status,200);
      assert.equal((await head.arrayBuffer()).byteLength,0);assert.match(head.headers.get('cache-control'),/private, no-store/);
    }
    await strict404(grant.url);await strict404(image(grant));
    const anonymous=await call(grant.url);
    assert.equal(anonymous.status,200);assert.doesNotMatch(await anonymous.text(),/Private fictional|Fictional revised private draft/);
    assert.equal((await call(image(grant))).status,404);
    assert.equal((await call(grant.item.path+'/previews/'+grant.id,{cookie:outsider.cookie,method:'DELETE'})).status,404);
  }
  assert.equal((await json(await call(left.path+'/previews',{cookie:owner.cookie}),200)).previews.length+
    (await json(await call(right.path+'/previews',{cookie:owner.cookie}),200)).previews.length,3);
  const bucket=await mf.getR2Bucket('DRAFTS','app-fixture');
  assert.equal((await bucket.list({prefix:'previews/'})).objects.length,3,'race loser and duplicate preparations cleaned up');
  const originalGrant=(await grants()).find(row=>row.id===a.id);
  const originalObject=await bucket.get(originalGrant.html_key);
  const originalHtml=await originalObject.arrayBuffer();
  // A lost retained HTML object is not a reason to spend another credit or
  // substitute the latest draft. Synthetic exact restore then recovers the same bytes.
  await bucket.delete(originalGrant.html_key);
  assert.equal((await call(a.url,{cookie:recipient.cookie})).status,503);
  assert.deepEqual(await json(await issue(updatedLeft,'preview-duplicate'),201),duplicateResults[0]);
  assert.equal(await count(),3);
  await bucket.put(originalGrant.html_key,originalHtml,{httpMetadata:originalObject.httpMetadata});
  assert.equal(await checkValid(a),aHtml);

  // Simulate inconsistent private restore metadata only in the disposable DB.
  // Canonical grant/media object keys and exact same-site revision are required.
  const corruptHtml='previews/synthetic-unrelated/index.html', bRow=(await grants()).find(row=>row.id===b.id);
  await bucket.put(corruptHtml,'Synthetic unrelated private bytes');
  await db.prepare('UPDATE preview_grants SET html_key=? WHERE id=?').bind(corruptHtml,a.id).run();
  try{assert.equal((await call(a.url,{cookie:recipient.cookie})).status,404);}
  finally{
    await db.prepare('UPDATE preview_grants SET html_key=? WHERE id=?').bind(originalGrant.html_key,a.id).run();
    await bucket.delete(corruptHtml);
  }
  await db.prepare('UPDATE preview_grants SET revision_id=? WHERE id=?').bind(bRow.revision_id,a.id).run();
  try{assert.equal((await call(a.url,{cookie:recipient.cookie})).status,404);}
  finally{await db.prepare('UPDATE preview_grants SET revision_id=? WHERE id=?').bind(originalGrant.revision_id,a.id).run();}
  const mediaRow=await db.prepare('SELECT * FROM media WHERE id=?').bind(a.item.media.id).first();
  const otherMedia='owned/'+right.row.id+'/synthetic-unrelated.png';
  await bucket.put(otherMedia,secondPng,{customMetadata:{sha256:mediaRow.sha256}});
  await db.prepare('UPDATE media SET storage_key=? WHERE id=?').bind(otherMedia,a.item.media.id).run();
  try{assert.equal((await call(image(a),{cookie:recipient.cookie})).status,404);}
  finally{
    await db.prepare('UPDATE media SET storage_key=? WHERE id=?').bind(mediaRow.storage_key,a.item.media.id).run();
    await bucket.delete(otherMedia);
  }
  const originalPhoto=await bucket.get(mediaRow.storage_key);
  const originalPhotoBytes=await originalPhoto.arrayBuffer();
  await bucket.put(mediaRow.storage_key,secondPng,{httpMetadata:originalPhoto.httpMetadata,customMetadata:{sha256:'0'.repeat(64)}});
  try{assert.equal((await call(image(a),{cookie:recipient.cookie})).status,404);}
  finally{await bucket.put(mediaRow.storage_key,originalPhotoBytes,{httpMetadata:originalPhoto.httpMetadata,customMetadata:originalPhoto.customMetadata});}
  assert.equal(await checkValid(a),aHtml);
  const conditional=await call(image(a),{cookie:recipient.cookie,headers:{Range:'bytes=0-2','If-None-Match':'*'}});
  assert.equal(conditional.status,200);assert.equal(conditional.headers.get('accept-ranges'),'none');
  assert.deepEqual(Buffer.from(await conditional.arrayBuffer()),a.item.photo);
  const beforeTrial=await grants();

  // Use actual isolated optional D19 trial ledger and source-only seat checker,
  // not a production admission route. Limits here are synthetic fixture values.
  const trialSql=(await readFile(new URL('../workers/application/optional-migrations/studio-trials/0001.sql',import.meta.url),'utf8')).replace(/^\s*--.*$/gm,'');
  await db.batch(trialSql.split(';').map(s=>s.trim()).filter(Boolean).map(s=>db.prepare(s)));
  const trialInput={applicantId:owner.id,studioName:'Fictional studio',emailVerified:true,trialEnabled:true};
  assert.equal((await submitStudioTrialRequest(db,{...trialInput,trialEnabled:false})).status,403);
  assert.equal((await submitStudioTrialRequest(db,{...trialInput,emailVerified:false})).status,403);
  const pending=await submitStudioTrialRequest(db,trialInput);
  assert.equal(pending.state,'pending_review');assert.equal(pending.autoPromoted,false);assert.equal(pending.limitsConfigured,false);
  assert.equal((await activateApprovedTrial(db,{requestId:pending.id,reviewerId:'synthetic-team',durationDays:null,storageLimitMb:null,seatLimit:null})).status,400);
  const approved=await activateApprovedTrial(db,{requestId:pending.id,reviewerId:'synthetic-team',durationDays:1,storageLimitMb:2,seatLimit:1});
  assert.equal(approved.productionAccessGranted,false);
  assert.equal(CUSTOMER_SHARED_PREVIEW_LIMIT,3);
  for(const result of [
    checkStudioSeatAllocation({configuredSeatLimit:null,activeMemberCount:0}),
    checkStudioSeatAllocation({configuredSeatLimit:1,activeMemberCount:1}),
    checkStudioSeatAllocation({configuredSeatLimit:6,activeMemberCount:1}),
  ])assert.equal(result.customerPreviewLimitUnchanged,3);
  assert.equal(checkStudioSeatAllocation({configuredSeatLimit:1,activeMemberCount:1}).allowed,false);
  assert.equal(checkStudioSeatAllocation({configuredSeatLimit:6,activeMemberCount:1}).allowed,true);
  assert.deepEqual(await grants(),beforeTrial,'trial state and configured seat checks do not alter personal grants');
  assert.equal((await issue(right,'preview-after-trial-fourth')).status,409);
  for(const table of ['payment_orders','entitlements','publication_jobs'])
    assert.equal(await db.prepare('SELECT count(*) n FROM '+table).first('n'),0,table);

  async function denied(handles){
    for(const h of handles)h.release();
    const responses=await Promise.all(handles.map(h=>h.response));
    const bodies=await Promise.all(responses.map(r=>r.arrayBuffer()));
    assert.deepEqual(responses.map(r=>r.status),handles.map(()=>404),'held responses must not emit stale protected material');
    for(let i=0;i<responses.length;i++){
      assert.match(responses[i].headers.get('cache-control'),/no-store/);
      assert.doesNotMatch(Buffer.from(bodies[i]).toString(),/Private fictional|Fictional revised private draft/);
      if(handles[i].method==='HEAD')assert.equal(bodies[i].byteLength,0);
      else assert.deepEqual(JSON.parse(Buffer.from(bodies[i]).toString()),{error:'not_found'});
    }
  }

  await t.test('revocation while both HTML and image GET are stalled',async()=>{
    const html=await held('revoke-html',a.url), photo=await held('revoke-photo',image(a));
    try{await json(await call(a.item.path+'/previews/'+a.id,{cookie:owner.cookie,method:'DELETE'}),200);}
    finally{html.release();photo.release();}
    await denied([html,photo]);
  });
  await checkValid(b);
  assert.equal(await count(),3);assert.equal((await issue(right,'preview-race-fifth')).status,409);

  await t.test('exact one-hour expiry while HTML and media HEAD are stalled',async()=>{
    const clock=async now=>{assert.equal((await post(null,'/__fixture-now',{now})).status,204);};
    assert.equal(b.expiresAt-b.issuedAt,3600000);
    await clock(b.expiresAt-1);
    let html,photo;
    try{
      html=await held('expiry-html',b.url,'HEAD');
      photo=await held('expiry-photo',image(b),'HEAD');
      await clock(b.expiresAt);
      await denied([html,photo]);
    }finally{html?.release();photo?.release();await clock(null);}
  });

  await t.test('recipient session revoked while shared media is stalled',async()=>{
    const session=await json(await call('/api/auth/get-session',{cookie:recipient.cookie}),200);
    assert.equal(session.user.id,recipient.id);
    const photo=await held('session-photo',image(c));
    try{
      const removed=await db.prepare('DELETE FROM "session" WHERE id=? AND userId=?').bind(session.session.id,recipient.id).run();
      assert.equal(removed.meta.changes,1);
    }finally{photo.release();}
    try{await denied([photo]);}finally{recipient.cookie=await recipient.login();}
  });

  await t.test('same-site owner change cannot return a prior owner grant while R2 read is stalled',async()=>{
    await checkValid(c);
    const html=await held('custody-html',c.url);
    try{
      // A fictional authoritative custody mutation; no actual transfer workflow is exercised.
      const result=await db.prepare('UPDATE invitations SET owner_id=? WHERE id=? AND owner_id=?')
        .bind(recipient.id,c.item.row.id,owner.id).run();
      assert.equal(result.meta.changes,1);
    }finally{html.release();}
    await denied([html]);
  });
  assert.equal(await count(),3,'no revocation, expiry, or owner change reissues any credit');
  for(const table of ['payment_orders','entitlements','publication_jobs'])
    assert.equal(await db.prepare('SELECT count(*) n FROM '+table).first('n'),0,table);
});
