// This is a safe guest projection, not the authorization or download route.
// Output vocabulary is fixed; no IDs, similarity scores, counts, thumbnails,
// galleries, QR scope or release decisions are interpolated into guest text.
const manual='Ask the studio for my photos';
export function guestDiscoveryStatus(result) {
  if (result?.state==='candidate-review-only' && Array.isArray(result.candidateIds)) {
    return result.candidateIds.length
      ? { title:'Your search is ready for review', detail:'A possible match does not unlock a photo. The studio must confirm what can be shared with you.',manual }
      : { title:'No matches in this update', detail:'More event photos may arrive. You can check again later or ask the studio without another selfie.',manual };
  }
  if (result?.state==='manual-only' && ['incomplete-coverage','invalid-pagination','invalid-coverage','invalid-page'].includes(result.reason))
    return { title:'Your photo search is not complete', detail:'No partial results are shown. You can check again later or ask the studio directly.',manual };
  if (result?.state==='manual-only' && result.reason==='processor-unavailable')
    return { title:'Photo search is temporarily unavailable', detail:'This is not a no-match result. You can return later or use manual photo discovery.',manual };
  return { title:'You can ask without a selfie', detail:'Automatic photo search is off or no longer available for this request. You can still use the manual option.',manual };
}

/** Private guest-status component. Actions must be injected by a previously
 * authorized host; this view has no network, camera, routing or automatic retry.
 * Preserve focus across updates including when retry becomes unavailable. */
export function mountGuestDiscoveryStatus(container,{onManual,onCheckAgain}={}) {
  if (!container?.ownerDocument || typeof onManual!=='function') throw new TypeError('A working manual path is required');
  const doc=container.ownerDocument;
  const status=doc.createElement('div');status.setAttribute('role','status');status.setAttribute('aria-atomic','true');
  const title=doc.createElement('h2'),detail=doc.createElement('p');status.append(title,detail);
  const manual=doc.createElement('button');manual.type='button';manual.onclick=onManual;
  const retry=doc.createElement('button');retry.type='button';retry.textContent='Check for an update';
  retry.onclick=()=>{ if(!retry.hidden && typeof onCheckAgain==='function') onCheckAgain(); };
  container.replaceChildren(status,manual,retry);
  const update=result=>{
    const view=guestDiscoveryStatus(result);
    title.textContent=view.title;detail.textContent=view.detail;manual.textContent=view.manual;
    const canRetry=typeof onCheckAgain==='function' && ((result?.state==='candidate-review-only' && Array.isArray(result.candidateIds) && !result.candidateIds.length) ||
      (result?.state==='manual-only' && ['incomplete-coverage','processor-unavailable'].includes(result.reason)));
    const moveFocus=!canRetry && doc.activeElement===retry;retry.hidden=!canRetry;
    if(moveFocus) manual.focus();
  };
  update(undefined);
  return update;
}
