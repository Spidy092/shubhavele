import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { createRequire } from 'node:module';
import { generateKeyPairSync, sign } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readAuthEmail, processAuthEmail } from '../workers/application/auth-email.mjs';
import { consumeAuthLimit } from '../workers/application/auth-security.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const dependencyDir = process.env.AUTH_TEST_DEPENDENCIES;
const testRequire = dependencyDir ? createRequire(resolve(dependencyDir, 'package.json')) : createRequire(import.meta.url);
const { build } = testRequire('esbuild');
const { Miniflare } = testRequire('miniflare');
const origin = 'https://localhost:8788';
const keyPair = generateKeyPairSync('rsa',{modulusLength:2048});
const jwk={...keyPair.publicKey.export({format:'jwk'}),kid:'test-public-key',alg:'RS256',use:'sig'};
const bindings = {
  APP_ORIGIN: origin,
  APP_ENV: 'development',
  AUTH_LOCAL_DEV: 'true',
  AUTH_EMAIL_MODE: 'capture',
  AUTH_EMAIL_OUTBOX_KEY: 'fake-test-email-outbox-random-credential-no-production-use',
  BETTER_AUTH_SECRET: 'fake-test-secret-not-for-any-deploy-123-that-is-over-32-bytes',
  GOOGLE_CLIENT_ID: 'fictional-client-id.apps.googleusercontent.com',
  GOOGLE_CLIENT_SECRET: 'fictional-google-secret-NOT-A-LIVE-ACCOUNT',
  TEST_JWKS: JSON.stringify({ keys: [jwk] }),
};
let mf, db, authBundle;
const measurements = [];
before(async () => {
  const bund = await build({stdin: {
    contents: `import {handleAuth,getIdentity} from './workers/application/auth.mjs';
      import {env} from 'cloudflare:workers';
      globalThis.fetch = async (input, init) => {
        const req = new Request(input, init);
        const url = req.url;
        if (url === 'https://oauth2.googleapis.com/token')
          return Response.json({access_token:'test-token',token_type:'Bearer',scope:'openid email profile',
             expires_in:3600,id_token:new URLSearchParams(await req.text()).get('code')});
        if (url === 'https://www.googleapis.com/oauth2/v3/certs')
          return new Response(env.TEST_JWKS,{headers:{'content-type':'application/json'}});
        return new Response('Unexpected outbound test request',{status:500});
      };
      export default {fetch(request,env,ctx) {
        if (new URL(request.url).pathname === '/__test/identity') return getIdentity(request,env).then(identity=>Response.json(identity));
        return handleAuth(request,env,ctx);
      }}`,
    resolveDir:root,
  }, bundle:true, write:false, platform:'browser', format:'esm',
    conditions:['workerd','worker','module'], external:['node:*','cloudflare:*'],
    nodePaths:dependencyDir ? [resolve(dependencyDir,'node_modules')] : [],
  });
  authBundle = bund.outputFiles[0].text;
  mf = new Miniflare({ telemetry: { enabled:false }, workers: [{ config: {
    name: 'auth-integration', compatibilityFlags:['nodejs_compat'], compatibilityDate:'2026-12-10',
    manifest: { mainModule:'auth.mjs', modules:{ 'auth.mjs':{type:'esm', contents:bund.outputFiles[0].text} } },
    env: { DB: { type:'d1', id:'auth-integration' },
      ...Object.fromEntries(Object.entries(bindings).map(([key,value])=>[key,{type:'text',value}])) },
  } }] });
  db = await mf.getD1Database('DB');
  for (const filename of ['0001_auth.sql','0002_invitations.sql','0003_payments.sql']) {
    const sql = await readFile(resolve(root,'workers/application/migrations',filename), 'utf8');
    for (const statement of sql.replace(/^--.*$/gm,'').split(';').map(x=>x.trim()).filter(Boolean)) await db.prepare(statement).run();
  }
});
after(async () => {
  if (measurements.length) console.log('LOCAL workerd response wall milliseconds (not deployed CPU):', measurements);
  await mf?.dispose();
});
const email = 'test-shubhavele@example.invalid';
const oldPassword = 'A longer fictional p4ssphrase';
const firstNewPassword = 'A fictional changed p4ssphrase';
const finalPassword = 'Final synthetic p4ssphrase 43';
const cookieFrom = response => response.headers.getSetCookie().map(s => s.split(';')[0]).join('; ');
const sessionCookie = response => response.headers.getSetCookie().find(s => s.includes('session_token='));
async function api(route, data, cookie, headers = {}) {
  const start = performance.now();
  const response = await mf.dispatchFetch(origin + '/api/auth/' + route, {
    method: data === undefined ? 'GET' : 'POST',
    headers: { ...(data === undefined ? {} : {'content-type':'application/json',origin}), ...(cookie ? {cookie} : {}), ...headers },
    body: data === undefined ? undefined : JSON.stringify(data),
    redirect:'manual',
  });
  const type = response.headers.get('content-type') || '';
  const body = type.includes('application/json') ? await response.json() : await response.text();
  if (/sign-up|sign-in|reset-password|change-password|callback\/google/.test(route)) {
    measurements.push([`${route}:${response.status}`, Math.round(performance.now() - start)]);
  }
  return { response, body };
}

function googleJwt(profile, nonce) {
  const now = Math.floor(Date.now()/1000);
  const parts = [
    { alg:'RS256',kid:'test-public-key',typ:'JWT' },
    { iss:'https://accounts.google.com', aud:bindings.GOOGLE_CLIENT_ID,
      email_verified:true, name:'Synthetic Google Identity', iat:now, exp:now+300, nonce, ...profile },
  ].map(x=>Buffer.from(JSON.stringify(x)).toString('base64url')).join('.');
  return parts+'.'+sign('RSA-SHA256',Buffer.from(parts),keyPair.privateKey).toString('base64url');
}
function finishGoogle(begin, profile, additionalCookie = '') {
  const authUrl = new URL(begin.body.url);
  const callback = new URL(origin+'/api/auth/callback/google');
  callback.searchParams.set('state', authUrl.searchParams.get('state'));
  callback.searchParams.set('code',googleJwt(profile,authUrl.searchParams.get('nonce')));
  return mf.dispatchFetch(callback,{ redirect:'manual', headers:{
    cookie:[additionalCookie,cookieFrom(begin.response)].filter(Boolean).join('; '),
  } });
}

async function latestEmail(purpose, recipient = email) {
  const records = await db.prepare("SELECT * FROM auth_email_outbox WHERE purpose=? AND ciphertext IS NOT NULL ORDER BY created_at DESC LIMIT 10").bind(purpose).all();
  for (const row of records.results) {
    assert.ok(!row.ciphertext.includes(recipient));
    const data = await readAuthEmail(bindings,row);
    if (data.email === recipient) return { row, data };
  }
  assert.fail('No captured auth email for test recipient');
}

test('local workerd + native D1: signup, verification, login and Google authorize redirect use controlled identities', async () => {
  assert.deepEqual((await api('capabilities')).body,{google:true,password:true});
  assert.equal((await api('sign-up/email',{name:'Test',email,password:oldPassword},undefined,{origin:'https://wrong.example'})).response.status,403);
  const signup = await api('sign-up/email',{name:'Auth Test',email,password:oldPassword});
  assert.equal(signup.response.status,200,JSON.stringify(signup.body));
  assert.equal(signup.body.user.emailVerified,false);
  assert.equal(sessionCookie(signup.response),undefined);
  assert.notEqual((await api('sign-in/email',{email,password:oldPassword})).response.status,200);
  const verify = await latestEmail('verify');
  assert.equal(verify.data.email,email);
  const check = await mf.dispatchFetch(verify.data.url,{redirect:'manual'});
  assert.ok([302,303].includes(check.status),await check.text());
  const log = await api('sign-in/email',{email,password:oldPassword});
  assert.equal(log.response.status,200,JSON.stringify(log.body));
  assert.equal(log.body.user.id,signup.body.user.id);
  assert.equal(Object.hasOwn(log.body,'token'),false);
  assert.match(sessionCookie(log.response),/HttpOnly/i);
  assert.match(sessionCookie(log.response),/;\s*Secure/i);
  assert.match(sessionCookie(log.response),/SameSite=Lax/i);
  assert.doesNotMatch(sessionCookie(log.response),/;\s*Domain=/i); // host-only even in loopback test
  const authenticated = await api('get-session',undefined,cookieFrom(log.response));
  assert.equal(authenticated.body.user.id,signup.body.user.id);
  assert.equal(authenticated.body.user.emailVerified,true);
  assert.equal(Object.hasOwn(authenticated.body.session,'token'),false);

  const google = await api('sign-in/social',{provider:'google',callbackURL:'/app/',disableRedirect:true});
  assert.equal(google.response.status,200,JSON.stringify(google.body));
  const googleUrl = new URL(google.body.url);
  assert.equal(googleUrl.origin,'https://accounts.google.com');
  assert.equal(googleUrl.searchParams.get('redirect_uri'),origin+'/api/auth/callback/google');
  assert.ok(googleUrl.searchParams.get('state'));
  const linkNoIdentity = await api('link-social',{provider:'google',callbackURL:'/app/'});
  assert.equal(linkNoIdentity.response.status,401);
  const link = await api('link-social',{provider:'google',callbackURL:'/app/',disableRedirect:true},cookieFrom(log.response));
  assert.equal(link.response.status,200,JSON.stringify(link.body));
  assert.ok(new URL(link.body.url).searchParams.get('state'));
  assert.match((await finishGoogle(link, { sub:'linked-google-id',email:'someone-else@gmail.com' },
    cookieFrom(log.response))).headers.get('location'),/error/);
  // Explicit connection preserves the signed-in identity using an authoritative,
  // same-email Workspace assertion from the deterministic Google HTTP fixture.
  await db.prepare("INSERT INTO invitations(id,owner_id,public_id,template_id,draft,created_at,updated_at) VALUES('inv-link',?,'pub-link','demo','{}',1,1)").bind(signup.body.user.id).run();
  await db.prepare("INSERT INTO revisions VALUES('rev-link','inv-link',1,'{}',1)").run();
  await db.prepare(`INSERT INTO preview_grants
    (id,owner_id,invitation_id,revision_id,request_key,fingerprint,slot,recipients,issued_at,expires_at,html_key)
    VALUES('pv-link',?,'inv-link','rev-link','idem-link','hash-link',1,'[]',1,3600001,'pv-link-html')`).bind(signup.body.user.id).run();
  await db.prepare(`INSERT INTO payment_orders
    (id,invitation_id,revision_id,amount_paisa,currency,provider,idempotency_key,state,created_at,expires_at,paid_at)
    VALUES('payment-link','inv-link','rev-link',100,'INR','cashfree_sandbox','payment-link-idem','paid',1,2,1)`).run();
  await db.prepare("INSERT INTO entitlements VALUES('inv-link','payment-link',1)").run();
  const secondLink = await api('link-social',{provider:'google',callbackURL:'/app/',disableRedirect:true},cookieFrom(log.response));
  const linkedReturn = await finishGoogle(secondLink, {sub:'linked-google-id',email,hd:'example.invalid'},cookieFrom(log.response));
  assert.equal(new URL(linkedReturn.headers.get('location'),origin).href,origin+'/app/');
  const row = await db.prepare("SELECT * FROM account WHERE providerId='google' AND accountId=?").bind('linked-google-id').first();
  assert.equal(row.userId,signup.body.user.id);
  assert.equal(row.accessToken,null);
  assert.equal(row.refreshToken,null);
  assert.equal(row.idToken,null);
  const otherMethod = await api('sign-in/social',{provider:'google',disableRedirect:true});
  const signedViaGoogle = await finishGoogle(otherMethod,{sub:'linked-google-id',email,hd:'example.invalid'});
  const googleIdentity = await api('get-session',undefined,cookieFrom(signedViaGoogle));
  assert.equal(googleIdentity.body.user.id,signup.body.user.id);
  assert.equal(googleIdentity.body.user.emailVerified,true);
  assert.equal((await db.prepare("SELECT owner_id FROM invitations WHERE id='inv-link'").first()).owner_id,googleIdentity.body.user.id);
  assert.equal((await db.prepare("SELECT owner_id,slot FROM preview_grants WHERE id='pv-link'").first()).slot,1);
  assert.ok(await db.prepare(`SELECT entitlements.order_id FROM entitlements JOIN invitations ON invitations.id=entitlements.invitation_id
      WHERE invitations.owner_id=? AND entitlements.order_id='payment-link'`).bind(googleIdentity.body.user.id).first());
  const spoofRequest = await api('sign-in/social',{provider:'google',disableRedirect:true});
  const spoof = await finishGoogle(spoofRequest,{sub:'other-google-id',email,hd:'example.invalid'});
  assert.match(spoof.headers.get('location'),/error/);
  assert.equal(await db.prepare('SELECT id FROM account WHERE accountId=?').bind('other-google-id').first(),null);
  const outside = await api('sign-in/social',{provider:'google',disableRedirect:true});
  const outsideResult = await finishGoogle(outside,{sub:'outside-google-id',email:'outside@example.invalid'});
  const outsideCookie = cookieFrom(outsideResult);
  const outsideIdentity = await mf.dispatchFetch(origin+'/__test/identity',{headers:{cookie:outsideCookie}});
  assert.equal((await outsideIdentity.json()).membershipEmailVerified,false);
  const denied = await api('sign-in/social',{provider:'google',callbackURL:'/app/',idToken:{token:'fake'}});
  assert.equal(denied.response.status,400);
  const logout = await api('sign-out',{},cookieFrom(log.response));
  assert.equal(logout.response.status,200);
  assert.equal((await api('get-session',undefined,cookieFrom(log.response))).body,null);
});

test('local workerd + D1: password rotation, interrupted reset, consumed token, session revocation and recovery', async () => {
  const original = await api('sign-in/email',{email,password:oldPassword});
  assert.equal(original.response.status,200,JSON.stringify(original.body));
  const other = await api('sign-in/email',{email,password:oldPassword});
  assert.equal(other.response.status,200,JSON.stringify(other.body));
  const changed = await api('change-password',{currentPassword:oldPassword,newPassword:firstNewPassword,revokeOtherSessions:false},cookieFrom(original.response));
  assert.equal(changed.response.status,200,JSON.stringify(changed.body));
  assert.equal((await api('get-session',undefined,cookieFrom(other.response))).body,null);
  assert.ok((await api('get-session',undefined,cookieFrom(changed.response))).body?.user?.emailVerified);
  const resetRequest = await api('request-password-reset',{email,redirectTo:'/app/?mode=reset'});
  assert.equal(resetRequest.response.status,200,JSON.stringify(resetRequest.body));
  const resetMail = await latestEmail('reset');
  const challenge = await mf.dispatchFetch(resetMail.data.url,{redirect:'manual'});
  assert.ok([302,303].includes(challenge.status));
  const token = new URL(challenge.headers.get('location')).searchParams.get('token');
  assert.ok(token);
  await db.prepare(`CREATE TRIGGER test_abort_password_update BEFORE UPDATE OF password ON account
    WHEN NEW.password <> OLD.password BEGIN SELECT RAISE(ABORT, 'synthetic interrupted write'); END`).run();
  const interrupted = await api('reset-password',{token,newPassword:finalPassword});
  assert.notEqual(interrupted.response.status,200);
  await db.prepare('DROP TRIGGER test_abort_password_update').run();
  const oldSession = await api('get-session',undefined,cookieFrom(changed.response));
  assert.equal(oldSession.body,null);
  assert.notEqual((await api('reset-password',{token,newPassword:finalPassword})).response.status,200);
  assert.equal((await api('sign-in/email',{email,password:firstNewPassword})).response.status,200);
  assert.equal((await api('request-password-reset',{email,redirectTo:'/app/?mode=reset'})).response.status,200);
  const retryLink = await latestEmail('reset');
  const retryChallenge = await mf.dispatchFetch(retryLink.data.url,{redirect:'manual'});
  const newToken = new URL(retryChallenge.headers.get('location')).searchParams.get('token');
  assert.ok(newToken !== token);
  assert.equal((await api('reset-password',{token:newToken,newPassword:finalPassword})).response.status,200);
  assert.notEqual((await api('sign-in/email',{email,password:firstNewPassword})).response.status,200);
  assert.equal((await api('sign-in/email',{email,password:finalPassword})).response.status,200);
});

test('expired verification, resend and password recovery keep invitation ownership and invalidate prior sessions', async () => {
  const address = 'recovery-owner@example.invalid';
  const signup = await api('sign-up/email',{email:address,name:'Recovery fixture',password:oldPassword});
  assert.equal(signup.response.status,200);
  const owner = signup.body.user.id;
  const initial = await latestEmail('verify',address);
  const expired = new URL(initial.data.url);
  const {createEmailVerificationToken} = await import('better-auth/api');
  expired.searchParams.set('token',await createEmailVerificationToken(bindings.BETTER_AUTH_SECRET,address,undefined,-600));
  const denied = await mf.dispatchFetch(expired,{redirect:'manual'});
  assert.equal(denied.status,303);
  assert.ok(denied.headers.get('location')===origin+'/api/auth/verification-help');
  assert.equal(sessionCookie(denied),undefined);
  assert.equal(await db.prepare('SELECT emailVerified FROM user WHERE id=?').bind(owner).first('emailVerified'),0);
  const resent = await api('send-verification-email',{email:address});
  assert.equal(resent.response.status,200);
  const replacement = await latestEmail('verify',address);
  assert.notEqual(replacement.row.id,initial.row.id);
  const verified = await mf.dispatchFetch(replacement.data.url,{redirect:'manual'});
  assert.ok([302,303].includes(verified.status));
  const login = async password => {
    const result = await api('sign-in/email',{email:address,password});
    assert.equal(result.response.status,200);
    assert.equal(result.body.user.id,owner);
    assert.equal(result.body.user.emailVerified,true);
    return cookieFrom(result.response);
  };
  const identity = async cookie => (await mf.dispatchFetch(origin+'/__test/identity',{headers:{cookie}})).json();
  const first = await login(oldPassword), second = await login(oldPassword);
  const firstId = (await api('get-session',undefined,first)).body.session.id;
  const secondId = (await api('get-session',undefined,second)).body.session.id;
  assert.notEqual(firstId,secondId);
  await db.prepare('UPDATE session SET expiresAt=? WHERE id=? AND userId=?')
    .bind(new Date(Date.now()-600000).toISOString(),firstId,owner).run();
  assert.equal(await identity(first),null);
  assert.equal((await identity(second)).id,owner);
  await db.prepare("INSERT INTO invitations(id,owner_id,public_id,template_id,draft,created_at,updated_at) VALUES('recovery-draft',?,'recovery-public','demo','{}',1,1)").bind(owner).run();
  const third = await login(oldPassword);
  assert.equal((await api('request-password-reset',{email:address,redirectTo:'/app/?mode=reset'})).response.status,200);
  const reset = await latestEmail('reset',address);
  const challenge = await mf.dispatchFetch(reset.data.url,{redirect:'manual'});
  const token = new URL(challenge.headers.get('location')).searchParams.get('token');
  assert.ok(token);
  assert.equal((await api('reset-password',{token,newPassword:finalPassword})).response.status,200);
  for (const cookie of [first,second,third]) {
    assert.equal(await identity(cookie),null);
    assert.equal((await api('get-session',undefined,cookie)).body,null);
  }
  const recovered = await identity(await login(finalPassword));
  const row = await db.prepare("SELECT owner_id FROM invitations WHERE id='recovery-draft'").first();
  assert.equal(row.owner_id,recovered.id);
  assert.equal(await db.prepare('SELECT count(*) AS n FROM user WHERE email=?').bind(address).first('n'),1);
});

test('Google-only verified account uses mailbox reset to add a password under the same identity', async () => {
  const email = 'shubhavele.fictional.oauth.test@gmail.com';
  const signed = await api('sign-in/social',{provider:'google',disableRedirect:true});
  const callback = await finishGoogle(signed,{sub:'google-only-fixture',email});
  const user = (await api('get-session',undefined,cookieFrom(callback))).body.user;
  assert.equal(user.emailVerified,true);
  assert.equal(await db.prepare("SELECT id FROM account WHERE providerId='credential' AND userId=?").bind(user.id).first(),null);
  assert.equal((await api('request-password-reset',{email})).response.status,200);
  const mail = await latestEmail('reset',email);
  const challenge = await mf.dispatchFetch(mail.data.url,{redirect:'manual'});
  const token = new URL(challenge.headers.get('location')).searchParams.get('token');
  assert.equal((await api('reset-password',{token,newPassword:finalPassword})).response.status,200);
  const logged = await api('sign-in/email',{email,password:finalPassword});
  assert.equal(logged.response.status,200);
  assert.equal(logged.body.user.id,user.id);
  assert.equal((await api('get-session',undefined,cookieFrom(callback))).body,null);
});

test('real local D1 atomically caps attempts and stores no email/IP, and encrypted mail retries use provider idempotency', async () => {
  const outcomes = await Promise.all(Array.from({length:8},()=>consumeAuthLimit(db,bindings.BETTER_AUTH_SECRET,'test:email',email,3)));
  assert.equal(outcomes.filter(x=>x.allowed).length,3);
  const keys = await db.prepare('SELECT key FROM auth_rate_windows').all();
  assert.ok(keys.results.every(x=>/^[0-9a-f]+$/.test(x.key)));
  const env = { ...bindings, AUTH_EMAIL_MODE:'', AUTH_FROM:'Fictional <test@example.invalid>', RESEND_API_KEY:'test',DB:db };
  const verify = await latestEmail('verify');
  const attempts = [];
  const transport = async (url, request) => {
    assert.equal(url,'https://api.resend.com/emails');
    assert.deepEqual(JSON.parse(request.body).to,[email]);
    attempts.push(request.headers['idempotency-key']);
    if (attempts.length===1) return new Response('synthetic daily quota',{status:429});
    return new Response('{}',{status:200});
  };
  let now = Math.max(Date.now(),verify.row.created_at);
  assert.equal(await processAuthEmail(env,verify.row.id,{fetcher:transport,now}),'queued');
  assert.equal(await processAuthEmail(env,verify.row.id,{fetcher:transport,now:now+1000}),'not_claimed');
  assert.equal(await processAuthEmail(env,verify.row.id,{fetcher:transport,now:now+31_000}),'sent');
  assert.equal(attempts[0],attempts[1]);
  const status = await db.prepare('SELECT * FROM auth_email_outbox WHERE id=?').bind(verify.row.id).first();
  assert.equal(status.state,'sent');
  assert.equal(status.ciphertext,null);
  assert.equal(status.iv,null);
});

test('expired reset tokens cannot change a password and expired mail never reaches transport', async () => {
  const address = 'shubhavele.fictional.oauth.test@gmail.com';
  assert.equal((await api('request-password-reset',{email:address})).response.status,200);
  const {row,data} = await latestEmail('reset',address);
  const resetToken = new URL(data.url).pathname.split('/').at(-1);
  await db.prepare("UPDATE verification SET expiresAt=? WHERE identifier=?")
    .bind(new Date(Date.now()-10000).toISOString(),'reset-password:'+resetToken).run();
  const expired = await api('reset-password',{token:resetToken,newPassword:'different lengthy password'});
  assert.equal(expired.response.status,400);
  const env = {...bindings, AUTH_EMAIL_MODE:'',DB:db,AUTH_FROM:'test@example.invalid',RESEND_API_KEY:'fixture'};
  let sends = 0;
  const sender = async () => { sends++; return new Response('{}'); };
  assert.equal(await processAuthEmail(env,row.id,{fetcher:sender,now:row.expires_at+1}),'not_claimed');
  assert.equal(sends,0);
});

test('bad emailed verification links lead to dedicated same-origin recovery, not the Google sign-in error', async () => {
  const address='fixture-verification-recovery@example.invalid';
  const signedUp=await api('sign-up/email',{name:'Email link fixture',email:address,password:oldPassword,callbackURL:'/app/?template=naadu'});
  assert.equal(signedUp.response.status,200);
  const mail=await latestEmail('verify',address);
  const original=new URL(mail.data.url);
  assert.equal(original.origin,origin);
  const invalid=new URL(original);
  invalid.searchParams.set('token','invalid-verification-fixture');
  const offOrigin=new URL(invalid);
  offOrigin.searchParams.set('callbackURL','https://elsewhere.invalid/app/');
  const rejected=await mf.dispatchFetch(offOrigin,{redirect:'manual'});
  assert.equal(rejected.status,400);
  assert.equal(rejected.headers.get('location'),null);
  const queued=async()=>db.prepare('SELECT count(*) AS n FROM auth_email_outbox').first('n');
  const before=await queued();
  const failed=await mf.dispatchFetch(invalid,{redirect:'manual'});
  const recovery=new URL(failed.headers.get('location')??'/',origin);
  assert.equal(recovery.href,origin+'/api/auth/verification-help');
  assert.equal(failed.status,303);
  assert.match(failed.headers.get('cache-control')??'',/no-store/);
  assert.equal(failed.headers.get('referrer-policy'),'no-referrer');
  const guide=await mf.dispatchFetch(recovery);
  assert.equal(guide.status,200);
  assert.match(guide.headers.get('cache-control')??'',/no-store/);
  assert.match(guide.headers.get('content-security-policy')??'',/default-src 'none'/);
  const html=await guide.text();
  assert.match(html,/Email verification link unavailable/);
  assert.match(html,/Resend verification/);
  assert.match(html,/href="\/app\//);
  assert.doesNotMatch(html,/Google|fixture-verification-recovery|invalid-verification-fixture/);
  assert.equal(await queued(),before,'Opening the help page must not send or queue mail.');
  assert.notEqual((await api('sign-in/email',{email:address,password:oldPassword})).response.status,200);
  const verified=await mf.dispatchFetch(original,{redirect:'manual'});
  assert.ok([302,303].includes(verified.status));
  const returnTo=new URL(verified.headers.get('location'),origin);
  assert.equal(returnTo.origin,origin);
  assert.equal(returnTo.pathname,'/app/');
  assert.equal(returnTo.searchParams.get('template'),'naadu');
  assert.equal(returnTo.searchParams.has('error'),false);
  const login=await api('sign-in/email',{email:address,password:oldPassword});
  assert.equal(login.response.status,200);
  assert.equal(login.body.user.emailVerified,true);
});

test('production-origin Google contract: signed callback, minimal permissions, isolated app origin', async () => {
  // All requests dispatch to local Workerd. The hostname only supplies the request
  // origin. The bundle's fixture intercepts token/JWKS requests; no Google account.
  const web = 'https://live.shubhavele.life';
  const cleanBindings = {
    APP_ENV:'production', APP_ORIGIN:web, AUTH_PRODUCTION_APPROVED:'true',
    BETTER_AUTH_SECRET:bindings.BETTER_AUTH_SECRET, GOOGLE_CLIENT_ID:bindings.GOOGLE_CLIENT_ID,
    GOOGLE_CLIENT_SECRET:bindings.GOOGLE_CLIENT_SECRET, TEST_JWKS:bindings.TEST_JWKS,
  };
  const local = new Miniflare({ telemetry:{enabled:false}, workers:[{config:{
    name:'google-production-origin-contract',compatibilityFlags:['nodejs_compat'],compatibilityDate:'2026-12-10',
    manifest:{mainModule:'auth.mjs', modules:{'auth.mjs':{type:'esm',contents:authBundle}}},
    env:{DB:{type:'d1',id:'google-production-origin-fixture'},
      ...Object.fromEntries(Object.entries(cleanBindings).map(([k,value])=>[k,{type:'text',value}]))},
  }}] });
  const ip='192.0.2.27';
  const start = (body,originHeader=web) => local.dispatchFetch(web+'/api/auth/sign-in/social',{
    method:'POST',redirect:'manual',headers:{origin:originHeader,'content-type':'application/json','cf-connecting-ip':ip},
    body:JSON.stringify({provider:'google',callbackURL:'/app/',disableRedirect:true,...body}),
  });
  try {
    const db = await local.getD1Database('DB');
    const sql = await readFile(resolve(root,'workers/application/migrations/0001_auth.sql'),'utf8');
    for (const stmt of sql.replace(/^--.*$/gm,'').split(';').map(s=>s.trim()).filter(Boolean)) await db.prepare(stmt).run();
    const caps=await local.dispatchFetch(web+'/api/auth/capabilities');
    assert.deepEqual(await caps.json(),{google:true,password:false});
    const alias='https://shubhavele.life';
    assert.deepEqual(await (await local.dispatchFetch(alias+'/api/auth/capabilities')).json(),{google:false,password:false});
    assert.equal((await start({},alias)).status,403);
    assert.equal((await start({callbackURL:alias+'/app/'})).status,400);
    assert.equal((await start({scopes:['email']})).status,400);
    const begin=await start({});
    assert.equal(begin.status,200);
    const authorize = new URL((await begin.json()).url);
    assert.equal(authorize.origin+authorize.pathname,'https://accounts.google.com/o/oauth2/v2/auth');
    assert.equal(authorize.searchParams.get('client_id'),bindings.GOOGLE_CLIENT_ID);
    assert.deepEqual(authorize.searchParams.get('scope').split(/\s+/).sort(),['email','openid','profile']);
    assert.notEqual(authorize.searchParams.get('include_granted_scopes'),'true');
    assert.notEqual(authorize.searchParams.get('access_type'),'offline');
    assert.equal(authorize.searchParams.get('redirect_uri'),web+'/api/auth/callback/google');
    assert.equal(authorize.searchParams.get('response_type'),'code');
    assert.ok(authorize.searchParams.get('state'));
    const callback=new URL(authorize.searchParams.get('redirect_uri'));
    callback.searchParams.set('state',authorize.searchParams.get('state'));
    callback.searchParams.set('code',googleJwt({sub:'live-origin-fictional', email:'live-origin@example.invalid'},authorize.searchParams.get('nonce')));
    const finish=await local.dispatchFetch(callback,{redirect:'manual',headers:{cookie:cookieFrom(begin),'cf-connecting-ip':ip}});
    assert.equal(new URL(finish.headers.get('location'),web).href,web+'/app/');
    const session=await local.dispatchFetch(web+'/api/auth/get-session',{headers:{cookie:cookieFrom(finish)}});
    assert.equal((await session.json())?.user?.email,'live-origin@example.invalid');
  } finally { await local.dispose(); }
});
