import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import gateway,{pilot} from './pilot.mjs';
import identity from './identity.mjs';

const config=JSON.parse(await readFile(new URL('pilot.jsonc',import.meta.url)));
const env={...config.vars,DB:{},BETTER_AUTH_SECRET:crypto.randomUUID(),AUTH_EMAIL_OUTBOX_KEY:crypto.randomUUID(),
  RESEND_API_KEY:'fixture',AUTH_FROM:'test@example.invalid'};
const request=(path,method='GET')=>new Request(env.APP_ORIGIN+path,{method,headers:{origin:env.APP_ORIGIN,'cf-connecting-ip':'192.0.2.4'}});
test('private pilot requires Access and blocks local flags and payment operations',async t=>{
  const mf=new Miniflare(convertV4MiniflareOptions({workers:[{name:'pilot',modules:true,compatibilityDate:'2026-12-01',script:'export default {fetch(){return new Response()}}',d1Databases:['DB']}]}));
  t.after(()=>mf.dispose());
  env.DB=await mf.getD1Database('DB','pilot');
  const migration=await readFile('workers/application/migrations/0001_auth.sql','utf8');
  await env.DB.batch(migration.replace(/^\s*--.*$/gm,'').split(';').filter(sql=>sql.trim()).map(sql=>env.DB.prepare(sql)));
  assert.equal((await gateway.fetch(request('/'),env)).status,403);
  const worker=pilot(async()=>true);
  for(const key of ['AUTH_LOCAL_DEV','TEST_COMMERCE','PAYMENT_PRICE_PAISA']){
    assert.equal((await worker.fetch(request('/api/templates'),{...env,[key]:'true'})).status,404);
  }
  for(const path of ['/api/invitations/fixture/orders','/api/invitations/fixture/publish','/api/admin/commerce']){
    assert.equal((await worker.fetch(request(path,'POST'),env)).status,403);
  }
  const capabilities=await worker.fetch(request('/api/auth/capabilities'),env);
  assert.deepEqual(await capabilities.json(),{google:false,password:true});
  const session=await worker.fetch(request('/api/auth/get-session'),env);
  assert.equal(await session.json(),null);
  for(const path of ['/admin/','/desk/']){
    const response=await worker.fetch(request(path),env);
    assert.equal(response.status,303);
    assert.match(response.headers.get('location'),/\/app\/\?entry=/);
  }
  assert.equal((await identity.fetch(request('/api/auth/sign-in/email','POST'),env)).status,404);
  assert.equal((await worker.fetch(request('/api/session'),env)).status,503);
});
