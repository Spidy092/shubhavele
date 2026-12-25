import assert from 'node:assert/strict';
import test from 'node:test';
import {guestbookPreview} from './fixtures/guestbook/guestbook-preview.mjs';

const scenes = ['off', 'empty', 'pending', 'approved', 'removed'];

test('off and empty sample states are truthful and distinct', () => {
  const off = guestbookPreview('off'), empty = guestbookPreview('empty');
  assert.equal(off.guest, '');
  assert.match(off.owner, /Guestbook off/);
  assert.match(empty.guest, /No approved messages to show/);
  assert.match(empty.owner, /No messages awaiting review/);
});
test('pending sample remains separate from the guest presentation', () => {
  const {guest, owner} = guestbookPreview('pending');
  assert.match(owner, /Awaiting owner review/);
  assert.match(owner, /Wishing you joy &amp; laughter!<br>ನಿಮ್ಮ ಹೊಸ ಜೀವನಕ್ಕೆ ಶುಭಾಶಯಗಳು\./u);
  assert.match(owner, /<p dir="auto">/);
  assert.match(owner, /Pending · not published/);
  assert.doesNotMatch(guest, /Wishing|laughter|Awaiting owner review|Pending|ನಿಮ್ಮ/u);
  assert.match(guest, /No approved messages to show/);
});
test('approved text is readable and HTML-like sample characters remain text', () => {
  const {guest, owner} = guestbookPreview('approved');
  for (const fragment of [guest, owner]) {
    assert.match(fragment, /A wonderful celebration &lt;and&gt; many happy memories!/);
    assert.doesNotMatch(fragment, /<and>/);
  }
  assert.doesNotMatch(guest, /Owner moderation preview|Approved · visible/);
  assert.match(owner, /Approved message/);
});
test('removed sample never displays its message in the two example views', () => {
  const {guest, owner} = guestbookPreview('removed');
  assert.match(owner, /Removed · not shown/);
  assert.match(guest, /No approved messages to show/);
  assert.doesNotMatch(guest + owner, /A withdrawn example message/);
});
test('fixed preview fragments use semantic labels but contain no action or upload UI', () => {
  for (const scene of scenes) {
    const {guest, owner} = guestbookPreview(scene);
    for (const fragment of [guest, owner].filter(Boolean)) {
      assert.match(fragment, /<section aria-labelledby="([^"]+)">\s*<h2 id="\1">/);
      assert.match(fragment, /Fictional sample/);
      assert.doesNotMatch(fragment, /<(?:form|input|textarea|button|a|img|script|iframe)\b|\b(?:src|href|action)=/i);
    }
  }
  assert.throws(() => guestbookPreview('arbitrary'), RangeError);
});
