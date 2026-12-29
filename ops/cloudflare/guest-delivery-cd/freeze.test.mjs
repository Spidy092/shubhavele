import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { resolve, dirname } from 'node:path';
import { createHash } from 'node:crypto';
import { reviewConfig, freeze, assertOutside, ENTRY, CONFIG } from './freeze.mjs';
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

test('output containment rejects children even with two dots in their names',()=>{
  for(const child of ['.','dir','foo..bar','inside/..file']) {
    assert.throws(()=>assertOutside('/tmp/source',resolve('/tmp/source',child)),/outside the checkout/);
  }
  assert.doesNotThrow(()=>assertOutside('/tmp/source','/tmp/output'));
});
test('freeze independently matches manifest digests, rejects imports and reused output',async()=>{
  const base=await mkdtemp(resolve(tmpdir(),'guest-release-check-'));
  try {
    const root=resolve(base,'source'), out=resolve(base,'artifact');
    const sourcePath=resolve(root,ENTRY), configPath=resolve(root,CONFIG);
    await mkdir(dirname(sourcePath),{recursive:true});
    await mkdir(dirname(configPath),{recursive:true});
    const source='export default { async fetch(){return new Response("fixture")} };';
    const configBytes=JSON.stringify(config);
    await writeFile(sourcePath,source); await writeFile(configPath,configBytes);
    const revision='a'.repeat(40);
    const manifest=await freeze({root,out,revision});
    const digest=bytes=>createHash('sha256').update(bytes).digest('hex');
    assert.equal(manifest.sourceSha256,digest(source));
    assert.equal(manifest.configSha256,digest(configBytes));
    assert.equal(manifest.artifactSha256,digest(await readFile(resolve(out,'index.mjs'))));
    assert.deepEqual(manifest,JSON.parse(await readFile(resolve(out,'manifest.json'),'utf8')));
    assert.equal(manifest.releaseEligible,false); assert.equal(manifest.productionVerified,false);
    await assert.rejects(freeze({root,out,revision}),/EEXIST/);
    await writeFile(resolve(dirname(sourcePath),'other.mjs'),'export const x=1;');
    await writeFile(sourcePath,'import {x} from "./other.mjs"; export default {x};');
    await assert.rejects(freeze({root,out:resolve(base,'artifact2'),revision}),/standalone/);
  } finally {await rm(base,{recursive:true,force:true});}
});
