// Explicit engineering entry only. No default export or production binding.
import {createApp} from './index.mjs';
import {localCustomerSettings} from './customer-settings-local.mjs';

export function createLocalConfiguredCustomerApp(publisher) {
  const {appOptions}=localCustomerSettings(publisher);
  const app=createApp(appOptions);
  return {
    async fetch(request,env,ctx) {
      const url=new URL(request.url);
      if (env?.APP_ENV !== 'development' || env.AUTH_LOCAL_DEV !== 'true' ||
          url.protocol !== 'https:' || !['localhost','127.0.0.1'].includes(url.hostname) ||
          env.APP_ORIGIN !== url.origin)
        return new Response(null,{status:404});
      return app.fetch(request,env,ctx);
    }
  };
}
