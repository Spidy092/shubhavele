const activePurchase = `EXISTS (SELECT 1 FROM photo_studios s JOIN photo_verified_purchases p
  ON p.purchase_reference=s.purchase_reference AND p.owner_subject=s.owner_subject AND p.active=1
  WHERE s.id=photo_owner_activations.studio_id)`;
const noOwnerMembership = `NOT EXISTS (SELECT 1 FROM photo_studios s JOIN photo_studio_memberships m
  ON m.studio_id=s.id AND m.subject=s.owner_subject WHERE s.id=photo_owner_activations.studio_id)`;
const hex = (bytes) => Array.from(bytes,b=>b.toString(16).padStart(2,'0')).join('');
const hashToken = async token => hex(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(token))));
const view = a => a.revoked_at!=null?'revoked':a.used_at!=null?'activated':a.generation===0?'pending':
  a.expires_at<=Math.floor(Date.now()/1000)?'expired':'issued';

export async function activationInfo(db,id){
  const a=await db.prepare('SELECT generation,expires_at,used_at,revoked_at FROM photo_owner_activations WHERE studio_id=?').bind(id).first();
  if(a)return {activationStatus:view(a),generation:a.generation,expiresAt:a.expires_at==null?null:new Date(a.expires_at*1000).toISOString()};
  const legacy=await db.prepare(`SELECT m.active FROM photo_studios s LEFT JOIN photo_studio_memberships m
    ON m.studio_id=s.id AND m.subject=s.owner_subject WHERE s.id=?`).bind(id).first();
  return legacy?{activationStatus:legacy.active===1?'activated':'revoked',generation:null,expiresAt:null}:null;
}

// Issuance is compare-and-set. A repeated POST never silently rotates a link.
// After a lost response read the non-secret status and explicitly rotate its generation.
export async function issueActivation(db,id,actor,body,{reject,json}){
  const generation=body.expectedGeneration;
  if(!Number.isSafeInteger(generation)||generation<0)reject(400,'Provide the current activation generation');
  const token='sa1_'+hex(crypto.getRandomValues(new Uint8Array(32)));
  const row=await db.prepare(`UPDATE photo_owner_activations SET token_digest=?,generation=generation+1,
    issued_by=?,issued_at=unixepoch(),expires_at=unixepoch()+86400 WHERE studio_id=? AND generation=?
    AND used_at IS NULL AND revoked_at IS NULL AND ${noOwnerMembership} AND ${activePurchase}
    AND EXISTS(SELECT 1 FROM photo_team_operators WHERE subject=? AND active=1)
    RETURNING generation,expires_at`).bind(await hashToken(token),actor,id,generation,actor).first();
  if(!row)reject(409,'Cannot issue this link. Check the purchase, owner and current activation status.');
  return json({activationStatus:'issued',generation:row.generation,expiresAt:new Date(row.expires_at*1000).toISOString(),
    activationPath:'/activate/#activation='+token},201);
}

export async function consumeActivation(db,actor,body,{reject,json}){
  if(typeof body.token!=='string'||!/^sa1_[0-9a-f]{64}$/.test(body.token))reject(400,'Invalid activation link');
  const row=await db.prepare(`UPDATE photo_owner_activations SET used_at=unixepoch(),token_digest=NULL
    WHERE token_digest=? AND used_at IS NULL AND revoked_at IS NULL AND expires_at>unixepoch()
    AND EXISTS(SELECT 1 FROM photo_studios s WHERE s.id=photo_owner_activations.studio_id AND s.owner_subject=?)
    AND ${noOwnerMembership} AND ${activePurchase} RETURNING studio_id`).bind(await hashToken(body.token),actor).first();
  if(!row)reject(409,'This activation link is not available for this account.');
  return json({id:row.studio_id,activationStatus:'activated'});
}
// This page accepts a fragment only. Loading it never activates a studio or sends the token.
const script=`const status=document.getElementById('status'), button=document.getElementById('activate'), desk=document.getElementById('desk');
function referToDesk(message){
  status.textContent=message;
  if(document.activeElement===document.body||document.activeElement===button)desk.focus();
}
// A replacement link opened in this tab may only change the fragment.
if(typeof window!=='undefined')window.onhashchange=()=>{token=null;button.disabled=true;location.reload()};
let token=new URLSearchParams(location.hash.slice(1)).get('activation');
history.replaceState(null,'','/activate/');
if(!/^sa1_[0-9a-f]{64}$/.test(token||'')){token=null;status.textContent='Open the full activation link from the Shubhavele team.'}
button.disabled=!token;
button.addEventListener('click',async()=>{
  if(!token||button.disabled)return;
  button.disabled=true;status.textContent='Checking your activation…';
  try{
    const r=await fetch('/api/studio-activation/consume',{method:'POST',credentials:'same-origin',redirect:'error',headers:{'content-type':'application/json'},body:JSON.stringify({token})});
    if(r.ok){const result=await r.json();if(result?.activationStatus!=='activated'||typeof result.id!=='string')throw new Error('Not confirmed');token=null;status.textContent='Your Photo Studio is active. Open your studio desk to continue.';desk.focus();}
    else if(r.status===401){status.textContent='Sign in with your verified studio owner account in another tab, then return here and try again.';}
    else if(r.status===409){status.textContent='This link is not available for this account. Check that you signed in as the owner. If you already activated, open your studio desk; otherwise ask the team for a new link.';}
    else{referToDesk('We could not confirm activation. Open your studio desk before trying again.');}
  }catch{referToDesk('Connection interrupted. Open your studio desk before trying again.')}
  finally{button.disabled=!token;}
});`;
const page=`<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Activate your Photo Studio · Shubhavele</title><link rel="stylesheet" href="/activate/style.css"><main><p class="brand">Shubhavele &nbsp; / &nbsp; Photo Studio</p><h1>Activate your studio</h1><p>This private link is for the owner of a purchased studio. Sign in to the verified owner account before continuing.</p><p>It can be used once, within 24 hours. Only the link expires. Opening this page does not activate your studio.</p><button type="button" id="activate" disabled>Activate my studio</button><p id="status" role="status" aria-live="polite"></p><a id="desk" href="/desk/">Open studio desk</a><noscript><p>Enable JavaScript and reopen the original link to activate your studio.</p></noscript></main><script src="/activate/activate.js"></script></html>`;
const style='[hidden]{display:none!important}label{display:block;margin:.7rem 0}input:not([type=checkbox]){display:block;box-sizing:border-box;width:100%;padding:.55rem;margin-top:.2rem;font:inherit}#action,#delivery{margin-top:1.6rem}#issue:focus-visible{outline-color:#58283a}:root{color-scheme:light;background:#f6f1e7;color:#251d18;font:1rem/1.55 system-ui}body{margin:0}main{max-width:34rem;margin:clamp(1rem,10vh,7rem) auto;padding:1.5rem}h1{font:normal clamp(2rem,7vw,3.5rem)/1.1 Georgia,serif;margin:.4em 0}.brand{font-weight:650;color:#6b3245}button,a{font:inherit}button{padding:.7rem 1rem;border:0;border-radius:.2rem;background:#58283a;color:white;cursor:pointer}button:disabled{opacity:.6;cursor:default}a{color:#58283a}a:focus-visible,button:focus-visible{outline:3px solid currentColor;outline-offset:3px}#status{min-height:1.5em}';
export function activationPage(request,path,studioAuth=false){
  if(request.method!=='GET')return null;
  const entry={'/activate/':[page,'text/html'],'/activate/team/':[teamPage,'text/html'],'/activate/team.js':['('+teamScreen.toString()+')();','text/javascript'],'/activate/activate.js':[script,'text/javascript'],'/activate/style.css':[style,'text/css']}[path];
  if(!Array.isArray(entry))return null;
  const signIn='<p><a href="/desk/sign-in/" target="_blank" rel="noopener">Sign in in a new tab</a>, then return here to activate.</p>';
  const contents=studioAuth&&['/activate/','/activate/team/'].includes(path)?entry[0].replace('</main>',signIn+'</main>'):entry[0];
  return new Response(contents,{headers:{'Content-Type':entry[1]+'; charset=utf-8','Cache-Control':'private, no-store','Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff','X-Robots-Tag':'noindex, nofollow','Content-Security-Policy':"default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'"}});
}
const teamPage=`<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Owner activation · Shubhavele team</title><link rel="stylesheet" href="/activate/style.css"><main><p class="brand">Shubhavele &nbsp; / &nbsp; Team desk</p><h1>Studio owner activation</h1><p id="result" role="status" aria-live="polite">Checking team access…</p><button id="retry-access" type="button" hidden>Retry access</button><section id="team" hidden><form id="prepare" autocomplete="off"><p>Use the details from the verified purchase. Preparing creates a pending studio if needed. It does not grant access or send an email.</p><label>Studio name<input id="name" maxlength="160" required></label><label>Purchase reference<input id="reference" maxlength="200" required></label><label>Verified owner account ID<input id="owner" maxlength="300" required></label><button>Prepare purchased studio</button></form><section id="action" hidden><h2 id="heading"></h2><p id="summary"></p><p id="warning" hidden><label><input id="replace" type="checkbox"> I understand the previous link will stop working.</label></p><button id="issue" type="button" disabled>Issue 24-hour link</button></section><section id="delivery" hidden><label>Private owner activation link<input id="link" readonly autocomplete="off" spellcheck="false"></label><p>Copy this link for the verified owner. Moving away clears it from this screen. Nothing is sent automatically.</p><button id="forget" type="button">Hide link</button></section></section><p><a href="/desk/">Back to desk</a></p><noscript>Enable JavaScript to use the team desk.</noscript></main><script src="/activate/team.js"></script></html>`;
function teamScreen(){
  const el=id=>document.getElementById(id), say=msg=>el('result').textContent=msg;
  let state=null, epoch=0, busy=false, verified=false;
  function forget(){el('link').value='';el('delivery').hidden=true;}
  function clear(){
    state=null;el('action').hidden=true;el('replace').checked=false;
    el('heading').textContent='';el('summary').textContent='';forget();
  }
  function refreshButton(){
    const usable=state&&['pending','expired','issued'].includes(state.activationStatus);
    el('issue').hidden=!usable;
    el('issue').disabled=busy||!usable||(state.generation>0&&!el('replace').checked);
  }
  function render(){
    el('heading').textContent=state.name;
    el('summary').textContent=({pending:'The studio is prepared. Its owner does not have access yet.',
      issued:'A link has already been issued.',expired:'The previous link has expired.',activated:'The owner has already activated this studio.',revoked:'Owner access was revoked. No link may be issued.'})[state.activationStatus]||'Status unavailable.';
    if(state.expiresAt&&state.activationStatus==='issued')el('summary').textContent+=' Expires '+new Date(state.expiresAt).toLocaleString()+'.';
    if(state.activationStatus==='issued')el('summary').textContent+=' Issuing a link does not activate the owner’s Studio access.';
    el('action').hidden=false;el('replace').checked=false;
    el('warning').hidden=!(state.generation>0&&['issued','expired'].includes(state.activationStatus));
    el('issue').textContent=state.generation>0?'Replace previous link':'Issue 24-hour link';refreshButton();
  }
  async function api(path,body){
    const r=await fetch(path,{method:body?'POST':'GET',credentials:'same-origin',cache:'no-store',redirect:'error',
      ...(body?{headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:{})});
    const obj=await r.json().catch(()=>null);
    if(!r.ok){const e=new Error(typeof obj?.error==='string'?obj.error:'Request could not be completed.');e.status=r.status;throw e;}
    if(!obj||typeof obj!=='object'||Array.isArray(obj))throw Error('Response could not be confirmed.');
    return obj;
  }
  async function gate(){
    const retry=el('retry-access'), requested=document.activeElement===retry;
    const ticket=++epoch;verified=false;busy=false;retry.hidden=true;el('team').hidden=true;clear();say('Checking team access…');
    try{const s=await api('/api/session');if(ticket!==epoch)return;
      if(s.teamAdmin===false){say('Only the Shubhavele fulfilment team can issue studio links.');return;}
      if(s.teamAdmin!==true)throw Error('Team access could not be verified.');
      verified=true;el('team').hidden=false;say('Enter the verified purchase details.');
      if(requested)el('name').focus();
    }catch(e){
      if(ticket!==epoch)return;
      say(e.status===401?'Sign in with your verified team account, then choose Retry access.':
        e.status===403?'Check that you signed in with your verified fulfilment team account, then retry.':
        'Could not check team access. Check your connection, then retry.');
      retry.hidden=false;if(requested)retry.focus();
    }
  }
  el('retry-access').onclick=gate;
  function fail(e){
    if(e.status===401||e.status===403){
      hide();
      const retry=el('retry-access');retry.hidden=false;
      say(e.status===401?'Your team access could not be confirmed. Sign in with your verified team account, then choose Retry access.':
        'Your team access could not be confirmed. Check your fulfilment team access, then choose Retry access.');
      retry.focus();return;
    }
    clear();
    if(e.status===409)say('The purchase or activation has changed. Verify the details and prepare the studio again. No replacement is automatic.');
    else say('The result could not be confirmed. Prepare the studio again to check its current state before replacing a link.');
  }
  el('prepare').addEventListener('input',()=>{epoch++;busy=false;clear();say('Details changed. Prepare this studio before issuing a link.');});
  el('prepare').onsubmit=async event=>{
    event.preventDefault();if(!verified||busy)return;clear();busy=true;const ticket=++epoch;say('Checking the recorded purchase…');
    try{const s=await api('/api/team/studios',{name:el('name').value.trim(),purchaseReference:el('reference').value.trim(),ownerSubject:el('owner').value.trim()});
      if(ticket!==epoch)return;if(!s.id||typeof s.name!=='string'||!['pending','issued','expired','activated','revoked'].includes(s.activationStatus))throw Error('Unconfirmed');
      state=s;say('Purchase checked.');render();
    }catch(e){if(ticket===epoch)fail(e);}finally{if(ticket===epoch){busy=false;refreshButton();}}
  };
  el('replace').onchange=refreshButton;
  el('issue').onclick=async()=>{
    if(!verified||!state||busy||el('issue').disabled)return;
    const context=state, ticket=++epoch;busy=true;forget();refreshButton();
    try{const next=await api('/api/team/studios/'+encodeURIComponent(context.id)+'/activation',{expectedGeneration:context.generation});
      if(ticket!==epoch)return;
      if(next.activationStatus!=='issued'||next.generation!==context.generation+1||!/^\/activate\/#activation=sa1_[0-9a-f]{64}$/.test(next.activationPath))throw Error('Unconfirmed');
      state={...context,activationStatus:next.activationStatus,generation:next.generation,expiresAt:next.expiresAt};render();
      el('link').value=new URL(next.activationPath,location.origin).href;el('delivery').hidden=false;el('link').focus();el('link').select();say('Link ready. Share it privately with the verified owner.');
    }catch(e){if(ticket===epoch)fail(e);}finally{if(ticket===epoch){busy=false;refreshButton();}}
  };
  el('forget').onclick=()=>{forget();say('Link hidden. It cannot be retrieved from the server.');};
  const hide=()=>{epoch++;verified=false;busy=false;clear();el('team').hidden=true;el('retry-access').hidden=true;el('prepare').reset();};
  document.addEventListener('visibilitychange',()=>{if(document.hidden)hide();else gate();});
  window.addEventListener('pagehide',hide);window.addEventListener('pageshow',e=>{if(e.persisted)gate();});
  gate();
}
