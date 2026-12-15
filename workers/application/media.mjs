export function imageInfo(bytes) {
 const b=bytes instanceof Uint8Array?bytes:new Uint8Array(bytes), v=new DataView(b.buffer,b.byteOffset,b.byteLength);
 const code=(off,n)=>String.fromCharCode(...b.subarray(off,off+n));
 const u24=o=>b[o]+256*b[o+1]+65536*b[o+2];
 if(b.length>=45 && v.getUint32(0)===0x89504e47 && v.getUint32(4)===0x0d0a1a0a && v.getUint32(8)===13 && code(12,4)==='IHDR'){
  let o=8, data=false;
  while(o+12<=b.length){ const n=v.getUint32(o), name=code(o+4,4); if(n>b.length-o-12)break;
   if(name==='acTL')return null;
   if(name==='IDAT')data=true;
   if(name==='IEND') return n===0&&o+12===b.length&&data?{mime:'image/png',ext:'png',width:v.getUint32(16),height:v.getUint32(20)}:null;
   o+=12+n;
  }
 }
 if(b.length>=24 && code(0,4)==='RIFF' && code(8,4)==='WEBP' && v.getUint32(4,true)===b.length-8){
  let o=12, dims=null, pixels=false;
  while(o+8<=b.length){const n=v.getUint32(o+4,true),name=code(o,4),p=o+8;if(n>b.length-p)return null;
   if(name==='ANIM'||name==='ANMF')return null;
   if(name==='VP8X' && n===10){if(b[p]&2)return null; dims={width:1+u24(p+4),height:1+u24(p+7)};}
   if(name==='VP8L'&&n>=5&&b[p]===0x2f){let x=v.getUint32(p+1,true);const d={width:1+(x&0x3fff),height:1+((x>>>14)&0x3fff)};dims??=d;pixels=true;}
   if(name==='VP8 '&&n>=10&&b[p+3]===157&&b[p+4]===1&&b[p+5]===42){const d={width:v.getUint16(p+6,true)&0x3fff,height:v.getUint16(p+8,true)&0x3fff};dims??=d;pixels=true;}
   o=p+n+(n&1);
  }
  if(o===b.length&&dims&&pixels)return {mime:'image/webp',ext:'webp',...dims};
 }
 if(b.length>=14&&b[0]===255&&b[1]===216&&b.at(-2)===255&&b.at(-1)===217){
  let o=2,dims=null;
  while(o+3<b.length&&b[o]===255){while(b[o]===255)o++; const marker=b[o++];if(o+1>=b.length)return null;const n=v.getUint16(o);
   if(n<2||o+n>b.length)return null;
   if([0xc0,0xc1,0xc2].includes(marker)&&n>=8)dims={height:v.getUint16(o+3),width:v.getUint16(o+5)};
   if(marker===0xda&&n>=6&&o+n+2<b.length)return dims?{mime:'image/jpeg',ext:'jpg',...dims}:null;
   o+=n;
  }
 }
 return null;
}
export async function boundedBody(request, limit){
 if(Number(request.headers.get('content-length'))>limit)return null;
 if(!request.body)return new Uint8Array();
 const chunks=[], reader=request.body.getReader(); let n=0;
 try{while(true){const {done,value}=await reader.read();if(done)break;n+=value.byteLength;if(n>limit){void reader.cancel();return null;}chunks.push(value);}}
 finally{reader.releaseLock();}
 const bytes=new Uint8Array(n);let pos=0;
 for(const c of chunks){bytes.set(c,pos);pos+=c.byteLength;}return bytes;
}
