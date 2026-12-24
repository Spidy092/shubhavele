import {execFileSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {build} from 'esbuild';
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
export const O='https://shubhavele.life',P='/desk/founder-qa/',A='a'.repeat(32),B='b'.repeat(32);
const worker=(await build({entryPoints:[fileURLToPath(new URL('../production-entry.mjs',import.meta.url))],platform:'browser',bundle:true,format:'esm',write:false})).outputFiles[0].text;
const schema=file=>JSON.parse(execFileSync('python3',['-c',[
  'import sqlite3,sys,json','out=[];s=""',
  'for line in sys.stdin:',' s+=line',' if sqlite3.complete_statement(s): out.append(s.strip());s=""',
  'assert not s.strip();print(json.dumps(out))'].join('\n')],{input:readFileSync(new URL(file,import.meta.url)),encoding:'utf8'}));
const source=[...schema('../optional/founder-qa/0013_founder_qa.sql'),...schema('../optional/founder-qa/0014_founder_workspace.sql')];
export async function setup(t,active=true) {
  const mf=new Miniflare(convertV4MiniflareOptions({workers:[{name:'founder',modules:true,script:worker,compatibilityDate:'2026-12-10',d1Databases:['DB','FOUNDER_STUDIO_DB'],bindings:{STUDIO_ENV:'production',AUTH_ORIGIN:O,...(active?{STUDIO_FOUNDER_QA:'enabled',STUDIO_FOUNDER_SUBJECT:'owner-id'}:{})},serviceBindings:{IDENTITY(req){
    if(req.url!==O+'/api/auth/get-session')throw Error('Not identity lookup');
    const token=req.headers.get('cookie'),id=token==='fixture=other'?'other-id':'owner-id',expires=token==='fixture=expired'?0:Date.now()+360000;
    return Response.json({user:{id,emailVerified:token!=='fixture=unverified'},session:{userId:id,expiresAt:new Date(expires).toISOString()}});
  }}}]}));
  t.after(()=>mf.dispose());const db=await mf.getD1Database('FOUNDER_STUDIO_DB','founder'),paid=await mf.getD1Database('DB','founder');await paid.prepare('CREATE TABLE photo_team_operators(subject TEXT PRIMARY KEY,active INTEGER)').run();
  for(const q of source)await db.prepare(q).run();
  const grant=(id,limit=2,start=-5,end=1000,actions=10,bytes=2048)=>db.prepare("INSERT INTO founder_qa_grants(id,kind,owner_subject,issued_by,decision_ref,starts_at,expires_at,max_edits,max_workspace_actions,max_payload_bytes) VALUES (?,'founder_qa','owner-id','fixture-supervisor','synthetic-only',unixepoch()+?,unixepoch()+?,?,?,?)").bind(id,start,end,limit,actions,bytes).run();
  const req=(cookie='fixture=owner',url=O+P,opts={})=>mf.dispatchFetch(url,{...opts,headers:{...(cookie?{cookie}:{}),...opts.headers},redirect:'manual'});
  const post=(id,version,layout='trio',headers={})=>req(undefined,O+P,{method:'POST',headers:{origin:O,'content-type':'application/x-www-form-urlencoded',...headers},body:new URLSearchParams({grant:id,version,layout}).toString()});
  const revoke=id=>db.prepare("INSERT INTO founder_qa_revocations(grant_id,revoked_by,reason) VALUES (?,'fixture-supervisor','synthetic end')").bind(id).run();
  return {db,paid,grant,req,post,revoke};
}
