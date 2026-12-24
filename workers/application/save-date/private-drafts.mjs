import {renderSaveDateEditorV1,editorCsp} from './editor-v1.mjs';
import {getIdentity} from '../auth.mjs';
import {SAVE_DATE_V1_PINS,SAVE_DATE_IDS,normalizeSaveDate,freezeSaveDate,validateFrozenSaveDate,saveDateId} from '../../../src/lib/save-date-draft-contract.mjs';
import {renderSaveDateV1,saveDateAssetManifest,exactSaveDateAsset,assertSaveDateAssetPack,digestHex,motionCsp} from './renderer-v1.mjs';
const ID='[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}',apiPrefix='/api/save-date/',previewPrefix='/preview/save-date/';
const headers={'cache-control':'private, no-store, max-age=0','x-robots-tag':'noindex,nofollow,noarchive','x-content-type-options':'nosniff','referrer-policy':'no-referrer','cross-origin-resource-policy':'same-origin'};
const json=(status,data)=>new Response(JSON.stringify(data),{status,headers:{...headers,'content-type':'application/json; charset=utf-8'}});
const fail=(status,code)=>{throw Object.assign(new Error(code),{status,code})};
const stmt=(env,sql,...args)=>env.DB.prepare(sql).bind(...args);
const version=v=>Number.isSafeInteger(v)&&v>0;
function enabled(env){try{return env.SAVE_DATE_PRIVATE_DRAFTS==='true'&&env.APP_ENV==='development'&&env.AUTH_LOCAL_DEV==='true'&&['localhost','127.0.0.1','[::1]'].includes(new URL(env.APP_ORIGIN).hostname)&&Boolean(env.DB&&env.DRAFTS)}catch{return false}}
function normalize(id,input){try{return normalizeSaveDate(id,input)}catch{fail(400,'invalid_save_date_content')}}
async function body(req){if(!/^application\/json(?:;|$)/i.test(req.headers.get('content-type')||''))fail(415,'json_required');const declared=req.headers.get('content-length');if(declared&&Number(declared)>8192)fail(413,'request_too_large');if(!req.body)fail(400,'invalid_json');const reader=req.body.getReader();let total=0,chunks=[];try{for(;;){const {done,value}=await reader.read();if(done)break;total+=value.byteLength;if(total>8192){await reader.cancel();fail(413,'request_too_large')}chunks.push(value)}}finally{reader.releaseLock()}const bytes=new Uint8Array(total);let pos=0;for(const c of chunks){bytes.set(c,pos);pos+=c.byteLength}try{const data=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes));if(!data||Array.isArray(data)||typeof data!=='object')throw Error();return data}catch{fail(400,'invalid_json')}}
const exactKeys=(v,keys)=>Object.keys(v).sort().join(',')===keys.slice().sort().join(',');
const sameOwner=(input,identity)=>{if(input.expectedOwnerId!==identity.id)fail(409,'claim_account_changed')};
const pinsOf=row=>({schema:row.schema_version,template:row.template_version,renderer:row.renderer_version,sourceRef:row.source_ref});
function snapshotOf(row){try{return validateFrozenSaveDate({templateId:row.template_id,pins:pinsOf(row),draft:JSON.parse(row.draft_json)})}catch{fail(409,'unsupported_save_date_version')}}
const dto=row=>({id:row.id,templateId:row.template_id,version:row.draft_version,pins:pinsOf(row),draft:snapshotOf(row).draft,updatedAt:row.updated_at});
async function owned(env,id,owner){const row=await stmt(env,'SELECT * FROM save_date_drafts WHERE id=? AND owner_id=?',id,owner).first();if(!row)fail(404,'not_found');return row}
const previewPath=(id,v)=>previewPrefix+id+'/'+v+'/';
async function claim(req,env,identity){const input=await body(req);if(!exactKeys(input,['expectedOwnerId','localDraftId','templateId','draft'])||!saveDateId(input.localDraftId)||!SAVE_DATE_IDS.includes(input.templateId))fail(400,'invalid_claim');sameOwner(input,identity);const draft=normalize(input.templateId,input.draft),at=Date.now(),pins=SAVE_DATE_V1_PINS;const r=await stmt(env,`INSERT INTO save_date_drafts(id,owner_id,local_draft_id,template_id,draft_json,schema_version,template_version,renderer_version,source_ref,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(owner_id,local_draft_id) DO NOTHING`,crypto.randomUUID(),identity.id,input.localDraftId,input.templateId,JSON.stringify(draft),pins.schema,pins.template,pins.renderer,pins.sourceRef,at,at).run();
 const row=await stmt(env,'SELECT * FROM save_date_drafts WHERE owner_id=? AND local_draft_id=?',identity.id,input.localDraftId).first();if(!row||row.template_id!==input.templateId)fail(409,'claim_conflict');return json(r.meta.changes===1?201:200,dto(row))}
async function update(req,env,identity,row){const input=await body(req);if(!exactKeys(input,['expectedOwnerId','version','draft'])||!version(input.version))fail(400,'invalid_save');sameOwner(input,identity);const before=snapshotOf(row),draft=normalize(row.template_id,input.draft);if(input.version!==row.draft_version)fail(409,'draft_version_changed');if(JSON.stringify(before.draft)===JSON.stringify(draft)){const same=await stmt(env,'SELECT * FROM save_date_drafts WHERE id=? AND owner_id=? AND draft_version=?',row.id,identity.id,input.version).first();if(!same)fail(409,'draft_version_changed');return json(200,dto(same))}const r=await stmt(env,`UPDATE save_date_drafts SET draft_json=?,draft_version=draft_version+1,updated_at=? WHERE id=? AND owner_id=? AND draft_version=? AND source_ref=? RETURNING *`,JSON.stringify(draft),Date.now(),row.id,identity.id,input.version,SAVE_DATE_V1_PINS.sourceRef).first();if(!r)fail(409,'draft_version_changed');return json(200,dto(r))}
function checkedRevision(record){try{const snapshot=validateFrozenSaveDate(JSON.parse(record.snapshot));const manifest=JSON.parse(record.manifest);if(JSON.stringify(manifest)!==JSON.stringify(saveDateAssetManifest(snapshot.templateId).map(x=>x.sha256)))throw Error();return {snapshot,manifest}}catch{fail(409,'private_revision_unavailable')}}
async function readRevision(env,id,v,identity){const row=await stmt(env,'SELECT r.* FROM save_date_private_revisions r JOIN save_date_drafts d ON d.id=r.draft_id AND d.owner_id=r.owner_id WHERE r.draft_id=? AND r.draft_version=? AND r.owner_id=?',id,v,identity.id).first();if(!row)fail(404,'not_found');checkedRevision(row);return row}
async function freeze(req,env,identity,row){const input=await body(req);if(!exactKeys(input,['expectedOwnerId','version'])||!version(input.version))fail(400,'invalid_freeze');sameOwner(input,identity);if(input.version!==row.draft_version)fail(409,'draft_version_changed');const snapshot=snapshotOf(row),v=row.draft_version,receiptPath=previewPath(row.id,v),manifest=saveDateAssetManifest(snapshot.templateId).map(x=>x.sha256);
 try{await assertSaveDateAssetPack(env.DRAFTS,snapshot.templateId)}catch{fail(503,'save_date_assets_unavailable')}
 const html=renderSaveDateV1(snapshot,{assetUrl:sha=>receiptPath+'assets/'+sha,privatePreview:true}),hash=await digestHex(html);
 if(new TextEncoder().encode(html).byteLength>380000)fail(413,'preview_too_large');
 // Atomic CAS at the write. A stale draft can never create a new frozen row.
 const write=await stmt(env,`INSERT OR IGNORE INTO save_date_private_revisions (id,draft_id,owner_id,draft_version,snapshot,html_text,html_sha256,manifest,created_at) SELECT ?,id,owner_id,draft_version,?,?,?,?,? FROM save_date_drafts WHERE id=? AND owner_id=? AND draft_version=? AND draft_json=? AND schema_version=1 AND template_version=1 AND renderer_version=1 AND source_ref=?`,crypto.randomUUID(),JSON.stringify(snapshot),html,hash,JSON.stringify(manifest),Date.now(),row.id,identity.id,v,row.draft_json,SAVE_DATE_V1_PINS.sourceRef).run();
 const got=await stmt(env,'SELECT * FROM save_date_private_revisions WHERE draft_id=? AND draft_version=? AND owner_id=?',row.id,v,identity.id).first();if(!got)fail(409,'draft_version_changed');const validated=checkedRevision(got);if(JSON.stringify(validated.snapshot)!==JSON.stringify(snapshot)||got.html_sha256!==hash||got.html_text!==html)fail(409,'private_revision_conflict');
 return json(write.meta.changes===1?201:200,{id:row.id,version:v,pins:snapshot.pins,privatePreviewUrl:receiptPath,sha256:hash})
}
/** Disjoint integration seam only. Main application router is deliberately unchanged.
 * Returns null outside its exclusive namespace. No real data, public routes or payment.
 * Local-only gate is deliberately incapable of enabling a production service. */
export async function handleSaveDatePrivate(request,env){const url=new URL(request.url),pathname=url.pathname;if(!pathname.startsWith(apiPrefix)&&!pathname.startsWith(previewPrefix))return null;
 try{if(!enabled(env))return json(404,{error:'not_found'});if(url.origin!==env.APP_ORIGIN||request.headers.get('sec-fetch-site')==='cross-site')fail(403,'invalid_origin');if(!['GET','HEAD','POST','PUT'].includes(request.method))fail(405,'invalid_method');if(['POST','PUT'].includes(request.method)&&request.headers.get('origin')!==env.APP_ORIGIN)fail(403,'invalid_origin');
  const editorRoute=/^\/api\/save-date\/editor\/([a-z-]+)\/$/.exec(pathname);
  if(editorRoute&&['GET','HEAD'].includes(request.method)&&SAVE_DATE_IDS.includes(editorRoute[1])){
   try{await assertSaveDateAssetPack(env.DRAFTS,editorRoute[1])}catch{fail(503,'save_date_assets_unavailable')}
   return new Response(request.method==='HEAD'?null:renderSaveDateEditorV1(editorRoute[1]),{headers:{...headers,'content-type':'text/html; charset=utf-8','content-security-policy':await editorCsp()}})
  }
  const imageRoute=/^\/api\/save-date\/scene-assets\/([a-f0-9]{64})$/.exec(pathname);
  if(imageRoute&&['GET','HEAD'].includes(request.method)){let asset;try{asset=await exactSaveDateAsset(env.DRAFTS,imageRoute[1])}catch{fail(404,'not_found')}return new Response(request.method==='HEAD'?null:asset.bytes,{headers:{...headers,'content-type':asset.mime}})}
  const identity=await getIdentity(request,env);
  if(pathname===apiPrefix+'capabilities'&&request.method==='GET')return json(200,{privateDrafts:true,ownerId:identity?.emailVerified===true?identity.id:null,email:identity?.emailVerified===true?identity.email:null});
  if(identity?.emailVerified!==true)fail(401,'verified_sign_in_required');
  if(pathname===apiPrefix+'drafts/claim'&&request.method==='POST')return await claim(request,env,identity);
  if(pathname===apiPrefix+'drafts'&&request.method==='GET'){const rows=await stmt(env,'SELECT * FROM save_date_drafts WHERE owner_id=? ORDER BY updated_at DESC,id LIMIT 100',identity.id).all();return json(200,{ownerId:identity.id,drafts:rows.results.map(dto)})}
  const draftRoute=new RegExp('^'+apiPrefix+'drafts/('+ID+')(/freeze)?$').exec(pathname);
  if(draftRoute){const row=await owned(env,draftRoute[1],identity.id);if(draftRoute[2]&&request.method==='POST')return await freeze(request,env,identity,row);if(!draftRoute[2]&&request.method==='GET')return json(200,dto(row));if(!draftRoute[2]&&request.method==='PUT')return await update(request,env,identity,row);fail(405,'invalid_method')}
  const previewRoute=new RegExp('^'+previewPrefix+'('+ID+')/([1-9][0-9]*)/(?:assets/([a-f0-9]{64}))?$').exec(pathname);
  if(previewRoute&&['GET','HEAD'].includes(request.method)&&version(Number(previewRoute[2]))){const row=await readRevision(env,previewRoute[1],Number(previewRoute[2]),identity);if(previewRoute[3]){const {manifest}=checkedRevision(row),sha=previewRoute[3];if(!manifest.includes(sha))fail(404,'not_found');let asset;try{asset=await exactSaveDateAsset(env.DRAFTS,sha)}catch{fail(503,'save_date_assets_unavailable')}return new Response(request.method==='HEAD'?null:asset.bytes,{headers:{...headers,'content-type':asset.mime}})}
   if(await digestHex(row.html_text)!==row.html_sha256)fail(409,'private_revision_unavailable');return new Response(request.method==='HEAD'?null:row.html_text,{headers:{...headers,'content-type':'text/html; charset=utf-8','content-security-policy':await motionCsp()}})}
  return json(404,{error:'not_found'});
 }catch(error){return json(error.status||503,{error:error.code||'save_date_temporarily_unavailable'})}
}

