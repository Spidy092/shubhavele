// Offline only. Caller must keep both databases quiescent, hold reads closed
// and supply an independent archive outside the restore set. No route or
// readiness change. On interruption restart from zero; operations are idempotent.
import {suppressionPage,checkpoint,checkpointPage,reconcile} from './privacy.mjs';

export async function recoverGuestbook({source,archive,restored,now=Date.now(),pageSize=1000}){
  if(!source||!archive||!restored||new Set([source,archive,restored]).size!==3||
     !Number.isSafeInteger(now)||now<0)throw new Error('Distinct recovery stores and a valid time required');
  let cursor=0;
  for(;;){
    const page=await suppressionPage(source,cursor,pageSize);
    if(!page.ids.length)break;
    await checkpoint(archive,page.ids,now);
    cursor=page.after;
  }
  // Expired messages may not have a moderation event. Archive these too,
  // without purging the source or relying on an older snapshot's expiry.
  let seq=0;
  for(;;){
    const {results}=await source.prepare(
      'SELECT seq,id FROM gb_messages WHERE expires<=? AND seq>? ORDER BY seq LIMIT ?'
    ).bind(now,seq,pageSize).all();
    if(!results.length)break;
    await checkpoint(archive,results.map(row=>row.id),now);
    seq=results.at(-1).seq;
  }
  let expired=0,after=0;
  // Drain expiry first because reconcile itself can append archive rows.
  for(;;){
    const result=await reconcile(restored,[],now,archive);
    expired+=result.expired;
    if(!result.remaining)break;
    if(!result.expired)throw new Error('No recovery progress');
  }
  for(;;){
    const page=await checkpointPage(archive,after,pageSize);
    if(!page.ids.length)break;
    await reconcile(restored,page.ids,now,archive);
    after=page.after;
  }
  return {suppressionCursor:cursor,archiveCursor:after,expired};
}
