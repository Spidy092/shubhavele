import test from 'node:test';
import assert from 'node:assert/strict';
import {deflateSync} from 'node:zlib';
import {fileURLToPath} from 'node:url';
import {build} from 'esbuild';
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';

// Actual pinned production-source helper, isolated native Web Streams/R2-free
// Worker only. No user media, application route, provider, storage or egress.
const root=fileURLToPath(new URL('../',import.meta.url)),origin='https://localhost:8788';
const wrapper=`
import {validPngScanlines} from './workers/application/media.mjs';
export default {async fetch(req){
 const u=new URL(req.url);
 if(u.origin!=='https://localhost:8788'||u.pathname!=='/__fixture/png-scanlines'||u.search||req.method!=='POST')return new Response(null,{status:404});
 const bytes=new Uint8Array(await req.arrayBuffer());
 if(bytes.length>65536)return new Response(null,{status:413});
 return Response.json({valid:await validPngScanlines(bytes)});
}};`;
const crc32=data=>{let crc=0xffffffff;for(const byte of data){crc^=byte;for(let bit=0;bit<8;bit++)crc=(crc>>>1)^((crc&1)?0xedb88320:0);}return (crc^0xffffffff)>>>0;};
function chunk(type,payload){
 const name=Buffer.from(type),length=Buffer.alloc(4),crc=Buffer.alloc(4);
 length.writeUInt32BE(payload.length);crc.writeUInt32BE(crc32(Buffer.concat([name,payload])));
 return Buffer.concat([length,name,payload,crc]);
}
const signature=Buffer.from([137,80,78,71,13,10,26,10]),end=chunk('IEND',Buffer.alloc(0));
const ihdr=(w,h,interlace)=>{
 const b=Buffer.alloc(13);b.writeUInt32BE(w,0);b.writeUInt32BE(h,4);b[8]=8;b[9]=0;b[12]=interlace;
 return chunk('IHDR',b);
};
const rawRows=lengths=>Buffer.concat(lengths.map((n,i)=>{const r=Buffer.alloc(n);r[0]=i%5;return r;}));
const png=(w,h,compressed,{interlace=0,segmented=false}={})=>Buffer.concat([
 signature,ihdr(w,h,interlace),
 ...(segmented?[chunk('IDAT',compressed.subarray(0,1)),chunk('IDAT',Buffer.alloc(0)),chunk('IDAT',compressed.subarray(1,4)),chunk('IDAT',compressed.subarray(4))]:[chunk('IDAT',compressed)]),end
]);

test('native Workerd strict PNG stream accepts independent Adam7 and segmented data, rejects malformed or over-expansion',{timeout:60000},async t=>{
 const {outputFiles}=await build({stdin:{contents:wrapper,resolveDir:root},bundle:true,write:false,platform:'browser',format:'esm',conditions:['workerd','worker','module'],external:['node:*','cloudflare:*']});
 const outgoing=[];let runtime;
 t.after(async()=>{await runtime?.dispose();assert.deepEqual(outgoing,[]);});
 runtime=new Miniflare(convertV4MiniflareOptions({cf:false,workers:[
  {name:'helper',compatibilityDate:'2026-12-10',compatibilityFlags:['nodejs_compat'],modules:[{type:'ESModule',path:'helper.mjs',contents:outputFiles[0].text}],outboundService:'deny'},
  {name:'deny',modules:true,compatibilityDate:'2026-12-10',script:'export default {fetch(req,env){return env.RECORD.fetch(req)}}',
   serviceBindings:{RECORD(req){outgoing.push(new URL(req.url).hostname);return new Response(null,{status:502});}}}
 ]}));
 const worker=await runtime.getWorker('helper');
 const tiny=Buffer.from([0,127]),compressed=deflateSync(tiny);
 // Independent literal Adam7 pass row sizes for 5x5 gray8:
 // pass1=2, pass2=2, pass3=3, pass4=2+2, pass5=4,
 // pass6=3+3+3, pass7=6+6.
 const adam=deflateSync(rawRows([2,2,3,2,2,4,3,3,3,6,6]));
 const expanded=deflateSync(Buffer.alloc(8*1024*1024));
 assert.ok(expanded.length>4096&&expanded.length<65536);
 const cases=[
  ['valid tiny',png(1,1,compressed),true],
  ['valid segmented tiny',png(1,1,compressed,{segmented:true}),true],
  ['valid Adam7 segmented',png(5,5,adam,{interlace:1,segmented:true}),true],
  ['invalid filter',png(1,1,deflateSync(Buffer.from([5,127]))),false],
  ['bad compressed stream',png(1,1,Buffer.alloc(compressed.length)),false],
  ['truncated zlib checksum',png(1,1,compressed.subarray(0,-2)),false],
  ['trailing compressed data',png(1,1,Buffer.concat([compressed,Buffer.from([0,1])])),false],
  ['expanded stream exceeds exactly 2 declared scanline bytes',png(1,1,expanded),false],
  // Valid subsequent request proves earlier rejection/cancellation did not
  // poison the same native worker's next independent request.
  ['valid after rejected expansion',png(1,1,compressed,{segmented:true}),true],
 ];
 const observed=[];
 for(const [name,bytes,expected] of cases){
  assert.ok(bytes.length<65536,name);
  const response=await worker.fetch(origin+'/__fixture/png-scanlines',{method:'POST',headers:{'content-type':'image/png'},body:bytes});
  assert.equal(response.status,200,name);const result=await response.json();
  observed.push({name,compressedBodyBytes:bytes.length,expected,observed:result.valid});
  assert.deepEqual(result,{valid:expected},name);
 }
 assert.deepEqual(outgoing,[]);
 t.diagnostic('Exact current helper in native Workerd '+JSON.stringify(observed));
 t.diagnostic('Two-byte scanline declaration rejects a synthetic 2 MiB expansion, malformed/filter/truncated/trailing streams, and accepts independent legal segmented/Adam7 controls. No performance, memory benchmark, broader PNG semantics or production claim.');
});
