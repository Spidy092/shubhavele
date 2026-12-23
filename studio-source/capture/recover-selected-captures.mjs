// Explicit local recovery only: no source discovery, file paths, camera
// permissions, upload, provider, or guest delivery. The controller must
// already authorize this scope, source references and completed file handles.
const scopeFields=['workspace','project','event'];
const fields=[...scopeFields,'device','function','source'];
const text=x=>typeof x==='string'&&x.length>0&&x.trim()===x&&!x.includes('\0');
const fail=code=>{throw Object.assign(new Error(code),{code});};
const sameScope=(a,b)=>scopeFields.every(k=>a?.[k]===b[k]);

// This error can only originate in an already-selected handle. A failed
// journal write is different and stops the batch because its outcome may be unknown.
class SelectedReadError extends Error {}
function guardedHandle(handle){
  const run=async (name,args)=>{
    try {return await handle[name](...args);}
    catch {throw new SelectedReadError();}
  };
  return {stat:(...args)=>run('stat',args),read:(...args)=>run('read',args)};
}

const knownSourceIssues=Object.freeze({
  SOURCE_VERSION_CONFLICT:['source-conflict','Reselect the original, or register an intentional edit as a new source version.'],
  CAPTURE_BYTES_CHANGED_DURING_READ:['source-changing','Wait for the producer to finish, then reselect the completed file.'],
  NOT_A_COMPLETED_NONEMPTY_FILE:['invalid-source','Select a readable, completed and nonempty file.'],
});
const queueHold='Preserve the selected originals. Reopen the local journal and retry this same selection; do not assume the last write failed.';
const preflightHold='The local journal is busy. Keep the selected originals. When the other local operation finishes, reopen the journal and retry the same selection.';

function preflightPause(journal,scope,budget){
  let report;
  try {report=journal.localDiskPreflight(scope,budget);}
  catch(e){
    // Native node:sqlite SQLITE_BUSY. No selected source was read or written
    // at this stage. Other errors (including a bad budget) remain errors.
    if(e?.code!=='ERR_SQLITE_ERROR'||e.errcode!==5)throw e;
    return {reason:'journal-preflight-locked',nextAction:preflightHold};
  }
  if(report?.kind!=='local-capture-disk-preflight'||!sameScope(report.scope,scope)||
     !['meets-requested-budget','budget-not-set','capacity-unknown','insufficient-local-space'].includes(report.status)||
     !text(report.nextAction))fail('LOCAL_RECOVERY_PREFLIGHT_UNAVAILABLE');
  return report.status==='meets-requested-budget'?null:{reason:report.status,nextAction:report.nextAction};
}

export async function recoverSelectedCaptures({journal,scope,selection,budget}={}){
  if(!scopeFields.every(k=>text(scope?.[k])))fail('INVALID_RECOVERY_SCOPE');
  const chosen=Object.freeze(Object.fromEntries(scopeFields.map(k=>[k,scope[k]])));
  if(!Array.isArray(selection)||selection.length<1||selection.length>500)fail('INVALID_RECOVERY_SELECTION');
  const items=[], seen=new Set();
  for(const item of selection){
    if(!sameScope(item?.ref,chosen))fail('RECOVERY_SCOPE_MISMATCH');
    if(!fields.every(k=>text(item.ref[k]))||typeof item.handle?.stat!=='function'||typeof item.handle?.read!=='function')
      fail('INVALID_RECOVERY_ITEM');
    const ref=Object.freeze(Object.fromEntries(fields.map(k=>[k,item.ref[k]])));
    const key=JSON.stringify(fields.map(k=>ref[k]));
    if(seen.has(key))fail('DUPLICATE_RECOVERY_REFERENCE');
    seen.add(key);
    items.push({ref,handle:guardedHandle(item.handle)});
  }

  const pause=preflightPause(journal,chosen,budget);
  const entries=[];
  let state=pause?'paused-local-recovery':'selection-recorded-locally';
  let stopReason=pause?.reason??null,stopAction=pause?.nextAction??null;
  for(const {ref,handle} of items){
    if(stopReason!==null){
      entries.push({ref,status:'not-attempted',sequence:null,nextAction:stopAction});
      continue;
    }
    try {
      const result=await journal.recordCompleted(ref,handle);
      if(!result||typeof result.inserted!=='boolean'||!Number.isSafeInteger(result.sequence)||result.sequence<1)
        fail('LOCAL_RECOVERY_WRITE_UNCONFIRMED');
      entries.push({ref,status:result.inserted?'recorded-local':'already-recorded',sequence:result.sequence,
        nextAction:'Keep the original. A local reference is not confirmation of upload.'});
    } catch (e) {
      const known=e instanceof SelectedReadError
        ? ['unreadable-source','Check the source access and reselect the same completed file.']
        : Object.hasOwn(knownSourceIssues,e?.code)?knownSourceIssues[e.code]:null;
      if(known){
        state='local-source-review-needed';
        entries.push({ref,status:known[0],sequence:null,nextAction:known[1]});
      }else{
        state='paused-local-recovery';
        stopReason='journal-write-unconfirmed';
        stopAction=queueHold;
        entries.push({ref,status:'journal-write-unconfirmed',sequence:null,nextAction:queueHold});
      }
    }
  }
  const counts={recorded:0,alreadyRecorded:0,needsReview:0,unconfirmed:0,notAttempted:0};
  for(const {status} of entries) {
    if(status==='recorded-local') counts.recorded++;
    else if(status==='already-recorded') counts.alreadyRecorded++;
    else if(status==='journal-write-unconfirmed') counts.unconfirmed++;
    else if(status==='not-attempted') counts.notAttempted++;
    else counts.needsReview++;
  }
  return {kind:'selected-local-recovery',scope:chosen,state,stopReason,counts,entries};
}
