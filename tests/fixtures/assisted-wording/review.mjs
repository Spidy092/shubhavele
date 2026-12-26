// Test-only fictional UX. No generated copy, provider, storage, publication, or production entry.
const FIXED = 'Please join us for a celebration. We look forward to seeing you.';
import {initialTextReview,reviewTextAction} from '../../../src/studio/assisted-suggestion-review.mjs';
export const initialReview = (draft = 'We invite you to our celebration.') => initialTextReview(draft);
export function reviewAction(state, action) {
  return reviewTextAction(state,action.type==='offer'
    ? {...action,text:FIXED,status:'Fixed sample suggestion ready for review. Your draft is unchanged.'}
    : action);
}
export function mountReview(root) {
  const el=id=>root.querySelector('#'+id);
  const draft=el('draft'), offer=el('offer'), unavailable=el('unavailable'), review=el('review'),
    proposal=el('proposal'), accept=el('accept'), reject=el('reject'), status=el('status');
  let state=initialReview(draft.value);
  function render(){
    if(draft.value!==state.draft) draft.value=state.draft;
    review.hidden=!state.proposal;
    proposal.textContent=state.proposal?.text??'';
    accept.disabled=reject.disabled=!state.proposal;
    status.textContent=state.status;
  }
  function dispatch(type,value){
    state=reviewAction(state,{type,value}); render();
  }
  draft.addEventListener('input',()=>dispatch('edit',draft.value));
  offer.addEventListener('click',()=>dispatch('offer'));
  unavailable.addEventListener('click',()=>{
    const focusInside = review.contains(root.activeElement);
    dispatch('unavailable');
    if(focusInside) draft.focus();
  });
  accept.addEventListener('click',()=>{dispatch('accept');draft.focus()});
  reject.addEventListener('click',()=>{dispatch('reject');draft.focus()});
  render();
  return ()=>state;
}
