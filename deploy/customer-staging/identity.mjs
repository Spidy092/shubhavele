import {handleAuth} from '../../workers/application/auth.mjs';
import {STAGING_ORIGIN} from '../../src/lib/public-site-target.mjs';

export default {
  fetch(request, env) {
    if (request.url !== STAGING_ORIGIN + '/api/auth/get-session' || request.method !== 'GET')
      return new Response(null,{status:404});
    return handleAuth(request,{DB:env.DB,BETTER_AUTH_SECRET:env.BETTER_AUTH_SECRET,
      APP_ENV:'staging',APP_ORIGIN:STAGING_ORIGIN});
  }
};
