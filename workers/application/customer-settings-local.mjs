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
    appOptions:Object.freeze({customerPlanningReadPolicy,eventRegistrationDraftReadPolicy}),
    async reviewSuggestion(input) {
      // Internal caller must supply existing trusted consent/provider context.
      // A published switch alone cannot establish those prerequisites.
      const receivedAt=Date.now();
      const settings=await readers.assistedSuggestionReadPolicy({requestReceivedAt:receivedAt});
      return beginSuggestionReview({...input,settings,receivedAt,now:Date.now()});
    }
  });
}
