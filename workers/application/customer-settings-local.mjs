// Local composition only. No production entry, binding or new HTTP route.
// The Admin process owns readAuthorizedPublication. Customer receives only
// the restricted publisher (a service binding in a future approved mount).
import {createCustomerPolicyReaders} from './customer-policy-readers.mjs';
import {beginSuggestionReview} from '../../src/studio/assisted-suggestion-review.mjs';

export function localCustomerSettings(publisher, {timeoutMs=2000}={}) {
  if (!Number.isSafeInteger(timeoutMs) || timeoutMs < 1 || timeoutMs > 30000)
    throw new RangeError('invalid local read deadline');
  const readers=createCustomerPolicyReaders({
    async readPublished(query) {
      let timer;
      try {
        return await Promise.race([
          new Promise(resolve=>{timer=setTimeout(()=>resolve(null),timeoutMs);}),
          publisher.readPublished(query)
        ]);
      } finally { clearTimeout(timer); }
    }
  });
  const {customerPlanningReadPolicy,eventRegistrationDraftReadPolicy}=readers;
  return Object.freeze({
    // Matching createApp's existing adapters; no identity/payment override.
    appOptions:Object.freeze({customerPlanningReadPolicy,eventRegistrationDraftReadPolicy,
      suggestionStatusPolicy:readers.assistedSuggestionReadPolicy}),
    async reviewSuggestion(input) {
      // Internal caller must supply existing trusted consent/provider context.
      // A published switch alone cannot establish those prerequisites.
      const receivedAt=Date.now();
      const settings=await readers.assistedSuggestionReadPolicy({requestReceivedAt:receivedAt});
      return beginSuggestionReview({...input,settings,receivedAt,now:Date.now()});
    }
  });
}

// Status only. A published switch does not grant provider, consent or spend
// authority. Never forward draft contents or identity to the publisher.
export async function readSuggestionStatus(env,request,scope,readPolicy){
  if(env?.APP_ENV!=='development'||env.AUTH_LOCAL_DEV!=='true'||
     env.CUSTOMER_POLICY_PUBLICATION!=='enabled'||request.method!=='GET'||
     request.headers.get('sec-fetch-site')==='cross-site'||typeof readPolicy!=='function')return null;
  const {ownerId,invitationId,draftVersion,sessionId}=scope;
  if(![ownerId,invitationId,sessionId].every(x=>typeof x==='string'&&x.length>0)||
     !Number.isSafeInteger(draftVersion)||draftVersion<1)return null;
  try{
    const url=new URL(request.url);
    if(url.origin!==env.APP_ORIGIN||url.protocol!=='https:'||!['localhost','127.0.0.1'].includes(url.hostname))return null;
    const current=async()=>env.DB.prepare(`SELECT 1 AS ok FROM invitations i
      JOIN session s ON s.userId=i.owner_id JOIN user u ON u.id=s.userId
      WHERE i.id=? AND i.owner_id=? AND i.draft_version=? AND s.id=? AND u.emailVerified=1
      AND (CASE WHEN typeof(s.expiresAt) IN ('integer','real') THEN s.expiresAt
      ELSE CAST(unixepoch(s.expiresAt,'subsec')*1000 AS INTEGER) END)>CAST(unixepoch('subsec')*1000 AS INTEGER)`)
      .bind(invitationId,ownerId,draftVersion,sessionId).first();
    if((await current())?.ok!==1)return null;
    const receivedAt=Date.now();
    const settings=await readPolicy({requestReceivedAt:receivedAt});
    if((await current())?.ok!==1)return null;
    const now=Date.now();
    const purposes={};
    for(const purpose of ['wording','translation','design']){
      const result=beginSuggestionReview({purpose,settings,receivedAt,now});
      if(result.available!==false)return null;
      purposes[purpose]={available:false,reason:result.reason};
    }
    return {draftVersion,purposes};
  }catch{return null;}
}
