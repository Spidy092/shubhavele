// Internal server composition only. The authorized source MUST authenticate
// the service and return a fresh, coherent latest published list per call.
// Never pass an operator session, a public request, or a customer-selected key.
// The current ledger does not yet contain all these rows: absence stays closed.
import {CUSTOMER_PLANNING_SETTING_KEYS} from '../../application/customer-planning.mjs';
import {ASSISTED_SUGGESTION_KEYS} from '../../../src/studio/assisted-suggestion-review.mjs';
import {createCustomerPolicyReaders} from '../../application/customer-policy-readers.mjs';

export function createSettingsPublisher(readAuthorizedPublication) {
  return Object.freeze({
    async readPublished({group, requestReceivedAt}) {
      if (!Number.isSafeInteger(requestReceivedAt) || requestReceivedAt <= 0 ||
          requestReceivedAt > Date.now()) return null;
      const keys = group === 'planning' ? CUSTOMER_PLANNING_SETTING_KEYS :
        group === 'suggestions' ? ASSISTED_SUGGESTION_KEYS : null;
      if (!keys && group !== 'registrationDraft') return null;
      // Validation and field minimization occur before leaving the Admin side.
      // Only the trusted source supplies observedAt. Never re-date cached rows.
      const local = createCustomerPolicyReaders({
        async readPublished() {
          const source = await readAuthorizedPublication({group, requestReceivedAt});
          if (source?.group !== group) return null;
          if (!keys) return source.registrationDraft;
          if (!Array.isArray(source.settings)) return null;
          return {observedAt:source.observedAt,
            rows:source.settings.filter(row => keys.includes(row.key))};
        }
      });
      const read = group === 'planning' ? local.customerPlanningReadPolicy :
        group === 'suggestions' ? local.assistedSuggestionReadPolicy :
        local.eventRegistrationDraftReadPolicy;
      return read({requestReceivedAt});
    }
  });
}
