import assert from 'node:assert/strict';
import { test } from 'node:test';
import delivery from '../workers/delivery/index.mjs';

const fictionalLink = 'https://delivery.example.test/i/fictional-missing-link-01';
const expectedKey = 'live/fictional-missing-link-01/index.html';
const browserAccept = 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8';

function fixture() {
  const reads = [];
  const env = { PUBLISHED_HTML: { async get(key) { reads.push(key); return null; } } };
  return { env, reads };
}

async function requestMissing(method, accept) {
  const { env, reads } = fixture();
  const headers = accept === undefined ? {} : { Accept: accept };
  const response = await delivery.fetch(new Request(fictionalLink, { method, headers }), env);
  assert.deepEqual(reads, [expectedKey]);
  assert.equal(response.status, 404);
  assert.equal(response.headers.get('cache-control'), 'no-store, max-age=0');
  assert.equal(response.headers.get('x-content-type-options'), 'nosniff');
  assert.equal(response.headers.get('location'), null);
  return response;
}

test('ordinary fictional missing invitation: browser representation is a generic semantic document', async () => {
  const response = await requestMissing('GET', browserAccept);
  assert.equal(response.headers.get('content-type'), 'text/html; charset=utf-8');
  const html = await response.text();
  assert.match(html, /^<!doctype html>/);
  assert.match(html, /<html lang="en">/);
  assert.match(html, /<meta name="viewport" content="width=device-width, initial-scale=1">/);
  assert.match(html, /<main>[\s\S]*<p class="brand">Shubhavele<\/p>[\s\S]*<h1>Invitation not found\.<\/h1>[\s\S]*Please check the invitation link or ask the person who invited you for the correct link\.[\s\S]*<\/main>/);
  assert.doesNotMatch(html, /fictional-missing-link-01|live\/|<script\b|<form\b|<a\b|<img\b|<link\b|https?:|url\(/i);
  const second = await requestMissing('GET', 'text/html;q=0.5');
  assert.equal(await second.text(), html);
  const head = await requestMissing('HEAD', browserAccept);
  assert.deepEqual([...head.headers], [...response.headers]);
  assert.equal(await head.text(), '');
});

test('ordinary fictional missing invitation: original default plaintext and wildcard compatibility', async () => {
  for (const accept of [undefined, '*/*', 'text/plain', 'text/html;q=0,*/*;q=1']) {
    const response = await requestMissing('GET', accept);
    assert.equal(response.headers.get('content-type'), 'text/plain; charset=utf-8');
    assert.equal(await response.text(), 'Invitation not found.');
    const head = await requestMissing('HEAD', accept);
    assert.deepEqual([...head.headers], [...response.headers]);
    assert.equal(await head.text(), '');
  }
});
