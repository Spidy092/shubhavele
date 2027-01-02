import {siteOrigin,siteSession} from '../../workers/application/site-test-context.mjs';
import {settings,siteStatus} from '../../workers/application/site-test-hosting.mjs';

const escape=value=>String(value).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
const page=(title,body,status=200)=>new Response(`<!doctype html><html lang="en"><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><title>${title} · Shubhavele</title>
<style>
*{box-sizing:border-box}body{max-width:44rem;margin:auto;padding:2rem 1rem;background:#faf7f3;color:#35252a;font:1rem/1.55 system-ui;overflow-wrap:anywhere}
form,article{margin:1rem 0;padding:1rem;background:white;border:1px solid #dccbc8;border-radius:12px}
article form{border:0;padding:0}label{display:block;margin:.75rem 0}a{color:#752039}
input,select,textarea,button{font:inherit;padding:.65rem;border:1px solid #866;border-radius:6px;max-width:100%}
input:not([type=checkbox]),textarea,select{display:block;width:100%}button{background:#752039;color:white;cursor:pointer;margin:.25rem}
input[type=checkbox]{width:1.2rem;height:1.2rem;vertical-align:middle}small{display:block}
</style><main><small>SHUBHAVELE · TEST SITE</small><h1>${title}</h1>${body}</main></html>`,
 {status,headers:{'Content-Type':'text/html; charset=utf-8'}});
const unavailable=()=>page('Page unavailable','This invitation or response option is unavailable.',404);
const conflict=()=>page('Check the latest version','This page changed. Return to the invitation and reopen this page before trying again.',409);
const invalid=()=>page('Check your response','Go back and check all required fields.',400);
export async function responses(req,env,id,manage){
 const db=env.DB,write=req.method==='POST';
 if(!write&&req.method!=='GET')return unavailable();
 if(write&&(req.headers.get('origin')!==siteOrigin||req.headers.get('content-type')?.split(';')[0]!=='application/x-www-form-urlencoded'))return new Response(null,{status:403});
 const user=(await siteSession(env,req))?.ownerId;
 if(manage&&!user)return new Response(null,{status:403});
 const row=await db.prepare('SELECT id,owner_id,public_id FROM invitations WHERE '+(manage?'id=? AND owner_id=?':'public_id=?'))
  .bind(...(manage?[id,user]:[id])).first();
 if(!row)return unavailable();
 const live=await siteStatus(env,row,row.owner_id);
 if(!live?.siteTestPath)return unavailable();
 const key=row.id,s=await settings(db,key)??{version:0,rsvp:0,guestbook:0};
 if(!manage&&!s.rsvp&&!s.guestbook)return unavailable();
 const options=await db.prepare('SELECT deadline,questions FROM site_rsvp_options WHERE invitation_id=?').bind(key).first();
 const questions=JSON.parse(options?.questions??'[]');
 const deadline=options?.deadline;
 const closed=deadline!=null&&Date.now()>=deadline;
 const deadlineText=deadline==null?'':new Date(deadline+19800000).toISOString().slice(0,16);
 const back='<a href="'+live.siteTestPath+'">Open guest invitation</a>';
 const start='<form method="post"><input type="hidden" name="version" value="'+s.version+'">';
 if(write){
  if(!user)return new Response(null,{status:403});
  if(!req.body||Number(req.headers.get('content-length'))>8192)return invalid();
  const reader=req.body.getReader(),bytes=new Uint8Array(8192);
  let length=0;
  for(;;){
   const {value,done}=await reader.read();
   if(done)break;
   if(length+value.byteLength>bytes.length){await reader.cancel();return invalid();}
   bytes.set(value,length);length+=value.byteLength;
  }
  const data=new URLSearchParams(new TextDecoder().decode(bytes.subarray(0,length)));
  const field=k=>data.getAll(k).length===1?data.get(k).trim():'';
  const kind=field('action');
  if(field('version')!==String(s.version))return conflict();
  let result;
  if(manage&&kind==='settings'){
   const flags=[Number(field('rsvp')==='on'),Number(field('guestbook')==='on')];
   const date=field('deadline');
   const until=date?Date.parse(date+':00+05:30'):null;
   if(date&&(!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(date)||!Number.isFinite(until)||
     new Date(until+19800000).toISOString().slice(0,16)!==date))return invalid();
   const prompts=[field('q0'),field('q1')].filter(Boolean);
   if(prompts.some(q=>q.length>100)||new Set(prompts).size!==prompts.length)return invalid();
   const update=s.version===0?
    db.prepare('INSERT OR IGNORE INTO site_response_settings VALUES (?,1,?,?)').bind(key,...flags):
    db.prepare('UPDATE site_response_settings SET version=version+1,rsvp=?,guestbook=? WHERE invitation_id=? AND version=?').bind(...flags,key,s.version);
   // The second statement runs only for the winner of the version check.
   [result]=await db.batch([update,db.prepare(`INSERT INTO site_rsvp_options(invitation_id,deadline,questions)
    SELECT ?,?,? WHERE changes()=1 ON CONFLICT(invitation_id) DO UPDATE
    SET deadline=excluded.deadline,questions=excluded.questions`).bind(key,until,JSON.stringify(prompts))]);
  }else if(manage&&s.guestbook&&['approved','hidden'].includes(kind)){
   result=await db.prepare(`UPDATE site_responses SET status=?,token=? WHERE invitation_id=? AND kind='guestbook' AND token=?
    AND EXISTS(SELECT 1 FROM site_response_settings WHERE invitation_id=? AND version=? AND guestbook=1)`)
    .bind(kind,crypto.randomUUID(),key,field('token'),key,s.version).run();
  }else if(!manage&&['rsvp','guestbook'].includes(kind)&&s[kind]){
   const name=field('name'),answer=field('answer'),book=kind==='guestbook';
   if(!book&&closed)return page('RSVP closed',back+'<p>The deadline has passed. Your previous response has not changed.</p>',409);
   const details=book?[]:questions.map((q,i)=>[q,field('answer'+i)]);
   const allowed=new Set(['action','answer','name','token','version',...(book?['consent']:questions.map((_,i)=>'answer'+i))]);
   if([...data.keys()].some(k=>!allowed.has(k)||data.getAll(k).length!==1)||details.some(([,a])=>a.length>160))return invalid();
   if(!name||name.length>80||!answer||answer.length>400||(!book&&!['Yes','No','Maybe'].includes(answer))||
      (book&&field('consent')!=='on')||/[\x00-\x08\x0b\x0c\x0e-\x1f]/.test(name+answer))return invalid();
   const nextToken=crypto.randomUUID();
   const save=db.prepare(`INSERT INTO site_responses(invitation_id,subject,kind,token,name,answer,status,updated_at)
    SELECT ?,?,?,?,?,?,?,? WHERE EXISTS(SELECT 1 FROM site_response_settings WHERE invitation_id=? AND version=? AND ${kind}=1)
    AND (? IS NULL OR unixepoch()*1000<?)
    AND (?='' OR EXISTS(SELECT 1 FROM site_responses WHERE invitation_id=? AND subject=? AND kind=? AND token=?))
    ON CONFLICT(invitation_id,subject,kind) DO UPDATE SET name=excluded.name,answer=excluded.answer,status=excluded.status,
    token=excluded.token,updated_at=excluded.updated_at WHERE site_responses.token=?`)
    .bind(key,user,kind,nextToken,name,answer,book?'pending':'private',Date.now(),key,s.version,
     book?null:deadline??null,book?null:deadline??null,field('token'),key,user,kind,field('token'),field('token'));
   if(book)result=await save.run();
   else [result]=await db.batch([save,db.prepare(`INSERT INTO site_rsvp_details(invitation_id,subject,token,details)
    SELECT ?,?,?,? WHERE EXISTS(SELECT 1 FROM site_responses WHERE invitation_id=? AND token=? AND kind='rsvp')
    ON CONFLICT(invitation_id,subject) DO UPDATE SET token=excluded.token,details=excluded.details`)
    .bind(key,user,nextToken,JSON.stringify(details),key,nextToken)]);
  }else return invalid();
  if(result.meta.changes!==1)return conflict();
  return new Response(null,{status:303,headers:{Location:new URL(req.url).pathname}});
 }
 if(manage){
  let body=back+start+'<p>Changes apply immediately to the guest link. Turning a feature off hides it and retains previous responses.</p>'+
   ['rsvp','guestbook'].map(k=>'<label><input type="checkbox" name="'+k+'" '+(s[k]?'checked':'')+'> '+(k==='rsvp'?'Collect private RSVPs':'Open moderated guestbook')+'</label>').join('')+
   '<label>RSVP deadline (India time, optional)<input type="datetime-local" name="deadline" value="'+deadlineText+'"></label>'+
   '<small>Leave blank to keep replies open. Use sample details only. Do not request sensitive information.</small>'+
   [0,1].map(i=>'<label>Optional RSVP question '+(i+1)+'<input maxlength="100" name="q'+i+'" value="'+escape(questions[i]??'')+'"></label>').join('')+
   '<button name="action" value="settings">Save settings</button></form>';
  if(s.rsvp){
   const {results}=await db.prepare("SELECT r.name,r.answer,d.details FROM site_responses r LEFT JOIN site_rsvp_details d ON d.invitation_id=r.invitation_id AND d.token=r.token WHERE r.invitation_id=? AND r.kind='rsvp' ORDER BY r.updated_at DESC").bind(key).all();
   body+='<h2>Private RSVPs</h2>'+['Yes','Maybe','No'].map(a=>a+' '+results.filter(r=>r.answer===a).length).join(' · ')+
    results.map(r=>'<p>'+escape(r.name)+' — '+escape(r.answer)+'</p>'+JSON.parse(r.details??'[]').map(([q,a])=>a?'<small>'+escape(q)+' — '+escape(a)+'</small>':'').join('')).join('');
  }
  if(s.guestbook){
   const {results}=await db.prepare("SELECT name,answer,token,status FROM site_responses WHERE invitation_id=? AND kind='guestbook' ORDER BY updated_at DESC").bind(key).all();
   body+='<h2>Guestbook review</h2>'+(results.map(r=>'<article><b>'+escape(r.name)+'</b> · '+escape(r.status)+'<p>'+escape(r.answer)+'</p>'+start+
    '<input type="hidden" name="token" value="'+escape(r.token)+'"><button name="action" value="approved">Approve</button><button name="action" value="hidden">Hide</button></form></article>').join('')||'No messages yet.');
  }
  return page('Guest responses',body);
 }
 let body=back+'<p>Use sample details only. This is a test invitation.</p>';
 if(!user)body+='<p><a href="/app/" target="_blank" rel="noopener">Sign in with a verified account</a>, then reload this page to respond.</p>';
 for(const kind of ['rsvp','guestbook']){
  if(!s[kind])continue;
  const book=kind==='guestbook';
  body+=book?'<h2>Guestbook</h2>':'<h2>RSVP</h2>';
  if(!book&&deadlineText)body+='<p>'+(closed?'RSVP closed':'Reply by')+' · '+deadlineText.replace('T',' ')+' IST</p>';
  if(user){
   const mine=await db.prepare('SELECT name,answer,token,status FROM site_responses WHERE invitation_id=? AND subject=? AND kind=?').bind(key,user,kind).first();
   if(!book&&closed){
    if(mine)body+='<p>Saved · '+escape(mine.answer)+'</p>';
    continue;
   }
   const prior=!book&&mine?await db.prepare('SELECT details FROM site_rsvp_details WHERE invitation_id=? AND subject=? AND token=?').bind(key,user,mine.token).first():null;
   const values=new Map(JSON.parse(prior?.details??'[]'));
   body+=start+(mine?'<p>Saved · '+escape(book?mine.status:mine.answer)+'</p>':'')+
    '<input type="hidden" name="token" value="'+escape(mine?.token??'')+'"><label>Your name<input required maxlength="80" name="name" value="'+escape(mine?.name??'')+'"></label>'+
    (book?'<label>Message<textarea required name="answer" maxlength="400">'+escape(mine?.answer??'')+'</textarea></label><label><input type="checkbox" required name="consent"> Anyone with the link may see my name and message after approval.</label>':
     '<label>Will you attend?<select required name="answer"><option value="">Choose one</option>'+['Yes','Maybe','No'].map(a=>'<option '+(a===mine?.answer?'selected':'')+'>'+a+'</option>').join('')+'</select></label><small>Only you and the invitation owner can see your reply.</small>')+
    (book?'':questions.map((q,i)=>'<label>'+escape(q)+' (optional)<input name="answer'+i+'" maxlength="160" value="'+escape(values.get(q)??'')+'"></label>').join(''))+
    '<button name="action" value="'+kind+'">'+(book?'Send for review':'Save RSVP')+'</button></form>';
  }
  if(book){
   const {results}=await db.prepare("SELECT name,answer FROM site_responses WHERE invitation_id=? AND kind='guestbook' AND status='approved' ORDER BY updated_at DESC LIMIT 100").bind(key).all();
   body+=results.map(r=>'<article><b>'+escape(r.name)+'</b><p>'+escape(r.answer)+'</p></article>').join('')||'<p>No approved messages yet.</p>';
  }
 }
 return page('Guest responses',body);
}
