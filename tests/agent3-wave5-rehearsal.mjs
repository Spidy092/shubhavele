// Synthetic inputs only. Never authorizes requests or performs deletion.
import { reconcileRestoreAgainstTombstones } from '../workers/application/retention.mjs';
import { evaluateServiceRetentionPolicy, evaluateConsentState } from '../workers/application/privacy-lifecycle.mjs';

const named = x => typeof x === 'string' && x.trim() && !x.includes('\0');
export function rehearse(record, current, policy, nowMs) {
  const {tenantId, service, recordId, triggerAtMs} = record;
  if (![tenantId, service, recordId].every(named)) throw new RangeError('scope');
  const scoped = ['tenantId','service','recordId'].every(k => current?.[k] === record[k]);
  const configured = scoped && policy?.service === service && policy.tenantId === tenantId &&
    named(policy.version) && named(policy.purpose);
  const retention = evaluateServiceRetentionPolicy({service, triggerAtMs, nowMs,
    retentionDays: configured ? policy.retentionDays : null});
  if (retention.deleteAfterMs !== null && !Number.isSafeInteger(retention.deleteAfterMs))
    throw new RangeError('expiry');
  const known = scoped && current.complete === true && Array.isArray(current.tombstones)
    && current.tombstones.every(t => [t?.tenantId,t?.service,t?.recordId].every(named));
  const suppressed = !known || reconcileRestoreAgainstTombstones({tenantId,
    restoredRecords:[record], tombstones:current.tombstones}).suppressed.length > 0;
  const matches = keys => keys.every(k => named(record[k]) && record[k] === current[k]);
  const consent = configured && evaluateConsentState({
    consentRecord:{granted:current.consent === 'granted',version:current.policyVersion,
      expiresAtMs:current.expiresAtMs,withdrawnAtMs:current.withdrawnAtMs},
    requiredConsentVersion:policy.version,nowMs
  }).valid &&
    current.policyVersion === policy.version && current.purpose === policy.purpose &&
    matches(['policyVersion','purpose','subjectId']);
  const eligible = known && !suppressed && retention.eligibleForDeletion && current.hold === false;
  const visible = !suppressed && consent && retention.state === 'retained' &&
    current.directAuthority === true && current.revoked === false && matches(['actorId','roleVersion']) &&
    (service === 'support_case' ? current.actorId === current.subjectId :
      current.live === true && Number.isSafeInteger(current.generation) && current.generation > 0 &&
      current.generation === record.generation && matches(['revisionId']));
  return {dryRunOnly:true, state:retention.state, consent:!!consent, suppressed,
    visible:!!visible, deletionReview:eligible, preserveReceipt:true};
}

// Compare with an independently retained, ordered ledger from a frozen source.
// Never reuse progress from another restore. No durable cursor until verification.
export async function replayLocal({source, target, ledger, page, reconcile, isolated, now}) {
  if (!source || !target || source === target || isolated !== true || !Array.isArray(ledger)
    || !Number.isSafeInteger(now) || now < 0) throw new Error('isolation or manifest missing');
  let after = 0;
  for (const item of ledger) {
    if (!named(item?.id) || !Number.isSafeInteger(item.seq) || item.seq <= after)
      throw new Error('invalid checkpoint');
    const result = await page(source, after, 1);
    if (result.after !== item.seq || result.ids.length !== 1 || result.ids[0] !== item.id)
      throw new Error('checkpoint mismatch');
    await reconcile(target, result.ids, now);
    after = item.seq;
  }
  const tail = await page(source, after, 1);
  if (tail.after !== after || tail.ids.length) throw new Error('incomplete ledger');
  await reconcile(target, [], now);
  for (const {id} of ledger) {
    if (await target.prepare("SELECT 1 FROM gb_messages WHERE id=? AND (body IS NOT NULL OR state!='deleted')").bind(id).first())
      throw new Error('suppression unverified');
  }
  return {after, count:ledger.length, dryRunOnly:true};
}
