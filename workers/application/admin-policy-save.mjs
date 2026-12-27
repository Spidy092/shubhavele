import {submitCustomerPolicy} from '../operator-access/settings/customer-submission.mjs';

async function boundedJson(req) {
  if ((req.headers.get('content-type') || '').split(';')[0].trim().toLowerCase() !== 'application/json' || !req.body) {
    return null;
  }
  const reader = req.body.getReader();
  const decoder = new TextDecoder('utf-8', { fatal: true });
  let bytes = 0;
  let buf = '';
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > 4096) {
        await reader.cancel();
        return null;
      }
      buf += decoder.decode(value, { stream: true });
    }
    return JSON.parse(buf + decoder.decode());
  } catch {
    return null;
  } finally {
    reader.releaseLock();
  }
}

const reply=(status,reason)=>Response.json({ok:false,reason},{status,headers:{'Cache-Control':'private, no-store'}});

// Called only by the native owner branch after the existing application gates.
export async function handlePolicySave(request,env,identity,assurance) {
  const url=new URL(request.url);
  if(env.APP_ENV!=='production'||env.NATIVE_POLICY_SAVE!=='enabled'||
     env.OPERATOR_MFA_MODE!=='native-owner'||url.origin!=='https://shubhavele.life'||
     url.origin!==env.APP_ORIGIN||url.search||request.method!=='POST'||
     request.headers.get('origin')!==url.origin||
     request.headers.get('sec-fetch-site')!=='same-origin'||
     request.headers.get('x-policy-action')!=='save')return reply(403,'denied');
  try {
    const form=await boundedJson(request);
    if(!form)return reply(400,'invalid');
    const user=await identity(request,env);
    if(user?.emailVerified!==true||!user.id||user.id!==env.OPERATOR_TOTP_OWNER_ID)
      return reply(403,'denied');
    const proof=await assurance(request,env);
    if(!proof?.sessionId||proof.subject!==user.id)return reply(403,'denied');
    const result=await submitCustomerPolicy(env,proof,form);
    if(!result.ok)return reply(({invalid:400,denied:403,conflict:409})[result.reason]??503,result.reason);
    return Response.json(result,{status:201,headers:{'Cache-Control':'private, no-store'}});
  } catch {return reply(503,'unavailable');}
}
