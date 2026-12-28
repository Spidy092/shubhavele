// This engineering-local entry admits the request pilot and its read-only Directory entry.
// The deployed Studio entry never supplies this optional factory adapter.
import { createPhotoStudioWorker } from './worker.mjs';
import { associationLocalScope,projectAssociationRequestPilot } from './project-relation-binding.mjs';
import { directoryPilot } from './directory-pilot.mjs';
const directoryReadOnly={
 page(path){return directoryPilot.page(path,false,true);},
 api(context){return directoryPilot.api({...context,includeAssociationClient:true});}
};
const worker=createPhotoStudioWorker({projectAssociationRequestPilot,directoryPilot:directoryReadOnly});
const opaque=/^[A-Za-z0-9_-]{1,128}$/;
function directoryReadEntry(request,url,env){
 if(request.method!=='GET'||env.STUDIO_DIRECTORY!=='enabled'||env.STUDIO_EVALUATION_DIRECTORY_SCOPE==='enabled'||
   (request.headers.has('origin')&&request.headers.get('origin')!==url.origin))return false;
 if(['/desk/directory/','/desk/directory/app.js','/desk/directory/style.css','/desk/style.css','/api/session','/api/directory'].includes(url.pathname))return !url.search;
 const parts=url.pathname.split('/');
 if(parts[1]!=='api'||parts[2]!=='directory'||!opaque.test(parts[3]||'')||
    !['project','client','studio'].includes(parts[4]))return false;
 if(parts.length===6&&opaque.test(parts[5])&&!url.search&&
    (parts[4]!=='studio'||parts[5]===parts[3]))return true;
 if(parts.length!==5||parts[4]==='studio')return false;
 const keys=[...url.searchParams.keys()];
 return keys.every(key=>['q','filter','after'].includes(key)&&url.searchParams.getAll(key).length===1);
}
const hidden=()=>new Response(null,{status:404,headers:{'cache-control':'private, no-store','x-robots-tag':'noindex, nofollow'}});
export default {
 async fetch(request,env){
  const url=new URL(request.url);
  const requestEntry=request.method==='POST'&&url.pathname==='/api/project-association-requests'&&!url.search;
  const capabilityEntry=request.method==='GET'&&url.pathname==='/api/project-association-requests/capability';
  const receiptEntry=request.method==='GET'&&url.pathname==='/api/project-association-requests/receipt';
  if(!associationLocalScope(request,env)||(!requestEntry&&!capabilityEntry&&!receiptEntry&&!directoryReadEntry(request,url,env)))return hidden();
  return worker.fetch(request,env);
 }
};
