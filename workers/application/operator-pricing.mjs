// Separate protected Shubhavele operator pricing surface. No public route or activation.
import {resolveNativeOperatorAssurance} from './auth.mjs';
import {executeNativePricing} from './pricing/index.mjs';
import {renderAdminSavedOfferReviewView} from './admin-saved-offer-review-view.mjs';
import {renderAdminPricingDispatchFeedbackView} from './admin-pricing-dispatch-feedback-view.mjs';
const ROOT='/admin/pricing/', EDIT=ROOT+'revise';
const ORIGIN='https://shubhavele.life';
const id=x=>typeof x==='string'&&/^[a-z0-9][a-z0-9-]{0,46}$/.test(x);
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const headers={'Content-Type':'text/html; charset=utf-8','Cache-Control':'private, no-store','X-Robots-Tag':'noindex,nofollow,noarchive','X-Content-Type-Options':'nosniff','Referrer-Policy':'same-origin','Content-Security-Policy':"default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'"};
const style=`:root{--paper:#fcf6ec;--ink:#4c1f2e;--muted:#6e4b56;--line:#ddccbc;--panel:#fff;--accent:#7a2335}
*{box-sizing:border-box}body{margin:0;background:var(--paper);color:var(--ink);font:16px/1.6 system-ui,sans-serif}.pricing-shell{max-width:68rem;margin:auto;padding:clamp(.9rem,3vw,2rem);overflow-wrap:anywhere}
a{color:var(--accent);text-underline-offset:.2em}a:focus-visible,button:focus-visible,input:focus-visible,select:focus-visible,main:focus-visible{outline:3px solid var(--accent);outline-offset:3px}a.skip{position:absolute;left:-9999px}a.skip:focus{left:1rem;top:.5rem;background:white;padding:.5rem}
nav{display:flex;flex-wrap:wrap;align-items:center;gap:.5rem 1.3rem}nav a{min-height:44px;display:inline-flex;align-items:center}
h1,h2,h3,p{margin:0}h1{font:500 clamp(1.9rem,5vw,3.1rem)/1.1 Georgia,serif;margin:.8rem 0}h2{font:500 1.6rem/1.2 Georgia,serif;margin:.65rem 0}h3{font-size:1.1rem}p{margin:.5rem 0}.eyebrow{font-size:.75rem;text-transform:uppercase;letter-spacing:.12em;font-weight:650}.muted{color:var(--muted)}.notice{border-left:4px solid var(--accent);padding:.8rem 1rem;background:#f7e7dc;margin:1rem 0;border-radius:.3rem}
.group{margin-top:2rem}.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,17rem),1fr));gap:1rem}.card,.panel{background:var(--panel);border:1px solid var(--line);border-radius:12px;padding:1.1rem;min-width:0}.card h3{margin-top:.45rem}.card a{display:inline-flex;align-items:center;min-height:44px}.tag{background:#f7e7dc;color:#6b2334;border-radius:999px;padding:.2rem .55rem;font-size:.78rem;display:inline-block}.price{font:500 2rem/1.2 Georgia,serif;margin:.7rem 0}.basis{font:400 .9rem system-ui;color:var(--muted)}.meta{font-size:.88rem;color:var(--muted)}
fieldset{border:0;padding:0;margin:0}legend{font-weight:650;margin-bottom:.65rem}.fields{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,13rem),1fr));gap:1rem}label{display:block;font-weight:650}input,select{display:block;border:1px solid #9f817b;border-radius:6px;background:#fff;color:var(--ink);font:inherit;min-height:44px;width:100%;padding:.5rem;margin-top:.3rem}.help{color:var(--muted);font-weight:400;font-size:.87rem}button{font:inherit;color:white;background:var(--accent);border:0;border-radius:6px;min-height:44px;padding:.5rem 1rem;margin:.8rem 0;cursor:pointer}button:active{opacity:.85}button[disabled]{cursor:not-allowed}.history{display:grid;gap:.65rem;margin-top:.8rem}.history>article{padding:.7rem;border-top:1px solid var(--line)}.history>article p{margin:.25rem 0}dl{display:grid;grid-template-columns:1fr auto;gap:.4rem .75rem;margin:.6rem 0;font-size:.88rem}dt,dd{margin:0}dd{text-align:right;font-variant-numeric:tabular-nums}a.back{display:inline-flex;min-height:44px;align-items:center}@media(prefers-reduced-motion:reduce){*{scroll-behavior:auto}}`;
const page=(title,body,status=200)=>{const nonce=crypto.randomUUID();return new Response(`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow,noarchive"><title>${esc(title)} · Shubhavele</title><style>${style}</style></head><body><a class="skip" href="#main">Skip to main content</a><div class="pricing-shell"><nav><a href="/admin/">← Super Admin</a><a href="${ROOT}">Pricing drafts</a><a href="/app/operator-mfa/">Owner verification</a></nav><main id="main" tabindex="-1">${body}</main></div><script nonce="${nonce}">const f=document.querySelector('form[data-pricing-edit]');if(f){const b=f.querySelector('button'),s=f.querySelector('[role=status]');function reset(){b.disabled=false;s.textContent='';f.removeAttribute('aria-busy')}addEventListener('pageshow',reset);f.addEventListener('submit',()=>{b.disabled=true;s.textContent='Saving private draft…';f.setAttribute('aria-busy','true')})}</script></body></html>`,{status,headers:{...headers,'Content-Security-Policy':headers['Content-Security-Policy']+`; script-src 'nonce-${nonce}'`}})};
const notice='<div class="notice"><strong>Private draft catalogue.</strong> No prices are published or available for checkout. Storage, guest access, hosting, tax and retention terms that are not yet approved are not promised. Changing a draft never changes a previous purchase or invitation.</div>';
const message=(title,text,status,extra='')=>page(title,`<h1>${esc(title)}</h1><p>${esc(text)}</p>${extra}<p><a class="back" href="${ROOT}">Back to pricing drafts</a></p>`,status);
const positive=x=>Number.isSafeInteger(x)&&x>0;
const nullable=x=>x===null||positive(x);
const basis=x=>({'one-time':'one-time','monthly':'/ month','per-event':'/ event','trial':'free trial'}[x]||'');
function showMoney(paisa) {return (BigInt(paisa)/100n).toLocaleString('en-IN')+'.'+String(BigInt(paisa)%100n).padStart(2,'0')}
function toDecimal(n,scale){const d=10n**BigInt(scale),q=BigInt(n);return String(q/d)+(q%d?'.'+String(q%d).padStart(scale,'0').replace(/0+$/,''):'')}
const decimalPattern=scale=>new RegExp('^\\d{1,16}(?:\\.\\d{1,'+scale+'})?const [whole,frac='']=s.split('.');const n=BigInt(whole)*10n**BigInt(scale)+BigInt(frac.padEnd(scale,'0'));return n<=BigInt(Number.MAX_SAFE_INTEGER)?Number(n):null}
function int(s){return typeof s==='string'&&integerPattern.test(s)&&positive(Number(s))?Number(s):null}
const capText=x=>x===null?'Not approved':x.toLocaleString('en-IN');
const caps=o=>`<dl><dt>Storage</dt><dd>${esc(o.storageBytes===null?'Not approved':toDecimal(o.storageBytes,9)+' GB')}</dd><dt>Photos</dt><dd>${esc(capText(o.photoCount))}</dd><dt>Trial days</dt><dd>${esc(capText(o.trialDays))}</dd></dl>`;
const amountOrNull=x=>x===null||(Number.isSafeInteger(x)&&x>=0);
const hostedOffer=id=>['standard-invitation','premium-invitation','signature-invitation'].includes(id);
const termKeys=['taxTreatment','taxRateBasisPoints','initialHostingMonths','renewalAmountPaisa','renewalMonths'];
const termInputs=['taxTreatment','taxRatePercent','initialHostingMonths','renewalPrice','renewalMonths'];
const advertisedInputs=['referencePrice','advertisedTotalTaxInclusive'];
const advertisedKeys=['referenceAmountPaisa','advertisedTotalTaxInclusive','advertisedPriceDraftRecorded'];
const invitationOffer=id=>['printable-invitation','animated-save-the-date','standard-invitation','premium-invitation','signature-invitation'].includes(id);
function validAdvertised(o){
 return (o.referenceAmountPaisa===null||(positive(o.referenceAmountPaisa)&&invitationOffer(o.id??o.offerId)&&o.referenceAmountPaisa>=o.amountPaisa))
 &&[null,true].includes(o.advertisedTotalTaxInclusive)
 &&(o.advertisedTotalTaxInclusive===null||(invitationOffer(o.id??o.offerId)&&o.amountPaisa>0&&[null,'inclusive'].includes(o.taxTreatment)));
}
const taxLabels={inclusive:'Tax inclusive',exclusive:'Tax exclusive','not-applicable':'Not applicable'};
function validTerms(o){
 if(![null,'inclusive','exclusive','not-applicable'].includes(o.taxTreatment)||!amountOrNull(o.taxRateBasisPoints)||
 ![null,12].includes(o.initialHostingMonths)||!amountOrNull(o.renewalAmountPaisa)||!nullable(o.renewalMonths))return false;
 if(([null,'not-applicable'].includes(o.taxTreatment))!==(o.taxRateBasisPoints===null))return false;
 if((o.renewalAmountPaisa===null)!==(o.renewalMonths===null)||o.renewalMonths!==null&&o.initialHostingMonths===null)return false;
 if((o.initialHostingMonths!==null||o.renewalMonths!==null)&&!hostedOffer(o.id??o.offerId))return false;
 if((o.id??o.offerId)==='studio-trial'&&termKeys.some(k=>o[k]!==null))return false;
 return true;
}
function validOffer(o,terms=false,advertised=false){return o&&id(o.id)&&positive(o.revision)&&typeof o.label==='string'&&o.label.length<=80&&['invitation','studio','event-media'].includes(o.family)&&['one-time','monthly','per-event','trial'].includes(o.billingBasis)&&Number.isSafeInteger(o.amountPaisa)&&o.amountPaisa>=0&&[o.storageBytes,o.photoCount,o.trialDays].every(nullable)&&o.state==='private-draft'&&o.publicDisplay===false&&o.liveCheckout===false&&o.currency==='INR'&&[o.hostingDays,o.guestAccessDays,o.retentionDays,o.seatCount].every(v=>v===null)&&
 (terms?validTerms(o)&&typeof o.termsDraftRecorded==='boolean'&&(o.termsDraftRecorded||termKeys.every(k=>o[k]===null))&&o.initialHostingStartBasis===(o.initialHostingMonths===null?null:'first-successful-publication'):
 o.taxTreatment===null&&[...termKeys.slice(1),'termsDraftRecorded','initialHostingStartBasis'].every(k=>!Object.hasOwn(o,k)))&&
 (advertised?terms&&validAdvertised(o)&&typeof o.advertisedPriceDraftRecorded==='boolean'&&(o.advertisedPriceDraftRecorded?invitationOffer(o.id)&&o.termsDraftRecorded:o.referenceAmountPaisa===null&&o.advertisedTotalTaxInclusive===null):advertisedKeys.every(k=>!Object.hasOwn(o,k)))}
const readTermsCapability=data=>data?.termsDraftEnabled===true?true:data?.termsDraftEnabled===undefined||data?.termsDraftEnabled===false?false:null;
const unset='Not set';
function commercialCaps(o,terms,advertised=false){
 if(!terms)return '<p class="help">Tax and hosting draft settings are unavailable here.</p>';
 return `<dl><dt>Draft tax treatment</dt><dd>${esc(o.taxTreatment===null?unset:taxLabels[o.taxTreatment])}</dd><dt>Draft tax rate</dt><dd>${esc(o.taxRateBasisPoints===null?unset:toDecimal(o.taxRateBasisPoints,2)+'%')}</dd><dt>Initial hosting term</dt><dd>${esc(o.initialHostingMonths===null?unset:'12 months from first successful publication')}</dd><dt>Draft renewal price</dt><dd>${esc(o.renewalAmountPaisa===null?unset:'₹'+showMoney(o.renewalAmountPaisa))}</dd><dt>Draft renewal period</dt><dd>${esc(o.renewalMonths===null?unset:o.renewalMonths+' months')}</dd></dl><p class="help">${o.termsDraftRecorded?'Draft terms recorded in this version.':'No draft terms recorded in this version.'} No rate, renewal or hosting entitlement is activated.</p>${advertised&&invitationOffer(o.id)?`<dl><dt>Draft reference price</dt><dd>${esc(o.referenceAmountPaisa===null?unset:'₹'+showMoney(o.referenceAmountPaisa))}</dd><dt>Advertised total tax-inclusive intent</dt><dd>${o.advertisedTotalTaxInclusive===true?'Tax inclusive (draft intent)':unset}</dd></dl><p class="help">${o.advertisedPriceDraftRecorded?'Advertised price metadata recorded in this version.':'No advertised price metadata recorded in this version.'} Reference price does not confirm a discount. Tax-inclusive intent does not establish a tax rate or exemption.</p>`:''}`;
}
function card(o,canEdit,terms){return `<article class="card"><span class="tag">Private draft · v${o.revision}</span><h3>${esc(o.label)}</h3><p class="price">₹${showMoney(o.amountPaisa)} <span class="basis">${esc(basis(o.billingBasis))}</span></p>${caps(o)}${commercialCaps(o,terms)}<a href="${ROOT}?offer=${esc(o.id)}">${canEdit?'Edit draft or see history':'View draft and history'} →</a></article>`}
function catalogue(offers,canEdit,terms){return page('Pricing drafts',`<p class="eyebrow">Commercial settings</p><h1>Pricing drafts</h1><p class="muted">${canEdit?'Manage future offers and review earlier versions. Editing requires a separate pricing permission and fresh MFA.':'Read-only pricing access. Review private drafts and earlier versions; a separate pricing edit permission and fresh MFA are required to save changes.'}</p>${notice}${[['invitation','Invitation websites and cards'],['studio','Photo Studio plans'],['event-media','Live event photos']].map(([family,title])=>`<section class="group"><h2>${title}</h2><div class="grid">${offers.filter(o=>o.family===family).map(o=>card(o,canEdit,terms)).join('')||'<p>No offers available.</p>'}</div></section>`).join('')}`)}
function input(label,name,value,help,readonly=false){
 // The native required controls use the exact parser's lexical grammar so a
 // malformed edit stays on this form. Range, plan and authority decisions
 // still belong to the unchanged server validation. Optional fields are unchanged.
 const pattern=name==='price'?decimalPattern(2):name==='storageGB'?decimalPattern(9):['photoCount','trialDays'].includes(name)?integerPattern:null;
 return `<label>${esc(label)}<input name="${name}" value="${esc(value)}" inputmode="decimal" required maxlength="32"${pattern?' pattern="'+esc(pattern.source)+'"':''} ${readonly?'readonly':''}><span class="help">${esc(help)}</span></label>`
}
function hidden(name,v){return `<input type="hidden" name="${name}" value="${esc(v)}">`}
function optionalInput(label,name,value,help){return `<label>${esc(label)}<input name="${name}" value="${esc(value)}" inputmode="decimal" maxlength="32"><span class="help">${esc(help)}</span></label>`}
function termFields(o,terms){
 if(!terms)return '<p class="help">Tax, initial hosting and renewal draft settings are unavailable here. Existing price and capacity fields remain separate.</p>';
 if(o.id==='studio-trial')return '<p class="help">Commercial tax and hosting draft settings are not supported for the free Studio trial.</p>';
 const decimal=(value,scale)=>value===null?'':toDecimal(value,scale);
 return `<fieldset><legend>Private tax and hosting draft settings</legend><p class="help">Leave a field blank when unset. Zero is an explicit value, not unset. These are draft terms only, not a tax calculation, charge or published offer.</p><div class="fields">
 <label>Tax treatment<select name="taxTreatment">${[[null,unset],...Object.entries(taxLabels)].map(([k,v])=>`<option value="${esc(k)}" ${o.taxTreatment===k?'selected':''}>${esc(v)}</option>`).join('')}</select></label>
 ${optionalInput('Tax rate (%)','taxRatePercent',decimal(o.taxRateBasisPoints,2),'Up to two decimal places; enter a rate only for inclusive or exclusive treatment.')}
 ${hostedOffer(o.id)?`<label>Initial hosting term<select name="initialHostingMonths"><option value="" ${o.initialHostingMonths===null?'selected':''}>Not set</option><option value="12" ${o.initialHostingMonths===12?'selected':''}>12 months from first successful publication</option></select></label>
 ${optionalInput('Renewal price in ₹','renewalPrice',decimal(o.renewalAmountPaisa,2),'Optional private amount; enter with renewal period.')}
 ${optionalInput('Renewal period (months)','renewalMonths',o.renewalMonths??'','Whole positive months; enter with renewal price and initial term.')}`:'<p class="help">Initial hosting and renewal settings are not supported for this offer.</p>'}</div></fieldset>`;
}
function advertisedFields(o,advertised){
 if(!advertised||!invitationOffer(o.id))return '';
 return `<fieldset><legend>Private advertised price metadata</legend><div class="fields">${invitationOffer(o.id)?optionalInput('Reference price in ₹','referencePrice',o.referenceAmountPaisa===null?'':toDecimal(o.referenceAmountPaisa,2),'Optional, at least the selling amount. It does not establish a discount.'):''}
 <label>Advertised total tax-inclusive intent<select name="advertisedTotalTaxInclusive"><option value="" ${o.advertisedTotalTaxInclusive===null?'selected':''}>Not set</option><option value="true" ${o.advertisedTotalTaxInclusive===true?'selected':''}>Tax inclusive (draft intent)</option></select><span class="help">This is not a tax rate, exemption, calculation or published offer.</span></label></div></fieldset>`;
}
function editForm(o,operation=crypto.randomUUID(),reason='market-review',terms=false,advertised=false){
 return `<form action="${EDIT}" method="post" data-pricing-edit><fieldset><legend>Revise current draft v${o.revision}</legend>${hidden('offerId',o.id)}${hidden('expectedRevision',o.revision)}${hidden('operation',operation)}
 <div class="fields">${input('Price in ₹','price',toDecimal(o.amountPaisa,2),o.billingBasis==='trial'?'Trial must remain free.':'Indian rupees, up to two decimal places.',o.billingBasis==='trial')}${o.storageBytes===null?'<p><b>Storage:</b><br>Not approved</p>':input('Storage in GB','storageGB',toDecimal(o.storageBytes,9),'Decimal GB, 1 GB = 1,000,000,000 bytes.')}${o.photoCount===null?'<p><b>Photo limit:</b><br>Not approved</p>':input('Photo limit','photoCount',o.photoCount,'Whole number of photos.')}${o.trialDays===null?'':input('Trial days','trialDays',o.trialDays,'Whole days. Draft only.')}</div>
 ${termFields(o,terms)}${advertisedFields(o,advertised)}<label>Reason<select name="reason">${[['market-review','Market review'],['owner-adjustment','Owner adjustment'],['correction','Correction']].map(([k,v])=>`<option value="${k}" ${reason===k?'selected':''}>${v}</option>`).join('')}</select></label>
 <p class="help">Saving creates a new private version. It does not publish or activate pricing. Earlier versions remain unchanged.</p><button type="submit">Save as new draft</button><span class="help" role="status" aria-live="polite"></span></fieldset></form>`
}
// Optional display envelope, accepted only from an already-authorized,
// server-resolved caller which has confirmed its selection/feedback. This
// renderer does not read receipts, infer outcomes, authorize or enable actions.
// Existing mounted callers omit it; malformed or noncurrent decoration fails
// closed without changing the authorized ordinary private detail.
function pricingDetailDisplay(o,latest,display){
 if(latest!==true||display===undefined||display===null)return '';
 let value;
 try{
  if(typeof display!=='object'||Array.isArray(display)||![Object.prototype,null].includes(Object.getPrototypeOf(display)))return '';
  const keys=['offerId','privateRevision','selectionRecorded','feedback'];
  if(Reflect.ownKeys(display).length!==keys.length)return '';
  value=Object.create(null);
  for(const key of keys){
   const d=Object.getOwnPropertyDescriptor(display,key);
   if(!d||!Object.hasOwn(d,'value')||!d.enumerable)return '';
   value[key]=d.value;
  }
 }catch{return ''}
 if(value.offerId!==o.id||value.privateRevision!==o.revision||typeof value.selectionRecorded!=='boolean'||
    ![null,'failed-recheck','outcome-unconfirmed','historical-record'].includes(value.feedback))return '';
 const receipt=value.selectionRecorded?renderAdminSavedOfferReviewView('Draft revision '+o.revision):'';
 const feedback=value.feedback===null?'':'<div role="status" aria-label="Pricing review feedback">'+renderAdminPricingDispatchFeedbackView(value.feedback)+'</div>';
 return receipt+feedback;
}
export function renderOperatorPricingDetail(o,history,next,latest,canEdit,terms=false,advertised=false,display=undefined){
 if(typeof advertised!=='boolean'||typeof terms!=='boolean'||advertised&&!terms||typeof latest!=='boolean'||typeof canEdit!=='boolean'||!validOffer(o,terms,advertised)||!Array.isArray(history)||history.length>50||!history.every(v=>validOffer(v,terms,advertised)&&v.id===o.id)||!nullable(next)||(latest&&history[0]?.revision!==o.revision))return message('Temporarily unavailable','Pricing could not be confirmed. Try again after refreshing.',503);
 return page(o.label,`<span class="tag">Draft only · v${o.revision}</span><h1>${esc(o.label)}</h1><p class="price">₹${showMoney(o.amountPaisa)} <span class="basis">${esc(basis(o.billingBasis))}</span></p>${notice}<div class="panel">${commercialCaps(o,terms,advertised)}${!latest?'<p>You are viewing older history. <a href="'+ROOT+'?offer='+esc(o.id)+'">Open the latest draft</a>'+(canEdit?' to edit.':'. Read-only pricing access.')+'</p>':canEdit?editForm(o,undefined,undefined,terms,advertised):'<p><strong>Read-only pricing access.</strong> A separate pricing edit permission and fresh MFA are required to save draft revisions.</p>'}</div><section class="group"><h2>Version history</h2><div class="history panel">${history.map(v=>`<article><h3>v${v.revision} · ₹${showMoney(v.amountPaisa)}</h3><p class="meta">${esc(v.reason)} · ${v.recordedAt?esc(new Date(v.recordedAt).toISOString().slice(0,16).replace('T',' ')+' UTC'):'Owner-approved seed (24 Dec 2026)'}</p>${caps(v)}${commercialCaps(v,terms,advertised)}</article>`).join('')||'<p>No older revisions on this page.</p>'}</div>${next?`<p><a href="${ROOT}?offer=${esc(o.id)}&amp;before=${next}">Older versions →</a></p>`:''}</section>${pricingDetailDisplay(o,latest,display)}`)}
export async function parseOperatorPricingForm(req,terms=false,advertised=false){
 if(typeof advertised!=='boolean'||typeof terms!=='boolean'||advertised&&!terms)return null;
 if((req.headers.get('content-type')||'').split(';')[0].toLowerCase()!=='application/x-www-form-urlencoded'||!req.body)return null;
 const reader=req.body.getReader(),decoder=new TextDecoder('utf-8',{fatal:true});let bytes=0,text='';
 try{while(true){const {done,value}=await reader.read();if(done)break;bytes+=value.byteLength;if(bytes>4096){await reader.cancel();return null}text+=decoder.decode(value,{stream:true})}text+=decoder.decode()}catch{return null}finally{reader.releaseLock()}
 const pairs=new URLSearchParams(text), allowed=['offerId','expectedRevision','operation','reason','price','storageGB','photoCount','trialDays',...(terms?termInputs:[]),...(advertised?advertisedInputs:[])];
 const seen=new Set();for(const [k,v] of pairs){if(!allowed.includes(k)||seen.has(k)||v.length>80)return null;seen.add(k)}
 const get=k=>pairs.get(k), expectedRevision=int(get('expectedRevision')),amountPaisa=fromDecimal(get('price'),2);
 const storageBytes=seen.has('storageGB')?fromDecimal(get('storageGB'),9):null, photoCount=seen.has('photoCount')?int(get('photoCount')):null, trialDays=seen.has('trialDays')?int(get('trialDays')):null;
 if(!id(get('offerId'))||!expectedRevision||!/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(get('operation')||'')||!['market-review','owner-adjustment','correction'].includes(get('reason'))||amountPaisa===null||['storageGB','photoCount','trialDays'].some((k,i)=>seen.has(k)&&![storageBytes,photoCount,trialDays][i]))return null;
 const command={action:'revise',offerId:get('offerId'),expectedRevision,operation:get('operation'),reason:get('reason'),amountPaisa,storageBytes,photoCount,trialDays};
 if(!terms)return command;
 const offer=command.offerId, expected=offer==='studio-trial'?[]:hostedOffer(offer)?termInputs:termInputs.slice(0,2);
 if(termInputs.some(k=>seen.has(k)!==expected.includes(k)))return null;
 const rawRate=get('taxRatePercent'),rawRenewal=get('renewalPrice'),rawMonths=get('renewalMonths'),rawInitial=get('initialHostingMonths');
 const taxRateBasisPoints=rawRate===null||rawRate===''?null:fromDecimal(rawRate,2),renewalAmountPaisa=rawRenewal===null||rawRenewal===''?null:fromDecimal(rawRenewal,2),renewalMonths=rawMonths===null||rawMonths===''?null:int(rawMonths);
 if((rawRate&&taxRateBasisPoints===null)||(rawRenewal&&renewalAmountPaisa===null)||(rawMonths&&renewalMonths===null)||![null,'','12'].includes(rawInitial))return null;
 const full={...command,taxTreatment:get('taxTreatment')||null,taxRateBasisPoints,initialHostingMonths:rawInitial==='12'?12:null,renewalAmountPaisa,renewalMonths};
 if(!validTerms(full))return null;
 if(!advertised)return full;
 const fields=invitationOffer(offer)?advertisedInputs:[];
 if(advertisedInputs.some(k=>seen.has(k)!==fields.includes(k)))return null;
 const rawReference=get('referencePrice'),rawInclusive=get('advertisedTotalTaxInclusive');
 const referenceAmountPaisa=rawReference===null||rawReference===''?null:fromDecimal(rawReference,2);
 if((rawReference&&referenceAmountPaisa===null)||![null,'','true'].includes(rawInclusive))return null;
 const complete={...full,referenceAmountPaisa,advertisedTotalTaxInclusive:rawInclusive==='true'?true:null};
 return validAdvertised(complete)?complete:null;
}
const sameProof=(a,b)=>b&&a.subject===b.subject&&a.sessionId===b.sessionId&&a.issuedAt===b.issuedAt&&a.expiresAt===b.expiresAt&&b.expiresAt>Date.now();
export function createOperatorPricingHandler(resolveProof=resolveNativeOperatorAssurance){
 return async function handle(request,env,resolveIdentity){
 const url=new URL(request.url), path=url.pathname;
 if(path!==ROOT&&path!==ROOT.slice(0,-1)&&path!==EDIT)return null;
 const disabled=env.SUPER_ADMIN_ENABLED!=='true'||env.OPERATOR_PRICING_UI_ENABLED!=='true'||env.OPERATOR_MFA_MODE!=='native-owner'||env.OPERATOR_TOTP_ENABLED!=='true'||env.REQUIRE_CLOUDFLARE_ACCESS==='true'||env.APP_ENV!=='production'||env.APP_ORIGIN!==ORIGIN||env.AUTH_LOCAL_DEV||env.TEST_COMMERCE||env.AUTH_EMAIL_MODE||!env.DB?.batch;
 if(disabled||url.origin!==ORIGIN)return message('Not available','Pricing management is not available.',404);
 const writing=path===EDIT;
 if((writing&&request.method!=='POST')||(!writing&&!['GET','HEAD'].includes(request.method)))return message('Method unavailable','This action is not available.',405);
 if(writing&&(request.headers.get('origin')!==ORIGIN||url.search||['cross-site','same-site'].includes(request.headers.get('sec-fetch-site'))))return message('Access denied','Return to the pricing page before saving.',403);
 // Prevent cross-origin navigation and speculative requests from producing privileged audit rows/data.
 if(!writing){const site=request.headers.get('sec-fetch-site'), origin=request.headers.get('origin');
  if(!['same-origin','none'].includes(site)||(origin!==null&&origin!==ORIGIN)||request.headers.get('purpose')==='prefetch'||request.headers.get('sec-purpose')?.includes('prefetch'))return message('Access denied','Open pricing directly from your signed-in Shubhavele account.',403);
 }
 const offer=url.searchParams.get('offer'), before=url.searchParams.get('before');
 const keys=[...url.searchParams.keys()];
 if(new Set(keys).size!==keys.length||keys.some(k=>!['offer','before'].includes(k))||(offer!==null&&!id(offer))||(before!==null&&(!offer||!int(before))))return message('Invalid request','Open the latest pricing catalogue and try again.',400);
 try{
  const user=await resolveIdentity(request,env);
  if(user?.emailVerified!==true)return message('Sign in required','Sign in to the verified owner account to manage pricing.',401,'<p><a href="/app/?entry=admin">Sign in</a></p>');
  if(user.id!==env.OPERATOR_TOTP_OWNER_ID)return message('Permission required','Pricing management is limited to the authorized owner.',403);
  const proof=await resolveProof(request,env);
  if(!proof||proof.subject!==user.id||!positive(proof.issuedAt)||!positive(proof.expiresAt)||proof.issuedAt>Date.now()||proof.expiresAt<=Date.now()||proof.expiresAt-proof.issuedAt>300000)return message('Verify your identity','A fresh password and authenticator verification is required to manage pricing.',403,'<p><a href="/app/operator-mfa/">Verify owner identity</a></p>');
  const proxy=async(command)=>{
   const res=await executeNativePricing(env,proof,command);
   if(!sameProof(proof,await resolveProof(request,env)))return {status:401};
   if(![200,201].includes(res.status))return {status:res.status};
   return {status:res.status,body:await res.json()};
  };
  const fail=(r,retry=null)=>{
   if(r.status===401)return message('Verification expired','Verify again before retrying. A draft saved before the session expired remains in version history.',403,'<p><a href="/app/operator-mfa/">Verify owner identity</a></p>');
   if(r.status===403)return message('Pricing permission required','You need a separately authorized pricing permission. Dashboard access alone is not enough.',403);
   if(r.status===409)return message('Draft changed or not permitted','Your edit was not applied to the current draft. Open the latest version and compare your changes before saving again.',409,retry?'<p><a href="'+ROOT+'?offer='+esc(retry.offerId)+'">Open latest version</a></p>':'');
   if(r.status===404)return message('Offer unavailable','The requested draft could not be found.',404);
   return message('Temporarily unavailable','Pricing could not be confirmed. Refresh the catalogue or retry the identical edit; a saved operation will not create another revision.',503,retry?'<p>Use the original form in your browser history to retry the same operation.</p>':'');
  };
  // This protected route deliberately retains the deployed legacy contract. The
  // optional terms capability belongs to a separate development-only consumer.
  if(writing){const cmd=await parseOperatorPricingForm(request);if(!cmd)return message('Check the form','Use a valid positive quantity and an amount in rupees with at most two decimal places.',400);
    const r=await proxy(cmd);if(!r.body)return fail(r,cmd);const v=r.body.offer;if(!validOffer(v)||v.id!==cmd.offerId||v.revision!==cmd.expectedRevision+1)return fail({status:503},cmd);
    return page('Draft saved',`<h1>Draft saved</h1><p><strong>${esc(v.label)}</strong> · version ${v.revision} · ₹${showMoney(v.amountPaisa)}</p>${r.body.replayed===true?'<p>This version had already been saved. No duplicate was created.</p>':''}${notice}<p><a href="${ROOT}?offer=${esc(v.id)}">Open saved draft and history</a></p>`);
  }
  const r=await proxy({action:'catalogue'});if(!r.body)return fail(r);const rows=r.body.offers;
  const canEdit=r.body.canEditDrafts;
  const terms=readTermsCapability(r.body);
  if(terms===null||!Array.isArray(rows)||rows.length>50||!rows.every(v=>validOffer(v,terms))||typeof canEdit!=='boolean')return fail({status:503});
  if(offer===null)return catalogue(rows,canEdit,terms);
  const o=rows.find(v=>v.id===offer);if(!o)return fail({status:404});
  const h=await proxy({action:'history',offerId:offer,beforeRevision:before===null?null:int(before)});
  if(!h.body)return fail(h);
  if(!Array.isArray(h.body.offers)||h.body.offers.length>50||readTermsCapability(h.body)!==terms||!h.body.offers.every(v=>validOffer(v,terms)&&v.id===offer)||!nullable(h.body.nextBeforeRevision)||typeof h.body.canEditDrafts!=='boolean')return fail({status:503});
  // History is the later scoped read for detail pages; its authority snapshot
  // may have changed since the catalogue lookup. Writes still recheck.
  return renderOperatorPricingDetail(o,h.body.offers,h.body.nextBeforeRevision,before===null,h.body.canEditDrafts,terms);
 }catch{return message('Temporarily unavailable','Pricing could not be confirmed. Try again after refreshing.',503)}
 };
}
export const handleOperatorPricing=createOperatorPricingHandler();
);
const integerPattern=/^\d{1,16}$/;
function fromDecimal(s,scale){if(typeof s!=='string'||!decimalPattern(scale).test(s))return null;const [whole,frac='']=s.split('.');const n=BigInt(whole)*10n**BigInt(scale)+BigInt(frac.padEnd(scale,'0'));return n<=BigInt(Number.MAX_SAFE_INTEGER)?Number(n):null}
function int(s){return typeof s==='string'&&/^\d{1,16}$/.test(s)&&positive(Number(s))?Number(s):null}
const capText=x=>x===null?'Not approved':x.toLocaleString('en-IN');
const caps=o=>`<dl><dt>Storage</dt><dd>${esc(o.storageBytes===null?'Not approved':toDecimal(o.storageBytes,9)+' GB')}</dd><dt>Photos</dt><dd>${esc(capText(o.photoCount))}</dd><dt>Trial days</dt><dd>${esc(capText(o.trialDays))}</dd></dl>`;
const amountOrNull=x=>x===null||(Number.isSafeInteger(x)&&x>=0);
const hostedOffer=id=>['standard-invitation','premium-invitation','signature-invitation'].includes(id);
const termKeys=['taxTreatment','taxRateBasisPoints','initialHostingMonths','renewalAmountPaisa','renewalMonths'];
const termInputs=['taxTreatment','taxRatePercent','initialHostingMonths','renewalPrice','renewalMonths'];
const advertisedInputs=['referencePrice','advertisedTotalTaxInclusive'];
const advertisedKeys=['referenceAmountPaisa','advertisedTotalTaxInclusive','advertisedPriceDraftRecorded'];
const invitationOffer=id=>['printable-invitation','animated-save-the-date','standard-invitation','premium-invitation','signature-invitation'].includes(id);
function validAdvertised(o){
 return (o.referenceAmountPaisa===null||(positive(o.referenceAmountPaisa)&&invitationOffer(o.id??o.offerId)&&o.referenceAmountPaisa>=o.amountPaisa))
 &&[null,true].includes(o.advertisedTotalTaxInclusive)
 &&(o.advertisedTotalTaxInclusive===null||(invitationOffer(o.id??o.offerId)&&o.amountPaisa>0&&[null,'inclusive'].includes(o.taxTreatment)));
}
const taxLabels={inclusive:'Tax inclusive',exclusive:'Tax exclusive','not-applicable':'Not applicable'};
function validTerms(o){
 if(![null,'inclusive','exclusive','not-applicable'].includes(o.taxTreatment)||!amountOrNull(o.taxRateBasisPoints)||
 ![null,12].includes(o.initialHostingMonths)||!amountOrNull(o.renewalAmountPaisa)||!nullable(o.renewalMonths))return false;
 if(([null,'not-applicable'].includes(o.taxTreatment))!==(o.taxRateBasisPoints===null))return false;
 if((o.renewalAmountPaisa===null)!==(o.renewalMonths===null)||o.renewalMonths!==null&&o.initialHostingMonths===null)return false;
 if((o.initialHostingMonths!==null||o.renewalMonths!==null)&&!hostedOffer(o.id??o.offerId))return false;
 if((o.id??o.offerId)==='studio-trial'&&termKeys.some(k=>o[k]!==null))return false;
 return true;
}
function validOffer(o,terms=false,advertised=false){return o&&id(o.id)&&positive(o.revision)&&typeof o.label==='string'&&o.label.length<=80&&['invitation','studio','event-media'].includes(o.family)&&['one-time','monthly','per-event','trial'].includes(o.billingBasis)&&Number.isSafeInteger(o.amountPaisa)&&o.amountPaisa>=0&&[o.storageBytes,o.photoCount,o.trialDays].every(nullable)&&o.state==='private-draft'&&o.publicDisplay===false&&o.liveCheckout===false&&o.currency==='INR'&&[o.hostingDays,o.guestAccessDays,o.retentionDays,o.seatCount].every(v=>v===null)&&
 (terms?validTerms(o)&&typeof o.termsDraftRecorded==='boolean'&&(o.termsDraftRecorded||termKeys.every(k=>o[k]===null))&&o.initialHostingStartBasis===(o.initialHostingMonths===null?null:'first-successful-publication'):
 o.taxTreatment===null&&[...termKeys.slice(1),'termsDraftRecorded','initialHostingStartBasis'].every(k=>!Object.hasOwn(o,k)))&&
 (advertised?terms&&validAdvertised(o)&&typeof o.advertisedPriceDraftRecorded==='boolean'&&(o.advertisedPriceDraftRecorded?invitationOffer(o.id)&&o.termsDraftRecorded:o.referenceAmountPaisa===null&&o.advertisedTotalTaxInclusive===null):advertisedKeys.every(k=>!Object.hasOwn(o,k)))}
const readTermsCapability=data=>data?.termsDraftEnabled===true?true:data?.termsDraftEnabled===undefined||data?.termsDraftEnabled===false?false:null;
const unset='Not set';
function commercialCaps(o,terms,advertised=false){
 if(!terms)return '<p class="help">Tax and hosting draft settings are unavailable here.</p>';
 return `<dl><dt>Draft tax treatment</dt><dd>${esc(o.taxTreatment===null?unset:taxLabels[o.taxTreatment])}</dd><dt>Draft tax rate</dt><dd>${esc(o.taxRateBasisPoints===null?unset:toDecimal(o.taxRateBasisPoints,2)+'%')}</dd><dt>Initial hosting term</dt><dd>${esc(o.initialHostingMonths===null?unset:'12 months from first successful publication')}</dd><dt>Draft renewal price</dt><dd>${esc(o.renewalAmountPaisa===null?unset:'₹'+showMoney(o.renewalAmountPaisa))}</dd><dt>Draft renewal period</dt><dd>${esc(o.renewalMonths===null?unset:o.renewalMonths+' months')}</dd></dl><p class="help">${o.termsDraftRecorded?'Draft terms recorded in this version.':'No draft terms recorded in this version.'} No rate, renewal or hosting entitlement is activated.</p>${advertised&&invitationOffer(o.id)?`<dl><dt>Draft reference price</dt><dd>${esc(o.referenceAmountPaisa===null?unset:'₹'+showMoney(o.referenceAmountPaisa))}</dd><dt>Advertised total tax-inclusive intent</dt><dd>${o.advertisedTotalTaxInclusive===true?'Tax inclusive (draft intent)':unset}</dd></dl><p class="help">${o.advertisedPriceDraftRecorded?'Advertised price metadata recorded in this version.':'No advertised price metadata recorded in this version.'} Reference price does not confirm a discount. Tax-inclusive intent does not establish a tax rate or exemption.</p>`:''}`;
}
function card(o,canEdit,terms){return `<article class="card"><span class="tag">Private draft · v${o.revision}</span><h3>${esc(o.label)}</h3><p class="price">₹${showMoney(o.amountPaisa)} <span class="basis">${esc(basis(o.billingBasis))}</span></p>${caps(o)}${commercialCaps(o,terms)}<a href="${ROOT}?offer=${esc(o.id)}">${canEdit?'Edit draft or see history':'View draft and history'} →</a></article>`}
function catalogue(offers,canEdit,terms){return page('Pricing drafts',`<p class="eyebrow">Commercial settings</p><h1>Pricing drafts</h1><p class="muted">${canEdit?'Manage future offers and review earlier versions. Editing requires a separate pricing permission and fresh MFA.':'Read-only pricing access. Review private drafts and earlier versions; a separate pricing edit permission and fresh MFA are required to save changes.'}</p>${notice}${[['invitation','Invitation websites and cards'],['studio','Photo Studio plans'],['event-media','Live event photos']].map(([family,title])=>`<section class="group"><h2>${title}</h2><div class="grid">${offers.filter(o=>o.family===family).map(o=>card(o,canEdit,terms)).join('')||'<p>No offers available.</p>'}</div></section>`).join('')}`)}
function input(label,name,value,help,readonly=false){return `<label>${esc(label)}<input name="${name}" value="${esc(value)}" inputmode="decimal" required maxlength="32" ${readonly?'readonly':''}><span class="help">${esc(help)}</span></label>`}
function hidden(name,v){return `<input type="hidden" name="${name}" value="${esc(v)}">`}
function optionalInput(label,name,value,help){return `<label>${esc(label)}<input name="${name}" value="${esc(value)}" inputmode="decimal" maxlength="32"><span class="help">${esc(help)}</span></label>`}
function termFields(o,terms){
 if(!terms)return '<p class="help">Tax, initial hosting and renewal draft settings are unavailable here. Existing price and capacity fields remain separate.</p>';
 if(o.id==='studio-trial')return '<p class="help">Commercial tax and hosting draft settings are not supported for the free Studio trial.</p>';
 const decimal=(value,scale)=>value===null?'':toDecimal(value,scale);
 return `<fieldset><legend>Private tax and hosting draft settings</legend><p class="help">Leave a field blank when unset. Zero is an explicit value, not unset. These are draft terms only, not a tax calculation, charge or published offer.</p><div class="fields">
 <label>Tax treatment<select name="taxTreatment">${[[null,unset],...Object.entries(taxLabels)].map(([k,v])=>`<option value="${esc(k)}" ${o.taxTreatment===k?'selected':''}>${esc(v)}</option>`).join('')}</select></label>
 ${optionalInput('Tax rate (%)','taxRatePercent',decimal(o.taxRateBasisPoints,2),'Up to two decimal places; enter a rate only for inclusive or exclusive treatment.')}
 ${hostedOffer(o.id)?`<label>Initial hosting term<select name="initialHostingMonths"><option value="" ${o.initialHostingMonths===null?'selected':''}>Not set</option><option value="12" ${o.initialHostingMonths===12?'selected':''}>12 months from first successful publication</option></select></label>
 ${optionalInput('Renewal price in ₹','renewalPrice',decimal(o.renewalAmountPaisa,2),'Optional private amount; enter with renewal period.')}
 ${optionalInput('Renewal period (months)','renewalMonths',o.renewalMonths??'','Whole positive months; enter with renewal price and initial term.')}`:'<p class="help">Initial hosting and renewal settings are not supported for this offer.</p>'}</div></fieldset>`;
}
function advertisedFields(o,advertised){
 if(!advertised||!invitationOffer(o.id))return '';
 return `<fieldset><legend>Private advertised price metadata</legend><div class="fields">${invitationOffer(o.id)?optionalInput('Reference price in ₹','referencePrice',o.referenceAmountPaisa===null?'':toDecimal(o.referenceAmountPaisa,2),'Optional, at least the selling amount. It does not establish a discount.'):''}
 <label>Advertised total tax-inclusive intent<select name="advertisedTotalTaxInclusive"><option value="" ${o.advertisedTotalTaxInclusive===null?'selected':''}>Not set</option><option value="true" ${o.advertisedTotalTaxInclusive===true?'selected':''}>Tax inclusive (draft intent)</option></select><span class="help">This is not a tax rate, exemption, calculation or published offer.</span></label></div></fieldset>`;
}
function editForm(o,operation=crypto.randomUUID(),reason='market-review',terms=false,advertised=false){
 return `<form action="${EDIT}" method="post" data-pricing-edit><fieldset><legend>Revise current draft v${o.revision}</legend>${hidden('offerId',o.id)}${hidden('expectedRevision',o.revision)}${hidden('operation',operation)}
 <div class="fields">${input('Price in ₹','price',toDecimal(o.amountPaisa,2),o.billingBasis==='trial'?'Trial must remain free.':'Indian rupees, up to two decimal places.',o.billingBasis==='trial')}${o.storageBytes===null?'<p><b>Storage:</b><br>Not approved</p>':input('Storage in GB','storageGB',toDecimal(o.storageBytes,9),'Decimal GB, 1 GB = 1,000,000,000 bytes.')}${o.photoCount===null?'<p><b>Photo limit:</b><br>Not approved</p>':input('Photo limit','photoCount',o.photoCount,'Whole number of photos.')}${o.trialDays===null?'':input('Trial days','trialDays',o.trialDays,'Whole days. Draft only.')}</div>
 ${termFields(o,terms)}${advertisedFields(o,advertised)}<label>Reason<select name="reason">${[['market-review','Market review'],['owner-adjustment','Owner adjustment'],['correction','Correction']].map(([k,v])=>`<option value="${k}" ${reason===k?'selected':''}>${v}</option>`).join('')}</select></label>
 <p class="help">Saving creates a new private version. It does not publish or activate pricing. Earlier versions remain unchanged.</p><button type="submit">Save as new draft</button><span class="help" role="status" aria-live="polite"></span></fieldset></form>`
}
// Optional display envelope, accepted only from an already-authorized,
// server-resolved caller which has confirmed its selection/feedback. This
// renderer does not read receipts, infer outcomes, authorize or enable actions.
// Existing mounted callers omit it; malformed or noncurrent decoration fails
// closed without changing the authorized ordinary private detail.
function pricingDetailDisplay(o,latest,display){
 if(latest!==true||display===undefined||display===null)return '';
 let value;
 try{
  if(typeof display!=='object'||Array.isArray(display)||![Object.prototype,null].includes(Object.getPrototypeOf(display)))return '';
  const keys=['offerId','privateRevision','selectionRecorded','feedback'];
  if(Reflect.ownKeys(display).length!==keys.length)return '';
  value=Object.create(null);
  for(const key of keys){
   const d=Object.getOwnPropertyDescriptor(display,key);
   if(!d||!Object.hasOwn(d,'value')||!d.enumerable)return '';
   value[key]=d.value;
  }
 }catch{return ''}
 if(value.offerId!==o.id||value.privateRevision!==o.revision||typeof value.selectionRecorded!=='boolean'||
    ![null,'failed-recheck','outcome-unconfirmed','historical-record'].includes(value.feedback))return '';
 const receipt=value.selectionRecorded?renderAdminSavedOfferReviewView('Draft revision '+o.revision):'';
 const feedback=value.feedback===null?'':'<div role="status" aria-label="Pricing review feedback">'+renderAdminPricingDispatchFeedbackView(value.feedback)+'</div>';
 return receipt+feedback;
}
export function renderOperatorPricingDetail(o,history,next,latest,canEdit,terms=false,advertised=false,display=undefined){
 if(typeof advertised!=='boolean'||typeof terms!=='boolean'||advertised&&!terms||typeof latest!=='boolean'||typeof canEdit!=='boolean'||!validOffer(o,terms,advertised)||!Array.isArray(history)||history.length>50||!history.every(v=>validOffer(v,terms,advertised)&&v.id===o.id)||!nullable(next)||(latest&&history[0]?.revision!==o.revision))return message('Temporarily unavailable','Pricing could not be confirmed. Try again after refreshing.',503);
 return page(o.label,`<span class="tag">Draft only · v${o.revision}</span><h1>${esc(o.label)}</h1><p class="price">₹${showMoney(o.amountPaisa)} <span class="basis">${esc(basis(o.billingBasis))}</span></p>${notice}<div class="panel">${commercialCaps(o,terms,advertised)}${!latest?'<p>You are viewing older history. <a href="'+ROOT+'?offer='+esc(o.id)+'">Open the latest draft</a>'+(canEdit?' to edit.':'. Read-only pricing access.')+'</p>':canEdit?editForm(o,undefined,undefined,terms,advertised):'<p><strong>Read-only pricing access.</strong> A separate pricing edit permission and fresh MFA are required to save draft revisions.</p>'}</div><section class="group"><h2>Version history</h2><div class="history panel">${history.map(v=>`<article><h3>v${v.revision} · ₹${showMoney(v.amountPaisa)}</h3><p class="meta">${esc(v.reason)} · ${v.recordedAt?esc(new Date(v.recordedAt).toISOString().slice(0,16).replace('T',' ')+' UTC'):'Owner-approved seed (24 Dec 2026)'}</p>${caps(v)}${commercialCaps(v,terms,advertised)}</article>`).join('')||'<p>No older revisions on this page.</p>'}</div>${next?`<p><a href="${ROOT}?offer=${esc(o.id)}&amp;before=${next}">Older versions →</a></p>`:''}</section>${pricingDetailDisplay(o,latest,display)}`)}
export async function parseOperatorPricingForm(req,terms=false,advertised=false){
 if(typeof advertised!=='boolean'||typeof terms!=='boolean'||advertised&&!terms)return null;
 if((req.headers.get('content-type')||'').split(';')[0].toLowerCase()!=='application/x-www-form-urlencoded'||!req.body)return null;
 const reader=req.body.getReader(),decoder=new TextDecoder('utf-8',{fatal:true});let bytes=0,text='';
 try{while(true){const {done,value}=await reader.read();if(done)break;bytes+=value.byteLength;if(bytes>4096){await reader.cancel();return null}text+=decoder.decode(value,{stream:true})}text+=decoder.decode()}catch{return null}finally{reader.releaseLock()}
 const pairs=new URLSearchParams(text), allowed=['offerId','expectedRevision','operation','reason','price','storageGB','photoCount','trialDays',...(terms?termInputs:[]),...(advertised?advertisedInputs:[])];
 const seen=new Set();for(const [k,v] of pairs){if(!allowed.includes(k)||seen.has(k)||v.length>80)return null;seen.add(k)}
 const get=k=>pairs.get(k), expectedRevision=int(get('expectedRevision')),amountPaisa=fromDecimal(get('price'),2);
 const storageBytes=seen.has('storageGB')?fromDecimal(get('storageGB'),9):null, photoCount=seen.has('photoCount')?int(get('photoCount')):null, trialDays=seen.has('trialDays')?int(get('trialDays')):null;
 if(!id(get('offerId'))||!expectedRevision||!/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(get('operation')||'')||!['market-review','owner-adjustment','correction'].includes(get('reason'))||amountPaisa===null||['storageGB','photoCount','trialDays'].some((k,i)=>seen.has(k)&&![storageBytes,photoCount,trialDays][i]))return null;
 const command={action:'revise',offerId:get('offerId'),expectedRevision,operation:get('operation'),reason:get('reason'),amountPaisa,storageBytes,photoCount,trialDays};
 if(!terms)return command;
 const offer=command.offerId, expected=offer==='studio-trial'?[]:hostedOffer(offer)?termInputs:termInputs.slice(0,2);
 if(termInputs.some(k=>seen.has(k)!==expected.includes(k)))return null;
 const rawRate=get('taxRatePercent'),rawRenewal=get('renewalPrice'),rawMonths=get('renewalMonths'),rawInitial=get('initialHostingMonths');
 const taxRateBasisPoints=rawRate===null||rawRate===''?null:fromDecimal(rawRate,2),renewalAmountPaisa=rawRenewal===null||rawRenewal===''?null:fromDecimal(rawRenewal,2),renewalMonths=rawMonths===null||rawMonths===''?null:int(rawMonths);
 if((rawRate&&taxRateBasisPoints===null)||(rawRenewal&&renewalAmountPaisa===null)||(rawMonths&&renewalMonths===null)||![null,'','12'].includes(rawInitial))return null;
 const full={...command,taxTreatment:get('taxTreatment')||null,taxRateBasisPoints,initialHostingMonths:rawInitial==='12'?12:null,renewalAmountPaisa,renewalMonths};
 if(!validTerms(full))return null;
 if(!advertised)return full;
 const fields=invitationOffer(offer)?advertisedInputs:[];
 if(advertisedInputs.some(k=>seen.has(k)!==fields.includes(k)))return null;
 const rawReference=get('referencePrice'),rawInclusive=get('advertisedTotalTaxInclusive');
 const referenceAmountPaisa=rawReference===null||rawReference===''?null:fromDecimal(rawReference,2);
 if((rawReference&&referenceAmountPaisa===null)||![null,'','true'].includes(rawInclusive))return null;
 const complete={...full,referenceAmountPaisa,advertisedTotalTaxInclusive:rawInclusive==='true'?true:null};
 return validAdvertised(complete)?complete:null;
}
const sameProof=(a,b)=>b&&a.subject===b.subject&&a.sessionId===b.sessionId&&a.issuedAt===b.issuedAt&&a.expiresAt===b.expiresAt&&b.expiresAt>Date.now();
export function createOperatorPricingHandler(resolveProof=resolveNativeOperatorAssurance){
 return async function handle(request,env,resolveIdentity){
 const url=new URL(request.url), path=url.pathname;
 if(path!==ROOT&&path!==ROOT.slice(0,-1)&&path!==EDIT)return null;
 const disabled=env.SUPER_ADMIN_ENABLED!=='true'||env.OPERATOR_PRICING_UI_ENABLED!=='true'||env.OPERATOR_MFA_MODE!=='native-owner'||env.OPERATOR_TOTP_ENABLED!=='true'||env.REQUIRE_CLOUDFLARE_ACCESS==='true'||env.APP_ENV!=='production'||env.APP_ORIGIN!==ORIGIN||env.AUTH_LOCAL_DEV||env.TEST_COMMERCE||env.AUTH_EMAIL_MODE||!env.DB?.batch;
 if(disabled||url.origin!==ORIGIN)return message('Not available','Pricing management is not available.',404);
 const writing=path===EDIT;
 if((writing&&request.method!=='POST')||(!writing&&!['GET','HEAD'].includes(request.method)))return message('Method unavailable','This action is not available.',405);
 if(writing&&(request.headers.get('origin')!==ORIGIN||url.search||['cross-site','same-site'].includes(request.headers.get('sec-fetch-site'))))return message('Access denied','Return to the pricing page before saving.',403);
 // Prevent cross-origin navigation and speculative requests from producing privileged audit rows/data.
 if(!writing){const site=request.headers.get('sec-fetch-site'), origin=request.headers.get('origin');
  if(!['same-origin','none'].includes(site)||(origin!==null&&origin!==ORIGIN)||request.headers.get('purpose')==='prefetch'||request.headers.get('sec-purpose')?.includes('prefetch'))return message('Access denied','Open pricing directly from your signed-in Shubhavele account.',403);
 }
 const offer=url.searchParams.get('offer'), before=url.searchParams.get('before');
 const keys=[...url.searchParams.keys()];
 if(new Set(keys).size!==keys.length||keys.some(k=>!['offer','before'].includes(k))||(offer!==null&&!id(offer))||(before!==null&&(!offer||!int(before))))return message('Invalid request','Open the latest pricing catalogue and try again.',400);
 try{
  const user=await resolveIdentity(request,env);
  if(user?.emailVerified!==true)return message('Sign in required','Sign in to the verified owner account to manage pricing.',401,'<p><a href="/app/?entry=admin">Sign in</a></p>');
  if(user.id!==env.OPERATOR_TOTP_OWNER_ID)return message('Permission required','Pricing management is limited to the authorized owner.',403);
  const proof=await resolveProof(request,env);
  if(!proof||proof.subject!==user.id||!positive(proof.issuedAt)||!positive(proof.expiresAt)||proof.issuedAt>Date.now()||proof.expiresAt<=Date.now()||proof.expiresAt-proof.issuedAt>300000)return message('Verify your identity','A fresh password and authenticator verification is required to manage pricing.',403,'<p><a href="/app/operator-mfa/">Verify owner identity</a></p>');
  const proxy=async(command)=>{
   const res=await executeNativePricing(env,proof,command);
   if(!sameProof(proof,await resolveProof(request,env)))return {status:401};
   if(![200,201].includes(res.status))return {status:res.status};
   return {status:res.status,body:await res.json()};
  };
  const fail=(r,retry=null)=>{
   if(r.status===401)return message('Verification expired','Verify again before retrying. A draft saved before the session expired remains in version history.',403,'<p><a href="/app/operator-mfa/">Verify owner identity</a></p>');
   if(r.status===403)return message('Pricing permission required','You need a separately authorized pricing permission. Dashboard access alone is not enough.',403);
   if(r.status===409)return message('Draft changed or not permitted','Your edit was not applied to the current draft. Open the latest version and compare your changes before saving again.',409,retry?'<p><a href="'+ROOT+'?offer='+esc(retry.offerId)+'">Open latest version</a></p>':'');
   if(r.status===404)return message('Offer unavailable','The requested draft could not be found.',404);
   return message('Temporarily unavailable','Pricing could not be confirmed. Refresh the catalogue or retry the identical edit; a saved operation will not create another revision.',503,retry?'<p>Use the original form in your browser history to retry the same operation.</p>':'');
  };
  // This protected route deliberately retains the deployed legacy contract. The
  // optional terms capability belongs to a separate development-only consumer.
  if(writing){const cmd=await parseOperatorPricingForm(request);if(!cmd)return message('Check the form','Use a valid positive quantity and an amount in rupees with at most two decimal places.',400);
    const r=await proxy(cmd);if(!r.body)return fail(r,cmd);const v=r.body.offer;if(!validOffer(v)||v.id!==cmd.offerId||v.revision!==cmd.expectedRevision+1)return fail({status:503},cmd);
    return page('Draft saved',`<h1>Draft saved</h1><p><strong>${esc(v.label)}</strong> · version ${v.revision} · ₹${showMoney(v.amountPaisa)}</p>${r.body.replayed===true?'<p>This version had already been saved. No duplicate was created.</p>':''}${notice}<p><a href="${ROOT}?offer=${esc(v.id)}">Open saved draft and history</a></p>`);
  }
  const r=await proxy({action:'catalogue'});if(!r.body)return fail(r);const rows=r.body.offers;
  const canEdit=r.body.canEditDrafts;
  const terms=readTermsCapability(r.body);
  if(terms===null||!Array.isArray(rows)||rows.length>50||!rows.every(v=>validOffer(v,terms))||typeof canEdit!=='boolean')return fail({status:503});
  if(offer===null)return catalogue(rows,canEdit,terms);
  const o=rows.find(v=>v.id===offer);if(!o)return fail({status:404});
  const h=await proxy({action:'history',offerId:offer,beforeRevision:before===null?null:int(before)});
  if(!h.body)return fail(h);
  if(!Array.isArray(h.body.offers)||h.body.offers.length>50||readTermsCapability(h.body)!==terms||!h.body.offers.every(v=>validOffer(v,terms)&&v.id===offer)||!nullable(h.body.nextBeforeRevision)||typeof h.body.canEditDrafts!=='boolean')return fail({status:503});
  // History is the later scoped read for detail pages; its authority snapshot
  // may have changed since the catalogue lookup. Writes still recheck.
  return renderOperatorPricingDetail(o,h.body.offers,h.body.nextBeforeRevision,before===null,h.body.canEditDrafts,terms);
 }catch{return message('Temporarily unavailable','Pricing could not be confirmed. Try again after refreshing.',503)}
 };
}
export const handleOperatorPricing=createOperatorPricingHandler();
