// This separate, engineering-local entry admits only the request-only pilot.
// The deployed Studio entry never supplies this optional factory adapter.
import { createPhotoStudioWorker } from './worker.mjs';
import { associationLocalScope,projectAssociationRequestPilot } from './project-relation-binding.mjs';
const worker=createPhotoStudioWorker({projectAssociationRequestPilot});
const hidden=()=>new Response(null,{status:404,headers:{'cache-control':'private, no-store','x-robots-tag':'noindex, nofollow'}});
export default {
 async fetch(request,env){
  const url=new URL(request.url);
  if(!associationLocalScope(request,env)||request.method!=='POST'||
    url.pathname!=='/api/project-association-requests'||url.search)return hidden();
  return worker.fetch(request,env);
 }
};
