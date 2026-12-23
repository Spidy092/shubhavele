// Build-time trusted process context, never HTTP request headers/query data.
// Explicit local choices remain available. Never accept a user-supplied URL as
// a canonical origin or assume that a generic build named "main" is production.
const final='https://live.shubhavele.life/',apex='https://shubhavele.life/';
export function publicSiteOrigin(target) {
  if (target === undefined || target === 'apex') return apex;
  if (target === 'live') return final;
  throw new Error('SHUBHAVELE_PAGES_SITE_TARGET must be unset, apex or live');
}
const projectURL=/^https:\/\/(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)?shubhavele\.pages\.dev\/?$/;
function ownedDeployment(url){
  return typeof url==='string' && url.trim()===url && projectURL.test(url);
}
export function resolvePublicBuild(env) {
  const explicit=env.SHUBHAVELE_PAGES_SITE_TARGET, cloud=env.CF_PAGES!==undefined;
  if(explicit!==undefined) return Object.freeze({target:explicit,origin:publicSiteOrigin(explicit),includeResearch:!cloud && explicit==='apex'});
  if(!cloud) return Object.freeze({target:'apex',origin:apex,includeResearch:true});
  const branch=env.CF_PAGES_BRANCH;
  if(env.CF_PAGES!=='1' || !ownedDeployment(env.CF_PAGES_URL) || typeof branch!=='string' || !branch.length || branch.length>255 || /[\s\x00-\x1f\x7f]/u.test(branch)){
    throw new Error('Unrecognized Cloudflare Pages project/build context. Set the intended SHUBHAVELE_PAGES_SITE_TARGET explicitly; private research is never included in hosted builds.');
  }
  const target=branch==='main'?'live':'apex';
  return Object.freeze({target,origin:publicSiteOrigin(target),includeResearch:false});
}
