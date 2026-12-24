// Private, offline reporting helper. Never imported by a Worker or public page.
// Accepts only a synthetic intake report or its absence. No raw event ingestion.
// Campaign data is a separately labeled synthetic rehearsal; it is not joined to
// the intake or to any person, session, order, account, invitation, or guest.
const exact=(value,keys)=>value!==null&&typeof value==='object'&&!Array.isArray(value)&&Object.keys(value).length===keys.length&&keys.every(k=>Object.hasOwn(value,k));
const count=v=>Number.isSafeInteger(v)&&v>=0&&v<=1_000_000;
const events=Object.freeze({
  catalogue_view:'Catalogue views',template_view:'Template views',
  checkout_started:'Checkout requests',signup_confirmed:'Confirmed sign-ups',
  purchase_confirmed:'Confirmed purchases',publish_confirmed:'Confirmed publications'
});
const channels=Object.freeze({instagram:'Instagram',facebook:'Facebook',google:'Google',other:'Other / unrecognized','direct-or-unavailable':'Direct or unavailable'});
const media=Object.freeze({'paid-unspecified':'Paid, placement unknown','paid-search':'Paid search','paid-social':'Paid social',social:'Social',organic:'Organic',referral:'Referral',unspecified:'Unspecified',other:'Other'});
const campaigns=Object.freeze({'local-demo':'Fictional campaign',absent:'No campaign',unlisted:'Unlisted campaign'});
function invalid(){throw new TypeError('Invalid synthetic aggregate');}
function getCounts(report){
  if(report===null)return null;
  if(!exact(report,['counts','deniedVisits','uniquePeople'])||report.deniedVisits!==null||report.uniquePeople!==null||
    !exact(report.counts,Object.keys(events))||Object.keys(events).some(k=>!count(report.counts[k])))invalid();
  return Object.fromEntries(Object.keys(events).map(k=>[k,report.counts[k]]));
}
function getCampaignRows(report){
  if(report===null)return null;
  if(!exact(report,['format','rows'])||report.format!=='shv-fictional-consented-campaign-v1'||!Array.isArray(report.rows)||report.rows.length>120)invalid();
  const keys=new Set();const rows=[];
  // Each fixture bucket describes disjoint aggregate arrivals with both purposes
  // consented. No per-event rows, arbitrary labels, click identifiers or joins.
  for(const row of report.rows){
    if(!exact(row,['source','medium','campaign','arrivals','analyticsConsent','marketingConsent'])||
      !Object.hasOwn(channels,row.source)||!Object.hasOwn(media,row.medium)||!Object.hasOwn(campaigns,row.campaign)||
      !count(row.arrivals)||row.analyticsConsent!==true||row.marketingConsent!==true)invalid();
    const key=JSON.stringify([row.source,row.medium,row.campaign]);if(keys.has(key))invalid();keys.add(key);
    rows.push({source:channels[row.source],medium:media[row.medium],campaign:campaigns[row.campaign],arrivals:row.arrivals});
  }
  // Fixture-only demonstration: suppress nonzero cells below five. Do not
  // expose totals, remaining distributions or rates from which to derive them.
  // This illustrative floor is NOT an approved production anonymity policy.
  return {rows:rows.filter(r=>r.arrivals===0||r.arrivals>=5),withheld:rows.some(r=>r.arrivals>0&&r.arrivals<5)};
}
export function buildSyntheticReport(input={}){
  if(!input||typeof input!=='object'||Array.isArray(input)||Object.keys(input).some(k=>!['intakeReport','campaignFixture'].includes(k)))invalid();
  const {intakeReport=null,campaignFixture=null}=input;
  const campaign=getCampaignRows(campaignFixture);
  return {counts:getCounts(intakeReport),campaignRows:campaign?.rows??null,withheld:campaign?.withheld??false};
}
const number=n=>String(n).replace(/\B(?=(\d{3})+(?!\d))/g,',');
const show=n=>number(n);
export function renderSyntheticReport(input){
  const {counts,campaignRows,withheld}=buildSyntheticReport(input);
  const list=counts?Object.entries(events).map(([code,label])=>'<div><dt>'+label+'</dt><dd>'+show(counts[code])+'</dd></div>').join(''):'';
  const campaign=campaignRows===null?'<p class="empty">Campaign attribution is not connected to intake. No campaign counts or channel rankings are available.</p>':campaignRows.length===0?'<p class="empty">No reportable arrivals in this fictional aggregate.</p>':
  '<div class="rows" role="table" aria-label="Fictional campaign arrival counts"><div class="row head" role="row"><span role="columnheader">Source</span><span role="columnheader">Medium</span><span role="columnheader">Campaign</span><span role="columnheader">Arrivals</span></div>'+campaignRows.map(r=>'<div class="row" role="row"><span role="cell">'+r.source+'</span><span role="cell">'+r.medium+'</span><span role="cell">'+r.campaign+'</span><span role="cell">'+show(r.arrivals)+'</span></div>').join('')+'</div>';
  return '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src \'none\'; style-src \'unsafe-inline\'; base-uri \'none\'; form-action \'none\'"><meta name="referrer" content="no-referrer"><title>Shubhavele • Measurement rehearsal</title><style>'+
  ':root{color-scheme:light;font-family:system-ui,sans-serif;color:#221b19;background:#f6f2eb;font-size:16px}*{box-sizing:border-box}body{margin:0}main{margin:auto;max-width:1060px;padding:24px clamp(16px,4vw,56px) 48px}header{padding-bottom:8px}.eyebrow{font-size:.8rem;letter-spacing:.08em;text-transform:uppercase;font-weight:650;color:#6e4439;margin:0 0 14px}h1{font-size:clamp(2rem,4vw,3rem);line-height:1.12;letter-spacing:-.035em;margin:0}h2{margin:0 0 8px;font-size:1.3rem;line-height:1.25}p{line-height:1.6;max-width:72ch;margin:12px 0;color:#51463e}.label{display:inline-block;background:#221b19;color:#fff;padding:6px 10px;border-radius:4px;font-size:.8rem;margin:18px 0 2px}section{margin-top:32px;border-top:1px solid #a69a90;padding-top:24px}.empty{border-left:3px solid #6e4439;padding:12px 16px;background:#fffdf8}dl{margin:22px 0;display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:1px;background:#a69a90;border:1px solid #a69a90}dl div{background:#fffdf8;padding:16px;display:flex;flex-direction:column;justify-content:space-between}dt{font-size:.92rem;line-height:1.45}dd{font-size:1.8rem;font-variant-numeric:tabular-nums;font-weight:650;margin:8px 0 0;overflow-wrap:anywhere}.rows{margin:20px 0;border:1px solid #a69a90;background:#fffdf8}.row{display:grid;grid-template-columns:1fr 1.3fr 1.25fr minmax(95px,.7fr);gap:12px;padding:14px 16px;border-bottom:1px solid #c7bfb6;align-items:center}.row:last-child{border:0}.row span{overflow-wrap:anywhere}.head{font-size:.82rem;font-weight:700;background:#e9e0d6}.row span:last-child{text-align:right;font-variant-numeric:tabular-nums}ul{line-height:1.65;padding-left:20px;margin:12px 0}li{margin-bottom:8px}@media(max-width:630px){dl{grid-template-columns:repeat(2,minmax(0,1fr))}.row{grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:12px 16px;align-items:start}.row span:last-child{text-align:left}.head{position:absolute;width:1px;height:1px;padding:0;overflow:hidden;clip-path:inset(50%);white-space:nowrap}.row:not(.head) span::before{display:block;font-size:.74rem;color:#51463e;font-weight:650;margin-bottom:2px}.row span:nth-child(1)::before{content:"Source"}.row span:nth-child(2)::before{content:"Medium"}.row span:nth-child(3)::before{content:"Campaign"}.row span:nth-child(4)::before{content:"Arrivals"}}'+
  '</style></head><body><main><header><p class="eyebrow">Shubhavele / Private development evidence</p><h1>Measurement rehearsal</h1><p class="label">Synthetic only · no live collection</p><p>This offline report displays eligible fictional aggregate records, never guest or private Studio activity. It is not a production dashboard.</p></header>'+
  '<section aria-labelledby="actions"><h2 id="actions">Direct customer actions</h2><p>Independent event counts, not people or a linked conversion funnel. Checkout requests are not purchases.</p>'+
  (counts?'<dl>'+list+'</dl>':'<p class="empty">No authorized synthetic intake report available. Counts are unavailable, not zero.</p>')+
  '</section><section aria-labelledby="campaign"><h2 id="campaign">Campaign arrivals</h2><p>Source, medium and campaign are separate dimensions. The fictional aggregate is not joined to action counts.</p>'+campaign+(withheld?'<p>Small fictional buckets are withheld without revealing their labels or totals.</p>':'')+
  '</section><section aria-labelledby="limits"><h2 id="limits">Coverage and limitations</h2><ul><li>Consent-denied and unmeasured visits: unknown; no eligible denominator.</li><li>Unique people, conversion rates, spend and return on ad spend: unavailable.</li><li>Studio acquisition and operations: not covered by this intake.</li><li>Private invitation guest visits and RSVP data: excluded, not zero.</li><li>Google and Meta tracking: not configured or connected.</li></ul></section></main></body></html>';
}

