// Isolated engineering composition. The application's ordinary fetch and
// scheduled handlers are unchanged. Only a named private RPC is added here.
import { WorkerEntrypoint } from 'cloudflare:workers';
import { requestProjectInvitationAssociation,readOriginalUnlinkedProjectInvitationReceipt } from './project-invitation-associations.mjs';
export { default } from './index.mjs';

function isLocal(env){
 if(env.APP_ENV!=='development'||env.AUTH_LOCAL_DEV!=='true'||
    env.APP_PROJECT_ASSOCIATION_LOCAL!=='enabled'||typeof env.APP_ORIGIN!=='string')return false;
 try{
  const origin=new URL(env.APP_ORIGIN);
  return origin.protocol==='https:'&&origin.origin===env.APP_ORIGIN&&
    ['127.0.0.1','localhost','[::1]'].includes(origin.hostname);
 }catch{return false;}
}
const unavailable=()=>({ok:false,error:'unavailable'});
export class StudioProjectAssociationEntrypoint extends WorkerEntrypoint {
 // The configured private Studio caller derives its actor & fresh tuple
 // through the existing verified session and current directory reader.
 // No browser actor, public fetch route, or authority can be inferred here.
 // Pure observation of this engineering gate and the request storage shape.
 // No request rows, actor, permission, or a promise of future write success.
 async observeUnlinkedProjectInvitationRequestAvailability(){
  if(!isLocal(this.env)||!this.env.DB)return unavailable();
  try{
   const result=await this.env.DB.prepare(`SELECT id,studio_id,client_id,project_id,intent_key,
    requested_by,scope_observed_at,created_at FROM project_invitation_requests LIMIT 0`).all();
   return result?.success===true?{ok:true,available:true}:unavailable();
  }catch{return unavailable();}
 }
 // Explicit known receipt read, not current status or permission.
 async readOriginalUnlinkedProjectInvitationReceipt(input){
  if(!isLocal(this.env)||!this.env.DB)return unavailable();
  try{
   const result=await readOriginalUnlinkedProjectInvitationReceipt(this.env.DB,input,Date.now());
   if(result?.ok!==true)return unavailable();
   return {ok:true,receipt:result.receipt};
  }catch{return unavailable();}
 }
 async requestUnlinkedProjectInvitationAssociation(input){
  if(!isLocal(this.env)||!this.env.DB)return unavailable();
  try{
   const receipt=await requestProjectInvitationAssociation(this.env.DB,input,Date.now());
   if(receipt?.ok!==true)return unavailable();
   return {ok:true,requestId:receipt.record.requestId,state:'unlinked',
    replayed:receipt.replayed,createdAt:receipt.record.createdAt};
  }catch{return unavailable();}
 }
}
