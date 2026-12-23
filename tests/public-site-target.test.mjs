import {test} from 'node:test';
import assert from 'node:assert/strict';
import { publicSiteOrigin } from '../src/lib/public-site-target.mjs';

test('apex default and the sole explicitly approved final Pages target',()=>{
  assert.equal(publicSiteOrigin(undefined),'https://shubhavele.life/');
  assert.equal(publicSiteOrigin('apex'),'https://shubhavele.life/');
  assert.equal(publicSiteOrigin('live'),'https://live.shubhavele.life/');
  assert.equal(publicSiteOrigin('apex-primary'),'https://shubhavele.life/');
});
test('no fallback to unapproved hosts, plan names, ports, empty settings or prefixes',()=>{
  for(const x of ['',null,'LIVE','live.shubhavele.life','https://example.invalid/','preview','studio-pilot','https://live.shubhavele.life:8543',' live','false']) assert.throws(()=>publicSiteOrigin(x),/must be unset, apex or live/);
});
