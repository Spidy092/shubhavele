// Isolated first-party development study. No network, ID, vendor SDK, cookie,
// export transport, persistent event log, or cross-page visitor correlation.
export const CHOICE_KEY='shv-privacy-choice-v1';
const STEPS=Object.freeze({catalogue:Object.freeze(['catalogue_view','catalogue_browse','catalogue_filter','template_preview_click','customize_click']),
 'customer-editor':Object.freeze(['customer_editor_save_click','customer_editor_section_add','customer_editor_section_move','customer_editor_preview_click','customer_editor_checkout_click'])});
const optOut=()=>({analytics:false,marketing:false});
function choice(s){return typeof s==='string' && /^1:[01][01]$/.test(s)?{analytics:s[2]==='1',marketing:s[3]==='1'}:null;}
export function activeSurface({hostname,pathname,search='',hash=''},declared){
 if(!['localhost','127.0.0.1','[::1]'].includes(hostname))return null;
 // No marketing or editor telemetry on hash links used for receipts, tokens or reviews.
 if(hash && !(declared==='catalogue' && ['#main','#collection','#how','#showcase'].includes(hash)))return null;
 if(declared==='catalogue' && pathname==='/'){
   // Fail closed on credential-bearing query names, without retaining values.
   if(typeof search!=='string'||search.length>2048)return null;
   const allowed=['utm_source','utm_medium','utm_campaign','utm_content','utm_term','gclid','fbclid','utm_id'];
   // Scan names without decoding, slicing, inspecting or retaining the corresponding values.
   for(let start=search.startsWith('?')?1:0;start<search.length;){
     let end=search.indexOf('&',start);if(end<0)end=search.length;
     let eq=search.indexOf('=',start);if(eq<0||eq>end)eq=end;
     if(eq-start>16 || !allowed.includes(search.slice(start,eq)))return null;
     start=end+1;
   }
   // Only known campaign / click parameter NAMES are allowed. Their arbitrary
   // values are never persisted. Unknown names can indicate a private return.
   return 'catalogue';
 }
 return declared==='customer-editor' && pathname==='/app/' && (search===''||search==='?template=naadu')?'customer-editor':null;
}
const sources=new Map([['ig','instagram'],['instagram','instagram'],['fb','facebook'],['facebook','facebook'],['google','google']]);
const media=new Map([['cpc','paid-search'],['ppc','paid-search'],['paid_search','paid-search'],['paid-search','paid-search'],['paid_social','paid-social'],['paid-social','paid-social'],['social','social'],['organic','organic'],['referral','referral']]);
const hosts=new Map([['instagram.com','instagram'],['www.instagram.com','instagram'],['l.instagram.com','instagram'],['facebook.com','facebook'],['www.facebook.com','facebook'],['m.facebook.com','facebook'],['l.facebook.com','facebook'],['lm.facebook.com','facebook'],['google.com','google'],['www.google.com','google'],['google.co.in','google'],['www.google.co.in','google']]);
const NO_SOURCE='direct-or-unavailable';
function referral(raw){
 if(!raw)return NO_SOURCE;
 if(typeof raw!=='string'||raw.length>4096)return 'other';
 try{const u=new URL(raw);return u.protocol==='https:'&&!u.username&&!u.password&&!u.port?hosts.get(u.hostname)||'other':'other';}catch{return 'other';}
}
// A single explicitly fictional campaign is the only current campaign code.
// Neither utm_content, utm_term, gclid, fbclid nor an unknown campaign is retained.
// Tagged source takes precedence; duplicates cannot turn an ambiguous link into a named channel.
export function classifyArrival(search,referrer){
 const safe=typeof search==='string'&&search.length<=2048, params=new URLSearchParams(safe?search:'');
 const one=k=>{const v=params.getAll(k);if(!v.length)return null;if(v.length!==1 || v[0].length>64)return '';return v[0].trim().toLowerCase();};
 const src=one('utm_source'),medium=one('utm_medium'),campaign=one('utm_campaign');
 const channel=!safe?'other':src===null?referral(referrer):(sources.get(src)||'other');
 const mapped=medium===null?(src===null&&['instagram','facebook','google'].includes(channel)?'referral':'unspecified'):(media.get(medium)||'other');
 // CPC is an ad billing model, not always search traffic; never infer search
 // placement for an Instagram/Facebook/unknown campaign from CPC alone.
 const mediumBucket=medium==='cpc'||medium==='ppc'?'paid-unspecified':mapped;
 return Object.freeze({channel,medium:safe?mediumBucket:'other',campaign:!safe?'unlisted':campaign===null?'absent':campaign==='shv-local-demo'?'local-demo':'unlisted'});
}
export function createLocalConsent({surface,storage,arrival=()=>({search:'',referrer:''})}){
 if(!Object.hasOwn(STEPS,surface))throw new TypeError('Unknown consent surface');
 let prefs=null,available=true,suspended=false,lastSource=null,wasAnalytics=false,wasMarketing=false;
 const counts=new Map();
 function sync(){
  let raw=null;try{if(suspended)throw new Error();raw=storage.getItem(CHOICE_KEY);available=true;}catch{available=false;}
  prefs=available?choice(raw):null;
  const next=prefs||optOut();
  if(!next.analytics)counts.clear();
  if(!next.marketing)lastSource=null;
  if(next.analytics&&!wasAnalytics&&surface==='catalogue')counts.set('catalogue_view',1);
  if(next.marketing&&!wasMarketing&&surface==='catalogue'){
    // Delay BOTH browser reads until opt-in. Never attempt to attribute the editor.
    const input=arrival();lastSource=classifyArrival(input?.search,input?.referrer);
  }
  wasAnalytics=next.analytics;wasMarketing=next.marketing;
 }
 function snapshot(){
  sync();
  return Object.freeze({chosen:prefs!==null,available,preferences:Object.freeze({...prefs||optOut()}),
    counts:Object.freeze(Object.fromEntries(counts)),attribution:lastSource});
 }
 function choose(next){
  if(!next || Object.keys(next).length!==2 || typeof next.analytics!=='boolean'||typeof next.marketing!=='boolean')throw new TypeError('Invalid purpose choices');
  const raw='1:'+Number(next.analytics)+Number(next.marketing);
  try{storage.setItem(CHOICE_KEY,raw);suspended=false;}
  catch{suspended=true;available=false;prefs=null;wasAnalytics=false;wasMarketing=false;lastSource=null;counts.clear();return false;}
  sync();return available && prefs?.analytics===next.analytics && prefs?.marketing===next.marketing;
 }
 function record(step){
  sync();if(!prefs?.analytics || !STEPS[surface].includes(step)||step==='catalogue_view')return false;
  counts.set(step,Math.min(65535,(counts.get(step)||0)+1));return true;
 }
 return Object.freeze({choose,record,snapshot,refresh:sync});
}
