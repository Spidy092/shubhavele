// Ordinary customer support intake. No operator case, grant, related-resource
// association, notification or transfer entry. Explicit local-only pilot.
import { submitSupportRequest, getOwnSupportRequest } from './support-intake.mjs';

const root='/api/support/requests';
const caseNumber=/^SV-SUP-[A-F0-9]{8}$/;
const categories=['self_service_help','studio_assistance','platform_technical','custom_build_inquiry'];
const fields=['clientRequestId','category','subject','message'];
const exactInput=input=>input&&typeof input==='object'&&!Array.isArray(input)&&
  Object.keys(input).length===fields.length&&fields.every(key=>Object.hasOwn(input,key));
const localEnabled=(request,env)=>env.TEST_SUPPORT_INTAKE==='enabled'&&env.APP_ENV==='development'&&
  env.AUTH_LOCAL_DEV==='true'&&/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(env.APP_ORIGIN||'')&&
  new URL(request.url).origin===env.APP_ORIGIN;

// Case number is an opaque receipt reference, not authorization. Do not
// expose internal request IDs, routing queues or other request records.
function receipt(result){
  const {request}=result;
  return {
    acknowledgementCode:request.acknowledgementCode,category:request.category,subject:request.subject,state:request.state,
    createdAt:request.createdAt,updatedAt:request.updatedAt,closedAt:request.closedAt,resolutionNote:request.resolutionNote,
    authorizesCharge:request.authorizesCharge,guaranteesDeadline:request.guaranteesDeadline,notice:request.notice,
  };
}
const historyStates=['submitted','acknowledged','routed','closed'];
const validTime=value=>Number.isSafeInteger(value)&&value>=0&&Number.isFinite(new Date(value).getTime());

// The existing intake states form a forward-only chain. Equal clock values
// are valid; order by that chain, never by opaque event IDs or actor details.
// A missing or inconsistent stored chain is unavailable, not reconstructed.
export function projectCustomerSupportHistory(events,caseReceipt){
  if(!Array.isArray(events)||!events.length||events.length>historyStates.length||
     !caseReceipt||!validTime(caseReceipt.createdAt)||!validTime(caseReceipt.updatedAt)||
     events.some(row=>!row||!historyStates.includes(row.next_state)||row.action!==row.next_state||
       !validTime(row.recorded_at)))return null;
  const ordered=[...events].sort((a,b)=>historyStates.indexOf(a.next_state)-historyStates.indexOf(b.next_state));
  let previous=null,lastAt=-1,lastRank=-1;
  const history=[];
  for(const row of ordered){
    const rank=historyStates.indexOf(row.next_state);
    if(row.previous_state!==previous||rank<=lastRank||row.recorded_at<lastAt||
       (previous===null&&(rank!==0||row.recorded_at!==caseReceipt.createdAt)))return null;
    history.push({state:row.next_state,recordedAt:row.recorded_at});
    previous=row.next_state;lastAt=row.recorded_at;lastRank=rank;
  }
  return previous===caseReceipt.state&&lastAt===caseReceipt.updatedAt?history:null;
}
async function readCaseHistory(db,requesterId,requestId,code,caseReceipt){
  try{
    // Restrict every selected event to the same verified requester's exact
    // case. The public projection never returns actor, notes or internal IDs.
    const result=await db.prepare(`SELECT e.action,e.previous_state,e.next_state,e.recorded_at
      FROM support_intake_events e JOIN support_intake_requests r ON r.id=e.request_id
      WHERE r.requester_id=? AND r.id=? AND r.acknowledgement_code=? LIMIT 5`)
      .bind(requesterId,requestId,code).all();
    return result.success?projectCustomerSupportHistory(result.results,caseReceipt):null;
  }catch{return null}
}

export async function handleCustomerSupport(request,env,identity,{readJson,asJSON}){
  const url=new URL(request.url);
  if(url.pathname!==root&&!url.pathname.startsWith(root+'/'))return null;
  const missing=()=>asJSON({error:'not_found'},404);
  if(!localEnabled(request,env))return missing();
  if(!identity?.id)return asJSON({error:'sign_in_required'},401);
  if(identity.emailVerified!==true)return asJSON({error:'verification_required'},403);
  if(url.search)return missing();
  if(url.pathname===root){
    if(request.method==='GET')return asJSON({categories:categories.map(category=>({category,available:category!=='studio_assistance'}))});
    if(request.method!=='POST')return missing();
    // Existing invitation-context convention is only a stale UI form check.
    // It never supplies the requester, which is always the verified identity.
    if(request.headers.get('x-invitation-context')!==encodeURIComponent(identity.id))return asJSON({error:'support_account_changed'},409);
    const input=await readJson(request);
    if(!exactInput(input))return asJSON({error:'invalid_support_request'},400);
    // No current verified Studio/project association is established by this
    // ordinary account-only flow. Never infer or automatically reroute it.
    if(input.category==='studio_assistance')return asJSON({error:'studio_support_unavailable'},409);
    const result=await submitSupportRequest(env.DB,{...input,requesterId:identity.id});
    if(!result.ok)return asJSON({error:result.error},result.status);
    return asJSON({case:receipt(result),replayed:result.replayed},result.status);
  }
  const code=url.pathname.slice(root.length+1);
  if(request.method!=='GET'||!caseNumber.test(code))return missing();
  const row=await env.DB.prepare('SELECT id FROM support_intake_requests WHERE requester_id=? AND acknowledgement_code=?')
    .bind(identity.id,code).first();
  if(!row)return missing();
  const result=await getOwnSupportRequest(env.DB,{requesterId:identity.id,requestId:row.id});
  if(!result.ok)return result.status===404?missing():asJSON({error:result.error},result.status);
  const caseReceipt=receipt(result);
  // A second read must still identify the exact selected receipt. Never
  // return a different receipt or reconstruct history on inconsistent readback.
  if(result.request.id!==row.id||caseReceipt.acknowledgementCode!==code)
    return asJSON({error:'support_intake_receipt_unavailable'},503);
  const history=await readCaseHistory(env.DB,identity.id,row.id,code,caseReceipt);
  return asJSON({case:caseReceipt,history});
}
