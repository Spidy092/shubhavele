// Native owner control workbench. Scope, session proof and audit remain in the reviewed
// same-D1 modules. This router is reachable exclusively through the native admin branch.
import {getIdentity,resolveNativeOperatorAssurance} from './auth.mjs';
import {handleNativeSupportCase,nativeSupportEnabled,validSupportTransition} from './support-case.mjs';
import {handleNativeTemplateReview,nativeTemplateReviewEnabled} from './template-lifecycle-review.mjs';

const ORIGIN='https://shubhavele.life', HUB='/admin/tools/', SUPPORT='/admin/support/', TEMPLATE='/admin/template-reviews/';
const CASE_API='/api/super-admin/support/cases/', TEMPLATE_API='/api/super-admin/template-reviews/', SUPPORT_HISTORY=SUPPORT+'history', TEMPLATE_HISTORY=TEMPLATE+'history';
const ID=/^[A-Za-z0-9_-]{1,128}$/;
const safeId=x=>typeof x==='string'&&ID.test(x);
const escape=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const headers={'Content-Type':'text/html; charset=utf-8','Cache-Control':'private, no-store, max-age=0','X-Robots-Tag':'noindex,nofollow,noarchive','X-Content-Type-Options':'nosniff','Referrer-Policy':'same-origin','Content-Security-Policy':"default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'"};
const styles=`:root{--paper:#fcf6ec;--ink:#4c1f2e;--muted:#6e4b56;--line:#ddccbc;--panel:#fff;--accent:#7a2335;--tint:#f7e7dc}
*{box-sizing:border-box}body{margin:0;background:var(--paper);color:var(--ink);font:16px/1.6 system-ui,sans-serif}main{max-width:64rem;margin:0 auto;padding:clamp(1rem,3vw,2.5rem);overflow-wrap:anywhere}::selection{background:var(--ink);color:white}
a{color:var(--accent);text-underline-offset:.2em}nav{display:flex;gap:.25rem 1.25rem;align-items:center;flex-wrap:wrap}nav a{display:inline-flex;align-items:center;min-height:44px}.mast{border-bottom:1px solid var(--line);background:#fff9f2}.mast-inner{max-width:64rem;margin:auto;padding:.75rem clamp(1rem,3vw,2.5rem);display:flex;justify-content:space-between;align-items:center;gap:.8rem 1.5rem;flex-wrap:wrap}.brand{color:var(--ink);font:650 1.22rem Georgia,serif;letter-spacing:.01em;white-space:nowrap}.brand small{display:block;font:500 .75rem/1.1 system-ui,sans-serif;color:var(--muted);margin-top:.2rem}.mast nav a{padding:0 .3rem;border-bottom:2px solid transparent;text-decoration:none;font-size:.91rem}.mast nav a:hover{border-color:var(--line)}.mast nav a[aria-current]{border-color:var(--accent);font-weight:700}.mast nav a:focus-visible{border-radius:.2rem}@media(max-width:560px){.mast-inner{align-items:start;gap:.6rem}.mast nav{display:grid;grid-template-columns:1fr 1fr;gap:0 .8rem;width:100%;border-top:1px solid var(--line);padding-top:.25rem}.mast nav a{padding:.1rem .15rem;min-height:44px}}
a.skip{position:absolute;left:-9999px}a.skip:focus{left:1rem;top:.5rem;background:white;padding:.5rem;z-index:2}a:focus-visible,button:focus-visible,input:focus-visible{outline:3px solid var(--accent);outline-offset:3px}
h1,h2,h3,p{margin:0}h1{font:500 clamp(2rem,5vw,3.2rem)/1.13 Georgia,serif;margin:1rem 0 .65rem;text-wrap:balance}h2{font:500 1.55rem/1.2 Georgia,serif;margin:0 0 .6rem}p{max-width:72ch;margin:.5rem 0}.muted{color:var(--muted)}.notice{background:var(--tint);border:1px solid var(--line);padding:.85rem 1rem;border-radius:.35rem;margin:1.2rem 0}
.panel{background:var(--panel);border:1px solid var(--line);border-radius:.6rem;padding:clamp(.8rem,3vw,1.6rem);margin:1.4rem 0;min-width:0}.lookup{display:flex;align-items:end;gap:.8rem;flex-wrap:wrap}.lookup label{flex:1 1 16rem;min-width:0;font-weight:650}
input{font:inherit;color:var(--ink);background:white;border:1px solid #9d797e;border-radius:.3rem;width:100%;min-height:44px;display:block;margin-top:.3rem;padding:.5rem .65rem}
button{font:inherit;font-weight:650;min-height:44px;max-width:100%;background:var(--accent);color:#fff;border:1px solid var(--accent);border-radius:.35rem;padding:.5rem .85rem;cursor:pointer;white-space:normal;text-align:center}button:hover{background:#58192a}button.secondary{background:white;color:var(--accent)}button.secondary:hover{background:var(--tint)}
ul.tools{margin:0;padding:0;list-style:none;border-top:1px solid var(--line)}.tools li{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:.4rem 1rem;align-items:center;border-bottom:1px solid var(--line);padding:1.1rem 0}.tools h2{font:650 1.12rem system-ui}.tools p{color:var(--muted);font-size:.94rem;margin:.25rem 0}.tools a{display:inline-flex;align-items:center;min-height:44px;font-weight:650}.badge{display:inline-block;font-weight:650;background:var(--tint);padding:.15rem .55rem;border-radius:.25rem;font-size:.83rem;color:var(--ink)}dl{display:grid;grid-template-columns:minmax(6rem,.65fr) minmax(0,1.35fr);gap:.65rem 1rem;margin:1rem 0}dt{font-size:.88rem;color:var(--muted)}dd{margin:0;min-width:0;font-weight:600;overflow-wrap:anywhere;font-variant-numeric:tabular-nums}.mono{font-family:ui-monospace,monospace;font-size:.83rem;font-weight:400;word-break:break-all}.actions{display:flex;flex-wrap:wrap;gap:.7rem;margin-top:1rem}.actions form{margin:0}.actions>*{min-width:0}.foot{font-size:.9rem;color:var(--muted);margin-top:2rem}@media(max-width:420px){.tools li{grid-template-columns:1fr}.lookup button{width:100%}dl{grid-template-columns:1fr;gap:.2rem}dd{margin-bottom:.6rem}.actions form,.actions button{width:100%}}@media(prefers-reduced-motion:reduce){*{scroll-behavior:auto}}.history-head{display:flex;align-items:baseline;justify-content:space-between;gap:.6rem 1rem;flex-wrap:wrap;margin-bottom:.8rem}.history-head a,.history-link{display:inline-flex;align-items:center;min-height:44px;font-weight:650}.timeline{list-style:none;padding:0;margin:0;border-top:1px solid var(--line)}.timeline li{display:grid;grid-template-columns:3rem minmax(0,1fr);gap:.85rem;padding:1.05rem 0;border-bottom:1px solid var(--line)}.history-sr-only{position:absolute;width:1px;height:1px;padding:0;margin:-1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap;border:0}.timeline .revision{display:grid;place-items:center;align-self:start;width:2.7rem;height:2.7rem;background:var(--tint);color:var(--ink);border:1px solid var(--line);border-radius:50%;font-size:.82rem;font-weight:700}.timeline h3{font-size:1.05rem;line-height:1.4;margin:.05rem 0 .2rem}.timeline .change{font-size:.95rem;font-weight:650}.timeline time{display:block;color:var(--muted);font-size:.85rem}.empty-history{padding:1.1rem 0;max-width:48ch}.history-note{font-size:.9rem;color:var(--muted)}@media(max-width:420px){.timeline li{gap:.6rem;grid-template-columns:2.7rem minmax(0,1fr)}.timeline .revision{width:2.35rem;height:2.35rem}}`;
const page=(title,body,status=200)=>new Response(`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow,noarchive"><title>${escape(title)} · Shubhavele</title><style>${styles}</style></head><body><a class="skip" href="#main">Skip to operator tools</a><header class="mast"><div class="mast-inner"><a class="brand" href="${HUB}">Shubhavele<small>Operator workspace</small></a><nav aria-label="Operator navigation"><a href="/app/">Account</a><a href="/app/operator-mfa/">Owner verification</a><a href="${HUB}" aria-current="location">Operator tools</a><a href="/admin/">Summary</a></nav></div></header><main id="main" tabindex="-1">${body}<p class="foot">Private owner workspace · Shubhavele · All scoped actions remain separately authorized.</p></main></body></html>`,{status,headers});
const failure=(title,description,status,back=HUB)=>page(title,`<h1>${escape(title)}</h1><p>${escape(description)}</p><p><a href="${escape(back)}">Return to the workbench</a> · <a href="/app/operator-mfa/">Verify owner identity</a></p>`,status);
const denied=(back=HUB)=>failure('Access not confirmed','This record or action is not available. Verify your identity again and confirm the exact permission and latest revision before retrying. No successful change is confirmed.',403,back);
const unavailable=(back=HUB)=>failure('Temporarily unavailable','The service could not confirm the result. Open the latest record before retrying; a previous action may already have been recorded.',503,back);
// Keep an unconfirmed support POST tied to its already supplied opaque reference.
// This is a separate read path, never a receipt or permission to retry the write.
// A history GET can fail without confirming a case or recording a workflow step.
// Retain only the reference already present in that request; retry rechecks read authority.
const historyReadUnavailable=(kind,id)=>{
 const support=kind==='support',root=support?SUPPORT:TEMPLATE,history=support?SUPPORT_HISTORY:TEMPLATE_HISTORY,query=support?'case':'candidate';
 return page('Temporarily unavailable',`<h1>Temporarily unavailable</h1><p>The requested history could not be read. Retry the history read or open another record. Separate read permission is required.</p><p><a href="${history}?${query}=${escape(id)}">Retry requested history</a></p><p><a href="${root}">Return to ${support?'support cases':'template reviews'}</a></p>`,503);
};
// Retain only the opaque reference already supplied in a current-record GET.
const recordReadUnavailable=(kind,id)=>{
 const support=kind==='support',root=support?SUPPORT:TEMPLATE,query=support?'case':'candidate';
 return page('Temporarily unavailable',`<h1>Temporarily unavailable</h1><p>The requested record could not be read. Retry the read or open another record. Separate read permission is required.</p><p><a href="${root}?${query}=${escape(id)}">Retry requested record</a></p><p><a href="${root}">Return to ${support?'support cases':'template reviews'}</a></p>`,503);
};
const supportReceiptUnavailable=id=>page('Temporarily unavailable',`<h1>Temporarily unavailable</h1><p>The service could not confirm whether the requested support workflow step was recorded. Open the latest case before retrying; a previous action may already have been recorded.</p><p><a href="${SUPPORT}?case=${escape(id)}">Open latest assigned case</a> (separate read permission required).</p><p><a href="${SUPPORT}">Return to support cases</a></p>`,503);
const templateReceiptUnavailable=id=>page('Temporarily unavailable',`<h1>Temporarily unavailable</h1><p>The service could not confirm whether the requested template review step was recorded. Open the latest candidate before retrying; a previous action may already have been recorded.</p><p><a href="${TEMPLATE}?candidate=${escape(id)}">Open latest assigned candidate</a> (separate read permission required).</p><p><a href="${TEMPLATE}">Return to template reviews</a></p>`,503);
const native=(e)=>e.SUPER_ADMIN_ENABLED==='true'&&e.OPERATOR_MFA_MODE==='native-owner'&&e.OPERATOR_TOTP_ENABLED==='true'&&
 e.APP_ENV==='production'&&e.APP_ORIGIN===ORIGIN&&e.APP_PRIMARY_HOST_TARGET==='apex-primary'&&e.AUTH_PRODUCTION_APPROVED==='true'&&
 e.REQUIRE_CLOUDFLARE_ACCESS!=='true'&&!e.AUTH_LOCAL_DEV&&!e.TEST_COMMERCE&&!e.AUTH_EMAIL_MODE&&safeId(e.OPERATOR_TOTP_OWNER_ID);
export const nativeWorkbenchLinks=env=>native(env)?[
 ...(env.OPERATOR_PRICING_UI_ENABLED==='true'?[{href:'/admin/pricing/',title:'Pricing drafts',description:'Edit approved cap types and draft amounts with separate pricing permissions. No checkout or published price changes.'}]:[]),
 ...(nativeSupportEnabled(env)?[{href:SUPPORT,title:'Support cases',description:'Open an explicitly assigned case by reference and record authorized workflow steps. No customer impersonation or underlying remediation.'}]:[]),
 ...(nativeTemplateReviewEnabled(env)?[{href:TEMPLATE,title:'Template reviews',description:'Open a registered candidate by reference and record review or release/retirement requests. No publication or retirement.'}]:[])
]:[];
const linkList=links=>`<ul class="tools">${links.map(l=>`<li><div><h2>${escape(l.title)}</h2><p>${escape(l.description)}</p></div><a href="${escape(l.href)}">Open ${escape(l.title.toLowerCase())} →</a></li>`).join('')}</ul>`;
function metadataAllowed(request){
 const h=request.headers,site=h.get('sec-fetch-site'),origin=h.get('origin');
 if(h.get('purpose')?.toLowerCase().includes('prefetch')||h.get('sec-purpose')?.toLowerCase().includes('prefetch'))return false;
 if(request.method==='POST')return origin===ORIGIN&&site==='same-origin';
 return ['same-origin','none'].includes(site)&&(!origin||origin===ORIGIN);
}
function referenceSearch(root,key,label,input=''){
 return `<form class="lookup" action="${root}" method="get"><label>${label}<input name="${key}" value="${escape(input)}" required maxlength="128" autocomplete="off" autocapitalize="none" spellcheck="false" /></label><button type="submit">Open assigned record</button></form>`;
}
const hidden=(name,value)=>`<input type="hidden" name="${name}" value="${escape(value)}">`;
function formatTime(n){return Number.isSafeInteger(n)&&n>0&&n<8640000000000000?new Date(n).toISOString().slice(0,16).replace('T',' ')+' UTC':'Unavailable'}
function fields(pairs){return '<dl>'+pairs.map(([k,v,monospace])=>`<dt>${escape(k)}</dt><dd${monospace?' class="mono"':''}>${escape(v)}</dd>`).join('')+'</dl>'}
function actions(root,id,revision,operations){
 if(!operations.length)return '<p class="muted">There is no next workflow action for this recorded state.</p>';
 return `<p class="muted">These are valid next steps, not proof of permission. Each submission needs its own grant and fresh verification.</p><div class="actions">${operations.map(({label,params},i)=>`<form action="${root}record" method="post">${hidden('id',id)}${hidden('expectedRevision',revision)}${Object.entries(params).map(([k,v])=>hidden(k,v)).join('')}<button type="submit"${i?' class="secondary"':''}>${escape(label)}</button></form>`).join('')}</div>`;
}
function supportOperations(row){
 const referral=['studio-dispute','wrong-match','removal'].includes(row.category);
 if(row.state==='open')return [{label:'Record review started',params:{state:'review',reason:'review_started'}}];
 if(row.state==='review')return [
 ...(referral?[{label:'Record Studio referral',params:{state:'escalated',reason:'studio_referral'}}]:[{label:'Record technical escalation',params:{state:'escalated',reason:'technical_escalation'}},{label:'Record confirmed resolution',params:{state:'closed',reason:'resolution_recorded'}}])];
 if(row.state==='escalated')return [{label:'Record confirmed resolution',params:{state:'closed',reason:'resolution_recorded'}}];
 return [];
}
function templateOperations(row){
 if(row.state==='draft')return [{label:'Request review',params:{decision:'submit'}}];
 if(row.state==='submitted')return [{label:'Record review complete',params:{decision:'review'}},{label:'Record changes required',params:{decision:'reject'}}];
 if(row.state==='reviewed')return [{label:row.intent==='retirement'?'Request retirement review':'Request release review',params:{decision:row.intent}}];
 return [];
}
function renderRecord(kind,row){
 const support=kind==='support',root=support?SUPPORT:TEMPLATE;
 const detail=support?[['Case reference',row.id,true],['Category',row.category],['Target reference',row.targetRef,true],['Accountable studio',row.accountableStudioRef??'Not assigned',true]]:
 [['Candidate reference',row.id,true],['Template',row.templateId],['Version',row.templateVersion],['Schema version',row.schemaVersion],['Renderer version',row.rendererVersion],['Intent',row.intent],['Source commit',row.sourceCommit,true],['Manifest digest',row.manifestSha256,true],['Evidence reference',row.evidenceRef,true]];
 return page(support?'Support case':'Template review',`<p><a href="${root}">← Open another ${support?'case':'candidate'}</a></p><h1>${support?'Support case':'Template review'}</h1><span class="badge">${escape(row.state)} · revision ${escape(row.revision)}</span><section class="panel"><h2>Recorded details</h2>${fields([...detail,['Recorded at',formatTime(row.effectiveAt)]])}</section><section class="panel"><h2>${support?'Workflow history':'Review history'}</h2><p class="muted">Review previously recorded workflow steps for this assigned ${support?'case':'candidate'}.</p><a class="history-link" href="${support?SUPPORT_HISTORY:TEMPLATE_HISTORY}?${support?'case':'candidate'}=${escape(row.id)}">${support?'Review case history':'Review template history'} →</a></section><section class="panel"><h2>Next workflow step</h2><div class="notice">${support?'A case workflow record does not issue a refund, send a message, transfer a project, retrieve a photo or resolve the underlying customer problem. Record only verified actions.':'This records a request or decision, not publishing or retiring a template. Check rights, source, design QA, and paid invitation compatibility separately.'}</div>${actions(root,row.id,row.revision,support?supportOperations(row):templateOperations(row))}</section>`);
}
function validRow(kind,row,id){
 if(!row||Object.keys(row).some(k=>!(kind==='support'?['id','category','targetRef','accountableStudioRef','state','revision','effectiveAt']:['id','templateId','templateVersion','schemaVersion','rendererVersion','intent','sourceCommit','manifestSha256','evidenceRef','state','revision','effectiveAt']).includes(k))||row.id!==id||!Number.isSafeInteger(row.revision)||row.revision<0||!Number.isSafeInteger(row.effectiveAt))return false;
 if(kind==='support')return ['orders','publishing','access','refund','abuse','studio-dispute','wrong-match','removal'].includes(row.category)&&safeId(row.targetRef)&&(row.accountableStudioRef===null||safeId(row.accountableStudioRef))&&['open','review','escalated','closed'].includes(row.state);
 return safeId(row.templateId)&&safeId(row.evidenceRef)&&[row.templateVersion,row.schemaVersion,row.rendererVersion].every(n=>Number.isSafeInteger(n)&&n>0)&&['release','retirement'].includes(row.intent)&&typeof row.sourceCommit==='string'&&/^[a-f0-9]{40}$/.test(row.sourceCommit)&&typeof row.manifestSha256==='string'&&/^[a-f0-9]{64}$/.test(row.manifestSha256)&&['draft','submitted','reviewed','rejected','release-requested','retirement-requested'].includes(row.state);
}
// A current HTML record must agree with the existing immutable transition
// graph; individually valid fields do not establish a valid state/revision.
// This check only protects the read display, not transition authority or API.
function validCurrentRecord(kind,row){
 const {state,revision}=row;
 if(kind==='support'){
  const referral=['studio-dispute','wrong-match','removal'].includes(row.category);
  return (state==='open'&&revision===0)||(state==='review'&&revision===1)||
   (state==='escalated'&&revision===2)||(state==='closed'&&(revision===3||(!referral&&revision===2)));
 }
 return (state==='draft'&&revision===0)||(state==='submitted'&&revision===1)||
  (['reviewed','rejected'].includes(state)&&revision===2)||
  (state==='release-requested'&&row.intent==='release'&&revision===3)||
  (state==='retirement-requested'&&row.intent==='retirement'&&revision===3);
}
const caseHistoryState={open:'Open',review:'In review',escalated:'Escalated',closed:'Closed'};
const caseHistoryReason={review_started:'Review started',technical_escalation:'Technical escalation recorded',studio_referral:'Studio referral recorded',resolution_recorded:'Resolution recorded'};
const templateHistoryState={draft:'Draft',submitted:'Submitted for review',reviewed:'Reviewed',rejected:'Changes required','release-requested':'Release review requested','retirement-requested':'Retirement review requested'};
const templateHistoryReason={review_requested:'Review requested',review_recorded:'Review recorded',changes_required:'Changes required',release_review_requested:'Release review requested',retirement_review_requested:'Retirement review requested'};
const historyLabels=kind=>kind==='support'?{states:caseHistoryState,reasons:caseHistoryReason,initial:'open'}:{states:templateHistoryState,reasons:templateHistoryReason,initial:'draft'};
function historyStep(kind,e){
 if(kind==='support')return e.from==='open'&&e.to==='review'&&e.reason==='review_started'||
   e.from==='review'&&e.to==='escalated'&&['technical_escalation','studio_referral'].includes(e.reason)||
   ['review','escalated'].includes(e.from)&&e.to==='closed'&&e.reason==='resolution_recorded';
 return e.from==='draft'&&e.to==='submitted'&&e.reason==='review_requested'||
   e.from==='submitted'&&e.to==='reviewed'&&e.reason==='review_recorded'||
   e.from==='submitted'&&e.to==='rejected'&&e.reason==='changes_required'||
   e.from==='reviewed'&&e.to==='release-requested'&&e.reason==='release_review_requested'||
   e.from==='reviewed'&&e.to==='retirement-requested'&&e.reason==='retirement_review_requested';
}
function validHistory(kind,row){
 const {states,reasons,initial}=historyLabels(kind);
 if(!row||Object.keys(row).sort().join(',')!=='events,observedAt,revision,state'||!Object.hasOwn(states,row.state)||
   !Number.isSafeInteger(row.revision)||row.revision<0||row.revision>3||!Number.isSafeInteger(row.observedAt)||row.observedAt<=0||
   row.observedAt>=8640000000000000||!Array.isArray(row.events)||row.events.length!==row.revision)return false;
 let prior=initial,last=0;
 for(let i=0;i<row.events.length;i++){
  const e=row.events[i];
  if(!e||Object.keys(e).sort().join(',')!=='at,from,reason,revision,to'||e.revision!==i+1||e.from!==prior||
   !Object.hasOwn(states,e.to)||!Object.hasOwn(reasons,e.reason)||!Number.isSafeInteger(e.at)||e.at<=0||e.at<last||e.at>row.observedAt||!historyStep(kind,e))return false;
  prior=e.to;last=e.at;
 }
 return row.state===prior;
}
function renderHistory(kind,id,row){
 const support=kind==='support',root=support?SUPPORT:TEMPLATE,history=support?SUPPORT_HISTORY:TEMPLATE_HISTORY,query=support?'case':'candidate';
 const {states,reasons}=historyLabels(kind);
 const title=support?'Case history':'Template review history',subject=support?'case':'candidate';
 const emptyTitle=support?'No workflow steps recorded yet':'No review steps recorded yet';
 const emptyBody=support?'This assigned case has not moved from Open. The timeline will show recorded changes when they occur.':'This assigned candidate has not moved from Draft. Recorded review decisions and requests will appear here.';
 const description=support?'Only the recorded workflow steps of this assigned case are shown. Case history never includes customer data, actor identifiers or private evidence.':'Only review workflow steps of this assigned candidate are shown, not source artifacts, evidence, actor identifiers or customer data.';
 const notice=support?'A workflow step is not a refund, payment, publication, transfer or customer-data change. No underlying remediation is performed here.':'A review or release/retirement request is not publication or retirement. No change to the live catalogue or pinned paid invitations is performed here.';
 const list=row.events.length?`<ol class="timeline" aria-label="Recorded workflow steps">${row.events.map(e=>`<li><span class="revision"><span class="history-sr-only">Revision </span>${String(e.revision).padStart(2,'0')}</span><div><h3>${escape(reasons[e.reason])}</h3><p class="change">${escape(states[e.from])} → ${escape(states[e.to])}</p><time datetime="${new Date(e.at).toISOString()}">${escape(formatTime(e.at))}</time></div></li>`).join('')}</ol>`:
  `<div class="empty-history"><h3>${emptyTitle}</h3><p class="muted">${emptyBody}</p></div>`;
 return page(title,`<p><a class="history-link" href="${root}?${query}=${escape(id)}">← Open current ${subject}</a></p><h1>${title}</h1><span class="badge">${escape(states[row.state])} · revision ${escape(row.revision)}</span><p class="muted">${description}</p><section class="panel" aria-labelledby="history-title"><div class="history-head"><h2 id="history-title">${support?'Recorded workflow history':'Recorded review steps'}</h2><a href="${history}?${query}=${escape(id)}">Refresh history</a></div>${list}<p class="history-note">Checked ${escape(formatTime(row.observedAt))}. This read is audited and does not change the ${subject} state.</p></section><p class="notice">${notice}</p>`);
}
async function parseForm(request,kind){
 if(!request.body||(request.headers.get('content-type')||'').split(';')[0].toLowerCase()!=='application/x-www-form-urlencoded')return null;
 const reader=request.body.getReader(),decoder=new TextDecoder('utf-8',{fatal:true});let bytes=0,body='';
 try{while(true){const {done,value}=await reader.read();if(done)break;bytes+=value.byteLength;if(bytes>1024){await reader.cancel();return null}body+=decoder.decode(value,{stream:true})}body+=decoder.decode()}catch{return null}finally{reader.releaseLock()}
 const p=new URLSearchParams(body),keys=kind==='support'?['id','expectedRevision','state','reason']:['id','expectedRevision','decision'];
 const seen=new Set();for(const [k,v] of p){if(!keys.includes(k)||seen.has(k)||v.length>128)return null;seen.add(k)}
 const id=p.get('id'),raw=p.get('expectedRevision');if(seen.size!==keys.length||!safeId(id)||!/^\d{1,10}$/.test(raw||''))return null;
 const expectedRevision=Number(raw);if(!Number.isSafeInteger(expectedRevision)||expectedRevision<0||expectedRevision>=2147483647)return null;
 const command=kind==='support'?{expectedRevision,state:p.get('state'),reason:p.get('reason')}:{expectedRevision,decision:p.get('decision')};
 if(kind==='support'?!validSupportTransition(command):!['submit','review','reject','release','retirement'].includes(command.decision))return null;
 return {id,command};
}
export async function handleNativeWorkbench(request,env,resolveIdentity=getIdentity){
 const url=new URL(request.url),path=url.pathname;
 const isHub=[HUB,HUB.slice(0,-1)].includes(path),sApi=path.startsWith(CASE_API),tApi=path.startsWith(TEMPLATE_API),support=[SUPPORT,SUPPORT.slice(0,-1),SUPPORT+'record',SUPPORT_HISTORY].includes(path),template=[TEMPLATE,TEMPLATE.slice(0,-1),TEMPLATE+'record',TEMPLATE_HISTORY].includes(path);
 if(!isHub&&!sApi&&!tApi&&!support&&!template)return null;
 const isSupport=sApi||support,kind=isSupport?'support':'template',root=isSupport?SUPPORT:TEMPLATE,api=isSupport?CASE_API:TEMPLATE_API,handler=isSupport?handleNativeSupportCase:handleNativeTemplateReview;
 const isApi=sApi||tApi;
 const err=(status,title,detail)=>isApi?Response.json({error:'operator_action_unavailable'},{status,headers:{'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','X-Robots-Tag':'noindex,nofollow'}}):failure(title,detail,status,root);
 if(!native(env)||url.origin!==ORIGIN||(!isHub&&!(isSupport?nativeSupportEnabled(env):nativeTemplateReviewEnabled(env))))return err(404,'Not available','This operator tool is disabled.');
 if(!['GET','POST'].includes(request.method))return err(405,'Method unavailable','Open an assigned record before continuing.');
 if(!metadataAllowed(request))return err(403,'Access denied','Open this page from your signed-in Shubhavele account.');
 // JSON contracts are the reviewed exact same-D1 authorization + audit paths; never accept browser proof or roles.
 if(isApi){
  const result=(await handler(request,env))??err(404,'Not available','This record route is invalid.');
  // A write-only grant cannot disclose the record's opaque target or evidence.
  if(request.method!=='POST'||result.status!==200)return result;
  try{
   const row=await result.json(),id=path.slice(api.length);
   if(!safeId(id)||!validRow(kind,row,id))return err(503,'Temporarily unavailable','The recorded result could not be confirmed.');
   return Response.json({recorded:true,revision:row.revision},{status:200,headers:{'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','X-Robots-Tag':'noindex,nofollow'}});
  }catch{return err(503,'Temporarily unavailable','The recorded result could not be confirmed.');}
 }
 try{
  const user=await resolveIdentity(request,env);
  if(user?.emailVerified!==true)return failure('Sign in required','Sign in to your verified account before opening operator tools.',401,HUB);
  const proof=await resolveNativeOperatorAssurance(request,env);
  if(user.id!==env.OPERATOR_TOTP_OWNER_ID||proof?.subject!==user.id)return denied(isHub?HUB:root);
  if(isHub){
   if(request.method!=='GET'||url.search)return err(400,'Invalid request','Open the operator tools page again.');
   const links=nativeWorkbenchLinks(env);
   return page('Operator tools',`<h1>Operator tools</h1><p class="muted">A fresh owner verification opens this workbench. Each record and operation still needs its own independently authorized permission.</p>${links.length?linkList(links):'<div class="notice">No scoped operator controls are enabled here yet. The summary retains its own read permission.</div>'}`);
  }
  const writing=path===root+'record',viewingHistory=path===SUPPORT_HISTORY||path===TEMPLATE_HISTORY;
  if(writing&&request.method!=='POST'||!writing&&request.method!=='GET')return err(405,'Method unavailable','Open an assigned record before continuing.');
  let id,command=null;
  if(writing){
   if(url.search)return err(400,'Invalid request','Refresh the latest record before changing it.');
   const parsed=await parseForm(request,kind);if(!parsed)return err(400,'Check your action','Open the latest assigned record and select a valid operation.');({id,command}=parsed);
  }else{
   const key=isSupport?'case':'candidate',keys=[...url.searchParams.keys()];id=url.searchParams.get(key);
   if(keys.length>1||keys.some(k=>k!==key)||(id!==null&&!safeId(id)))return err(400,'Invalid reference','Use the assigned opaque record reference, not a URL, email or name.');
   if(id===null&&viewingHistory)return err(400,isSupport?'Assigned case required':'Assigned candidate required',isSupport?'Open an assigned support case before viewing history.':'Open an assigned template candidate before viewing history.');
   if(id===null)return page(isSupport?'Support cases':'Template reviews',`<h1>${isSupport?'Support cases':'Template reviews'}</h1><p class="muted">Open only an explicitly assigned reference. This page does not enumerate records or search names, guests or projects.</p><section class="panel"><h2>Open an assigned record</h2>${referenceSearch(root,key,isSupport?'Case reference':'Candidate reference')}</section>`);
  }
  const forwarded=new Headers(request.headers);forwarded.delete('content-length');
  if(writing)forwarded.set('content-type','application/json');
  const response=await handler(new Request(ORIGIN+api+id+(viewingHistory?'/history':''),{method:writing?'POST':'GET',headers:forwarded,body:writing?JSON.stringify(command):undefined}),env);
  if(viewingHistory&&response?.status===503)return historyReadUnavailable(kind,id);
  if(response?.status===503&&writing)return isSupport?supportReceiptUnavailable(id):templateReceiptUnavailable(id);
  if(!response||response.status===503)return writing||viewingHistory?unavailable(root):recordReadUnavailable(kind,id);
  if(response.status!==200)return denied(root);
  const data=await response.json();
  if(viewingHistory)return validHistory(kind,data)?renderHistory(kind,id,data):unavailable(root);
  // A malformed or mismatched write acknowledgement is uncertain, not a
  // confirmed next revision. Preserve the already validated submitted ID so
  // the same separately authorized read can reconcile it without resubmitting.
  if(!validRow(kind,data,id)||(writing&&data.revision!==command.expectedRevision+1))
   return writing?(isSupport?supportReceiptUnavailable(id):templateReceiptUnavailable(id)):recordReadUnavailable(kind,id);
  // A transition grant does not create read authority; do not render record metadata on mutation.
  if(writing)return page('Workflow step recorded',`<h1>Workflow step recorded</h1><p>The requested administrative workflow step was recorded. This is not an underlying refund, publication, retirement or other customer action.</p>${isSupport?`<p>Recorded revision ${escape(data.revision)}. This receipt confirms the recorded workflow step, not the latest case status.</p>`:`<p>Recorded revision ${escape(data.revision)}. This receipt confirms the recorded review step, not the latest candidate status.</p>`}<p><a href="${root}?${isSupport?'case':'candidate'}=${escape(id)}">Open the latest record</a> (separate read permission required).</p>`);
  if(!validCurrentRecord(kind,data))return recordReadUnavailable(kind,id);
  return renderRecord(kind,data);
 }catch{return unavailable(isHub?HUB:root)}
}

