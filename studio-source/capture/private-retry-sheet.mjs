// Opt-in local renderer. The caller supplies an authorized journal and already-open
// source handles; this module never opens a path, starts a server or writes a report.
const scopeKeys=['workspace','project','event'];
const sameScope=(target,scope)=>scopeKeys.every(key=>target?.[key]===scope[key]);
const statusLabel=Object.freeze({
  'missing-local':'Source missing',
  'shorter-local':'Shorter than expected',
  'changed-local':'Different bytes',
  'changing-local':'Changed during check',
  'unreadable-local':'Could not read',
  'not-checked':'Not checked',
  'ready-local':'Matches local reference',
});
const escapeMap={'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'};
const esc=value=>String(value).replace(/[&<>"']/g,char=>escapeMap[char]);
const size=value=>value===null?'Not measured':esc(value)+' B';
const styles=`
:root {color-scheme:light;--ink:#202825;--quiet:#43524c;--rule:#d7ded9;--paper:#fff;--back:#f4f6f3;--accent:#24463a}
*{box-sizing:border-box}body{margin:0;background:var(--back);color:var(--ink);font:1rem/1.5 system-ui,sans-serif;overflow-wrap:anywhere}
main{max-width:65rem;margin:auto;padding:clamp(1rem,4vw,2.75rem)}
header{border-top:.35rem solid var(--accent);padding:1.1rem 0 1rem}
.kicker{color:var(--accent);font-size:.82rem;font-weight:750;letter-spacing:.07em;text-transform:uppercase;margin:0}
h1{font-size:clamp(1.7rem,5vw,2.8rem);line-height:1.12;margin:.3rem 0 .6rem}
h2{font-size:1.2rem;margin:1.5rem 0 .6rem}
p{margin:.25rem 0}
.quiet,dt{color:var(--quiet)}
.scope,.totals{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,10rem),1fr));gap:.5rem;margin:.85rem 0}
.scope div,.totals div{padding:.6rem .8rem;background:var(--paper);border:1px solid var(--rule)}
dt{font-weight:650;font-size:.9rem}dd{margin:0}
.totals dd{font-size:1.4rem;font-variant-numeric:tabular-nums}
.entries{padding:0;list-style:none;margin:0}
.entries li{padding:.8rem 1rem;margin:0 0 .45rem;background:var(--paper);border:1px solid var(--rule);break-inside:avoid}
.entries h3{font-size:1rem;margin:0}.measure{font-variant-numeric:tabular-nums}
.selection-pause{margin:1rem 0;padding:.8rem 1rem;border:1px solid var(--rule);border-left:.3rem solid var(--accent);background:var(--paper);break-inside:avoid}
.selection-pause h2{margin:0 0 .35rem}
@media print{body{background:#fff}main{max-width:none;padding:0}header{border-top:0}}
`;

const fields=x=>esc(x.device)+' · '+esc(x.function);
function item(x){
  return `<li><h3>${esc(statusLabel[x.status])}: ${esc(x.source)}</h3><p class="quiet">${fields(x)}</p>
<p class="measure">Expected <strong>${size(x.expectedBytes)}</strong> · Observed <strong>${size(x.observedBytes)}</strong></p>
<p>${esc(x.message)}</p><p><strong>Next:</strong> ${esc(x.nextAction)}</p></li>`;
}
function group(title,rows){
  return rows.length?`<section><h2>${esc(title)} (${rows.length})</h2><ol class="entries">${rows.map(item).join('')}</ol></section>`:'';
}

// An untouched selection is reported only for a known preflight stop. A write
// with an uncertain result must not be described as untouched.
const preflightNotes=Object.freeze({
  'journal-preflight-locked':['The local journal was busy.','When the other local operation finishes, reopen the journal and retry the same selection if you have not already done so.'],
  'insufficient-local-space':['The journal volume did not have enough available space for this batch.','Check available space on the approved volume before retrying the same selection.'],
  'budget-not-set':['No space budget was supplied.','Set the planned bytes and reserve, then retry the same selection.'],
  'capacity-unknown':['The journal volume could not be measured.','Check the approved journal directory and recheck available space before retrying the same selection.'],
});
function selectionPause(outcome,scope){
  if(outcome===undefined)return '';
  const wrongScope=()=>{throw Object.assign(new Error('Recovery outcome did not match this retry sheet scope'),
    {code:'LOCAL_RETRY_SHEET_RECOVERY_SCOPE'});};
  if(outcome?.kind!=='selected-local-recovery'||!sameScope(outcome.scope,scope))wrongScope();
  if(outcome.state!=='paused-local-recovery'||!Object.hasOwn(preflightNotes,outcome.stopReason))return '';
  const entries=outcome.entries;
  if(!Array.isArray(entries)||entries.length<1||entries.length>500||
    [...entries].some(entry=>!sameScope(entry?.ref,scope)))wrongScope();
  const count=entries.length;
  if(outcome.counts?.notAttempted!==count||
     ['recorded','alreadyRecorded','unconfirmed','needsReview'].some(key=>outcome.counts[key]!==0)||entries.some(entry=>entry.status!=='not-attempted'||entry.sequence!==null)){
    throw Object.assign(new Error('Recovery outcome did not describe untouched items'),
      {code:'LOCAL_RETRY_SHEET_RECOVERY_STATE'});
  }
  const [reason,next]=preflightNotes[outcome.stopReason];
  return `<section class="selection-pause" aria-labelledby="selection-pause-title">
<h2 id="selection-pause-title">Last selection paused</h2>
<p>${esc(reason)} ${count} ${count===1?'selected file was':'selected files were'} not checked or recorded in that attempt. The saved references below are a separate check.</p>
<p><strong>Next:</strong> Keep the selected originals. ${esc(next)}</p></section>`;
}

/** Build an offline HTML document from exactly one local retry page. It is
 * an aid for the current authorized operator, not an authorization primitive,
 * a cloud receipt, or a signed handover. Do not send it to a guest.
 */
export async function buildPrivateRetrySheet({journal,scope,probes=[],page,recoveryOutcome}={}){
  const selected=Object.freeze(Object.fromEntries(scopeKeys.map(k=>[k,scope?.[k]])));
  const pause=selectionPause(recoveryOutcome,selected);
  const report=await journal.retryReport(selected,probes,page);
  if(report.kind!=='local-retry-only'||!sameScope(report.scope,selected)||!Array.isArray(report.entries)||
    report.entries.length>500||report.entries.some(x=>!sameScope(x,selected)||!Object.hasOwn(statusLabel,x.status))){
    throw Object.assign(new Error('Local retry report did not match this scope'),{code:'LOCAL_RETRY_SHEET_SCOPE'});
  }
  const pending=[],unchecked=[],matching=[];
  for(const row of report.entries) {
    if(row.status==='not-checked') unchecked.push(row);
    else if(row.status==='ready-local') matching.push(row);
    else pending.push(row);
  }
  const body=report.entries.length
    ? group('Needs attention',pending)+group('Not checked yet',unchecked)+group('Matches local reference',matching)
    : '<section><h2>No entries on this page</h2><p>This does not establish that capture or delivery is complete.</p></section>';
  const doc=`<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'">
<meta name="robots" content="noindex, nofollow"><title>Private capture retry check</title><style>${styles}</style></head>
<body><main><header><p class="kicker">Private operator sheet</p><h1>Capture retry check</h1>
<p>Local checks only. A match is not an upload, a verified cloud original, or permission to release a photo.</p></header>
<dl class="scope"><div><dt>Workspace</dt><dd>${esc(selected.workspace)}</dd></div>
<div><dt>Project</dt><dd>${esc(selected.project)}</dd></div><div><dt>Event</dt><dd>${esc(selected.event)}</dd></div></dl>
${pause}
<section aria-label="Local checks on this page"><h2>This page only</h2><dl class="totals">
<div><dt>Needs attention</dt><dd>${pending.length}</dd></div><div><dt>Not checked</dt><dd>${unchecked.length}</dd></div>
<div><dt>Matches local reference</dt><dd>${matching.length}</dd></div></dl></section>
${body}</main></body></html>`;
  return {kind:'local-private-retry-sheet',scope:selected,cursor:report.cursor,countOnPage:report.entries.length,html:doc};
}
