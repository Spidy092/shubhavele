// Read-only companion to the existing optional rehearsal alias ledger.
// Internal candidate only: no public route, external URL, lookup permission,
// access/custody grant, or publication. Real namespace and authority producer
// remain independently required; this cannot authorize a guest request.
const token=v=>typeof v==='string'&&v.length>=1&&v.length<=96&&!/[^A-Za-z0-9_-]/.test(v);
const name=v=>typeof v==='string'&&v.length>=1&&v.length<=63&&!/[^a-z0-9-]/.test(v)&&!v.startsWith('-')&&!v.endsWith('-');
const site=v=>token(v)&&v.length>=16;
const positive=v=>Number.isSafeInteger(v)&&v>0;
const timestamp=v=>positive(v)&&v<=8640000000000000;
const exact=(v,keys)=>v&&typeof v==='object'&&!Array.isArray(v)&&
 [Object.prototype,null].includes(Object.getPrototypeOf(v))&&Reflect.ownKeys(v).length===keys.length&&
 keys.every(k=>Object.hasOwn(v,k)&&Object.hasOwn(Object.getOwnPropertyDescriptor(v,k),'value'));
const unavailable=()=>Object.freeze({status:'unavailable'});

// Same claimed/current join and latest revision as resolveAlias, but return
// stable site + canonical label + revision atomically from one primary read.
// Existing resolveAlias('old') returns only a label; a second mutable label
// lookup cannot establish this exact observation. Do not change its DTO.
async function observeAlias(db,namespace,policyVersion,slug){
 const row=await db.withSession('first-primary').prepare(`
 SELECT current.site_id AS site,current.slug AS canonicalSlug,current.revision AS aliasRevision,
        current.verb AS verb,json_extract(p.policy_json,'$.rename') AS renamePolicy
 FROM rehearsal_alias_event claimed
 JOIN rehearsal_alias_event current ON current.namespace=claimed.namespace AND current.site_id=claimed.site_id
 JOIN rehearsal_alias_policy p ON p.namespace=claimed.namespace
 WHERE claimed.namespace=? AND claimed.slug=?
   AND json_extract(p.policy_json,'$.version')=?
   AND json_extract(p.policy_json,'$.syntax')='lowercase-ascii-label'
   AND json_extract(p.policy_json,'$.retirement')='hold-no-reuse'
 ORDER BY current.revision DESC LIMIT 1`).bind(namespace,slug,policyVersion).first();
 if(!row||!site(row.site)||!name(row.canonicalSlug)||!positive(row.aliasRevision)||
    !['claim','rename'].includes(row.verb)||!['disabled','redirect-to-current'].includes(row.renamePolicy)||
    (row.verb==='claim'&&row.aliasRevision!==1)||(row.verb==='rename'&&row.aliasRevision===1)||
    (row.canonicalSlug!==slug&&row.renamePolicy!=='redirect-to-current'))return null;
 return {site:row.site,canonicalSlug:row.canonicalSlug,aliasRevision:row.aliasRevision};
}
const sameAlias=(a,b)=>a&&b&&a.site===b.site&&a.canonicalSlug===b.canonicalSlug&&a.aliasRevision===b.aliasRevision;
const RIGHTS_KEYS=['site','publicationGeneration','accessRevision','kind','mode','expiresAt','allowed','observedAt'];
async function observeAccess(readCurrentAccess,stableSite){
 const requestReceivedAt=Date.now(),v=await readCurrentAccess({site:stableSite,requestReceivedAt}),now=Date.now();
 // This is a proposed independent trusted public visibility observation, not
 // a forged current access record or actual rights/guest proof. Controlled
 // or unknown access remains unavailable in this read-only candidate.
 if(!exact(v,RIGHTS_KEYS)||v.site!==stableSite||!positive(v.publicationGeneration)||!positive(v.accessRevision)||
    v.kind!=='live'||v.mode!=='public'||v.allowed!==true||!timestamp(v.observedAt)||
    v.observedAt<requestReceivedAt||v.observedAt>now||
    !(v.expiresAt===null||(timestamp(v.expiresAt)&&v.expiresAt>now)))return null;
 return Object.freeze(Object.fromEntries(RIGHTS_KEYS.map(k=>[k,v[k]])));
}
const sameAccess=(a,b)=>a&&b&&a.site===b.site&&a.publicationGeneration===b.publicationGeneration&&
 a.accessRevision===b.accessRevision&&a.kind===b.kind&&a.mode===b.mode&&a.expiresAt===b.expiresAt&&a.allowed===b.allowed;

// Namespace/policyVersion originate only from future trusted host mapping;
// never derive them from arbitrary request Host or infer current public rights.
// Non-atomic across independent authority sources, even with repeated reads;
// the eventual canonical delivery boundary must reauthorize again before any
// redirect or content. Only a coherent observed candidate is returned here.
export async function readHostingAliasDeliveryCandidate(db,options){
 if(!db||!exact(options,['namespace','policyVersion','slug','readCurrentAccess']))return unavailable();
 const {namespace,policyVersion,slug,readCurrentAccess}=options;
 if(!token(namespace)||!token(policyVersion)||!name(slug)||typeof readCurrentAccess!=='function')return unavailable();
 try{
   const before=await observeAlias(db,namespace,policyVersion,slug);
   if(!before)return unavailable();
   const access=await observeAccess(readCurrentAccess,before.site);
   if(!access)return unavailable();
   if(!sameAlias(before,await observeAlias(db,namespace,policyVersion,slug)))return unavailable();
   const checked=await observeAccess(readCurrentAccess,before.site);
   if(!sameAccess(access,checked))return unavailable();
   if(!sameAlias(before,await observeAlias(db,namespace,policyVersion,slug)))return unavailable();
   if(checked.expiresAt!==null&&checked.expiresAt<=Date.now())return unavailable();
   return Object.freeze({status:'candidate',site:before.site,canonicalSlug:before.canonicalSlug,
    aliasRevision:before.aliasRevision,publicationGeneration:checked.publicationGeneration,
    accessRevision:checked.accessRevision,expiresAt:checked.expiresAt});
 }catch{return unavailable();}
}
