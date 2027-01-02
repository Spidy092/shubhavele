// NONSHIPPING local native owner preview fixture. No product router import,
// release setting, stored template pin, payment, guest, grant or provider.
import {getIdentity} from '../../workers/application/auth.mjs';
import {freezeNaaduSceneV5,renderNaaduSceneV5,manifest,exactNaaduAsset,naaduSceneCsp} from '../../workers/shared/naadu-scene-v5.mjs';
import {currentTemplatePins} from '../../workers/application/template-version.mjs';
import {isFormalV8DraftReference} from '../../workers/application/pinned-revision.mjs';
import {getInvitationAssetIds,ORDINARY_NAADU_V1_CAPABILITY} from '../../workers/shared/invitations.mjs';

const uuid='[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}';
const previewPattern=new RegExp('^/preview/('+uuid+')/$');
const assetPattern=new RegExp('^/__fixture/naadu-v5/('+uuid+')/([1-9][0-9]{0,15})/([a-f0-9]{64})$');
const sceneChoices=Object.freeze({ticket:true,journey:true,bus:true,chai:true,scratch:true});
const baseHeaders={'Cache-Control':'private, no-store','X-Robots-Tag':'noindex, nofollow, noarchive','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer'};
const deny=()=>new Response(null,{status:404,headers:baseHeaders});
const unavailable=()=>new Response(null,{status:409,headers:baseHeaders});
const safeInteger=n=>Number.isSafeInteger(n)&&n>0;
function enabled(req,env){
 try{
  const origin=new URL(env.APP_ORIGIN);
  return env.APP_ENV==='development'&&env.AUTH_LOCAL_DEV==='true'&&env.TEST_NAADU_V5_OWNER_PREVIEW==='local-v1'&&env.TEAM_TEST_ONLY!=='true'&&
   origin.protocol==='https:'&&['localhost','127.0.0.1'].includes(origin.hostname)&&origin.origin===env.APP_ORIGIN&&new URL(req.url).origin===origin.origin&&
   !!env.DB&&!!env.NAADU_V5_LOCAL_ART;
 }catch{return false;}
}
const exactPins=p=>p&&Object.keys(p).sort().join(',')==='renderer,schema,template'&&p.schema===1&&p.template===1&&p.renderer===1;
function nativeGet(req,path){
 return new Request(new URL(path,req.url),{method:'GET',headers:req.headers});
}
// This scope row exists ONLY in the disposable fixture database, inserted by
// the test after real current owner save. There is no API to write/select it.
async function selected(req,env,app,ctx,id,requestedVersion=null){
 const identity=await getIdentity(req,env);
 if(!identity?.id||identity.emailVerified!==true)return null;
 const row=await env.DB.prepare('SELECT s.owner_id,s.invitation_id,s.draft_version AS selected_version,i.draft_version AS current_version,i.template_id,i.draft FROM local_naadu_v5_preview_fixture_scope s JOIN invitations i ON i.id=s.invitation_id AND i.owner_id=s.owner_id WHERE s.slot=1 AND s.invitation_id=? AND s.owner_id=? AND NOT EXISTS(SELECT 1 FROM revisions r WHERE r.invitation_id=i.id)').bind(id,identity.id).first();
 if(!row||row.invitation_id!==id||row.owner_id!==identity.id||!safeInteger(row.selected_version)||row.current_version!==row.selected_version||
    (requestedVersion!==null&&requestedVersion!==row.selected_version)||row.template_id!=='naadu')return null;
 const draft=JSON.parse(row.draft);
 if(draft.templateId!=='naadu'||isFormalV8DraftReference(draft)||!exactPins(draft._versions??currentTemplatePins('naadu'))||
    getInvitationAssetIds(draft).length!==0)return null; // fixture has no uploaded user media
 // Independent actual app route checks ownership/verification and returns
 // real saved detail plus normal private preview. No alternate auth path.
 const detailReq=nativeGet(req,'/api/invitations/'+id);
 detailReq.headers.set('x-invitation-context',encodeURIComponent(identity.id)); // descriptor only, never permission
 const detail=await app.fetch(detailReq,env,ctx);
 if(detail.status!==200){await detail.body?.cancel();return null;}
 const value=await detail.json();
 if(value.id!==id||value.version!==row.selected_version||JSON.stringify(value.draft)!==row.draft||
    JSON.stringify(value.ordinaryCapability)!==JSON.stringify(ORDINARY_NAADU_V1_CAPABILITY))return null;
 const own=await app.fetch(nativeGet(req,'/preview/'+id+'/'),env,ctx);
 const permitted=own.status===200&&/text\/html/i.test(own.headers.get('Content-Type')||'')&&/private.*no-store/i.test(own.headers.get('Cache-Control')||'');
 await own.body?.cancel();if(!permitted)return null;
 const latest=await env.DB.prepare('SELECT i.draft_version,i.draft FROM invitations i JOIN local_naadu_v5_preview_fixture_scope s ON s.slot=1 AND s.invitation_id=i.id AND s.owner_id=i.owner_id AND s.draft_version=i.draft_version WHERE i.id=? AND i.owner_id=? AND NOT EXISTS(SELECT 1 FROM revisions r WHERE r.invitation_id=i.id)').bind(id,identity.id).first();
 if(!latest||latest.draft_version!==row.selected_version||latest.draft!==row.draft)return null;
 return {row,snapshot:freezeNaaduSceneV5(draft,sceneChoices)};
}
function assetUrl(id,version,hash){return '/__fixture/naadu-v5/'+id+'/'+version+'/'+hash;}
async function preflight(env,snapshot){
 for(const a of manifest(snapshot))await exactNaaduAsset(env.NAADU_V5_LOCAL_ART,a.sha256);
}
export function localNaaduV5OwnerPreview(app){
 return {async fetch(req,env,ctx){
  const u=new URL(req.url),asset=assetPattern.exec(u.pathname),preview=previewPattern.exec(u.pathname);
  if(!enabled(req,env)){
   if(u.pathname.startsWith('/__fixture/naadu-v5/'))return deny();
   return app.fetch(req,env,ctx);
  }
  if(!asset&&!preview){
   if(u.pathname.startsWith('/__fixture/naadu-v5/'))return deny();
   return app.fetch(req,env,ctx);
  }
  if(req.method!=='GET'||u.search||u.hash||req.headers.get('sec-fetch-site')==='cross-site')return deny();
  try{
   const id=(asset||preview)[1];
   // Enabled fixture only intercepts the explicitly selected invitation.
   // Other ordinary owner previews retain actual native behavior.
   const chosen=await env.DB.prepare('SELECT invitation_id FROM local_naadu_v5_preview_fixture_scope WHERE slot=1').first();
   if(!chosen||chosen.invitation_id!==id)return asset?deny():app.fetch(req,env,ctx);
   const requestedVersion=asset?Number(asset[2]):null;
   if(asset&&!safeInteger(requestedVersion))return deny();
   const selection=await selected(req,env,app,ctx,id,requestedVersion);
   if(!selection)return deny();
   const scopeVersion=selection.row.selected_version;
   if(asset){
    const known=manifest(selection.snapshot).find(a=>a.sha256===asset[3]);if(!known)return deny();
    const found=await exactNaaduAsset(env.NAADU_V5_LOCAL_ART,known.sha256);
    // Re-read scope before exposing bytes; fixture only, not cross-store atomic.
    if(!await selected(req,env,app,ctx,id,scopeVersion))return deny();
    return new Response(found.bytes,{headers:{...baseHeaders,'Content-Type':found.mime}});
   }
   await preflight(env,selection.snapshot); // all selected exact art before HTML
   const fresh=await selected(req,env,app,ctx,id,scopeVersion);if(!fresh||fresh.row.draft!==selection.row.draft)return deny();
   const html=renderNaaduSceneV5(fresh.snapshot,{privatePreview:true,sceneUrl:a=>assetUrl(id,scopeVersion,a.sha256)});
   return new Response(html,{headers:{...baseHeaders,'Content-Type':'text/html; charset=utf-8','Content-Security-Policy':await naaduSceneCsp()}});
  }catch{return unavailable();}
 }};
}
