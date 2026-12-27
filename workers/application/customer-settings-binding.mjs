// The customer Worker can request only these public projections, never
// settings operations, browser-selected paths, actor data or credentials.
import {localCustomerSettings} from './customer-settings-local.mjs';
export function boundCustomerSettings(env) {
  if(env?.APP_ENV!=='development'||env.AUTH_LOCAL_DEV!=='true'||
     env.CUSTOMER_POLICY_PUBLICATION!=='enabled'||!env.CUSTOMER_POLICY_SERVICE?.fetch)return null;
  return localCustomerSettings({
    async readPublished({group}) {
      if(!['planning','registrationDraft','suggestions'].includes(group))return null;
      const response=await env.CUSTOMER_POLICY_SERVICE.fetch(
        new Request('https://publication.internal/'+group,{redirect:'manual'}));
      return response.status===200 ? response.json() : null;
    }
  });
}
