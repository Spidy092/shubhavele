import assert from 'node:assert/strict';
import {test} from 'node:test';
import {renderAdminPricingDispatchFeedbackView} from '../workers/application/admin-pricing-dispatch-feedback-view.mjs';

const cases = [
  ['failed-recheck', 'Current offer could not be confirmed', 'No successful change is confirmed.'],
  ['outcome-unconfirmed', 'Result could not be confirmed', 'Check the current record before trying again.'],
  ['historical-record', 'Previous result recorded', 'This does not confirm the current offer.'],
];

for (const [key, heading, guidance] of cases) {
  test(key + ' renders only fixed labeled feedback', () => {
    assert.equal(
      renderAdminPricingDispatchFeedbackView(key),
      '<section aria-label="' + heading + '"><h2>' + heading + '</h2><p>' + guidance + '</p></section>'
    );
  });
}

test('feedback contains no actions, controls, metadata, or confirmed publication claim', () => {
  for (const [key] of cases) {
    const html = renderAdminPricingDispatchFeedbackView(key);
    assert.doesNotMatch(html, /<(?:a|button|input|form|select|option|textarea|script|iframe|link|details|summary)\b/i);
    assert.doesNotMatch(html, /\b(?:href|action|value|name|id|data-[\w-]+|tabindex|contenteditable|autofocus|aria-live|role|on\w+)\s*=/i);
    assert.doesNotMatch(html, /published successfully|withdrawn successfully|publication confirmed|available to purchase/i);
  }
});

test('unknown and nonstring keys fail generically without rendering, echo, or coercion', () => {
  for (const key of [undefined, null, '', 'unknown', 'confirmed', 'published', '<script>unexpected</script>', '__proto__', 1, false, {}, [], Symbol('failed-recheck'), new String('failed-recheck'), {toString() {throw new Error('unexpected coercion');}}]) {
    assert.throws(() => renderAdminPricingDispatchFeedbackView(key), {name: 'TypeError', message: 'Unknown pricing feedback presentation key.'});
  }
});
