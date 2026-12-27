// Private Admin server only. The caller must independently verify
// owner assurance. Never derive assurance from the submitted form or expose
// this service binding to the Customer Worker.
export async function submitCustomerPolicy(env, assurance, form) {
  const unavailable = {ok:false, reason:'unavailable'};
  if ((env?.APP_ENV !== 'development' && !(env?.APP_ENV === 'production' && env.NATIVE_POLICY_SAVE === 'enabled')) || env.CUSTOMER_POLICY_PUBLICATION !== 'enabled' ||
      !env.CUSTOMER_POLICY_ADMIN?.fetch) return unavailable;
  const {subject, issuedAt, expiresAt} = assurance ?? {};
  const now = Date.now();
  if (!subject || subject !== env.OPERATOR_NATIVE_OWNER_ID ||
      !Number.isSafeInteger(issuedAt) || !Number.isSafeInteger(expiresAt) ||
      issuedAt <= 0 || issuedAt > now || expiresAt <= now || expiresAt-issuedAt > 300000)
    return {ok:false, reason:'denied'};
  const fields = ['group','expectedRevision','operation','value'];
  if (!form || typeof form !== 'object' || Array.isArray(form) ||
      Object.keys(form).length !== fields.length || !fields.every(k=>Object.hasOwn(form,k)))
    return {ok:false, reason:'invalid'};
  const {group, expectedRevision, operation, value} = form;
  if (!['planning','suggestions','registrationDraft'].includes(group) ||
      !Number.isSafeInteger(expectedRevision) || expectedRevision < 0 ||
      expectedRevision >= Number.MAX_SAFE_INTEGER || typeof operation !== 'string')
    return {ok:false, reason:'invalid'};
  try {
    const response = await env.CUSTOMER_POLICY_ADMIN.fetch(new Request(
      'https://operator.internal/business-settings', {
        method:'POST', redirect:'manual', headers:{'content-type':'application/json'},
        body:JSON.stringify({action:'publishCustomerPolicy',subject,issuedAt,expiresAt,
          group,expectedRevision,operation,value})
      }));
    if (response.status === 400) return {ok:false, reason:'invalid'};
    if (response.status === 403) return {ok:false, reason:'denied'};
    if (response.status === 409) return {ok:false, reason:'conflict'};
    if (response.status !== 201) return unavailable;
    const ack = await response.json();
    if (ack.group !== group || ack.revision !== expectedRevision+1) return unavailable;
    return {ok:true,group,revision:ack.revision};
  } catch {
    // Unknown commit outcome. Reconcile via a scoped read before retrying.
    return unavailable;
  }
}
