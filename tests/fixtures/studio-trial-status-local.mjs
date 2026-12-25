// Ordinary trial-status-only local test fixture. Real existing Better Auth with captured
// verification mail; no actual messages, external calls, operator roles or grants.
import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {build} from 'esbuild';
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
import {readAuthEmail} from '../../workers/application/auth-email.mjs';

const root=fileURLToPath(new URL('../..',import.meta.url));
async function apply(db,path){
  const sql=await readFile(new URL('../../'+path,import.meta.url),'utf8');
  let statement='',trigger=false;
  for(const line of sql.split(/\r?\n/)){
    const s=line.trim();if(!s||s.startsWith('--'))continue;
    statement+=line+'\n';if(/^CREATE TRIGGER\b/i.test(s))trigger=true;
    if(s.endsWith(';')&&(!trigger||/\bEND;$/i.test(s))){await db.prepare(statement).run();statement='';trigger=false}
  }
  assert.equal(statement,'');
}
export async function trialStatusFixture(t,{origin='http://127.0.0.1:8788',enabled=true}={}){
  const bindings={APP_ORIGIN:origin,APP_ENV:'development',AUTH_LOCAL_DEV:'true',AUTH_EMAIL_MODE:'capture',
    AUTH_EMAIL_OUTBOX_KEY:randomBytes(36).toString('hex'),BETTER_AUTH_SECRET:randomBytes(36).toString('hex'),
    ...(enabled?{TEST_STUDIO_TRIAL_STATUS:'enabled'}:{})};
  const {outputFiles}=await build({stdin:{contents:"export {default} from './workers/application/index.mjs';",resolveDir:root},
    bundle:true,write:false,platform:'browser',format:'esm',conditions:['workerd','worker','module'],external:['node:*','cloudflare:*']});
  const outbound=[];
  const mf=new Miniflare(convertV4MiniflareOptions({workers:[
    {name:'app-fixture',compatibilityDate:'2026-12-10',compatibilityFlags:['nodejs_compat'],
      modules:[{type:'ESModule',path:'index.mjs',contents:outputFiles[0].text}],bindings,d1Databases:['DB'],r2Buckets:['DRAFTS'],outboundService:'disabled-egress'},
    {name:'disabled-egress',compatibilityDate:'2026-12-10',modules:true,
      script:'export default {fetch(request,env){return env.RECORD.fetch(request)}}',
      serviceBindings:{RECORD(request){outbound.push(new URL(request.url).hostname);return new Response(null,{status:502});}}},
  ]}));
  t.after(async()=>{await mf.dispose();assert.deepEqual(outbound,[])});
  const db=await mf.getD1Database('DB','app-fixture');
  // Only the ordinary app's existing auth and trial fixture tables. No
  // actual application data, live migration, payment or routing operation.
  await apply(db,'workers/application/migrations/0001_auth.sql');
  await apply(db,'workers/application/optional-migrations/studio-trials/0001.sql');
  await apply(db,'workers/application/optional-migrations/studio-trials/0002_trial_policy_snapshot.sql');
  const call=(path,{cookie,method='GET',data,headers={}}={})=>{
    const url=new URL(path,origin);assert.equal(url.origin,origin);
    return mf.dispatchFetch(url,{method,redirect:'manual',
      headers:{...(cookie?{cookie}:{}),...(['GET','HEAD'].includes(method)?{}:{origin}),...(data?{'content-type':'application/json'}:{}),...headers},
      ...(data?{body:JSON.stringify(data)}:{})});
  };
  const json=async(response,status)=>{const body=await response.json();assert.equal(response.status,status,JSON.stringify(body));return body;};
  const post=(cookie,path,data)=>call(path,{cookie,method:'POST',data});
  async function account(label){
    const email=label+'@example.invalid',password='Fictional passphrase '+randomBytes(12).toString('hex');
    const signup=await json(await post(null,'/api/auth/sign-up/email',{name:'Fictional '+label,email,password}),200);
    const mails=await db.prepare("SELECT * FROM auth_email_outbox WHERE purpose='verify' AND ciphertext IS NOT NULL").all();
    const mail=(await Promise.all(mails.results.map(row=>readAuthEmail(bindings,row)))).find(x=>x.email===email);
    assert.ok(mail);assert.ok([302,303].includes((await call(mail.url)).status));
    const response=await post(null,'/api/auth/sign-in/email',{email,password});
    const value=response.headers.getSetCookie().find(row=>/^(?:__Secure-)?better-auth\.session_token=/.test(row));
    assert.ok(value);await json(response,200);
    return {id:signup.user.id,cookie:value.split(';')[0]};
  }
  return {origin,mf,db,call,post,json,account};
}
