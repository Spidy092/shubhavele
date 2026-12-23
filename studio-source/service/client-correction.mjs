// Non-shipping service. Local SQLite transaction, no listener, no real access assignment.
// Resolve verified identities separately; project fields must be granted in the DB.
import { normalizeInvitation } from '../../workers/shared/invitations.mjs';

// Supported scalar content types, NOT a permission matrix. Zero grants by default.
// No nested paths, template, styling, photos, links, billing, approval or guest credentials.
const supported = new Set(['title','description','celebrants','eventDate','eventTime','venue','address']);
const id = /^[A-Za-z0-9_:-]{1,120}$/u;
const pair = (a,b) => a < b ? -1 : a > b ? 1 : 0;
const plain = o => !!o && !Array.isArray(o) && Object.getPrototypeOf(o) === Object.prototype;
const obj = entries => Object.fromEntries(entries);
const reply = (status,body) => Response.json(body,{status,headers:{
  'cache-control':'private, no-store','x-content-type-options':'nosniff','referrer-policy':'no-referrer',
}});
const absent = () => reply(404,{error:'Not available'});
const invalid = () => reply(422,{error:'Check the correction fields and try again'});
const urlPath=/^\/__review\/([^/]+)\/([^/]+)\/([^/]+)\/corrections$/u;
const selectFields=`
 SELECT f.field FROM correction_field f JOIN correction_scope s
 ON (s.studio,s.project,s.invitation)=(f.studio,f.project,f.invitation)
 WHERE f.studio=? AND f.project=? AND f.invitation=? AND f.subject=?
 AND f.starts<=? AND ?<f.ends AND f.revoked IS NULL ORDER BY f.field`;
async function body(request) {
  if (request.headers.get('content-type')?.split(';')[0].trim()!=='application/json') return null;
  const reader=request.body?.getReader(); if(!reader) return null;
  const decoder=new TextDecoder('utf-8',{fatal:true});let text='',size=0;
  try {
    for (;;) {const {value,done}=await reader.read();if(done)break;
      if((size+=value.length)>16384){await reader.cancel();return null;}text+=decoder.decode(value,{stream:true});}
    return JSON.parse(text+decoder.decode());
  } catch {return null;} finally {reader.releaseLock();}
}
function parseInput(value) {
  if(!plain(value)||Object.keys(value).sort().join(',')!=='base,changes,requestKey'||!Number.isSafeInteger(value.base)||value.base<1||
    typeof value.requestKey!=='string'||!id.test(value.requestKey)||!plain(value.changes)) return null;
  const fields=Object.keys(value.changes).sort(pair);
  if(!fields.length||fields.length>supported.size||fields.some(k=>!supported.has(k)||typeof value.changes[k]!=='string'))return null;
  return {base:value.base,requestKey:value.requestKey,fields,changes:obj(fields.map(k=>[k,value.changes[k]]))};
}
export function createClientCorrections({db,identity,now=Date.now}) {
  if(!db||typeof identity!=='function')throw new Error('Local database and trusted identity resolver required');
  return { async fetch(request) {
    const parts=urlPath.exec(new URL(request.url).pathname);
    if(!parts||!parts.slice(1).every(v=>id.test(v)))return absent();
    const [studio,project,invitation]=parts.slice(1);
    if(!['GET','POST'].includes(request.method))return reply(405,{error:'Method not allowed'});
    const posting=request.method==='POST', value=posting?await body(request):null;
    // Recheck the trusted session after body ingestion, just before the authorization transaction.
    let actor;try {actor=await identity(request);}catch{return reply(503,{error:'Identity unavailable'});}
    if(actor?.verified!==true||typeof actor.subject!=='string'||!id.test(actor.subject))return absent();
    const args=[studio,project,invitation,actor.subject];
    let locked=false;
    try {
      db.exec(posting?'BEGIN IMMEDIATE':'BEGIN');locked=true;
      const stamp=now();
      const granted=db.prepare(selectFields).all(...args,stamp,stamp).map(x=>x.field).filter(f=>supported.has(f));
      // Check explicit current assignment every time, including before receipt replay.
      if(!granted.length)return absent();
      const row=db.prepare('SELECT template_id,draft,draft_version FROM invitations WHERE id=?').get(invitation);
      if(!row)return absent(); const raw=JSON.parse(row.draft);
      if(!posting)return reply(200,{revision:row.draft_version,fields:obj(granted.map(k=>[k,raw[k]??'']))});
      const op=parseInput(value); if(!op)return invalid();
      if(op.fields.some(k=>!granted.includes(k)))return absent();
      const serialized=JSON.stringify(op.changes);
      const previous=db.prepare('SELECT base,result,submitted FROM correction_receipt WHERE studio=? AND project=? AND invitation=? AND subject=? AND request_key=?').get(...args,op.requestKey);
      if(previous) return previous.base===op.base&&previous.submitted===serialized
        ? reply(200,{state:'draft',revision:previous.result,replay:true})
        : reply(409,{error:'This submission ID is already used. Review the current draft.'});
      if(op.base!==row.draft_version)return reply(409,{error:'The draft changed. Reload permitted fields and explicitly submit again.'});
      let candidate; try {candidate=normalizeInvitation({...raw,...op.changes},{templateId:row.template_id});}
      catch{return invalid();}
      // Only replace explicitly requested normalized fields. Keep other content, design
      // and versioned extensions exactly as recorded, including authenticated media refs.
      const next={...raw},before={},after={};
      for(const k of op.fields) {before[k]=raw[k]??null;after[k]=candidate[k];next[k]=candidate[k];}
      if(op.fields.every(k=>raw[k]===next[k]))return reply(422,{error:'No changes to save'});
      const write=db.prepare('UPDATE invitations SET draft=?,draft_version=draft_version+1,updated_at=? WHERE id=? AND draft_version=?');
      if(write.run(JSON.stringify(next),stamp,invitation,op.base).changes!==1)return reply(409,{error:'Reload the draft'});
      db.prepare('INSERT INTO correction_receipt(studio,project,invitation,subject,request_key,base,result,submitted,original,corrected,recorded) VALUES(?,?,?,?,?,?,?,?,?,?,?)')
        .run(...args,op.requestKey,op.base,op.base+1,serialized,JSON.stringify(before),JSON.stringify(after),stamp);
      db.exec('COMMIT');locked=false;
      return reply(200,{state:'draft',revision:op.base+1,replay:false});
    }catch{return reply(503,{error:'Correction not saved. Retry the same submission.'});}
    finally{if(locked)db.exec('ROLLBACK');}
  }};
}
