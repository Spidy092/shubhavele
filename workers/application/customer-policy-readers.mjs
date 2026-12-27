// Server composition only. Supply a trusted, already authorized publication
// service, never request JSON, a private operator DB or a browser callback.
// The service must read one current published snapshot per call. Timestamps
// constrain freshness but cannot authenticate the publisher or prove custody.
import {CUSTOMER_PLANNING_SETTING_KEYS, normalizeCustomerPlanningPolicy} from './customer-planning.mjs';
import {ASSISTED_SUGGESTION_KEYS, normalizeAssistedSettings} from '../../src/studio/assisted-suggestion-review.mjs';

const registrationFields = Object.freeze([
  'enabled','revision','recordedAt','observedAt','currency','precision',
  'minTicketMinor','maxTicketMinor','maxCapacity','quantityLimit','feeMinor',
  'feePayer','feeBasis','reservationTtlMs','maxDeadlineHorizonMs','nameLimit',
  'maxEvents','allowDuplicateNames'
]);
const integer = n => Number.isSafeInteger(n) && n > 0;

// Keep registration off unless the complete existing organizer draft
// contract is present. The application revalidates limits and owner scope.
function draft(raw, start, now) {
  const p = Object.fromEntries(registrationFields.map(k => [k, raw[k]]));
  if (p.enabled !== true || !integer(p.revision) || !integer(p.recordedAt) ||
      !integer(p.observedAt) || p.recordedAt > p.observedAt ||
      p.observedAt < start || p.observedAt > now ||
      p.currency !== 'INR' || p.precision !== 2 ||
      !['minTicketMinor','maxTicketMinor','maxCapacity','quantityLimit',
        'reservationTtlMs','maxDeadlineHorizonMs','nameLimit','maxEvents'].every(k => integer(p[k])) ||
      p.maxDeadlineHorizonMs > 8640000000000000 || p.reservationTtlMs > 8640000000000000 ||
      p.minTicketMinor > p.maxTicketMinor || p.quantityLimit > p.maxCapacity ||
      !Number.isSafeInteger(p.feeMinor) || p.feeMinor < 0 ||
      !['attendee','organizer'].includes(p.feePayer) ||
      !['per_ticket','per_registration'].includes(p.feeBasis) ||
      typeof p.allowDuplicateNames !== 'boolean') return null;
  return Object.freeze(p);
}

export function createCustomerPolicyReaders(publisher) {
  function reader(group, keys) {
    return async ({requestReceivedAt: start} = {}) => {
      try {
        if (!integer(start) || start > Date.now()) return null;
        const raw = await publisher.readPublished({group, requestReceivedAt: start});
        const now = Date.now();
        if (group === 'registrationDraft') return draft(raw, start, now);
        if (!Array.isArray(raw.rows) || raw.rows.length !== keys.length) return null;
        const rows = raw.rows.map(({key,revision,value,recordedAt}) =>
          Object.freeze({key,revision,value,recordedAt}));
        const snapshot = Object.freeze({observedAt:raw.observedAt, rows:Object.freeze(rows)});
        const valid = group === 'planning'
          ? (await normalizeCustomerPlanningPolicy(snapshot,{requestReceivedAt:start,now})).ok
          : normalizeAssistedSettings(snapshot,start,now);
        return valid ? snapshot : null;
      } catch {
        return null; // Do not expose provider errors or reuse earlier successful reads.
      }
    };
  }
  return Object.freeze({
    customerPlanningReadPolicy: reader('planning', CUSTOMER_PLANNING_SETTING_KEYS),
    eventRegistrationDraftReadPolicy: reader('registrationDraft'),
    assistedSuggestionReadPolicy: reader('suggestions', ASSISTED_SUGGESTION_KEYS)
  });
}
