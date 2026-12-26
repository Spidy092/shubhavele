// This engineering-local entry admits only the request pilot and read-only availability observation.
// The deployed Studio entry never supplies this optional factory adapter.
import { createPhotoStudioWorker } from './worker.mjs';
import { associationLocalScope,projectAssociationRequestPilot } from './project-relation-binding.mjs';
const worker=createPhotoStudioWorker({projectAssociationRequestPilot});
const hidden=()=>new Response(null,{status:404,headers:{'cache-control':'private, no-store','x-robots-tag':'noindex, nofollow'}});
export default {
 async fetch(request,env){
  const url=new URL(request.url);
  const requestEntry=request.method==='POST'&&url.pathname==='/api/project-association-requests'&&!url.search;
  const capabilityEntry=request.method==='GET'&&url.pathname==='/api/project-association-requests/capability';
  if(!associationLocalScope(request,env)||(!requestEntry&&!capabilityEntry))return hidden();
  return worker.fetch(request,env);
 }
};
