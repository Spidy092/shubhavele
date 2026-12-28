// Local server composition, never a request handler. The trusted caller must
// supply a current scoped draft and authorized policy on every observation.
// No provider, network request, usage accounting or draft writes here.
import {beginSuggestionReview,offerSuggestionReview,decideSuggestionReview}
  from '../../src/studio/assisted-suggestion-review.mjs';

const unavailable=reason=>Object.freeze({available:false,reason});
export async function openSuggestionReview({purpose,readPolicy,readCurrent}){
  const requestRef=crypto.randomUUID();
  async function observe(){
    const receivedAt=Date.now();
    const settings=await readPolicy({requestReceivedAt:receivedAt});
    const {context,policy}=await readCurrent({purpose});
    return {purpose,requestRef,settings,context,policy,receivedAt,now:Date.now()};
  }
  let ref;
  try{ref=beginSuggestionReview(await observe());}
  catch{return unavailable('policy-unavailable');}
  if(!ref.available)return ref;
  let waiting=true;
  return Object.freeze({available:true,requestRef,purpose,
    async offer(reply){
      if(!waiting)return unavailable('stale-review');
      waiting=false;
      let review;
      try{review=offerSuggestionReview(ref,reply,await observe());}
      catch{return unavailable('stale-review');}
      if(!review.available)return review;
      let pending=true;
      return Object.freeze({available:true,purpose,text:review.textReview.proposal.text,
        async decide(decision){
          if(!pending)return unavailable('stale-review');
          pending=false;
          try{return decideSuggestionReview(review,decision,await observe());}
          catch{return unavailable('stale-review');}
        }
      });
    }
  });
}
