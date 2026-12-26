// Request-only engineering adapter, invoked after existing verified session
// resolution. A historical unlinked receipt is not a current relationship.
import { readCurrentOwnerProjectRelationContext } from './project-relation-context.mjs';
const method='requestUnlinkedProjectInvitationAssociation';
const path='/api/project-association-requests';
const capabilityPath=path+'/capability';
const availabilityMethod='observeUnlinkedProjectInvitationRequestAvailability';
const id=x=>typeof x==='string'&&/^[A-Za-z0-9_-]{1,128}$/.test(x);
const exact=(value,keys)=>!!value&&typeof value==='object'&&!Array.isArray(value)&&
 Object.keys(value).length===keys.length&&keys.every(key=>Object.hasOwn(value,key));
const fields=['studioId','clientId','projectId','intentKey'];

export function associationLocalScope(request,env){
 if(env.STUDIO_ENV!=='isolated-local'||env.AUTH_LOCAL_DEV!=='true'||
    env.STUDIO_PROJECT_ASSOCIATION_LOCAL!=='enabled'||typeof env.AUTH_ORIGIN!=='string')return false;
 try{
  const origin=new URL(env.AUTH_ORIGIN),url=new URL(request.url);
  return origin.protocol==='https:'&&origin.origin===env.AUTH_ORIGIN&&
   ['127.0.0.1','localhost','[::1]'].includes(origin.hostname)&&url.origin===origin.origin&&
   !!env.IDENTITY?.fetch&&typeof env.PROJECT_ASSOCIATION?.[method]==='function';
 }catch{return false;}
}
export async function projectAssociationRequestPilot({request,db,actor,env,url,parts,json,jsonBody,reject,notFound}){
 // GET has no body and often no Origin header in same-origin browsers.
 // Exact URL origin is already checked by associationLocalScope; reject an
 // explicit conflicting Origin and require the existing account-context echo.
 if(url.pathname===capabilityPath&&parts.length===3&&request.method==='GET'){
  if(!associationLocalScope(request,env)||typeof env.PROJECT_ASSOCIATION?.[availabilityMethod]!=='function'||
    (request.headers.has('origin')&&request.headers.get('origin')!==url.origin)||
    request.headers.get('x-studio-context')!==encodeURIComponent(actor))notFound();
  const keys=['studioId','clientId','projectId'];
  const params=[...url.searchParams.keys()];
  if(params.length!==keys.length||!keys.every(key=>url.searchParams.getAll(key).length===1&&id(url.searchParams.get(key))))notFound();
  const scope=await readCurrentOwnerProjectRelationContext(db,{verifiedOwnerSubject:actor,
   studioId:url.searchParams.get('studioId'),clientId:url.searchParams.get('clientId'),projectId:url.searchParams.get('projectId')});
  if(!scope.ok)notFound();
  let availability;
  try{availability=await env.PROJECT_ASSOCIATION[availabilityMethod]();}
  catch{notFound();}
  if(!exact(availability,['ok','available'])||availability.ok!==true||availability.available!==true)notFound();
  // An observation only; POST independently rechecks actor, scope and app gate.
  return json({requestAvailable:true});
 }
 if(!associationLocalScope(request,env)||parts.length!==2||url.pathname!==path||url.search||request.method!=='POST')notFound();
 if(request.headers.get('origin')!==url.origin)reject(403,'Request unavailable');
 const input=await jsonBody(request);
 if(!exact(input,fields)||!fields.every(key=>id(input[key])))reject(400,'Check project request');
 const scope=await readCurrentOwnerProjectRelationContext(db,{verifiedOwnerSubject:actor,
  studioId:input.studioId,clientId:input.clientId,projectId:input.projectId});
 if(!scope.ok)notFound();
 let receipt;
 try{receipt=await env.PROJECT_ASSOCIATION[method]({verifiedStudioSubject:actor,intentKey:input.intentKey,scope});}
 catch{reject(503,'Request unavailable');}
 if(!exact(receipt,['ok','requestId','state','replayed','createdAt'])||receipt.ok!==true||
    !id(receipt.requestId)||receipt.state!=='unlinked'||typeof receipt.replayed!=='boolean'||
    !Number.isSafeInteger(receipt.createdAt)||receipt.createdAt<0||receipt.createdAt>8640000000000000)
  reject(409,'Request unavailable');
 return json({requestId:receipt.requestId,state:'unlinked',replayed:receipt.replayed,createdAt:receipt.createdAt},receipt.replayed?200:201);
}
