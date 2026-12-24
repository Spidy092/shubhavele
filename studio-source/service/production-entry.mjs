import { createStudioEntry } from "./test-deploy/entry.mjs";

import { founderRequest } from "./optional/founder-qa/entry.mjs";
import { sessionFromBinding } from "./worker.mjs";

const productionOrigin = "https://shubhavele.life";

const studio = createStudioEntry(
  (url, env) => env.STUDIO_ENV === "production" && url.origin === productionOrigin,
);

export default {
  async fetch(request,env) {
    const url=new URL(request.url);
    if (url.pathname === '/desk/founder-qa/' || url.pathname.startsWith('/desk/founder-qa/')) {
      return founderRequest(request,env,sessionFromBinding);
    }
    return studio.fetch(request,env);
  },
};
