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
const script=`const status=document.getElementById('status'), button=document.getElementById('activate');
let token=new URLSearchParams(location.hash.slice(1)).get('activation');
history.replaceState(null,'','/activate/');
if(!/^sa1_[0-9a-f]{64}$/.test(token||'')){token=null;status.textContent='Open the full activation link from the Shubhavele team.'}
button.disabled=!token;
button.addEventListener('click',async()=>{
  if(!token||button.disabled)return;
  button.disabled=true;status.textContent='Checking your activation…';
  try{
    const r=await fetch('/api/studio-activation/consume',{method:'POST',credentials:'same-origin',redirect:'error',headers:{'content-type':'application/json'},body:JSON.stringify({token})});
    if(r.ok){const result=await r.json();if(result?.activationStatus!=='activated'||typeof result.id!=='string')throw new Error('Not confirmed');token=null;status.textContent='Your Photo Studio is active. Open your studio desk to continue.';document.getElementById('desk').focus();}
    else if(r.status===401){status.textContent='Sign in with your verified studio owner account in another tab, then return here and try again.';}
    else if(r.status===409){status.textContent='This link is not available for this account. Check that you signed in as the owner. If you already activated, open your studio desk; otherwise ask the team for a new link.';}
    else{status.textContent='We could not confirm activation. Check your studio desk before trying again.';}
  }catch{status.textContent='Connection interrupted. Check your studio desk before trying again.'}
  finally{button.disabled=!token;}
});`;
const page=`<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Activate your Photo Studio · Shubhavele</title><link rel="stylesheet" href="/activate/style.css"><main><p class="brand">Shubhavele &nbsp; / &nbsp; Photo Studio</p><h1>Activate your studio</h1><p>This private link is for the owner of a purchased studio. Sign in to the verified owner account before continuing.</p><p>It can be used once, within 24 hours. Only the link expires. Opening this page does not activate your studio.</p><button type="button" id="activate" disabled>Activate my studio</button><p id="status" role="status" aria-live="polite"></p><a id="desk" href="/desk/">Open studio desk</a><noscript><p>Enable JavaScript and reopen the original link to activate your studio.</p></noscript></main><script src="/activate/activate.js"></script></html>`;
const style=':root{color-scheme:light;background:#f6f1e7;color:#251d18;font:1rem/1.55 system-ui}body{margin:0}main{max-width:34rem;margin:clamp(1rem,10vh,7rem) auto;padding:1.5rem}h1{font:normal clamp(2rem,7vw,3.5rem)/1.1 Georgia,serif;margin:.4em 0}.brand{font-weight:650;color:#6b3245}button,a{font:inherit}button{padding:.7rem 1rem;border:0;border-radius:.2rem;background:#58283a;color:white;cursor:pointer}button:disabled{opacity:.6;cursor:default}a{color:#58283a}a:focus-visible,button:focus-visible{outline:3px solid currentColor;outline-offset:3px}#status{min-height:1.5em}';
export function activationPage(request,path){
  if(request.method!=='GET')return null;
  const entry={'/activate/':[page,'text/html'],'/activate/activate.js':[script,'text/javascript'],'/activate/style.css':[style,'text/css']}[path];
  if(!Array.isArray(entry))return null;
  return new Response(entry[0],{headers:{'Content-Type':entry[1]+'; charset=utf-8','Cache-Control':'private, no-store','Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff','X-Robots-Tag':'noindex, nofollow','Content-Security-Policy':"default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'"}});
}
