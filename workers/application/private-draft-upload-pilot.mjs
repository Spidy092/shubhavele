// Limits new production private-draft media writes to explicitly approved immutable
// verified app subjects. The existing route independently resolves ownership,
// same-origin mutation and native session identity. This helper grants no public,
// read, payment, preview-sharing, retention or publication authority.
const SUBJECT=/^[a-zA-Z0-9_-]{16,128}$/;
const DECIMAL=/^[1-9][0-9]{0,7}$/;
const subject=value=>typeof value==='string'&&SUBJECT.exec(value)?.[0]===value;
const cap=(value,max)=>typeof value==='string'&&DECIMAL.exec(value)?.[0]===value&&Number.isSafeInteger(Number(value))&&Number(value)<=max;
function subjects(value){
 if(typeof value!=='string'||value.length>2300)return null;
 try{
  const list=JSON.parse(value);
  if(!Array.isArray(list)||list.length<1||list.length>16||!list.every(subject)||new Set(list).size!==list.length)return null;
  return new Set(list);
 }catch{return null}
}
export function privateDraftUploadAllowed(env,identity){
 // Preserve the existing local/development and private staging behavior. All
 // existing numeric image checks still run in storeMedia. Unknown env fails closed.
 if(env?.APP_ENV==='development'||env?.APP_ENV==='staging')return true;
 if(env?.APP_ENV!=='production'||env.PRIVATE_DRAFT_UPLOAD_PILOT_ENABLED!=='true'||
  identity?.emailVerified!==true||!subject(identity.id))return false;
 const roster=subjects(env.PRIVATE_DRAFT_UPLOAD_PILOT_SUBJECTS);
 return !!roster?.has(identity.id)&&cap(env.MAX_UPLOAD_BYTES,12000000)&&cap(env.MAX_IMAGE_DIMENSION,8192)&&cap(env.MAX_IMAGES_PER_INVITATION,64);
}
