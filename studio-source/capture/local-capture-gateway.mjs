// Private local filesystem implementation of a transfer sink. No sockets, public
// routes or guest access. Immutable completed directories contain bytes + receipt.
import {createHash} from 'node:crypto';
import {renameSync} from 'node:fs';
import {mkdir,mkdtemp,open,readFile,rename,rm,stat} from 'node:fs/promises';
import {join} from 'node:path';
import {CaptureCapacity} from './local-capacity.mjs';
const scoped=['workspace','project','event'], identity=['device','function','source','bytes','hash'];
const pick=(o,ks)=>Object.fromEntries(ks.map(k=>[k,o?.[k]]));
const keep=status=>({status,localAction:'keep-original'});
const tokenOk=t=>typeof t==='string'&&/^[a-f0-9-]{36}$/.test(t);
const name=(s,t)=>createHash('sha256').update(JSON.stringify([...scoped.map(k=>s[k]),t])).digest('hex');
const same=(a,b,ks)=>ks.every(k=>a?.[k]===b?.[k]);
const fileHash=async path=>{
 const h=createHash('sha256');const f=await open(path,'r');
 try{for await(const chunk of f.createReadStream({autoClose:false}))h.update(chunk);return h.digest('hex');}
 finally{await f.close();}
};
async function flushDirectory(path){const d=await open(path,'r');try{await d.sync();}finally{await d.close();}}

// On Linux local filesystems which provide atomic directory rename + directory fsync.
// Root and ledger must be securely provisioned service-private, never supplied by guests.
export async function openLocalCaptureGateway({root,file,authorize,allowance,guardOriginalInstall}) {
 if(guardOriginalInstall!==undefined && typeof guardOriginalInstall!=='function')throw TypeError('invalid original install guard');
 await mkdir(root,{recursive:true,mode:0o700});
 const observed=new Map();
 const q=new CaptureCapacity({file,authorize,allowance,verifyOutcome:(s,t)=>observed.get(name(s,t))});
 async function recover(actor,scope,reservation) {
   if(!tokenOk(reservation)||!q.permitted(actor,scope,'reconcile'))return keep('not-available');
   const key=name(scope,reservation),dest=join(root,key);let receipt;
   try {
     const f=join(dest,'receipt.json');if((await stat(f)).size>8192)return keep('unconfirmed');
     receipt=JSON.parse(await readFile(f,'utf8'));
     if(!same(scope,receipt,scoped)||receipt.reservation!==reservation) return keep('unconfirmed');
     if(receipt.state==='stored') {
       const b=join(dest,'original');if((await stat(b)).size!==receipt.bytes||await fileHash(b)!==receipt.hash)return keep('unconfirmed');
     } else if(receipt.state!=='absent'||receipt.writerFenced!==true)return keep('unconfirmed');
   } catch {return keep('unconfirmed');}
   observed.set(key,receipt);
   try{return q.reconcile(actor,scope,reservation);}finally{observed.delete(key);}
 }
 // Both accepted data and fenced absence use the SAME exclusive immutable
 // destination. An existing directory is nonempty, so rename cannot replace it.
 async function install(tmp,dest,receipt,gate) {
   const f=await open(join(tmp,'receipt.json'),'wx',0o600);
   try{await f.writeFile(JSON.stringify(receipt));await f.sync();}finally{await f.close();}
   await flushDirectory(tmp);
   if(!gate)await rename(tmp,dest);
   else{
     // Serialize the single private rename with the trusted local grant ledger.
     let open=true,moved=false;
     try{if(gate(()=>{if(!open||moved)throw Error('closed-commit');renameSync(tmp,dest);moved=true;})!==true||!moved)throw Error('denied');}
     finally{open=false;}
   }
   await flushDirectory(root);
 }
 async function transfer(actor,scope,input,openSource) {
   const s=Object.freeze(pick(scope,scoped)), item=Object.freeze(pick(input,identity));
   const admission=q.reserve(actor,s,item);if(admission.status!=='reserved')return admission;
   const {reservation}=admission;
   const permit=q.start(actor,s,reservation);
   if(permit.status!=='send-once')return {...permit,reservation};
   const id=name(s,reservation),dest=join(root,id),meta={...s,...item,reservation};
   let tmp,f,claimed=false,integrity=false;
   try{
     tmp=await mkdtemp(join(root,'.uncommitted-'));f=await open(join(tmp,'original'),'wx',0o600);
     const hash=createHash('sha256');let received=0;
     for await(const chunk of await openSource()) {
       if(!(chunk instanceof Uint8Array)||chunk.length>item.bytes-received){integrity=true;throw Error('invalid-source');}
       let pos=0;
       while(pos<chunk.length){const n=(await f.write(chunk,pos,chunk.length-pos)).bytesWritten;if(!n)throw Error('write-incomplete');pos+=n;}
       hash.update(chunk);received+=chunk.length;
     }
     if(received!==item.bytes || hash.digest('hex')!==item.hash){integrity=true;throw Error('invalid-source');}
     await f.sync();await f.close();f=null;
     await install(tmp,dest,{...meta,state:'stored',object:id,version:'1'},
       guardOriginalInstall?commit=>guardOriginalInstall(actor,s,item,commit):undefined);claimed=true;
   } catch {
     try{await f?.close();}catch{}
     q.markUncertain(actor,s,reservation);
     // Do not release for IO/network uncertainty. For a DEFINITE content mismatch,
     // atomically fence this writer before advertising absence. Never write a
     // zero-byte object for a bad file. No caller-owned source object is removed.
     if(integrity){
       let fence;
       try{fence=await mkdtemp(join(root,'.fence-'));await install(fence,dest,{...meta,state:'absent',writerFenced:true});}
       catch{}finally{if(fence)await rm(fence,{recursive:true,force:true});}
     }
   } finally { if(tmp&&!claimed)await rm(tmp,{recursive:true,force:true}); }
   const result=await recover(actor,s,reservation);
   return {...result,reservation};
 }
 async function fenceInterrupted(actor,scope,reservation) {
   if(!tokenOk(reservation)||!q.permitted(actor,scope,'reconcile'))return keep('not-available');
   const row=q.row(scope,reservation); if(!row)return keep('not-available');
   if(row.state==='committed'||row.state==='released')return keep(row.state);
   const dest=join(root,name(scope,reservation));let fence;
   try {
     fence=await mkdtemp(join(root,'.fence-'));
     await install(fence,dest,{...pick(row,[...scoped,...identity]),reservation,state:'absent',writerFenced:true});
   } catch {} finally{if(fence)await rm(fence,{recursive:true,force:true});}
   return recover(actor,scope,reservation);
 }
 return {transfer,recover,fenceInterrupted,inspect:(a,s)=>q.inspect(a,s),close:()=>q.close()};
}
