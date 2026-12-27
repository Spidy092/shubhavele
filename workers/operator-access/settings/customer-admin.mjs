// Dedicated PRIVATE Admin service entry only. Never expose this binding
// to the customer service, a browser, or a public Worker route.
import {handleBusinessSettings} from './index.mjs';
export default {
  async fetch(request,env) {
    if((env.APP_ENV!=='development'&&!(env.APP_ENV==='production'&&env.NATIVE_POLICY_SAVE==='enabled'))||env.CUSTOMER_POLICY_PUBLICATION!=='enabled')
      return new Response(null,{status:404});
    // Do not re-export unrelated private settings operations.
    if(request.method!=='POST'||request.url!=='https://operator.internal/business-settings')
      return new Response(null,{status:404});
    // The existing private envelope checks and scoped audit are mandatory.
    return handleBusinessSettings(request,env,{publicationOnly:true});
  }
};
