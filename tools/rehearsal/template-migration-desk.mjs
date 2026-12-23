// OFFLINE synthetic migration. Not imported into any Worker, site or renderer.
// A separate, empty/private SQLite file is mandatory; no production DB binding accepted.
import {DatabaseSync} from 'node:sqlite';
import {closeSync, lstatSync, openSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {normalizeInvitation} from '../../workers/shared/invitations.mjs';
import {compatibleRevisionPins,resolveTemplateVersion} from '../../workers/application/template-version.mjs';

const APP_ID=0x53564d31,adapter='offline:naadu-v1-to-fixture-v2:1',v1='registered-v1',v2='synthetic-v2';
const idOK=/^[A-Za-z0-9_-]{1,80}$/;
const sig=text=>createHash('sha256').update(text).digest('hex');
const err=code=>{throw Object.assign(new Error(code),{code});};
function id(s){if(typeof s!=='string'||!idOK.test(s))err('invalid_private_reference');return s;}
function version(n){if(!Number.isSafeInteger(n)||n<1)err('invalid_revision');return n;}
function requireKeys(o,keys){if(!o||Array.isArray(o)||typeof o!=='object'||![Object.prototype,null].includes(Object.getPrototypeOf(o))||Object.keys(o).some(k=>!keys.includes(k)))err('unsupported_content_boundary');}
const display=['title','celebrants','description','coverImageAssetId','coverImageAlt'];
const event=['eventDate','eventTime','venue','address','mapUrl'];
function validateSource(data){
 requireKeys(data,['templateId','_versions','sections','ceremonies',...display,...event]);requireKeys(data._versions,['schema','template','renderer']);
 if(data.templateId!=='naadu'||!compatibleRevisionPins(data)||data._versions.schema!==1||data._versions.template!==1||data._versions.renderer!==1)err('source_pins_not_supported');
 if(resolveTemplateVersion('naadu',2)!==null)err('fixture_conflicts_with_registered_version');
 for(const s of data.sections??[]){requireKeys(s,['id','type','enabled','title','text','imageAssetId','imageAlt','images']);for(const a of s.images??[])requireKeys(a,['assetId','alt']);}
 for(const f of data.ceremonies??[])requireKeys(f,['id','enabled','title','date','time','timeZone','venue']);
 return normalizeInvitation(data,{templateId:'naadu'});
}
// JSON-shaped API, not a permissive object serializer. Absent and explicit null
// stay different; never silently drop undefined, holes, non-finite numbers or custom keys.
function jsonValue(value){
 if(value===null||['string','boolean'].includes(typeof value))return;
 if(typeof value==='number'&&Number.isFinite(value))return;
 if(Array.isArray(value)){if(Reflect.ownKeys(value).length!==value.length+1)err('non_json_input');
  for(let index=0;index<value.length;index++){const d=Object.getOwnPropertyDescriptor(value,String(index));if(!d?.enumerable||!Object.hasOwn(d,'value'))err('non_json_input');jsonValue(d.value);}return;}
 if(!value||typeof value!=='object'||![Object.prototype,null].includes(Object.getPrototypeOf(value)))err('non_json_input');
 for(const key of Reflect.ownKeys(value)){const desc=Object.getOwnPropertyDescriptor(value,key);if(typeof key!=='string'||!desc.enumerable||!Object.hasOwn(desc,'value'))err('non_json_input');jsonValue(desc.value);}
}
function encode(data){jsonValue(data);const text=JSON.stringify(data);if(Buffer.byteLength(text)>128*1024)err('fixture_too_large');validateSource(data);return text;}
function select(source,keys){return Object.fromEntries(keys.filter(k=>Object.hasOwn(source,k)).map(k=>[k,source[k]]));}
function compile(row){
 if(row.format!==v1)err('source_format_not_supported');const data=JSON.parse(row.payload),canon=validateSource(data);
 const target={format:adapter,template:'naadu',display:select(data,display),event:select(data,event),...select(data,['ceremonies'])};
 const before=[],after=[],losses=[];
 if(Object.hasOwn(data,'sections')){
  if(data.sections===null)target.blocks=null;
  else{target.blocks=[];data.sections.forEach((s,index)=>{const c=canon.sections[index],entry={index,type:c.type,visible:c.enabled};before.push(entry);
   if(c.type==='gallery'){losses.push({source:'sections['+index+']',type:'gallery',visible:c.enabled,recovery:'retained in source snapshot'});return;}
   // Keep original raw data, including omission; preserve v1's index-derived ID
   // separately so removal of an earlier unsupported gallery cannot renumber it.
   after.push(entry);target.blocks.push({stableId:c.id,sourcePosition:index,data:s});
  });}
 }
 const targetBytes=JSON.stringify(target),report={adapter,revision:row.revision,before,after,losses,
  changedGroups:['display','event'],status:'preview-only; target has no production renderer',entitlement:'not evaluated; no paid state is accessed'};
 const digest=sig(JSON.stringify([adapter,row.id,row.revision,sig(row.payload),sig(targetBytes),report]));
 return {targetBytes,report:{...report,planRef:digest}};
}
function transaction(db,fn){db.exec('BEGIN IMMEDIATE');try{const result=fn();db.exec('COMMIT');return result;}catch(e){db.exec('ROLLBACK');throw e;}}
const schema=`CREATE TABLE private_drafts(id TEXT PRIMARY KEY, revision INTEGER NOT NULL, format TEXT NOT NULL, payload TEXT NOT NULL);
CREATE TABLE private_migrations(op TEXT PRIMARY KEY, draft TEXT NOT NULL, kind TEXT NOT NULL, base_rev INTEGER NOT NULL, final_rev INTEGER NOT NULL,
 confirmation TEXT NOT NULL, saved_source TEXT, target_hash TEXT, parent_op TEXT, FOREIGN KEY(draft) REFERENCES private_drafts(id));
PRAGMA application_id=${APP_ID}; PRAGMA user_version=1;`;
export function openPrivateMigrationDesk({file=':memory:',reopen=false}={}){
 if(file===':memory:'&&reopen)err('cannot_reopen_memory');
 if(file!==':memory:'){
  if(typeof file!=='string')err('invalid_private_file');
  if(!reopen){const fd=openSync(file,'wx',0o600);closeSync(fd);}
  else {const stat=lstatSync(file);if(!stat.isFile()||(stat.mode&0o077)!==0)err('not_a_private_proof_file');
   const check=new DatabaseSync(file,{readOnly:true});try{if(check.prepare('PRAGMA application_id').get().application_id!==APP_ID||check.prepare('PRAGMA user_version').get().user_version!==1)err('not_a_private_proof_file');}finally{check.close();}}
 }
 const db=new DatabaseSync(file);try{db.exec('PRAGMA foreign_keys=ON;PRAGMA busy_timeout=800;');if(!reopen)transaction(db,()=>db.exec(schema));}catch(e){db.close();throw e;}
 const draft=idValue=>db.prepare('SELECT * FROM private_drafts WHERE id=?').get(id(idValue))||err('no_private_draft');
 const operation=op=>db.prepare('SELECT * FROM private_migrations WHERE op=?').get(id(op));
 function replay(prior,kind,d,rev,ref,parent,active){if(!prior)return null;
  if(prior.kind!==kind||prior.draft!==d||prior.base_rev!==rev||prior.confirmation!==ref||(prior.parent_op??null)!==parent)err('operation_reference_reused');
  return {replayed:true,recordedRevision:prior.final_rev,activeRevision:active};
 }
 function update(rec,format,bytes){const n=version(rec.revision+1),res=db.prepare('UPDATE private_drafts SET revision=?,format=?,payload=? WHERE id=? AND revision=?').run(n,format,bytes,rec.id,rec.revision);
  if(res.changes!==1)err('stale_private_draft');return n;}
 return Object.freeze({
  seed(d,data){const raw=encode(data);db.prepare('INSERT INTO private_drafts VALUES(?,1,?,?)').run(id(d),v1,raw);},
  read(d){const r=draft(d);return {id:r.id,revision:r.revision,format:r.format,payload:JSON.parse(r.payload)};},
  replaceSource(d,expected,data){const raw=encode(data);return transaction(db,()=>{const r=draft(d);if(r.format!==v1||r.revision!==version(expected))err('stale_private_draft');return update(r,v1,raw);});},
  plan(d){return compile(draft(d)).report;},
  apply({draftId,expectedRevision,planRef,opId}){
   id(draftId);id(opId);version(expectedRevision);if(typeof planRef!=='string'||!/^[0-9a-f]{64}$/.test(planRef))err('reviewed_plan_required');
   return transaction(db,()=>{const r=draft(draftId),prior=replay(operation(opId),'apply',draftId,expectedRevision,planRef,null,r.revision);if(prior)return prior;
    if(r.revision!==expectedRevision)err('stale_private_draft');const candidate=compile(r);if(candidate.report.planRef!==planRef)err('reviewed_plan_changed');
    const n=update(r,v2,candidate.targetBytes);db.prepare('INSERT INTO private_migrations VALUES(?,?,?,?,?,?,?,?,NULL)').run(opId,draftId,'apply',r.revision,n,planRef,r.payload,sig(candidate.targetBytes));
    return {replayed:false,recordedRevision:n,activeRevision:n};
   });
  },
  rollback({draftId,expectedRevision,appliedOp,opId}){
   id(draftId);id(opId);id(appliedOp);version(expectedRevision);
   return transaction(db,()=>{const r=draft(draftId),a=operation(appliedOp);if(a?.kind!=='apply'||a.draft!==draftId)err('unknown_private_migration');
    const prior=replay(operation(opId),'rollback',draftId,expectedRevision,a.confirmation,appliedOp,r.revision);if(prior)return prior;
    if(r.revision!==expectedRevision||a.final_rev!==r.revision||r.format!==v2||sig(r.payload)!==a.target_hash)err('rollback_would_replace_newer_work');
    // Validate the retained source against the originally reviewed plan as well
    // as the active target. Never 'restore' a valid-looking but corrupted backup.
    const recovery=compile({id:draftId,format:v1,revision:a.base_rev,payload:a.saved_source});
    if(recovery.report.planRef!==a.confirmation||sig(recovery.targetBytes)!==a.target_hash)err('invalid_recovery_backup');
    const n=update(r,v1,a.saved_source);
    db.prepare('INSERT INTO private_migrations VALUES(?,?,?,?,?,?,NULL,NULL,?)').run(opId,draftId,'rollback',r.revision,n,a.confirmation,appliedOp);
    return {replayed:false,recordedRevision:n,activeRevision:n};
   });
  },
  close(){db.close();}
 });
}
