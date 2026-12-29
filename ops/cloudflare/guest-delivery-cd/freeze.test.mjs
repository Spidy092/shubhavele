import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { reviewConfig } from './freeze.mjs';
const config = JSON.parse(await readFile(new URL('../apex-primary-locked/wrangler.delivery.json',import.meta.url)));
test('exact historical guest target config is accepted for offline freeze only',()=>{
  assert.equal(reviewConfig(config).target,'shubhavele-live-delivery');
});
test('reject changed target, write bindings, route widening and extra settings',()=>{
  for (const mutation of [
    c=>c.name='shubhavele-live-application',c=>c.workers_dev=true,c=>c.preview_urls=true,
    c=>c.r2_buckets.push({binding:'PRIVATE',bucket_name:'other'}),
    c=>c.r2_buckets[0].bucket_name='other',c=>c.routes[0].pattern='https://shubhavele.life/*',
    c=>c.routes[1].zone_id='a'.repeat(32),c=>c.vars={FLAG:true},c=>c.main='other.mjs',
  ]) { const changed=structuredClone(config); mutation(changed);
    assert.throws(()=>reviewConfig(changed),/escaped its recorded boundary/); }
});
