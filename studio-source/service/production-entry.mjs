import { createStudioEntry } from "./test-deploy/entry.mjs";

import { founderRequest } from "./optional/founder-qa/entry.mjs";
import { sessionFromBinding } from "./worker.mjs";
import { routeOwnerEvaluation } from "./optional/owner-evaluation/entry.mjs";
import { evaluationEventPath } from "./optional/owner-evaluation/event-records.mjs";

const productionOrigin = "https://shubhavele.life";
const directoryPath=path=>/^\/(?:desk\/directory|api\/directory)(?:\/|$)/.test(path);
const reviewPath=path=>/^\/(?:review|api\/review)(?:\/|$)/.test(path);
const hiddenReview=()=>new Response(null,{status:404,headers:{'cache-control':'private, no-store','x-robots-tag':'noindex, nofollow','referrer-policy':'no-referrer'}});

const studio = createStudioEntry(
  (url, env) => env.STUDIO_ENV === "production" && url.origin === productionOrigin,
);

export default {
  async fetch(request,env) {
    const url=new URL(request.url);
    if (url.pathname === '/desk/founder-qa/' || url.pathname.startsWith('/desk/founder-qa/')) {
      return founderRequest(request,env,sessionFromBinding);
    }
    const review=reviewPath(url.pathname);
    if(review&&url.searchParams.has('evaluation')&&(url.search!=='?evaluation=1'||env.STUDIO_EVALUATION_REVIEW_ONLY!=='enabled'))return hiddenReview();
    const evaluation=await routeOwnerEvaluation(request,env,studio,sessionFromBinding);
    if(evaluation)return evaluation;
    // Only enable when these routes are newly attached for owner evaluation.
    // No anonymous or previously dormant paid bearer fallback.
    if(review&&env.STUDIO_EVALUATION_REVIEW_ONLY==='enabled')return hiddenReview();
    // New canonical directory routes in the owner-only rollout never fall
    // through to a dormant paid tenant. Global paid directory routes remain
    // untouched when the explicit evaluation-only flag is absent.
    if(directoryPath(url.pathname)&&env.STUDIO_EVALUATION_DIRECTORY_ONLY==='enabled')return hiddenReview();
    // Internal event record rollout is not a guest release route. Newly
    // attached event paths cannot fall back to an unrelated paid/guest lane.
    if(env.STUDIO_EVALUATION_EVENT_RECORDS_ONLY==='enabled'&&(evaluationEventPath(url.pathname)||/^\/photos(?:\/|$)/.test(url.pathname)))return hiddenReview();
    return studio.fetch(request,{...env,STUDIO_EVALUATION_EVENT_RECORDS_SCOPE:'disabled',STUDIO_EVALUATION_BOOKINGS_SCOPE:'disabled',STUDIO_EVALUATION_DIRECTORY_SCOPE:'disabled'});
  },
};
