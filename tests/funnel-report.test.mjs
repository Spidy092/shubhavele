import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { summarizeSynthetic } from '../scripts/qa/funnel-report.mjs';

const script = fileURLToPath(new URL('../scripts/qa/funnel-report.mjs', import.meta.url));
const example = JSON.parse(readFileSync(new URL('./fixtures/operations/funnel.json', import.meta.url)));
const fresh = () => structuredClone(example);
const run = (input,args=['--synthetic']) => spawnSync(process.execPath,[script,...args],{
  input: typeof input === 'string' || Buffer.isBuffer(input) ? input : JSON.stringify(input),
  encoding:'utf8', maxBuffer: 2*1024*1024, timeout:5000,
});

test('no flag, unrecognised flags and extras never run a report', () => {
  for (const args of [[],['--live'],['--synthetic','unexpected']]) {
    const result = run(example,args); assert.equal(result.status,2); assert.equal(result.stdout,'');
  }
});
test('CLI separates direct creation/payment from studio activation/review/payment and counts only unique units', () => {
  const r = run(example); assert.equal(r.status,0); assert.equal(r.stderr,'');
  const out = JSON.parse(r.stdout); assert.deepEqual(out,summarizeSynthetic(example));
  const {direct,studio} = out.counts;
  assert.equal(direct.signup,1); assert.ok(!Object.hasOwn(direct,'activation'));
  assert.equal(studio.activation,1); assert.ok(!Object.hasOwn(studio,'signup'));
  assert.equal(direct.created,1); assert.equal(studio.created,1);
  assert.equal(studio.approved,1); assert.equal(studio.revisions_requested,1);
  assert.equal(studio.payment_confirmed,1); assert.equal(direct.payment_confirmed,1);
  assert.equal(direct.checkout_failed,1); assert.equal(studio.checkout_failed,0);
  assert.equal(studio.upload_failed,1); assert.equal(studio.no_results,1); assert.equal(studio.disputed,1);
  assert.equal(studio.expired,1); assert.equal(studio.currently_live,0);
  assert.equal(direct.published,1); assert.equal(direct.publish_failed,1); assert.equal(direct.currently_live,1);
});
test('out-of-order redelivery, overlapping staff handles and duplicate observational retries preserve aggregate', () => {
  const p = fresh(); const baseline = summarizeSynthetic(p);
  p.facts = [...p.facts].reverse().concat(p.facts);
  p.facts.push({handle:70,revision:14,code:'payment_confirmed'});
  assert.deepEqual(summarizeSynthetic(p),baseline);
});
test('separate orders count separately, latest successful republish reactivates an expired site', () => {
  const p = fresh(); p.subjects.push({kind:'order',channel:'studio',handles:[99]});
  p.facts.push({handle:99,revision:1,code:'payment_confirmed'},{handle:80,revision:4,code:'published'});
  const {studio}=summarizeSynthetic(p).counts;
  assert.equal(studio.payment_confirmed,2); assert.equal(studio.published,1); assert.equal(studio.currently_live,1);
});
test('unknown data at any level fails closed, diagnostics never echo private values or return partial counts', () => {
  for (const change of [
    p=>p.email='private-EXAMPLE', p=>p.subjects[0].token='private-EXAMPLE',
    p=>p.facts.at(-1).photo='private-EXAMPLE', p=>p.facts.at(-1).code='private-EXAMPLE',
    p=>p.facts.at(-1).handle='private-EXAMPLE',p=>p.subjects[0].channel='private-EXAMPLE',
  ]) {
    const p=fresh();change(p);const r=run(p);
    assert.equal(r.status,1);assert.equal(r.stdout,'');assert.equal(r.stderr,'Invalid synthetic fixture. No report generated.\n');
  }
});
test('rejects duplicate aliases, missing scopes, contradictory revisions, wrong audience and wrong fact type', () => {
  for(const change of [
    p=>p.subjects[0].handles.push(40),p=>p.subjects[0].handles=[],p=>p.facts[0].handle=999,
    p=>p.facts.push({handle:70,revision:1,code:'checkout_failed'}),
    p=>p.facts[0].code='activation',p=>p.facts[0].code='expired',
    p=>p.facts[0].code='constructor',p=>p.facts[0].revision=-1,p=>p.subjects[0].handles=[0],
  ]) {
    const p=fresh();change(p);assert.throws(()=>summarizeSynthetic(p),/Invalid synthetic fixture/);
  }
});
test('zero and maximal accepted handles remain numeric; no per-person handles, labels or events are emitted', () => {
  const p = {format:example.format,subjects:[],facts:[]};
  for (const v of Object.values(summarizeSynthetic(p).counts)) assert.ok(Object.values(v).every(n=>n===0));
  p.subjects.push({kind:'order',channel:'direct',handles:[Number.MAX_SAFE_INTEGER]});
  p.facts.push({code:'payment_confirmed',handle:Number.MAX_SAFE_INTEGER,revision:1});
  const result=run(p); assert.equal(result.status,0); assert.ok(!result.stdout.includes(String(Number.MAX_SAFE_INTEGER)));
  const out=JSON.parse(result.stdout); assert.deepEqual(Object.keys(out).sort(),['counts','format']);
});
test('malformed, wrong version, over-budget and invalid UTF-8 CLI input produce no output or sensitive diagnostics', () => {
  for(const data of ['private-EXAMPLE','{}',JSON.stringify({...example,format:'other'}),' '.repeat(524289),Buffer.from([0xff,0xfe])]) {
    const r=run(data);assert.equal(r.status,1);assert.equal(r.stdout,'');assert.equal(r.stderr,'Invalid synthetic fixture. No report generated.\n');
  }
});
test('per-object, fact, and handle count budgets are independent of transport size', () => {
  const p = {format:example.format,subjects:[],facts:[]};
  assert.throws(()=>summarizeSynthetic({...p,subjects:Array(4097).fill(null)}));
  assert.throws(()=>summarizeSynthetic({...p,facts:Array(8193).fill(null)}));
  assert.throws(()=>summarizeSynthetic({...p,subjects:[{channel:'studio',kind:'order',handles:Array.from({length:8193},(_,i)=>i+1)}]}));
});
