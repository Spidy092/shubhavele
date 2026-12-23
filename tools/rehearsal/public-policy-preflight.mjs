import { createHash } from 'node:crypto';
import { mkdtemp, mkdir, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

// Offline build check only. No network, deployment, provider or identity actions.
// Never expose the manifest or approval receipt. The HTML below selects only
// named public fields; the source material may also contain private draft notes.
const esc = v => v.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'",'&#39;');
const H = value=>createHash('sha256').update(value).digest('hex');
const publicText = v => typeof v === 'string' && v.trim() === v && v.length>0 && v.length<=16000 &&
  !/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(v) &&
  !/(?:\b(?:TBD|TODO|FIXME)\b|lorem ipsum|\{\{[^}]*\}\}|\[insert[^\]]*\])/i.test(v);
const date = v => typeof v === 'string' && /^\d{4}-\d\d-\d\d$/.test(v) && !isNaN(Date.parse(v)) && new Date(v).toISOString().slice(0,10)===v;
const hostOk = h => typeof h==='string' && !/^(?:[\d.]+|localhost)$/i.test(h) && !/(?:^|\.)(?:localhost|invalid|test|local|example|example\.(?:com|org|net))$/i.test(h) &&
  h.length<=253 && h.includes('.') && h.split('.').every(x=>/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i.test(x));
function originOk(v) {
  if(typeof v!=='string')return false;
  try{const u=new URL(v);return u.origin===v && u.protocol==='https:' && !u.port && hostOk(u.hostname);}
  catch{return false;}
}
function emailOk(v) {
  return publicText(v) && /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+$/.test(v) && hostOk(v.split('@')[1]);
}
const privacyFields = ['collection','purposes','sharing','retention','deletion'];
const labels={collection:'Information we collect',purposes:'How we use information',sharing:'When information is shared',
  retention:'How long we keep information',deletion:'Access and deletion requests'};
const requiredText=(o,k,path,errors)=>{if(!publicText(o?.[k]))errors.push(path);};
const textFields=(o,keys,prefix,errors)=>{for(const k of keys)requiredText(o,k,prefix+'.'+k,errors);};
const block=(heading,value)=>'<section><h2>'+esc(heading)+'</h2><p>'+esc(value)+'</p></section>';
const emailLink=v=>'<a href="mailto:'+esc(v)+'">'+esc(v)+'</a>';
function view(brand,title,body,links,canonical) {
 return '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>'+
 esc(title)+' | '+esc(brand)+'</title>'+(canonical?'<link rel="canonical" href="'+esc(canonical)+'">':'')+'<style>html{font:100%/1.5 system-ui,sans-serif;color:#172324;background:#fff}body{margin:auto;max-width:68ch;padding:1.25rem;overflow-wrap:anywhere}nav a{display:inline-block;padding:.4rem .15rem}a{color:#164d71}p{white-space:pre-line}</style></head><body><header><a href="/">'+esc(brand)+'</a></header><main><h1>'+esc(title)+
 '</h1>'+body+'</main><footer><nav aria-label="Policy pages">'+links.filter(([label])=>label!==title).map(([label,path])=>
 '<a href="'+path+'">'+esc(label)+'</a>').join(' · ')+'</nav></footer></body></html>';
}
function candidate(profile,m) {
 const errors=[];
 if(!['google','google-legal','cashfree'].includes(profile))return {errors:['profile']};
 if(m?.schema!==1)errors.push('schema');
 if(m?.environment!=='production-candidate')errors.push('environment');
 for(const key of ['brand','operator','description','googleDataUse'])requiredText(m,key,key,errors);
 if(!originOk(m?.origin) || /(?:^|[.-])(?:sandbox|staging|localhost|test)(?:[.-]|$)/i.test(String(m?.origin).replace(/^https:\/\//,'')))errors.push('origin');
 if(typeof m?.consentPrivacyUrl!=='string' || m.consentPrivacyUrl!==m.origin+'/privacy/')errors.push('consentPrivacyUrl');
 for(const key of ['supportEmail','grievanceEmail'])if(!emailOk(m?.[key]))errors.push(key);
 if(!date(m?.effectiveDate))errors.push('effectiveDate');
 textFields(m?.privacy,privacyFields,'privacy',errors);
 if(profile==='google-legal'){
   // Noncommerce terms have their own approval profile. They must not make
   // Cashfree's purchased service terms, price or refund rules appear ready.
   for(const k of ['operatorType','operatorAddress','grievanceName','grievanceRole','previewTerms'])requiredText(m,k,k,errors);
   if(!emailOk(m?.salesEmail))errors.push('salesEmail');
   // A phone number must be explicitly approved in international form, or
   // explicitly null for this preview/auth disclosure. No legacy fallback.
   for(const k of ['supportPhone','grievancePhone'])if(m?.[k]!==null&&
     !(typeof m?.[k]==='string'&&/^\+[1-9][0-9]{6,14}$/.test(m[k])&&m[k].trim()===m[k]))errors.push(k);
 }
 if(profile==='cashfree'){
   textFields(m?.commerce,['service','term','terms','refunds','cancellations'],'commerce',errors);
   if(m?.commerce?.currency!=='INR')errors.push('commerce.currency');
   if(!Number.isSafeInteger(m?.commerce?.pricePaise)||m.commerce.pricePaise<=0 ||
     m.commerce.pricePaise>Number.MAX_SAFE_INTEGER)errors.push('commerce.pricePaise');
 }
 if(errors.length)return {errors};
 const links=[['Privacy','/privacy/'],['Contact','/contact/']];
 if(profile==='google-legal')links.push(['Terms','/terms/']);
 if(profile==='cashfree')links.push(['Terms','/terms/'],['Refunds and cancellations','/refunds/'],['Services and pricing','/services/']);
 const pages={};
 const canonical=path=>profile==='google-legal'?m.origin+path:undefined;
 const operatorAddress=profile==='google-legal'?block('Business form',m.operatorType)+block('Public business address',m.operatorAddress):'';
 const phone=v=>v?'<p>Phone: <a href="tel:'+esc(v)+'">'+esc(v)+'</a></p>':'';
 const namedGrievance=profile==='google-legal'?'<p>Grievance contact: '+esc(m.grievanceName)+' ('+esc(m.grievanceRole)+')</p>':'';
 const contactExtras=profile==='google-legal'?phone(m.supportPhone)+'<p>Sales: '+emailLink(m.salesEmail)+'</p>'+namedGrievance:'';
 const grievancePhone=profile==='google-legal'?phone(m.grievancePhone):'';
 // This is a fragment for the EXISTING homepage, not a replacement homepage.
 pages['homepage-fragment.html']='<section aria-label="About '+esc(m.brand)+'"><h2>About '+esc(m.brand)+'</h2><p>'+esc(m.description)+
 '</p><p>'+esc(m.googleDataUse)+'</p><p>'+links.map(([label,path])=>'<a href="'+esc(m.origin+path)+'">'+esc(label)+'</a>').join(' · ')+'</p></section>';
 pages['privacy/index.html']=view(m.brand,'Privacy','<p>Effective '+esc(m.effectiveDate)+'</p>'+block('Operator',m.operator)+operatorAddress+
 block('Google sign-in data',m.googleDataUse)+privacyFields.map(k=>block(labels[k],m.privacy[k])).join('')+
 namedGrievance+'<p>Privacy enquiries: '+emailLink(m.grievanceEmail)+'</p>'+grievancePhone,links,canonical('/privacy/'));
 pages['contact/index.html']=view(m.brand,'Contact',block('Operator',m.operator)+operatorAddress+'<p>Support: '+emailLink(m.supportEmail)+
 '</p>'+contactExtras+'<p>Grievances: '+emailLink(m.grievanceEmail)+'</p>'+grievancePhone,links,canonical('/contact/'));
 if(profile==='google-legal')pages['terms/index.html']=view(m.brand,'Terms','<p>Effective '+esc(m.effectiveDate)+'</p>'+block('Operator',m.operator)+block('Business form',m.operatorType)+block('Service use terms',m.previewTerms),links,canonical('/terms/'));
 if(profile==='cashfree'){
   const c=m.commerce;
   // Preserve integer paise without binary floating-point rounding.
   const amount=BigInt(c.pricePaise);
   const price=(amount/100n).toLocaleString('en-IN')+'.'+(amount%100n).toString().padStart(2,'0');
   pages['terms/index.html']=view(m.brand,'Terms',block('Service terms',c.terms)+block('Purchased term',c.term),links);
   pages['refunds/index.html']=view(m.brand,'Refunds and cancellations',block('Refunds',c.refunds)+block('Cancellations',c.cancellations),links);
   pages['services/index.html']=view(m.brand,'Services and pricing',block('Service',c.service)+block('Price','INR '+price)+block('Purchased term',c.term),links);
 }
 // Hash the exact emitted filenames and bytes AND the approval profile and origin.
 const digest=H(JSON.stringify([1,profile,m.origin,pages]));
 return {errors:[],digest,pages};
}
export function checkPolicy(profile,manifest) {
 const {errors,digest}=candidate(profile,manifest);
 return errors.length?{status:'missing-or-invalid',fields:errors}
   :{status:'awaiting-owner-approval',profile,sha256:digest};
}
export function renderApprovedPolicy(profile,manifest,receipt,now=new Date()) {
 const c=candidate(profile,manifest);
 if(c.errors.length)return {status:'missing-or-invalid',fields:c.errors};
 const today=now.toISOString().slice(0,10);
 if(receipt?.profile!==profile || receipt?.decision!=='owner-approved' || receipt?.sha256!==c.digest ||
   !publicText(receipt?.reference) || !date(receipt?.approvedOn) || receipt.approvedOn>today || manifest.effectiveDate>today) {
   return {status:'approval-required'}; // no page bytes, no public file writes
 }
 return {status:'local-bundle-only',pages:c.pages,sha256:c.digest};
}
async function run(args) {
 const [action,profile,source,approved]=args;
 if (!['check','render'].includes(action) || !['google','google-legal','cashfree'].includes(profile) ||
     !source || args.length!==(action==='check'?3:4))throw new Error('usage: check <google|google-legal|cashfree> manifest.json OR render <google|google-legal|cashfree> manifest.json receipt.json');
 const manifest=JSON.parse(await readFile(source,'utf8'));
 if(action==='check'){const r=checkPolicy(profile,manifest); console.log(JSON.stringify(r));return r.status==='awaiting-owner-approval'?0:2;}
 const r=renderApprovedPolicy(profile,manifest,JSON.parse(await readFile(approved,'utf8')));
 if(!r.pages){console.log(JSON.stringify(r));return 2;}
 const dir=await mkdtemp(join(tmpdir(),'shubhavele-policy-review-'));
 for(const [name,html] of Object.entries(r.pages)){const parts=name.split('/');
   if(parts.length>1)await mkdir(join(dir,parts[0]),{mode:0o700});
   await writeFile(join(dir,name),html,{flag:'wx',mode:0o600});}
 console.log(JSON.stringify({status:r.status,directory:dir,sha256:r.sha256}));return 0;
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 try{process.exitCode=await run(process.argv.slice(2));}
 catch(e){console.error(e.message.startsWith('usage:')?e.message:'Could not read inputs or create private review bundle.');process.exitCode=2;}
}
