import {registrationPresentationHeading as heading,registrationFieldPresentation,
 registrationChoiceCaption,registrationValidationGuidance} from '../../src/lib/admin-registration-presentation.mjs';
import {CUSTOMER_PLANNING_SETTING_KEYS} from './customer-planning.mjs';
import {ASSISTED_SUGGESTION_KEYS} from '../../src/studio/assisted-suggestion-review.mjs';
import {createLocalFormField} from '../../src/lib/admin-setting-form-state.mjs';
import {renderAdminSettingsGroupUnavailableView} from './admin-settings-group-unavailable-view.mjs';
import {createCustomerPolicyReaders} from './customer-policy-readers.mjs';

const registration=['enabled','currency','precision','minTicketMinor','maxTicketMinor','maxCapacity',
 'quantityLimit','feeMinor','feePayer','feeBasis','reservationTtlMs','maxDeadlineHorizonMs','nameLimit','maxEvents','allowDuplicateNames'];
const groups=[
 ['planning','Planning modules',CUSTOMER_PLANNING_SETTING_KEYS],
 ['suggestions','Optional AI suggestions',ASSISTED_SUGGESTION_KEYS],
 ['registrationDraft',heading.text,registration]
];
const choices={feePayer:['organizer','attendee'],feeBasis:['per_ticket','per_registration'],currency:['INR']};
const exact=(value,keys)=>value!==null&&typeof value==='object'&&!Array.isArray(value)&&
 Object.keys(value).length===keys.length&&keys.every(key=>Object.hasOwn(value,key));
const metadata=(row,revision)=>Number.isSafeInteger(row.revision)&&row.revision>0&&row.revision<=revision&&
 Number.isSafeInteger(row.recordedAt)&&row.recordedAt>0;
const esc=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('"','&quot;');
function field(key,value,isRegistration){
 const boolean=key.endsWith('_enabled')||key==='enabled'||key==='allowDuplicateNames';
 const options=boolean?['false','true']:choices[key];
 const kind=boolean?'boolean':options||key.endsWith('_currency')?'text':'number';
 const state=createLocalFormField(kind,value??undefined);
 if(value!=null && (state.validation!=='none'||(options&&!options.includes(String(value)))))throw Error();
 const label=key.replace(/^(planning|ai)\./,'').replaceAll('_',' ').replace(/([A-Z])/g,' $1').toLowerCase();
 const caption=isRegistration?registrationFieldPresentation(label):{label};
 const display=x=>({true:'Enabled',false:'Disabled',attendee:'Attendee',per_registration:'Per registration'})[x]??(isRegistration?registrationChoiceCaption(x):x);
 const current=String(state.source??'');
 const control=options?'<select name="'+key+'" data-type="'+kind+'" '+(boolean&&key!=='allowDuplicateNames'?'required':'')+'><option value="">Choose</option>'+
   options.map(x=>'<option value="'+x+'" '+(x===current?'selected':'')+'>'+esc(display(x))+'</option>').join('')+'</select>':
   '<input type="'+kind+'" name="'+key+'" value="'+esc(current)+'">';
 if(!isRegistration)return '<label>'+label+control+'</label>';
 const message=registrationValidationGuidance([{label,message:options?'Choose an option.':'Enter a value.'}]);
 const help=caption.help?'<small id="hint-'+key+'">'+esc(caption.help)+'</small>':'';
 // Help remains visible inside the label for layout, but explicitly identify
 // only the concise caption as the control name; the help is its description.
 const hint=help?' aria-labelledby="label-'+key+'" aria-describedby="hint-'+key+'"':'';
 const captionText=help?'<span id="label-'+key+'">'+esc(caption.label)+'</span>':esc(caption.label);
 const attributes=hint+' data-empty="'+esc(message)+'" name=';
 return '<label><span>'+captionText+help+'</span>'+control.replace(' name=',attributes)+'</label>';
}
async function section(env,proof,[group,title,keys]){
 const {subject,issuedAt,expiresAt}=proof;
 const response=await env.CUSTOMER_POLICY_ADMIN.fetch(new Request('https://operator.internal/business-settings',{
   method:'POST',redirect:'manual',headers:{'content-type':'application/json'},
   body:JSON.stringify({action:'readCustomerPolicy',group,subject,issuedAt,expiresAt})}));
 // Only the existing private service's explicit unavailable envelope can
 // omit one group's form. Unexpected status/body or invalid success still
 // fails the whole page; no unavailable-group payload is rendered.
 if(response.status===503){
  const data=await response.json();
  if(!exact(data,['error'])||data.error!=='settings_unavailable')throw Error();
  return {available:false,html:renderAdminSettingsGroupUnavailableView(group==='registrationDraft'?'registration':group)};
 }
 if(response.status!==200)throw Error();
 const data=await response.json();
 if(!exact(data,['group','revision','publication']))throw Error();
 const {revision,publication}=data;
 if(data.group!==group||!Number.isSafeInteger(revision)||revision<0||
    (revision===0?publication!==null:!publication))throw Error();
 if(revision){
  if(group==='registrationDraft'){
   const fields=publication?.enabled===false?['enabled','revision','recordedAt']:[...keys,'revision','recordedAt'];
   if(!exact(publication,fields)||publication.revision!==revision||!metadata(publication,revision))throw Error();
  }else{
   if(!Array.isArray(publication)||publication.length!==keys.length||
      new Set(publication.map(row=>row?.key)).size!==keys.length||
      publication.some(row=>!exact(row,['key','value','revision','recordedAt'])||!keys.includes(row.key)||!metadata(row,revision)))throw Error();
  }
 }
 // A shape-valid successful private receipt must also contain values the
 // existing published policy readers accept. Use the actual local receipt
 // observation for value/time consistency only; no new freshness or authority claim.
 if(revision){
  const observedAt=Date.now();
  if(group==='registrationDraft'&&publication.enabled===false){
   // The intentionally disabled publication is not an enabled draft.
   if(publication.recordedAt>observedAt)throw Error();
  }else{
   const readers=createCustomerPolicyReaders({async readPublished(){
    return group==='registrationDraft'?{...publication,observedAt}:{rows:publication,observedAt};
   }});
   const read=group==='planning'?readers.customerPlanningReadPolicy:
    group==='suggestions'?readers.assistedSuggestionReadPolicy:readers.eventRegistrationDraftReadPolicy;
   if(!await read({requestReceivedAt:observedAt}))throw Error();
  }
 }
 const values=!revision?{}:group==='registrationDraft'?publication:
   Object.fromEntries(publication.map(row=>[row.key,row.value]));
 if(revision && !(group==='registrationDraft'&&values.enabled===false) &&
   keys.some(k=>!Object.hasOwn(values,k)))throw Error();
 return {available:true,html:'<form method="post" data-policy="'+group+'" data-revision="'+revision+'"><fieldset><legend>'+title+
   '</legend><p>'+(revision?'Loaded revision '+revision:'No settings published yet.')+'</p>'+
   (group==='registrationDraft'?'<p>Saving with Disabled selected stores only that setting. Other values shown in this form are not saved and are cleared when you reload.</p>':'')+
   keys.map(k=>field(k,values[k],group==='registrationDraft')).join('')+'</fieldset><button disabled>Save '+title.toLowerCase()+
   '</button> <output aria-live="polite"></output></form>'};
}

export async function customerSettingsPage(request,env,identity,assurance){
 const headers={'Cache-Control':'private, no-store','Content-Type':'text/html; charset=utf-8',
   'Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff',
   'Content-Security-Policy':"default-src 'none'; style-src 'unsafe-inline'; script-src 'self'; connect-src 'self'; form-action 'none'; frame-ancestors 'none'; base-uri 'none'"};
 const deny=()=>new Response('Settings unavailable.',{status:403,headers});
 if(request.method!=='GET'||new URL(request.url).search||env.CUSTOMER_POLICY_PUBLICATION!=='enabled'||
    !env.CUSTOMER_POLICY_ADMIN?.fetch||env.NATIVE_POLICY_SAVE!=='enabled')return deny();
 try{
   const user=await identity(request,env);
   if(user?.emailVerified!==true||!user.id||user.id!==env.OPERATOR_TOTP_OWNER_ID||user.id!==env.OPERATOR_NATIVE_OWNER_ID)return deny();
   const proof=await assurance(request,env);
   if(!proof?.sessionId||proof.subject!==user.id)return deny();
   const forms=await Promise.all(groups.map(g=>section(env,proof,g)));
   const again=await assurance(request,env);
   if(!again||['subject','sessionId','issuedAt','expiresAt'].some(k=>again[k]!==proof[k])||again.expiresAt<=Date.now())return deny();
   if(!forms.some(group=>group.available))return deny();
   return new Response(`<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
   <title>Customer settings</title><style>body{font:1rem/1.5 system-ui;margin:2rem auto;padding:0 1rem;max-width:48rem;color:#402132;background:#fffaf4}
   main{overflow-wrap:anywhere}legend,button{box-sizing:border-box;max-width:100%;white-space:normal;overflow-wrap:anywhere}form,#invitation-access-reference,.settings-group>section[aria-label]{padding:1rem;margin:1rem 0;background:white;border:1px solid #decfc4;border-radius:1rem}#invitation-access-reference h2,.settings-group>section[aria-label] h2{font-size:1.3rem;margin:0 0 .5rem}#invitation-access-reference dt{font-weight:bold}#invitation-access-reference dd{margin:0 0 .7rem}
   fieldset{border:0;min-width:0;padding:0}legend{font-size:1.3rem;font-weight:bold}
   label{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(15rem,100%),1fr));align-items:center;gap:.4rem;margin:.7rem 0}
   [data-policy="registrationDraft"] legend{word-break:${heading.style.wordBreak};overflow-wrap:${heading.style.overflowWrap};hyphens:${heading.style.hyphens}}
   small{display:block;font-size:.86em;color:#594252} [aria-invalid="true"]{outline:2px solid #96253f}
   @media(max-width:600px){body{padding:0 12px}form,#invitation-access-reference,.settings-group>section[aria-label]{padding:12px} [data-policy="registrationDraft"] legend{font-size:1.05rem}}
   label:first-letter{text-transform:uppercase}input,select,button{font:inherit;padding:.65rem;border:1px solid #877;border-radius:.4rem;min-width:0}
   button{background:#78243b;color:white;margin:.6rem 0}button:disabled{opacity:.55}
   .settings-nav{display:flex;flex-wrap:wrap;gap:.5rem 1rem;margin:1rem 0}
   .settings-nav a{display:inline-flex;align-items:center;min-height:44px;max-width:100%;color:#78243b;font-weight:650}
   .settings-nav a:focus-visible,.settings-group:focus-visible{outline:3px solid #78243b;outline-offset:3px}
   .settings-group{min-width:0;scroll-margin-block-start:1rem}</style>
   <main><a href="/admin/">Back to dashboard</a><h1>Customer settings</h1>
   <p>Save each group separately. Blank planning limits are unset. Registration drafts do not enable ticket sales. Enter amounts in minor units and durations in milliseconds.</p>
   <nav class="settings-nav" aria-label="Jump to a settings group"><a href="#settings-planning">Planning modules</a><a href="#settings-suggestions">Optional AI suggestions</a><a href="#settings-registrationDraft">Registration drafts</a></nav>
   <section id="invitation-access-reference" aria-labelledby="invitation-access-heading">
     <h2 id="invitation-access-heading">Invitation preview and publishing rules</h2>
     <p><strong>Read-only policy reference, not current feature availability.</strong></p>
     <dl>
       <dt>Private preview</dt><dd>Editing and owner-only private preview are free and do not use a shared-preview credit.</dd>
       <dt>Shared previews</dt><dd>Three shared previews per customer. Each frozen link expires one hour after issuance. Studio seat limits are separate.</dd>
       <dt>Public invitation</dt><dd>A stable public link requires verified payment and an authorised publication. A TEST capture does not grant public hosting. The standard paid hosting term is 12 calendar months in India time from first successful publication. Under this policy, guests retain access using the same link through the configured grace period after the paid term ends (15 days by default), subject to current invitation availability. Guest access ends at the final grace cutoff unless renewal is separately authorised. The separate private recovery window starts after the final guest grace cutoff and lasts up to 30 days, subject to applicable retention and removal. It is for private owner review or a support-reviewed recovery request only; it does not guarantee recovery, extend guest access or automatically restore public publication.</dd>
       <dt>RSVP retention</dt><dd>RSVP is off by default. The invitation owner must explicitly opt in. The approved RSVP response retention default is during active hosting plus up to 30 days of recovery, editable by Super Admin, with earlier removal on request. This reference does not confirm current configuration, availability or recovery.</dd>
     </dl>
     <p>Saving the settings below does not enable sharing, checkout or public publication.</p>
   </section>
   <noscript><p>Saving is unavailable without JavaScript. You can review these values, but changes cannot be saved here until JavaScript is enabled.</p></noscript>
   ${forms.map((group,index)=>'<div class="settings-group" id="settings-'+groups[index][0]+'"'+(group.available?' role="region" aria-label="'+esc(groups[index][1])+'"':'')+' tabindex="-1">'+group.html+'</div>').join('')}</main><script type="module" src="/admin-policy-save.mjs"></script></html>`,{headers});
 }catch{return deny();}
}
