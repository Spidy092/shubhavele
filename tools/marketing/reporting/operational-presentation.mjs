// Offline rehearsal of already-computed fictional aggregate numbers only.
// Not an analytics collector, authority adapter, application route, or dashboard.
const labels=Object.freeze({
 signup:'Sign-ups', activation:'Studio activations', created:'Invitations created', draft_failed:'Draft failures',
 approved:'Approvals', revisions_requested:'Revision requests', review_failed:'Review failures',
 checkout_failed:'Checkout failures', payment_confirmed:'Confirmed payments', publish_failed:'Publication failures',
 published:'Published sites', expired:'Expired sites', upload_failed:'Upload failures', no_results:'No results',
 disputed:'Disputes', currently_live:'Currently live sites'
});
// Existing scripts/qa/funnel-report.mjs aggregate output keys. Never accept its raw fixture input.
const common=['created','draft_failed','checkout_failed','payment_confirmed','publish_failed','published','expired','upload_failed','no_results','disputed','currently_live'];
const keys=Object.freeze({direct:['signup',...common],studio:['activation','approved','revisions_requested','review_failed',...common]});
const exact=(v,k)=>v!==null&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===k.length&&k.every(x=>Object.hasOwn(v,x));
const validCount=n=>Number.isSafeInteger(n)&&n>=0&&n<=4096;
function validate(report){
 if(report===null)return null;
 if(!exact(report,['format','counts'])||report.format!=='shv-synthetic-counts-v1'||!exact(report.counts,['direct','studio']))throw new TypeError('Invalid fictional aggregate');
 for(const channel of ['direct','studio'])if(!exact(report.counts[channel],keys[channel])||keys[channel].some(k=>!validCount(report.counts[channel][k])))throw new TypeError('Invalid fictional aggregate');
 return report.counts;
}
const format=n=>String(n).replace(/\B(?=(\d{3})+(?!\d))/g,',');
function section(channel,title,counts){
 const id='aggregate-'+channel;
 return '<section aria-labelledby="'+id+'"><h3 id="'+id+'">'+title+'</h3>'+
 (counts===null?'<p>Counts unavailable, not zero.</p>':'<dl>'+keys[channel].map(k=>'<div><dt>'+labels[k]+'</dt><dd>'+format(counts[channel][k])+'</dd></div>').join('')+'</dl>')+'</section>';
}
export function renderOperationalPresentation(report=null){
 const counts=validate(report);
 return '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Shubhavele | Aggregate statistics rehearsal</title><style>'+
 ':root{color-scheme:light;font:100%/1.5 system-ui,sans-serif;background:#f6f2eb;color:#221b19}*{box-sizing:border-box}body{margin:0}main{max-width:960px;margin:auto;padding:clamp(16px,4vw,48px)}h1,h2,h3{line-height:1.2;overflow-wrap:anywhere}h1{font-size:clamp(1.8rem,4vw,3rem)}section{border-top:1px solid #a69a90;margin-top:24px;padding-top:16px}dl{display:grid;gap:1px;background:#a69a90;border:1px solid #a69a90;grid-template-columns:repeat(auto-fit,minmax(min(100%,180px),1fr))}dl div{min-width:0;background:#fffdf8;padding:16px}dt{overflow-wrap:anywhere}dd{font-size:1.5rem;font-weight:650;font-variant-numeric:tabular-nums;margin:8px 0 0;overflow-wrap:anywhere}@media(max-width:13rem){h2{font-size:1.25rem}}@media(max-width:11rem){main{padding-inline:.25rem}h1{font-size:1.5rem}h2{font-size:1.1rem}h3{font-size:1.05rem}dd{font-size:1.15rem}}</style></head><body><main>'+
 '<header><p>Shubhavele · Private development evidence</p><h1>Aggregate statistics rehearsal</h1><p>Fictional display only. Collection remains off; no advertising trackers, individual guest information, real account statistics or enabled dashboard.</p></header>'+
 '<section aria-labelledby="owner-scope"><h2 id="owner-scope">Invitation owner statistics · proposed presentation</h2><p>Owner totals for their own invitations remain unavailable until an approved source exists.</p><dl><div><dt>Latest valid household responses</dt><dd>Unavailable</dd></div><div><dt>Attendance counts</dt><dd>Unavailable</dd></div><div><dt>Total visits</dt><dd>Unavailable</dd></div></dl><p>Unavailable does not mean zero.</p></section>'+
 '<section aria-labelledby="admin-scope"><h2 id="admin-scope">Administrative operational statistics · fictional examples</h2><p>Independent aggregate units, not people, conversion rates or linked funnels. Direct and Studio counts remain separate.</p>'+
 section('direct','Direct customer activity',counts)+section('studio','Studio activity',counts)+'</section>'+
 '<p>Actual permissions, permitted event definitions, retention and consent remain outside this fixture.</p></main></body></html>';
}
