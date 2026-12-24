import {handleAuth} from '../auth.mjs';
import {printablePrivateRelease} from './release-gate.mjs';
import {PRINTABLE_V1,PRINTABLE_CANDIDATES,uuid,exact,freezePrintable,validatePrintable} from '../../../src/printable/private-contract.mjs';
const PREFIX='/api/printable/', headers={'cache-control':'private, no-store, max-age=0','x-robots-tag':'noindex,nofollow,noarchive','x-content-type-options':'nosniff','referrer-policy':'no-referrer','cross-origin-resource-policy':'same-origin'};
const json=(status,data)=>new Response(JSON.stringify(data),{status,headers:{...headers,'content-type':'application/json; charset=utf-8'}});
const fail=(status,code)=>{throw Object.assign(Error(code),{status,code})};
const enabled=e=>{try{return e.PRINTABLE_PRIVATE_DRAFTS==='true'&&e.APP_ENV==='development'&&e.AUTH_LOCAL_DEV==='true'&&['localhost','127.0.0.1','[::1]'].includes(new URL(e.APP_ORIGIN).hostname)&&Boolean(e.DB)}catch{return false}};
const vld=v=>Number.isSafeInteger(v)&&v>0;
const clock="CAST(unixepoch('subsec')*1000 AS INTEGER)";
const fence=`EXISTS(SELECT 1 FROM session s JOIN user u ON u.id=s.userId WHERE s.id=? AND s.userId=? AND u.emailVerified=1 AND (CASE WHEN typeof(s.expiresAt) IN ('integer','real') THEN s.expiresAt ELSE CAST(unixepoch(s.expiresAt,'subsec')*1000 AS INTEGER) END)>${clock} AND (? IS NULL OR (u.id=? AND ?>${clock})))`;
const bind=(e,q,...a)=>e.DB.prepare(q).bind(...a);
const fargs=s=>[s.sessionId,s.id,s.evaluationOwnerId??null,s.evaluationOwnerId??null,s.evaluationExpiresMs??null];
async function session(req,e){
 const cookie=req.headers.get('cookie');if(!cookie)return null;
 const r=await handleAuth(new Request(e.APP_ORIGIN+'/api/auth/get-session?disableCookieCache=true',{headers:{cookie}}),e);
 if(!r.ok)return null;
 const j=await r.json(),u=j?.user,s=j?.session;
 if(u?.emailVerified!==true||typeof u.id!=='string'||typeof s?.id!=='string'||s.userId!==u.id||!Number.isFinite(Date.parse(s.expiresAt))||Date.parse(s.expiresAt)<=Date.now())return null;
 return {id:u.id,sessionId:s.id};
}
export async function requirePrintableNativeOwner(req,e,scope,expectedSessionId=null){
 const gate=printablePrivateRelease(e);
 if(!gate||gate.ownerId!==scope.ownerId||gate.expiresAt!==scope.expiresMs)return null;
 const s=await session(req,e);
 if(!s||s.id!==scope.ownerId||(expectedSessionId!==null&&s.sessionId!==expectedSessionId))return null;
 s.evaluationOwnerId=scope.ownerId;s.evaluationExpiresMs=scope.expiresMs;
 return (await bind(e,'SELECT 1 AS ok WHERE '+fence,...fargs(s)).first())?.ok?s:null;
}
async function enforce(e,s){if(!s||!(await bind(e,'SELECT 1 AS ok WHERE '+fence,...fargs(s)).first())?.ok)fail(401,'verified_sign_in_required')}
async function body(req){
 if(!/^application\/json(?:;|$)/i.test(req.headers.get('content-type')||''))fail(415,'json_required');
 if(!req.body||Number(req.headers.get('content-length')||0)>8192)fail(413,'request_too_large');
 const rd=req.body.getReader(),chunks=[];let n=0;
 try{for(;;){const {done,value}=await rd.read();if(done)break;n+=value.byteLength;if(n>8192){await rd.cancel();fail(413,'request_too_large')}chunks.push(value)}}finally{rd.releaseLock()}
 const bytes=new Uint8Array(n);let p=0;for(const c of chunks){bytes.set(c,p);p+=c.byteLength}
 try{const b=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes));if(!b||Array.isArray(b)||typeof b!=='object')throw Error();return b}catch{fail(400,'invalid_json')}
}
function frozen(input){try{return JSON.stringify(freezePrintable(input))}catch(e){fail(400,e.message==='portrait_device_only'?'portrait_device_only':'invalid_printable_content')}}
function dto(r){try{if(r.source_ref!==PRINTABLE_V1.sourceRef)throw Error();return {ownerId:r.owner_id,id:r.draft_id,version:r.version,updatedAt:r.created_ms,...validatePrintable(JSON.parse(r.frozen_json)),exportAvailable:false}}catch{fail(409,'unsupported_printable_version')}}
async function owned(e,s,id,version=null){const row=await bind(e,`SELECT * FROM printable_private_versions WHERE draft_id=? AND owner_id=? ${version===null?'':'AND version=?'} AND ${fence} ORDER BY version DESC LIMIT 1`,id,s.id,...(version===null?[]:[version]),...fargs(s)).first();if(!row)fail(404,'not_found');return row}
async function claim(req,e,s){
 const b=await body(req);if(!exact(b,['expectedOwnerId','localDraftId','content'])||!uuid(b.localDraftId))fail(400,'invalid_claim');if(b.expectedOwnerId!==s.id)fail(409,'account_changed');
 const snap=frozen(b.content),id=crypto.randomUUID();
 const result=await bind(e,`INSERT OR IGNORE INTO printable_private_versions SELECT ?,?,?,1,?,?,${clock} WHERE ${fence} AND NOT EXISTS(SELECT 1 FROM printable_private_versions WHERE owner_id=? AND local_draft_id=?)`,id,s.id,b.localDraftId,snap,PRINTABLE_V1.sourceRef,...fargs(s),s.id,b.localDraftId).run();
 const prior=await bind(e,`SELECT * FROM printable_private_versions WHERE owner_id=? AND local_draft_id=? AND ${fence} ORDER BY version DESC LIMIT 1`,s.id,b.localDraftId,...fargs(s)).first();
 if(!prior)fail(401,'verified_sign_in_required');
 if(result.meta.changes===0&&prior.frozen_json!==snap)fail(409,'claim_conflict');
 return json(result.meta.changes===1?201:200,dto(prior));
}
async function update(req,e,s,id){
 const b=await body(req);if(!exact(b,['expectedOwnerId','version','content'])||!vld(b.version))fail(400,'invalid_save');if(b.expectedOwnerId!==s.id)fail(409,'account_changed');
 const snap=frozen(b.content),before=await owned(e,s,id);if(before.version!==b.version)fail(409,'draft_version_changed');dto(before);
 if(before.frozen_json===snap)return json(200,dto(await owned(e,s,id,b.version)));
 const result=await bind(e,`INSERT OR IGNORE INTO printable_private_versions SELECT draft_id,owner_id,local_draft_id,version+1,?,?,${clock} FROM printable_private_versions p WHERE draft_id=? AND owner_id=? AND version=? AND source_ref=? AND ${fence} AND NOT EXISTS(SELECT 1 FROM printable_private_versions n WHERE n.draft_id=p.draft_id AND n.version>p.version)`,snap,PRINTABLE_V1.sourceRef,id,s.id,b.version,PRINTABLE_V1.sourceRef,...fargs(s)).run();
 if(result.meta.changes!==1){await enforce(e,s);fail(409,'draft_version_changed')}
 return json(201,dto(await owned(e,s,id,b.version+1)));
}
// Optional local-only adapter. No shared application routing or live configuration changes.
export async function handlePrintablePrivate(req,e,{ownerEvaluation}={}){
 const u=new URL(req.url),p=u.pathname;if(!p.startsWith(PREFIX))return null;
 try{
  const gate=printablePrivateRelease(e),isProduction=Boolean(gate&&ownerEvaluation?.ownerId===gate.ownerId&&ownerEvaluation?.expiresMs===gate.expiresAt);
  if(!enabled(e)&&!isProduction)fail(404,'not_found');
  if(u.origin!==e.APP_ORIGIN||req.headers.get('sec-fetch-site')==='cross-site'||(['POST','PUT'].includes(req.method)&&req.headers.get('origin')!==e.APP_ORIGIN))fail(403,'invalid_origin');
  if(ownerEvaluation!==undefined&&(!exact(ownerEvaluation,['ownerId','expiresMs'])||typeof ownerEvaluation.ownerId!=='string'||!ownerEvaluation.ownerId||!vld(ownerEvaluation.expiresMs)||ownerEvaluation.expiresMs<=Date.now()))fail(403,'printable_evaluation_expired');
  const s=await session(req,e);
  if(isProduction&&!s)fail(401,'verified_sign_in_required');
  if(ownerEvaluation&&s){if(s.id!==ownerEvaluation.ownerId)fail(403,'printable_evaluation_not_granted');s.evaluationOwnerId=ownerEvaluation.ownerId;s.evaluationExpiresMs=ownerEvaluation.expiresMs;}
  if(p===PREFIX+'capabilities'&&req.method==='GET'){if(s)await enforce(e,s);return json(200,{ownerId:s?.id||null,privateDrafts:true,exportAvailable:false,candidates:PRINTABLE_CANDIDATES})}
  await enforce(e,s);
  if(p===PREFIX+'drafts/claim'&&req.method==='POST')return await claim(req,e,s);
  if(p===PREFIX+'drafts'&&req.method==='GET'){const rows=await bind(e,`SELECT p.* FROM printable_private_versions p WHERE p.owner_id=? AND ${fence} AND NOT EXISTS(SELECT 1 FROM printable_private_versions n WHERE n.draft_id=p.draft_id AND n.version>p.version) ORDER BY created_ms DESC,draft_id LIMIT 100`,s.id,...fargs(s)).all();await enforce(e,s);return json(200,{ownerId:s.id,drafts:rows.results.map(dto)})}
  const m=/^\/api\/printable\/drafts\/([a-f0-9-]{36})(?:\/versions\/([1-9][0-9]*))?$/.exec(p);
  if(m&&uuid(m[1])&&(!m[2]||vld(Number(m[2])))){if(req.method==='GET')return json(200,dto(await owned(e,s,m[1],m[2]?Number(m[2]):null)));if(req.method==='PUT'&&!m[2])return await update(req,e,s,m[1]);fail(405,'invalid_method')}
  fail(404,'not_found');
 }catch(err){return json(err.status||503,{error:err.code||'printable_temporarily_unavailable'})}
}
