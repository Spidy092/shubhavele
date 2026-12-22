import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';
import { build } from 'esbuild';
import { Miniflare, convertV4MiniflareOptions } from 'miniflare';

const root=fileURLToPath(new URL('..',import.meta.url));

test('without approved mail or hosted capture support private staging readiness does not enable sign-in', {timeout:90_000}, async t=>{
  const onlyFixtureValues={
    BETTER_AUTH_SECRET:'invented-throwaway-fixture-value-0000000000',
    AUTH_EMAIL_OUTBOX_KEY:'invented-outbox-fixture-value-1111111111',
    AUTH_LOCAL_DEV:'true',AUTH_EMAIL_MODE:'capture',
  };
  const tests=[
    {name:'stage-unconfigured',origin:'https://localhost:8788',values:{APP_ENV:'staging'},sessionStatus:503},
    {name:'stage-no-mail',origin:'https://localhost:8788',values:{APP_ENV:'staging',...onlyFixtureValues},sessionStatus:200},
    {name:'never-production',origin:'https://localhost:8788',values:{APP_ENV:'production',...onlyFixtureValues},sessionStatus:503},
  ];
  const {outputFiles}=await build({stdin:{contents:"export { default } from './workers/application/index.mjs';",resolveDir:root},
    bundle:true,write:false,platform:'browser',format:'esm',conditions:['workerd','worker','module'],external:['node:*','cloudflare:*']});
  const egress=[];
  const runtime=new Miniflare(convertV4MiniflareOptions({workers:[
    ...tests.map(test=>({name:test.name,compatibilityDate:'2026-12-10',compatibilityFlags:['nodejs_compat'],
      modules:[{type:'ESModule',path:'application.mjs',contents:outputFiles[0].text}],
      bindings:{APP_ORIGIN:test.origin,...test.values},d1Databases:{DB:test.name},outboundService:'no-egress'})),
    {name:'no-egress',compatibilityDate:'2026-12-10',modules:true,
      script:'export default { fetch(request, env) { return env.RECORD.fetch(request) } }',
      serviceBindings:{RECORD(request){egress.push(new URL(request.url).hostname);return new Response(null,{status:502});}}},
  ]}));
  t.after(async()=>{await runtime.dispose();assert.deepEqual(egress,[]);});
  const migrations=['0001_auth.sql','0002_invitations.sql','0003_payments.sql','0004_publication.sql'];
  const sql=await Promise.all(migrations.map(name=>readFile(new URL('../workers/application/migrations/'+name,import.meta.url),'utf8')));
  const sameFictionalOwner={name:'Fictional TEST owner',email:'single-owner@example.invalid',password:'Only a fictional test passphrase'};
  for(const config of tests){
    const db=await runtime.getD1Database('DB',config.name),worker=await runtime.getWorker(config.name);
    for(const migration of sql){
      const list=migration.replace(/^\s*--.*$/gm,'').split(';').map(s=>s.trim()).filter(Boolean);
      await db.batch(list.map(s=>db.prepare(s)));
    }
    const request=(path,body)=>{
      const origin=config.origin;
      return worker.fetch(origin+path,{method:body===undefined?'GET':'POST',redirect:'manual',
        ...(body===undefined?{}:{headers:{origin,'content-type':'application/json'},body:JSON.stringify(body)})});
    };
    const cap=await request('/api/auth/capabilities');
    assert.equal(cap.status,200,config.name);
    assert.deepEqual(await cap.json(),{google:false,password:false},config.name);
    const session=await request('/api/auth/get-session');
    assert.equal(session.status,config.sessionStatus,config.name);
    if(config.sessionStatus===200)assert.equal(await session.json(),null);
    else await session.body?.cancel();
    for(const [route,body] of [
      ['sign-up/email',sameFictionalOwner],
      ['sign-in/email',{email:sameFictionalOwner.email,password:sameFictionalOwner.password}],
      ['send-verification-email',{email:sameFictionalOwner.email}],
      ['request-password-reset',{email:sameFictionalOwner.email}],
      ['sign-in/social',{provider:'google'}],
    ]){
      const refused=await request('/api/auth/'+route,body);
      assert.equal(refused.status,503,config.name+': '+route+' '+await refused.clone().text());
      assert.equal(refused.headers.get('set-cookie'),null,config.name+': '+route);
      const expected=config.sessionStatus===503?'Sign-in is not configured or enabled on this environment.':
        route==='sign-in/social'?'Google sign-in is not configured.':'Email and password access is not configured.';
      assert.deepEqual(await refused.json(),{error:expected},config.name+': '+route);
    }
    const resources=await request('/api/invitations');
    assert.equal(resources.status,401,config.name);
    await resources.body?.cancel();
    for(const tbl of ['user','account','session','auth_email_outbox','invitations']){
      assert.equal(await db.prepare('SELECT count(*) AS n FROM "'+tbl+'"').first('n'),0,config.name+': '+tbl);
    }
  }
});
