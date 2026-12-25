// Ordinary applicant receipt lookup only. Explicit loopback local pilot.
// No list, submission, review, approval, workspace or settings operation.
import { getOwnStudioTrialRequest } from './studio-trials.mjs';

const root='/api/studio-trial/requests';
const pathPattern=/^\/api\/studio-trial\/requests\/([A-Za-z0-9_-]{1,128})$/;
const localEnabled=(request,env)=>env.TEST_STUDIO_TRIAL_STATUS==='enabled'&&env.APP_ENV==='development'&&
  env.AUTH_LOCAL_DEV==='true'&&/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(env.APP_ORIGIN||'')&&
  new URL(request.url).origin===env.APP_ORIGIN;

export async function handleStudioTrialStatus(request,env,identity,{asJSON}){
  const url=new URL(request.url);
  if(url.pathname!==root&&!url.pathname.startsWith(root+'/'))return null;
  const missing=()=>asJSON({error:'not_found'},404);
  if(!localEnabled(request,env))return missing();
  if(!identity?.id)return asJSON({error:'sign_in_required'},401);
  if(identity.emailVerified!==true)return asJSON({error:'verification_required'},403);
  const path=pathPattern.exec(url.pathname);
  if(request.method!=='GET'||url.search||!path)return missing();
  const result=await getOwnStudioTrialRequest(env.DB,{
    applicantId:identity.id,requestId:path[1],includePolicySnapshot:true,
  });
  if(!result.ok)return result.status===404?missing():asJSON({error:result.error},result.status);
  return asJSON({request:result.request});
}
