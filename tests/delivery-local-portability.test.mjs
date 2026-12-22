import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { test } from 'node:test';
import delivery from '../workers/delivery/index.mjs';

const digest = bytes => createHash('sha256').update(bytes).digest('hex');
const live='port-live-abcdef01', withdrawn='port-retired-abcdef01', draft='port-private-abcdef01';
const key = id => 'live/'+id+'/index.html';
const content = Buffer.from('<!doctype html><title>Synthetic portability</title>');
const fakeRow = (bytes,customMetadata) => ({bytes,customMetadata});

function memoryStore(rows) {
  return {
    async get(name) {
      const row=rows.get(name);
      return row ? {
        body:new Response(Buffer.from(row.bytes)).body,
        customMetadata:{...row.customMetadata},
        httpEtag:'"'+digest(row.bytes)+'"',
      } : null;
    },
  };
}

test('LP-59 subset: public delivery read switch/back preserves bytes, route and existing denial markers', async () => {
  const snapshot=new Map([
    [key(live),fakeRow(content,{kind:'live',publicId:live,generation:'3'})],
    [key(withdrawn),fakeRow(Buffer.from(''),{kind:'tombstone',publicId:withdrawn,generation:'4'})],
    ['private-fixture/'+draft,fakeRow(Buffer.from('DRAFT ONLY'),{kind:'draft',publicId:draft,generation:'1'})],
  ]);
  // Synthetic, immutable-at-copy byte and metadata roundtrip; these are not R2/S3 services.
  const copy=new Map([...snapshot].map(([name,row])=>[name,{
    bytes:Buffer.from(row.bytes),customMetadata:structuredClone(row.customMetadata),
  }]));
  assert.equal(copy.size,snapshot.size);
  for(const [name,row] of snapshot){
    assert.equal(digest(copy.get(name).bytes),digest(row.bytes));
    assert.deepEqual(copy.get(name).customMetadata,row.customMetadata);
  }

  const source=memoryStore(snapshot),alternate=memoryStore(copy);
  const request=(id,init)=>new Request('https://portability.example.test/i/'+id,init);
  for(const PUBLISHED_HTML of [source,alternate,source]){
    const env={PUBLISHED_HTML};
    const visible=await delivery.fetch(request(live),env);
    assert.equal(visible.status,200);
    assert.equal(digest(Buffer.from(await visible.arrayBuffer())),digest(content));
    for(const id of [withdrawn,draft]){
      const denied=await delivery.fetch(request(id,{headers:{'If-None-Match':'*'}}),env);
      assert.equal(denied.status,404);
      assert.match(denied.headers.get('cache-control'),/no-store/);
      assert.equal(await denied.text(),'Invitation not found.');
    }
  }
});
