// Disposable, explicitly composed local Customer app read adapter. Never a
// deployment entry. Does not add a route, establish price authority, select an
// offer from a request, or change checkout/the existing application response.
import application from '../../workers/application/index.mjs';
import {readLocalCurrentInvitationOffer} from './public-invitation-offer-current-read.mjs';

const localOrigin=/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/;
const localRead=(request,env)=>{
 const u=new URL(request.url);
 return env?.APP_ENV==='development'&&env.AUTH_LOCAL_DEV==='true'&&
  env.TEST_PUBLIC_OFFER_APP_READ==='enabled'&&env.TEAM_TEST_ONLY!=='true'&&
  localOrigin.test(env.APP_ORIGIN)&&u.origin===env.APP_ORIGIN&&
  u.pathname==='/api/templates'&&['GET','HEAD'].includes(request.method);
};

export function createLocalPublicOfferApp(configuredOfferId){
 return Object.freeze({
  async fetch(request,env,ctx){
   // Existing carrier evaluates its own host/capability policy first. A failed
   // carrier, unsupported response or nonlocal request never reads the journal.
   const response=await application.fetch(request,env,ctx);
   if(!localRead(request,env)||response.status!==200||request.method==='HEAD'||
      !response.headers.get('content-type')?.startsWith('application/json')||
      response.headers.get('cache-control')!=='no-store')return response;
   let base;
   try{base=await response.clone().json();}catch{return response;}
   if(!base||typeof base!=='object'||Array.isArray(base)||!Array.isArray(base.templates)||
      Object.hasOwn(base,'publicInvitationOffer'))return response;
   const field=await readLocalCurrentInvitationOffer(env,configuredOfferId);
   const headers=new Headers(response.headers);headers.delete('content-length');
   return new Response(JSON.stringify({...base,...field}),{status:response.status,headers});
  }
 });
}
