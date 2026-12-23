// Local synthetic notice queue. No communications adapter, address, message,
// guest URL, private price, artist notes or face record may enter this module.
const topics=new Set(['intake','proof','changes','approval','payment','publishing','expiry','handover','wrong-match','removal']);
const sensitiveTopic=t=>t==='wrong-match'||t==='removal';
const channels=new Set(['in-app-test','email-test','message-test']);
const pos=n=>Number.isSafeInteger(n)&&n>0;
const integer=n=>Number.isSafeInteger(n);
const keys=(value,expected)=>value&&Object.getPrototypeOf(value)===Object.prototype&&
 Object.keys(value).length===expected.length&&expected.every(k=>Object.hasOwn(value,k));
const ok=(body,status=200)=>({status,body});
const error=(status,msg)=>({status,body:{error:msg}});
const hidden=()=>error(404,'Not available');
const unavailable=()=>error(503,'Notice state unavailable. Check status before retrying.');
const conflict=()=>error(409,'State changed. Refresh the notice.');
const nochange=()=>ok({state:'nothing-due'});
export function createNoticeRehearsal({db,resolveIdentity,now=Date.now,reservationMs}={}){
 if(!db||typeof resolveIdentity!=='function'||!pos(reservationMs)||!Number.isSafeInteger(reservationMs)||db.prepare('PRAGMA foreign_keys').get().foreign_keys!==1)
  throw new TypeError('A private SQLite DB, trusted identity resolver and explicit reservation timeout are required');
 const sql=(s,...args)=>db.prepare(s).get(...args),run=(s,...args)=>db.prepare(s).run(...args);
 const scoped=(ctx,op,topic)=>!!sql('SELECT 1 FROM pn_actor WHERE studio=? AND project=? AND subject=? AND operation=? AND topic=? AND starts<=? AND ends>? AND revoked=0',
   ctx.studio,ctx.project,ctx.subject,op,topic,ctx.at,ctx.at);
 const event=(ctx,id)=>sql('SELECT revision,topic,active FROM pn_event WHERE studio=? AND project=? AND event=?',ctx.studio,ctx.project,id);
 function gate(ctx,row){
   if(row.queued_by!==undefined&&!scoped({...ctx,subject:row.queued_by},'notice.queue',row.topic))return 'initiator-removed';
   const source=event(ctx,row.event);
   if(!source||!source.active||source.revision!==row.revision||source.topic!==row.topic)return 'source-changed';
   if(!sql('SELECT 1 FROM pn_recipient WHERE studio=? AND project=? AND recipient=? AND topic=? AND channel=? AND starts<=? AND ends>? AND revoked=0',
     ctx.studio,ctx.project,row.recipient,row.topic,row.channel,ctx.at,ctx.at))return 'assignment-removed';
   if(sensitiveTopic(row.topic)&&!sql('SELECT 1 FROM pn_case_route WHERE studio=? AND project=? AND event=? AND revision=? AND recipient=? AND topic=? AND channel=? AND starts<=? AND ends>? AND revoked=0',
     ctx.studio,ctx.project,row.event,row.revision,row.recipient,row.topic,row.channel,ctx.at,ctx.at))return 'case-routing-removed';
   return null;
 }
 function record(ctx,id,from,to,reason){run('INSERT INTO pn_audit(id,from_state,to_state,actor,at,reason) VALUES(?,?,?,?,?,?)',id,from,to,ctx.subject,ctx.at,reason);}
 const lookup=(ctx,id)=>sql('SELECT * FROM pn_intent WHERE studio=? AND project=? AND id=?',ctx.studio,ctx.project,id);
 function view(row){return {id:row.id,topic:row.topic,channel:row.channel,revision:row.revision,state:row.state,attempt:row.attempt,reservation:row.reservation,
   providerDelivery:'not-tested',guestInvitationDelivery:'not-a-guest-invitation'};}
 async function op(request,operation,params,write,fn){
   if(!keys(request,['session','studio','project','topic',...params])||!pos(request.studio)||!pos(request.project)||!topics.has(request.topic))
     return error(422,'Invalid notice request');
   let user;try{user=await resolveIdentity(request.session);}catch{return unavailable()}
   if(user?.verified!==true||!pos(user.subject))return hidden();
   let tx=false;
   try{
     db.exec(write?'BEGIN IMMEDIATE':'BEGIN');tx=true;
     const at=now();if(!integer(at)||!integer(at+reservationMs))return unavailable();
     const ctx={studio:request.studio,project:request.project,subject:user.subject,at};
     if(!scoped(ctx,operation,request.topic))return hidden();
     const result=fn(ctx);
     if(write&&result.status<300){db.exec('COMMIT');tx=false;}
     return result;
   }catch{return unavailable();}finally{if(tx)db.exec('ROLLBACK');}
 }
 function byId(ctx,request){const row=pos(request.id)?lookup(ctx,request.id):null;return row?.topic===request.topic?row:null;}
 function suppress(ctx,row,reason){
   run("UPDATE pn_intent SET state='suppressed',worker=NULL,lease_until=NULL WHERE id=?",row.id);
   record(ctx,row.id,row.state,'suppressed',reason);
   return ok(view({...row,state:'suppressed'}));
 }
 return {
   queue(request){return op(request,'notice.queue',['event','revision','recipient','channel'],true,ctx=>{
     if(![request.event,request.revision,request.recipient].every(done=>pos(done))||!channels.has(request.channel))return error(422,'Invalid notice request');
     if(gate(ctx,request))return hidden();
     const existing=sql('SELECT * FROM pn_intent WHERE studio=? AND project=? AND event=? AND revision=? AND recipient=? AND topic=? AND channel=?',
       ctx.studio,ctx.project,request.event,request.revision,request.recipient,request.topic,request.channel);
     if(existing)return ok(view(existing));
     const id=Number(run(`INSERT INTO pn_intent(studio,project,event,revision,recipient,topic,channel,queued_by,queued_at,state,due_at)
       VALUES(?,?,?,?,?,?,?,?,?,'queued',?)`,ctx.studio,ctx.project,request.event,request.revision,request.recipient,request.topic,request.channel,ctx.subject,ctx.at,ctx.at).lastInsertRowid);
     record(ctx,id,null,'queued','create');return ok(view(lookup(ctx,id)),201);
   })},
   status(request){return op(request,'notice.status',['id'],false,ctx=>{const row=byId(ctx,request);return row?ok(view(row)):hidden()})},
   reserveDue(request){return op(request,'notice.dispatch',[],true,ctx=>{
     const row=sql(`SELECT * FROM pn_intent WHERE studio=? AND project=? AND topic=? AND
       ((state='queued' AND due_at<=?) OR (state='reserved' AND lease_until<=?))
       ORDER BY due_at,id LIMIT 1`,ctx.studio,ctx.project,request.topic,ctx.at,ctx.at);
     if(!row)return nochange();
     const deny=gate(ctx,row);if(deny)return suppress(ctx,row,deny);
     if(row.state==='reserved')record(ctx,row.id,'reserved','queued','release-unstarted');
     run("UPDATE pn_intent SET state='reserved',worker=?,lease_until=?,reservation=reservation+1 WHERE id=?",ctx.subject,ctx.at+reservationMs,row.id);
     record(ctx,row.id,'queued','reserved','reserve');return ok(view(lookup(ctx,row.id)));
   })},
   beginSyntheticAttempt(request){return op(request,'notice.dispatch',['id','attempt','reservation'],true,ctx=>{
     const row=byId(ctx,request);if(!row)return hidden();
     if(row.state!=='reserved'||row.worker!==ctx.subject||row.lease_until<=ctx.at||row.attempt!==request.attempt||row.reservation!==request.reservation)return conflict();
     const deny=gate(ctx,row);if(deny)return suppress(ctx,row,deny);
     // Once started, uncertainty is durable. No actual adapter is called.
     // Expiry of a reservation can never requeue an uncertain attempt.
     run("UPDATE pn_intent SET state='uncertain',attempt=attempt+1,lease_until=NULL,started_at=? WHERE id=?",ctx.at,row.id);
     record(ctx,row.id,'reserved','uncertain','begin-synthetic');return ok(view(lookup(ctx,row.id)));
   })},
   reconcile(request){return op(request,'notice.reconcile',['id','attempt'],true,ctx=>{
     const row=byId(ctx,request);if(!row)return hidden();
     if(row.attempt!==request.attempt)return conflict();
     if(row.state==='receipt-recorded'||row.state==='suppressed')return ok(view(row));
     if(row.state!=='uncertain')return conflict();
     const evidence=sql('SELECT * FROM pn_evidence WHERE id=? AND attempt=? AND observed_at<=?',row.id,row.attempt,ctx.at);
     if(!evidence)return ok(view(row)); // do not infer absence or automatically resend
     if(evidence.outcome==='recorded'){
       run("UPDATE pn_intent SET state='receipt-recorded',worker=NULL WHERE id=?",row.id);record(ctx,row.id,'uncertain','receipt-recorded','receipt-verified');
       return ok(view(lookup(ctx,row.id)));
     }
     const deny=gate(ctx,row);if(deny)return suppress(ctx,row,deny);
     run("UPDATE pn_intent SET state='queued',due_at=?,worker=NULL WHERE id=?",Math.max(ctx.at,evidence.retry_at),row.id);
     record(ctx,row.id,'uncertain','queued','verified-not-recorded');return ok(view(lookup(ctx,row.id)));
   })}
 };
}
