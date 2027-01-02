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
// Compressed PNG scanline validation for NEW ordinary uploads. imageInfo
// remains a synchronous structural probe for existing local consumers.
// This validates the zlib stream, exact decoded scanline length and filter
// octets, not every PNG semantic (e.g. CRC or palette-index validity). It
// never buffers the decompressed image or transforms the stored original.
export async function validPngScanlines(bytes){
 const b=bytes instanceof Uint8Array?bytes:new Uint8Array(bytes),v=new DataView(b.buffer,b.byteOffset,b.byteLength);
 const code=o=>String.fromCharCode(...b.subarray(o,o+4));
 if(b.length<45||v.getUint32(0)!==0x89504e47||v.getUint32(4)!==0x0d0a1a0a||
    v.getUint32(8)!==13||code(12)!=='IHDR')return false;
 const width=v.getUint32(16),height=v.getUint32(20),depth=b[24],color=b[25],interlace=b[28];
 const validDepths={0:[1,2,4,8,16],2:[8,16],3:[1,2,4,8],4:[8,16],6:[8,16]};
 const channels={0:1,2:3,3:1,4:2,6:4};
 if(!width||!height||width>8192||height>8192||width*height>16_000_000||
    !validDepths[color]?.includes(depth)||b[26]!==0||b[27]!==0||![0,1].includes(interlace))return false;
 const bits=depth*channels[color];
 // The seven Adam7 passes each start fresh scanlines (including a filter
 // byte). Empty passes contribute no rows or bytes.
 const passes=(interlace===0?[[0,0,1,1]]:[[0,0,8,8],[4,0,8,8],[0,4,4,8],[2,0,4,4],[0,2,2,4],[1,0,2,2],[0,1,1,2]])
  .map(([x,y,dx,dy])=>{
   const w=width>x?Math.ceil((width-x)/dx):0,h=height>y?Math.ceil((height-y)/dy):0;
   return {rows:w&&h?h:0,rowBytes:Math.ceil(w*bits/8)};
  }).filter(p=>p.rows>0);
 const expected=passes.reduce((n,p)=>n+p.rows*(1+p.rowBytes),0);
 if(!Number.isSafeInteger(expected)||expected<1)return false;
 // Identify the consecutive IDAT interval without building an array of
 // attacker-sized chunk references. Skip ancillary chunks before/after.
 let first=-1,end=-1,closed=false,complete=false;
 for(let o=8;o+12<=b.length;){
  const n=v.getUint32(o),kind=code(o+4),next=o+12+n;if(n>b.length-o-12)return false;
  if(kind==='acTL')return false;
  if(kind==='IDAT'){
   if(closed)return false;
   if(first<0)first=o;end=next;
  }else if(first>=0)closed=true;
  if(kind==='IEND'){complete=n===0&&next===b.length;break;}
  o=next;
 }
 if(!complete||first<0||end<=first)return false;
 // Feed at most 4 KiB compressed bytes at a time so one transform cannot
 // inflate the entire uploaded stream into a single queued result. The
 // original bounded compressed request is the only complete image buffer.
 let cursor=first,start=0,stop=0;
 const compressed=new ReadableStream({
  pull(controller){
   while(start===stop){
    if(cursor===end){controller.close();return;}
    const n=v.getUint32(cursor);start=cursor+8;stop=start+n;cursor=stop+4;
   }
   const next=Math.min(stop,start+4096);
   controller.enqueue(b.subarray(start,next));start=next;
  }
 });
 let reader,completeRead=false;
 try{
  reader=compressed.pipeThrough(new DecompressionStream('deflate')).getReader();
  let seen=0,pass=0,row=0,remaining=0;
  for(;;){
   const {done,value}=await reader.read();
   if(done){completeRead=true;return seen===expected&&pass===passes.length&&remaining===0;}
   if(!(value instanceof Uint8Array)||value.byteLength>expected-seen)return false;
   seen+=value.byteLength;
   // Inspect only filter octets; skip the row payload without retaining it.
   // State naturally handles a filter/row split across stream reads.
   for(let i=0;i<value.length;){
    if(remaining===0){
     if(pass>=passes.length||value[i]>4)return false;
     i++;remaining=passes[pass].rowBytes;
    }
    const take=Math.min(remaining,value.length-i);i+=take;remaining-=take;
    if(remaining===0&&++row===passes[pass].rows){pass++;row=0;}
   }
  }
 }catch{return false;}
 finally{
  if(reader){
   if(!completeRead)await reader.cancel().catch(()=>{});
   reader.releaseLock();
  }
 }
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
