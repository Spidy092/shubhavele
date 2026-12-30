import assert from 'node:assert/strict';
import {test} from 'node:test';
import {renderAdminSavedOfferReviewView} from '../workers/application/admin-saved-offer-review-view.mjs';

const note = '<p>This records a private review selection only. It does not confirm publication or availability to customers.</p>';

test('fictional recorded review receipt is labeled and distinguished from publication', () => {
  assert.equal(
    renderAdminSavedOfferReviewView('Fictional draft revision 7'),
    '<section aria-label="Private offer revision review"><h2>Private offer revision review</h2><p>Recorded selection: Fictional draft revision 7</p>' + note + '</section>'
  );
});

test('preformatted revision label is rendered only as escaped text', () => {
  const html = renderAdminSavedOfferReviewView('Fictional <draft> & "revision" \'7\'');
  assert.match(html, /Recorded selection: Fictional &lt;draft&gt; &amp; &quot;revision&quot; &#39;7&#39;<\/p>/);
  assert.doesNotMatch(html, /<draft>/);
});

test('nonstring and empty labels are rejected generically without coercion or echo', () => {
  for (const value of [undefined, null, '', ' \t\n', 7, false, {}, [], Symbol('fictional'), new String('fictional'), {toString() {throw new Error('unexpected coercion');}}]) {
    assert.throws(() => renderAdminSavedOfferReviewView(value), {name: 'TypeError', message: 'Expected a nonempty revision display label.'});
  }
});

test('view contains no actionable or hidden controls, metadata, or publication success claim', () => {
  const html = renderAdminSavedOfferReviewView('Fictional draft revision 7');
  assert.doesNotMatch(html, /<(?:a|button|form|input|select|option|textarea|iframe|script|link|details|summary)\b/i);
  assert.doesNotMatch(html, /\b(?:href|action|value|name|id|data-[\w-]+|tabindex|contenteditable|autofocus|aria-live|role|on\w+)\s*=/i);
  assert.doesNotMatch(html, /published successfully|available to purchase|publication confirmed/i);
  assert.ok(html.includes(note));
});
