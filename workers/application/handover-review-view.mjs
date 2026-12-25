// D13 invitation-review projection and unmounted panel. A future dispatcher must
// supply freshly resolved project/actor authority and verified invitation metadata.
// This module neither issues grants nor serves routes; never pass browser-supplied
// identity or scope into the trusted context.
const hash=/^[a-f0-9]{64}$/;
const nonempty=v=>typeof v==='string'&&!!v.trim();
const unavailable=()=>({ok:false,state:'unavailable'});
const knownStates=new Set(['draft_in_review','changes_requested','approved','delivered']);

export async function readHandoverReview(db, trustedContext) {
  const c=trustedContext;
  if(!c||!['customer','studio'].includes(c.audience)||
      ![c.deliverableId,c.studioId,c.projectId,c.designatedCustomerId,c.actorId,c.invitationLabel,c.reviewerLabel].every(nonempty)||
      (c.audience==='customer'&&c.actorId!==c.designatedCustomerId))return unavailable();
  const scope=[c.deliverableId,c.studioId,c.projectId,c.designatedCustomerId];
  // One native D1 batch ensures the displayed candidate and its history agree.
  const [snapshot,timeline]=await db.batch([
    db.prepare(`SELECT id,current_version,current_digest,state,approved_version,approved_digest,approved_by,approved_at,delivered_at,updated_at
       FROM handover_deliverables WHERE id=? AND studio_id=? AND project_id=? AND designated_customer_id=?`).bind(...scope),
    db.prepare(`SELECT h.action,h.actor_role,h.work_version,h.content_digest,h.recorded_at,
       CASE WHEN ?='customer' AND h.actor_role<>'customer' THEN NULL ELSE h.note END AS note
       FROM handover_history h JOIN handover_deliverables d ON d.id=h.deliverable_id AND h.studio_id=d.studio_id
       WHERE d.id=? AND d.studio_id=? AND d.project_id=? AND d.designated_customer_id=?
         AND h.action IN ('submitted_revision','changes_requested','approved','delivered')
       ORDER BY h.work_version,h.recorded_at,
         CASE h.action WHEN 'submitted_revision' THEN 0 WHEN 'changes_requested' THEN 1
           WHEN 'approved' THEN 2 WHEN 'delivered' THEN 3 ELSE 4 END,h.id`).bind(c.audience,...scope),
  ]);
  const row=snapshot.results?.[0];
  if(!row||!knownStates.has(row.state)||!Number.isSafeInteger(row.current_version)||row.current_version<1||!hash.test(row.current_digest))return unavailable();
  const exactApproval=row.approved_version===row.current_version&&row.approved_digest===row.current_digest&&
    row.approved_by===c.designatedCustomerId&&Number.isFinite(row.approved_at);
  if((row.state==='approved'||row.state==='delivered')&&!exactApproval||
      row.state==='delivered'&&!Number.isFinite(row.delivered_at))return unavailable();
  const customer=c.audience==='customer', waiting=row.state==='draft_in_review', changes=row.state==='changes_requested';
  const deliveryReady=row.state==='approved'&&exactApproval;
  return {
    ok:true,audience:c.audience,invitationLabel:c.invitationLabel,reviewerLabel:c.reviewerLabel,
    state:row.state,version:row.current_version,digest:row.current_digest,
    approval:exactApproval&&(row.state==='approved'||row.state==='delivered')?
      {version:row.approved_version,digest:row.approved_digest,recordedAt:row.approved_at}:null,
    deliveryReady,deliveryRecordedAt:row.state==='delivered'?row.delivered_at:null,
    actions:{approve:customer&&(waiting||changes),requestChanges:customer&&waiting,
      revise:!customer&&changes,recordDelivery:!customer&&deliveryReady},
    history:(timeline.results||[]).map(h=>({
      action:h.action,role:h.actor_role,version:h.work_version,digest:h.content_digest,
      note:h.actor_role==='studio'&&h.action==='delivered'?null:h.note,recordedAt:h.recorded_at,
    })),
  };
}

const escapeHtml=value=>String(value??'').replace(/[&<>"']/g,x=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[x]));
const path=value=>typeof value==='string'&&value.startsWith('/')&&!value.startsWith('//')&&!/[\\\r\n]/.test(value)?value:null;
const stamp=value=>Number.isFinite(value)?new Date(value).toISOString().slice(0,16).replace('T',' ')+' UTC':'Time unavailable';
const stateLabel={
  draft_in_review:'Awaiting customer review',
  changes_requested:'Changes requested',
  approved:'Current version approved',
  delivered:'Handover recorded',
};
const actionLabel={
  submitted_revision:'Studio submitted version',changes_requested:'Customer requested changes to version',
  approved:'Customer approved version',delivered:'Studio recorded handover of version',
};
const errorCopy={
  invalid_changes_request:'Enter a correction reason or leave it empty. Spaces alone are not a reason.',
  stale_work_version:'This invitation has changed. Review the current version before making a decision.',
  changes_request_conflict:'Another update was recorded. Check the current version and history.',
  approval_conflict:'Another decision was recorded. Check the current version and history.',
  revision_conflict:'Another revision was recorded. Return to the current candidate before responding.',
  changes_response_unavailable:'The correction decision changed. Reopen the current review before responding.',
  delivery_conflict:'The handover state changed. Check the current version and history.',
  already_changes_requested:'A correction request is already recorded for this version.',
  already_approved:'This version is already approved.',
};

export const handoverReviewStyles=`
.handover-review{box-sizing:border-box;color:#243730;background:#f7f7f0;border:1px solid #6b786e;border-radius:12px;
  max-inline-size:52rem;margin-inline:auto;padding:clamp(12px,3vw,24px);font:1rem/1.5 system-ui,sans-serif;overflow-wrap:anywhere}
.handover-review *, .handover-review *::before,.handover-review *::after{box-sizing:border-box}
.handover-review h2,.handover-review h3{line-height:1.25;margin-block:0 12px}
.handover-review h2{font-size:1.75rem}.handover-review h3{font-size:1.25rem}
.handover-review p{margin-block:0 12px}.handover-review dl{display:grid;gap:8px;margin:0 0 20px}
.handover-review dt{font-weight:650}.handover-review dd{margin:0;min-inline-size:0}
.handover-review code{font-size:.875rem;word-break:break-all}
.handover-review section{margin-block:20px}.handover-review form{margin-block:12px}
.handover-review label{display:block;font-weight:650;margin-block-end:4px}
.handover-review textarea{inline-size:100%;min-block-size:7rem;color:inherit;background:white;border:1px solid #52685d;border-radius:6px;padding:12px;font:inherit}
.handover-review button,.handover-review a.action{display:inline-flex;align-items:center;justify-content:center;max-inline-size:100%;
  min-block-size:44px;min-inline-size:44px;padding:8px 14px;border:2px solid #25483d;border-radius:6px;color:white;background:#25483d;font:inherit;font-weight:650;text-decoration:none}
.handover-review button.secondary,.handover-review a.action.secondary{background:transparent;color:#25483d}
.handover-review a{color:#25483d;text-underline-offset:.18em}
.handover-review :is(a,button,textarea):focus-visible{outline:3px solid #224b9b;outline-offset:2px}
.handover-review .error{color:#7d2030;border-inline-start:4px solid #7d2030;padding-inline-start:12px}
.handover-review [aria-invalid=true]{border:2px solid #7d2030}
.handover-review ol{padding-inline-start:1.4em;margin-block:0}
.handover-review li{margin-block:0 12px}.handover-review .review-note{white-space:pre-wrap;overflow-wrap:anywhere}.handover-review .muted{font-size:.875rem}
@media(min-width:48rem){.handover-review dl{grid-template-columns:minmax(8rem,1fr) minmax(0,3fr);align-items:start}}
`;

// Only integration-provided same-origin paths produce controls. Omit them when
// the actual portal/create/review/support routes are not yet mounted.
export function renderHandoverReviewPanel(view, {routes={},panelId='handover-review',error=null,correctionValue=''}={}) {
  const id=/^[A-Za-z][A-Za-z0-9_-]*$/.test(panelId)?panelId:'handover-review';
  const e=escapeHtml;
  if(!view?.ok)return `<section class="handover-review" aria-labelledby="${id}-title"><h2 id="${id}-title">Review unavailable</h2>
    <p>Reopen your invitation through the authorized project workspace.</p></section>`;
  const pin=`<input type="hidden" name="expectedVersion" value="${e(view.version)}"><input type="hidden" name="expectedDigest" value="${e(view.digest)}">`;
  const approve=view.actions.approve&&path(routes.approve)?
    `<form method="post" action="${e(routes.approve)}">${pin}<p>${view.state==='changes_requested'?'Approve this exact version only if the requested changes are no longer needed.':'Your approval applies only to this exact version, not payment or publication.'}</p>
       <button type="submit">Approve version ${e(view.version)}</button></form>`:'';
  const reasonInvalid=error==='invalid_changes_request'&&view.actions.requestChanges&&!!path(routes.requestChanges);
  const correction=view.actions.requestChanges&&path(routes.requestChanges)?
    `<form method="post" action="${e(routes.requestChanges)}">${pin}<label for="${id}-reason">What should the Studio change? (optional)</label>
       <p id="${id}-reason-hint" class="muted">Your note belongs to version ${e(view.version)} and will be visible to the Studio.</p>
       <textarea name="note" dir="auto" id="${id}-reason" rows="3" aria-describedby="${id}-reason-hint${reasonInvalid?' '+id+'-reason-error':''}"${reasonInvalid?' aria-invalid="true" autofocus':''}>${e(correctionValue)}</textarea>
       ${reasonInvalid?`<p id="${id}-reason-error" class="error">${e(errorCopy.invalid_changes_request)}</p>`:''}
       <button class="secondary" type="submit">Request changes</button></form>`:'';
  const revise=view.actions.revise&&path(routes.revise)?
    `<p>Prepare the revised candidate in the Studio editor, then submit it for a new review.</p><a class="action" href="${e(routes.revise)}">Prepare revised invitation</a>`:'';
  const deliver=view.actions.recordDelivery&&path(routes.recordDelivery)?
    `<form method="post" action="${e(routes.recordDelivery)}">${pin}
       <p>Record handover of this approved version only. Publication, delivery artifact checks and commercial rights are separate.</p>
       <button type="submit">Record handover of version ${e(view.version)}</button></form>`:'';
  const support=path(routes.support)?
    `<a href="${e(routes.support)}">Request additional changes or help</a>`:'Additional changes or help follow the project support process when available.';
  const actions=[approve,correction,revise,deliver].join('');
  const history=view.history.map(h=>`<li><strong>${e(actionLabel[h.action]||'Review activity')} ${e(h.version)}</strong>
    <div class="muted">${e(stamp(h.recordedAt))} · <code>${e(h.digest)}</code></div>${h.note!==null&&h.note!==undefined?`<p class="review-note"><bdi dir="auto">${e(h.note)}</bdi></p>`:''}</li>`).join('');
  const state=stateLabel[view.state];
  return `<section class="handover-review" aria-labelledby="${id}-title">
    <h2 id="${id}-title">Invitation review</h2>
    <p><strong><bdi dir="auto">${e(view.invitationLabel)}</bdi></strong></p>
    <dl><dt>Current version</dt><dd>${e(view.version)}</dd>
      <dt>Candidate reference</dt><dd><code>${e(view.digest)}</code></dd>
      <dt>Designated reviewer</dt><dd><bdi dir="auto">${e(view.reviewerLabel)}</bdi></dd>
      <dt>Review status</dt><dd><span role="status"><strong>${e(state)}</strong></span></dd>
      ${view.approval?`<dt>Current approval</dt><dd>Version ${e(view.approval.version)} · ${e(stamp(view.approval.recordedAt))}</dd>`:''}
      ${view.deliveryRecordedAt!==null?`<dt>Handover recorded</dt><dd>${e(stamp(view.deliveryRecordedAt))}</dd>`:''}
    </dl>
    ${error&&!reasonInvalid?`<p class="error" role="alert">${e(errorCopy[error]||'The action could not be completed. Refresh the current review and try again.')}</p>`:''}
    <section aria-label="Review actions"><h3>Next step</h3>
      ${actions||'<p>No decision is available in this view. Review the status and history.</p>'}
      ${view.deliveryReady?'<p>Current candidate is approved for handover review; other release checks remain separate.</p>':''}
    </section>
    <section aria-label="Review history"><h3>Review history</h3>${history?`<ol>${history}</ol>`:'<p>No review activity is recorded.</p>'}</section>
    <section aria-label="Project support"><h3>Need more changes?</h3><p>${support}</p></section>
  </section>`;
}
