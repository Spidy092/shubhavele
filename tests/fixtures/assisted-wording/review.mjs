// Test-only fictional UX. No generated copy, provider, storage, publication, or production entry.
const FIXED = 'Please join us for a celebration. We look forward to seeing you.';
export const initialReview = (draft = 'We invite you to our celebration.') => ({
  draft, proposal: null, status:'Manual editing is available.',
});
export function reviewAction(state, action) {
  switch (action.type) {
    case 'edit':
      return {...state,draft:action.value,proposal:null,status:state.proposal ? 'Draft edited. Review a fresh suggestion before using it.' : 'Draft edited.'};
    case 'offer':
      return {...state,proposal:{base:state.draft,text:FIXED},status:'Fixed sample suggestion ready for review. Your draft is unchanged.'};
    case 'unavailable':
      return {...state,proposal:null,status:'Suggestion unavailable. Your draft is unchanged; continue editing.'};
    case 'accept':
      if (!state.proposal || state.proposal.base !== state.draft) return state;
      return {...state,draft:state.proposal.text,proposal:null,status:'Suggestion copied to the editable draft. Review and edit before use.'};
    case 'reject':
      if (!state.proposal) return state;
      return {...state,proposal:null,status:'Suggestion dismissed. Your draft is unchanged.'};
    default:return state;
  }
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
