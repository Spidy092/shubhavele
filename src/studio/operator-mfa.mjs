import { encode } from 'uqr';
const get=(id)=>document.getElementById(id);
const show=(id,yes)=>{get(id).hidden=!yes;};
const heading=get('operator-heading'),status=get('operator-status'),error=get('operator-error');
const enroll=get('operator-enroll'),confirm=get('operator-confirm'),canvas=get('operator-qr-canvas'),secret=get('operator-manual-key');
const panels=['operator-enroll','operator-confirm','operator-confirm-actions','operator-reauth','operator-enter','operator-recovery','operator-unavailable'];
let inFlight=false,alive=true,capability=null,lifecycle=0,refreshing=false;
class RequestError extends Error{constructor(status){super('Operator request failed');this.status=status;}}
async function request(route,data){
  const version=lifecycle;
  const res=await fetch('/api/auth/'+route,{method:data===undefined?'GET':'POST',credentials:'same-origin',cache:'no-store',redirect:'error',headers:{Accept:'application/json',...(data===undefined?{}:{'Content-Type':'application/json'})},...(data===undefined?{}:{body:JSON.stringify(data)})});
  if(!res.ok)throw new RequestError(res.status);
  if(!(res.headers.get('content-type')||'').includes('application/json'))throw new RequestError(502);
  const result=await res.json();
  if(!alive||lifecycle!==version)throw new RequestError(499);
  return result;
}
function clearSetup(){
  show('operator-qr',false);secret.textContent='';
  canvas.width=0;canvas.height=0;
  for(const form of [enroll,confirm])form.reset();
}
function hide(){
  clearSetup();for(const panel of panels)show(panel,false);error.hidden=true;error.textContent='';
}
function note(title,text){heading.textContent=title;status.textContent=text;}
function issue(text){error.textContent=text;error.hidden=!text;}
function validCaps(value){return value&&['canEnroll','enrollmentPending','enrolled','hasFreshAssurance'].every(key=>typeof value[key]==='boolean');}
async function refresh({focus=false}={}){
  if(refreshing)return;
  refreshing=true;hide();capability=null;
  try{
    const result=await request('operator-capabilities');
    if(!alive)return;
    if(!validCaps(result))throw new RequestError(502);
    capability=result;
    if(result.enrolled){
      if(result.hasFreshAssurance){
        note('Authenticator verified','Your recent authenticator check is valid. Access to each admin action is checked separately.');
        show('operator-enter',true);
      }else{
        note('Verify a fresh sign-in','Your authenticator is set up. Sign out, then use your email, password and current authenticator code.');
        show('operator-reauth',true);
      }
    }else if(result.enrollmentPending){
      note('Finish authenticator setup','If you already scanned a setup code, use its current six-digit code. If you lost the setup secret, a new privately issued key is required.');
      show('operator-confirm',true);show('operator-enroll',result.canEnroll);
    }else if(result.canEnroll){
      note('Set up an authenticator','You have been approved to set up a one-time authenticator. Enter the private setup key and your password.');
      show('operator-enroll',true);
    }else{
      note('Setup not yet approved','An authorized operator must issue a private, one-time setup key before you can proceed. When you have received it privately, check your setup again. No administrator access has been granted.');
      show('operator-recovery',true);
    }
  }catch(e){
    if(!alive)return;
    note('Operator access unavailable',e instanceof RequestError&&e.status===404?'Sign in to the approved operator account, or return to your normal account.':'The security service could not be reached. Try again in a moment.');
    show('operator-unavailable',true);
  }finally{refreshing=false;}
  if(focus)heading.focus();
}
function renderQR(uri){
  const parsed=new URL(uri);
  const key=parsed.searchParams.get('secret');
  if(parsed.protocol!=='otpauth:'||parsed.hostname!=='totp'||!key||!/^[A-Z2-7]{16,128}$/i.test(key)||String(uri).length>1024)throw new Error('Invalid authenticator setup');
  const qr=encode(uri,{ecc:'M',border:4}),scale=6;
  canvas.width=qr.size*scale;canvas.height=qr.size*scale;
  const context=canvas.getContext('2d');
  if(!context)throw new Error('QR unavailable');
  context.fillStyle='#fff';context.fillRect(0,0,canvas.width,canvas.height);
  context.fillStyle='#000';qr.data.forEach((row,y)=>row.forEach((black,x)=>{if(black)context.fillRect(x*scale,y*scale,scale,scale);}));
  secret.textContent=key;
  show('operator-qr',true);
}
async function busy(form,job){
  if(inFlight||!alive)return;
  inFlight=true;issue('');
  const controls=Array.from(form.querySelectorAll('button,input'));
  controls.forEach(c=>c.disabled=true);
  try{await job();}
  finally{controls.forEach(c=>c.disabled=false);inFlight=false;}
}
enroll.addEventListener('submit',async e=>{
  e.preventDefault();if(!capability?.canEnroll||inFlight)return;
  const data=new FormData(enroll),password=String(data.get('password')||''),enrollmentKey=String(data.get('enrollmentKey')||'');
  enroll.reset();
  await busy(enroll,async()=>{
    try{
      clearSetup();
      const result=await request('two-factor/enable',{password,enrollmentKey});
      if(!alive)return;
      renderQR(result?.totpURI);
      capability={...capability,canEnroll:false,enrollmentPending:true};
      note('Scan, then verify','Scan the QR with your authenticator, then enter your current code below.');
      show('operator-enroll',false);show('operator-confirm',true);show('operator-confirm-actions',true);
      confirm.elements.namedItem('code').focus();
    }catch(e){
      if(!alive)return;
      await refresh();
      issue(e instanceof RequestError&&e.status===429?'Too many setup attempts. Wait before retrying.':'Setup could not be started. If your key was consumed, request a new private setup key.');
    }
  });
});
confirm.addEventListener('submit',async e=>{
  e.preventDefault();if(!capability?.enrollmentPending||inFlight)return;
  const input=confirm.elements.namedItem('code'),code=input.value;input.value='';
  if(!/^\d{6}$/.test(code)){issue('Enter exactly six digits from your authenticator.');input.focus();return;}
  await busy(confirm,async()=>{
    try{
      await request('two-factor/verify-totp',{code,trustDevice:false});
      if(alive)await refresh({focus:true});
    }catch(e){
      if(!alive)return;
      issue(e instanceof RequestError&&e.status===429?'Too many attempts. Wait before trying again.':'The code could not be confirmed. Try the next code; if setup is no longer pending, return to your account.');
    }
  });
  if(!error.hidden && !confirm.hidden)input.focus();
});
get('operator-stop').addEventListener('click',()=>{
  if(inFlight)return;
  clearSetup();note('Setup details hidden','You may confirm with a code from the authenticator you already set up. If you lost the secret, request a new private key.');
  show('operator-confirm-actions',false);confirm.elements.namedItem('code').focus();
});
get('operator-reauth-button').addEventListener('click',async()=>{
  if(!capability?.enrolled||inFlight)return;
  const button=get('operator-reauth-button');
  inFlight=true;button.disabled=true;issue('');
  try{await request('sign-out',{});if(alive)location.assign('/app/?entry=admin');}
  catch{issue('Sign-out could not be confirmed. Try again before starting a new sign-in.');}
  finally{button.disabled=false;inFlight=false;}
});
for(const id of ['operator-retry','operator-unavailable-retry'])get(id).addEventListener('click',()=>{if(!inFlight&&alive&&!refreshing)void refresh({focus:true});});
window.addEventListener('pagehide',()=>{lifecycle++;alive=false;capability=null;hide();});
window.addEventListener('pageshow',event=>{if(event.persisted){alive=true;inFlight=false;refreshing=false;void refresh();}});
void refresh();
