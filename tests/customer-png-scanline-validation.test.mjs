import test from 'node:test';
import assert from 'node:assert/strict';
import {deflateSync} from 'node:zlib';
import {imageInfo,validPngScanlines} from '../workers/application/media.mjs';

// Independent exact synthetic PNG framing; no filesystem photos or payload
// transformation. Native upload integration is the separate frozen red test.
function crc32(data){
 let crc=0xffffffff;for(const byte of data){crc^=byte;for(let bit=0;bit<8;bit++)crc=(crc>>>1)^((crc&1)?0xedb88320:0);}
 return (crc^0xffffffff)>>>0;
}
function chunk(type,bytes){
 const name=Buffer.from(type),length=Buffer.alloc(4),crc=Buffer.alloc(4);
 length.writeUInt32BE(bytes.length);crc.writeUInt32BE(crc32(Buffer.concat([name,bytes])));
 return Buffer.concat([length,name,bytes,crc]);
}
const sig=Buffer.from([137,80,78,71,13,10,26,10]);
const ihdr=(width,height,depth,color,interlace=0)=>{
 const bytes=Buffer.alloc(13);bytes.writeUInt32BE(width,0);bytes.writeUInt32BE(height,4);bytes[8]=depth;bytes[9]=color;bytes[12]=interlace;return chunk('IHDR',bytes);
};
const iend=chunk('IEND',Buffer.alloc(0));
const idat=bytes=>chunk('IDAT',bytes);
const rawRows=lengths=>Buffer.concat(lengths.map((n,i)=>{const bytes=Buffer.alloc(n);bytes[0]=i%5;return bytes;}));
const png=(dimensions,raw,{compressed=deflateSync(raw),split=false,extras=[]}={})=>Buffer.concat([sig,ihdr(...dimensions),...extras,
 ...(split?[idat(compressed.subarray(0,1)),idat(Buffer.alloc(0)),idat(compressed.subarray(1,4)),idat(compressed.subarray(4))]:[idat(compressed)]),iend]);

test('legal byte depths, colors, Adam7 and contiguous split-IDAT remain supported',async()=>{
 const rows=[
  // RGB, RGBA 8 and 16, gray-alpha, grayscale packed and 16-bit, indexed.
  {dims:[5,3,8,2],lengths:[16,16,16]},
  {dims:[3,2,8,6],lengths:[13,13]},
  {dims:[3,2,16,6],lengths:[25,25]},
  {dims:[3,2,8,4],lengths:[7,7]},
  {dims:[9,2,1,0],lengths:[3,3]},
  {dims:[5,2,2,0],lengths:[3,3]},
  {dims:[3,2,16,0],lengths:[7,7]},
  {dims:[9,2,1,3],lengths:[3,3],extras:[chunk('PLTE',Buffer.from([0,0,0,255,255,255]))]},
  {dims:[5,2,4,3],lengths:[4,4],extras:[chunk('PLTE',Buffer.from([0,0,0,255,255,255]))]},
  // Independently enumerated Adam7 pass rows for a 5x5 grayscale raster:
  // pass1=2, pass2=2, pass3=3, pass4=2+2, pass5=4,
  // pass6=3+3+3, pass7=6+6. Tiny 1x1 has empty later passes.
  {dims:[5,5,8,0,1],lengths:[2,2,3,2,2,4,3,3,3,6,6]},
  {dims:[1,1,16,6,1],lengths:[9]},
 ];
 for(const {dims,lengths,extras} of rows){
  for(const split of [false,true]){
   const bytes=png(dims,rawRows(lengths),{split,extras});
   assert.deepEqual(imageInfo(bytes),{mime:'image/png',ext:'png',width:dims[0],height:dims[1]});
   assert.equal(await validPngScanlines(bytes),true,JSON.stringify({dims,split}));
  }
 }
});

test('bounded scanline decoder rejects invalid/truncated/extra streams and incorrect scanline length/filter',async()=>{
 const dims=[3,2,8,2],raw=rawRows([10,10]),compressed=deflateSync(raw);
 const badFilter=Buffer.from(raw);badFilter[10]=5;
 const cases=[
  ['invalid zlib',png(dims,raw,{compressed:Buffer.alloc(compressed.length)})],
  ['truncated zlib',png(dims,raw,{compressed:compressed.subarray(0,-2)})],
  ['trailing compressed bytes',png(dims,raw,{compressed:Buffer.concat([compressed,Buffer.from([0,1])])})],
  ['extra decompressed byte',png(dims,Buffer.concat([raw,Buffer.alloc(1)]))],
  ['short decompressed row',png(dims,raw.subarray(0,-1))],
  ['invalid filter octet',png(dims,badFilter)],
  ['wrong Adam7 scanlines',png([5,5,8,0,1],rawRows([6,6,6,6,6]))],
  ['illegal color depth',png([3,2,4,2],raw)],
  ['unknown interlace',png([3,2,8,2,2],raw)],
  ['over dimension',png([8193,1,8,0],raw)],
  ['over pixels',png([8192,8192,8,0],raw)],
  // Small declared output; real much larger stream must fail at the
  // bounded reader without constructing a complete expanded raster.
  ['expanded data exceeds declared scanlines',png([1,1,8,0],Buffer.alloc(2*1024*1024))],
  ['non-contiguous IDAT',Buffer.concat([sig,ihdr(...dims),idat(compressed.subarray(0,4)),chunk('tEXt',Buffer.from('key\0value')),idat(compressed.subarray(4)),iend])],
 ];
 for(const [name,bytes] of cases)assert.equal(await validPngScanlines(bytes),false,name);
 // Preserve historical sync probe API; its deliberately structural result
 // alone does not establish pixel validity or upload eligibility.
 assert.deepEqual(imageInfo(cases[0][1]),{mime:'image/png',ext:'png',width:3,height:2});
});
