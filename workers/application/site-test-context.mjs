import {validTeamTestPaymentContext} from './team-test-payment-authority.mjs';
const sessions=new WeakMap();
export const siteOrigin='https://shubhavele.life';
export async function siteSession(env,request){
 if(env.APP_ENV!=='site-test'||env.APP_ORIGIN!==siteOrigin||!env.CUSTOMER_APP||
    new URL(request.url).origin!==siteOrigin||!request.headers.get('cookie'))return null;
 const headers={cookie:request.headers.get('cookie'),accept:'application/json'};
 const response=await env.CUSTOMER_APP.fetch(siteOrigin+'/api/auth/get-session?disableCookieCache=true',{headers,redirect:'manual'});
 if(!response.ok)return null;
 const {user,session}=await response.json()||{};
 if(!user?.id||user.emailVerified!==true||session?.userId!==user.id||!(Date.parse(session.expiresAt)>Date.now()))return null;
 const context=Object.freeze({ownerId:user.id});
 sessions.set(context,env);
 return context;
}
export function validTestCaptureContext(env,context,owner){
 return validTeamTestPaymentContext(env,context,owner)||
  Boolean(context&&sessions.get(context)===env&&env.APP_ENV==='site-test'&&env.APP_ORIGIN===siteOrigin&&
  (owner===undefined||owner===context.ownerId));
}
