// Trusted private controller: independently re-read a committed local gateway
// original, not a proof, uncommitted file, client filename or gateway ACK.
import {DatabaseSync} from 'node:sqlite';
import {constants,open} from 'node:fs/promises';
import {createHash} from 'node:crypto';
const sk=['workspace','project','event'],keys=[...sk,'device','function','source'];
const clean=x=>typeof x==='string'&&x.length>0&&x.length<=256&&x===x.trim()&&!x.includes('\0');
const hex=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
const pos=x=>Number.isSafeInteger(x)&&x>0;
const pick=(o,k)=>Object.freeze(Object.fromEntries(k.map(f=>[f,o?.[f]])));
const eq=(a,b,k)=>!!a&&!!b&&k.every(f=>a[f]===b[f]);
const sha=x=>createHash('sha256').update(x).digest('hex');
const token=x=>typeof x==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(x);
export function openVerifiedLocalOriginalSource({gatewayDb,privateRoot,authorize,maxBytes}){
 if(typeof authorize!=='function'||!pos(maxBytes)||maxBytes>32*1024*1024)throw TypeError('explicit local byte limit and authority required');
 if(process.platform!=='linux'||!constants.O_NOFOLLOW||!constants.O_DIRECTORY)throw TypeError('qualified local private filesystem required');
 const db=new DatabaseSync(gatewayDb,{readOnly:true});
 const query=db.prepare("SELECT * FROM intake WHERE workspace=? AND project=? AND event=? AND device=? AND function=? AND source=? AND state='committed'");
 const permit=(actor,ref)=>keys.every(f=>clean(ref?.[f]))&&(()=>{try{return authorize(actor,ref,'source-original')===true}catch{return false}})();
 async function anchored(path,directory){
  const handle=await open(path,constants.O_RDONLY|constants.O_NOFOLLOW|(directory?constants.O_DIRECTORY:constants.O_NONBLOCK));
  try{const st=await handle.stat();if((directory?!st.isDirectory():!st.isFile()||st.nlink!==1)||st.uid!==process.getuid()||(st.mode&0o077))throw Error('private file required');return {handle,st};}
  catch(e){await handle.close();throw e;}
 }
 async function readBound(path,expected,max){
  const {handle,st}=await anchored(path,false);
  try{
   if(!pos(st.size)||st.size>max||expected!==null&&st.size!==expected)throw Error('invalid source size');
   const before=await handle.stat({bigint:true});if(before.size!==BigInt(st.size))throw Error('changed source');
   const data=Buffer.alloc(st.size);let read=0;
   while(read<data.length){const n=(await handle.read(data,read,data.length-read,read)).bytesRead;if(!n)throw Error('unreadable');read+=n;}
   const after=await handle.stat({bigint:true});
   // Hash is verified against the independently committed source receipt.
   if(['dev','ino','size','mtimeNs','ctimeNs'].some(k=>after[k]!==before[k]))throw Error('changed source');
   return data;
  }finally{await handle.close();}
 }
 return {
  async read(actor,r){
   if(!permit(actor,r))return null;const ref=pick(r,keys);let root,dir;
   try{
    const row=query.get(...keys.map(f=>ref[f]));if(!row||!hex(row.hash)||!hex(row.object)||!token(row.reservation)||!clean(row.version)||!pos(row.bytes)||row.bytes>maxBytes)return null;
    const expected=sha(JSON.stringify([...sk.map(f=>ref[f]),row.reservation]));if(row.object!==expected)return null;
    root=(await anchored(privateRoot,true)).handle;
    dir=(await anchored('/proc/self/fd/'+root.fd+'/'+row.object,true)).handle;
    const base='/proc/self/fd/'+dir.fd+'/';
    const receipt=JSON.parse(await readBound(base+'receipt.json',null,8192));
    if(receipt.state!=='stored'||!eq(row,receipt,[...keys,'hash','bytes','reservation','object','version']))return null;
    if(!permit(actor,ref))return null;const bytes=await readBound(base+'original',row.bytes,maxBytes);
    if(sha(bytes)!==row.hash||!permit(actor,ref)||!eq(row,query.get(...keys.map(f=>ref[f])),[...keys,'hash','bytes','reservation','object','version']))return null;
    return {receipt:Object.freeze({...ref,state:'committed',hash:row.hash,bytes:row.bytes,object:row.object,version:row.version,reservation:row.reservation}),body:bytes};
   }catch{return null;}finally{await dir?.close();await root?.close();}
  },close:()=>db.close()
 };
}
