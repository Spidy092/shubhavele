import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';

const source = path => readFileSync(new URL(path,import.meta.url),'utf8');
const {Miniflare,convertV4MiniflareOptions}=await import(process.env.SHUBHAVELE_MINIFLARE_PATH
  ? pathToFileURL(process.env.SHUBHAVELE_MINIFLARE_PATH).href : 'miniflare');

test('local workerd: alias receipts survive independent Worker calls, rename, retirement and stale retry', async()=>{
  // Test-only dispatch. No reachable product route, remote D1 or provider.
  const worker=`
    import {configureAliasNamespace,changeAlias,resolveAlias} from './ledger.mjs';
    export default { async fetch(req,env){
      const {op,value}=await req.json();
      if(op==='configure') return Response.json(await configureAliasNamespace(env.DB,value));
      if(op==='resolve') return Response.json(await resolveAlias(env.DB,value.namespace,value.slug));
      return Response.json(await changeAlias(env.DB,value));
    }};`;
  const opts={cf:false,workers:[{name:'alias-rehearsal',compatibilityDate:'2026-12-01',
    modules:[{type:'ESModule',path:'worker.mjs',contents:worker},
      {type:'ESModule',path:'ledger.mjs',contents:source('../workers/application/hosting-alias-ledger.mjs')}],
    d1Databases:{DB:'fictional-hosting-only'}}]};
  const mf=new Miniflare(convertV4MiniflareOptions?convertV4MiniflareOptions(opts):opts);
  try{
    const db=await mf.getD1Database('DB','alias-rehearsal');
    const ddl=source('../tools/rehearsal/hosting-alias.sql').replace(/--[^\n]*/g,'');
    await db.batch(ddl.split(';').map(x=>x.trim()).filter(Boolean).map(x=>db.prepare(x)));
    async function call(op,value){
      const res=await mf.dispatchFetch('http://fixture.invalid/',{method:'POST',body:JSON.stringify({op,value})});
      assert.equal(res.status,200); return res.json();
    }
    const namespace='fixture',version='only-test',site='fictional-site-0001';
    const input={namespace,version,site,expectedRevision:0,request:'one',verb:'claim',slug:'first'};
    assert.deepEqual(await call('edit',input),{status:'not-applied'});
    await call('configure',{namespace,version,minLength:1,maxLength:63,rename:'redirect-to-current',
      retirement:'hold-no-reuse',syntax:'lowercase-ascii-label',reserved:['blocked']});
    const other={...input,site:'fictional-site-0002',request:'two'};
    const both=await Promise.all([call('edit',input),call('edit',other)]);
    assert.deepEqual(both.map(x=>x.status).sort(),['not-applied','recorded']);
    const winner=both[0].status==='recorded'?input:other;
    assert.deepEqual(await call('edit',winner),{status:'recorded',revision:1});
    const change={...winner,verb:'rename',request:'rename',expectedRevision:1,slug:'new'};
    assert.deepEqual(await call('edit',{...change,slug:'blocked'}),{status:'not-applied'});
    assert.deepEqual(await call('edit',change),{status:'recorded',revision:2});
    assert.deepEqual(await call('resolve',{namespace,slug:'first'}),{status:'redirect',slug:'new'});
    assert.deepEqual(await call('resolve',{namespace,slug:'new'}),{status:'canonical',site:winner.site});
    assert.deepEqual(await call('edit',{...winner,slug:undefined,verb:'retire',expectedRevision:2,request:'retire'}),
      {status:'recorded',revision:3});
    assert.deepEqual(await call('edit',change),{status:'recorded',revision:2});
    assert.deepEqual(await call('resolve',{namespace,slug:'first'}),{status:'unavailable'});
    assert.deepEqual(await call('resolve',{namespace,slug:'new'}),{status:'unavailable'});
  } finally {await mf.dispose();}
});
