// Participant-facing media is a private, low-resolution, sanitized PNG derivative only.
// We never serve the photographer's original file, filename path, or ancillary metadata.
export class MediaError extends Error { constructor(status,message){super(message);this.status=status} }
const fail=(code,msg)=>{throw new MediaError(code,msg)};
export async function readLimited(stream, max) {
 if(!stream) fail(400,'File required');
 const reader=stream.getReader(), chunks=[]; let length=0;
 try { for(;;){const {done,value}=await reader.read();if(done)break; length+=value.byteLength;
 if(length>max){await reader.cancel();fail(413,'File exceeds size limit')} chunks.push(value);}}
 finally{reader.releaseLock()}
 const out=new Uint8Array(length);let off=0;for(const c of chunks){out.set(c,off);off+=c.length}return out;
}
const table=Uint32Array.from({length:256},(_,v)=>{for(let i=0;i<8;i++)v=v&1?0xedb88320^(v>>>1):v>>>1;return v>>>0});
function crc(bytes){let v=0xffffffff;for(const b of bytes)v=table[(v^b)&255]^(v>>>8);return (v^0xffffffff)>>>0}
const enc=new TextEncoder(),dec=new TextDecoder(),signature=[137,80,78,71,13,10,26,10];
function chunk(name,data){const out=new Uint8Array(data.length+12),view=new DataView(out.buffer);view.setUint32(0,data.length);out.set(enc.encode(name),4);out.set(data,8);view.setUint32(out.length-4,crc(out.subarray(4,-4)));return out}
export const PROOF_MAX=4*1024*1024;
export async function proofPNG(request){
 if((request.headers.get('content-type')||'').split(';')[0]!=='image/png')fail(415,'Upload a PNG proof, not a camera original');
 if(Number(request.headers.get('content-length'))>PROOF_MAX)fail(413,'File exceeds size limit');
 const bytes=await readLimited(request.body,PROOF_MAX),view=new DataView(bytes.buffer);
 const bad=()=>fail(422,'Invalid proof. Use a noninterlaced RGB/RGBA PNG, up to 2048 pixels per side');
 if(signature.some((b,i)=>bytes[i]!==b))bad();
 let p=8,header,done=false,total=0,row,width,height,sawData=false,endedData=false,chunkCount=0;const ids=[];
 while(p+12<=bytes.length){if(++chunkCount>1024)bad();const n=view.getUint32(p);if(p+n+12>bytes.length)bad();
 const t=dec.decode(bytes.subarray(p+4,p+8)),data=bytes.subarray(p+8,p+8+n);
 if(!/^[A-Za-z]{4}$/.test(t)||view.getUint32(p+8+n)!==crc(bytes.subarray(p+4,p+8+n)))bad();
 if(!header&&t!=='IHDR')bad();
 if(t==='IHDR'){if(header||n!==13)bad();header=data;const h=new DataView(data.buffer,data.byteOffset);width=h.getUint32(0);height=h.getUint32(4);
 if(!width||!height||Math.max(width,height)>2048||width*height>2500000||data[8]!==8||![2,6].includes(data[9])||data[10]||data[11]||data[12])bad(); row=1+width*(data[9]===6?4:3);}
 else if(t==='IDAT'){if(endedData)bad();ids.push(data);total+=n;sawData=true;}
 else if(t==='IEND'){if(n||p+n+12!==bytes.length||!sawData)bad();done=true;break;}
 else { if(sawData)endedData=true; if(t[0]===t[0].toUpperCase() && t!=='PLTE')bad(); if(t==='acTL'||t==='fdAT'||t==='fcTL')bad(); }
 p+=n+12;
 }
 if(!done||!total)bad();
 try {
 const raw=await readLimited(new Blob(ids).stream().pipeThrough(new DecompressionStream('deflate')),row*height);
 if(raw.length!==row*height)bad();for(let i=0;i<raw.length;i+=row)if(raw[i]>4)bad();
 const compressed=new Uint8Array(await new Response(new Blob([raw]).stream().pipeThrough(new CompressionStream('deflate'))).arrayBuffer());
 return await new Blob([Uint8Array.from(signature),chunk('IHDR',header),chunk('IDAT',compressed),chunk('IEND',new Uint8Array())]).arrayBuffer();
 }catch(e){if(e instanceof MediaError&&e.status===413)bad();bad()}
}
