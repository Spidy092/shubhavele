// Operator-side entry for a PRIVATE service binding ONLY. No public routes.
// The Customer binding has no dispatch path to the Admin writer.
import {publishedCustomerSettings} from './customer-store.mjs';
export default {
  async fetch(request,env) {
    const group=new Map(['planning','registrationDraft','suggestions'].map(g=>['https://publication.internal/'+g,g])).get(request.url);
    const headers={'Cache-Control':'private, no-store'};
    if(env.APP_ENV!=='development'||!group||request.method!=='GET')return new Response(null,{status:404,headers});
    const result=await publishedCustomerSettings(env).readPublished({group,requestReceivedAt:Date.now()});
    return result ? Response.json(result,{headers}) : new Response(null,{status:503,headers});
  }
};
