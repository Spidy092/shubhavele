// Inert, offline-review-only config helper for existing protected staging.
// This module does not invoke Wrangler, connect to Cloudflare, or activate.
export const staticGuestTag='oxford-static-generation-4'
export const staticGuestMessage=release=>'Oxford version-pinned static sponsored gen4 '+release+'; R2 pointer unchanged'
const names=['shubhavele-oxford-delivery','shubhavele-oxford-subdomain-delivery']
const mains=['delivery-static-approved.mjs','dual-delivery-static-approved.mjs']
export function staticGuestConfig(index,html,assets){
 if(![0,1].includes(index)||html!=='shubhavele-oxford-published-html'||assets!=='shubhavele-oxford-assets')throw Error('Unexpected existing Oxford reader identity or bindings')
 return {name:names[index],main:mains[index],compatibility_date:'2025-10-01',workers_dev:false,preview_urls:false,r2_buckets:[{binding:'PUBLISHED_HTML',bucket_name:html},{binding:'ASSETS_R2',bucket_name:assets}],assets:{directory:'./release',binding:'SOURCE',base_path:'/',run_worker_first:true,html_handling:'none',not_found_handling:'none'}}
}
// The legacy script-version API exposes bindings, not the asset routing
// configuration. Independently read the exact ID from the documented modern
// version API. If the endpoint or any security-critical field is absent, stop.
export function staticAssetConfiguration(version,id,html,assets,release){
 if(version?.id!==id||version.compatibility_date!=='2025-10-01'||(version.compatibility_flags||[]).length!==0)throw Error('Static version identity/runtime mismatch')
 const rows=version.bindings
 const want=[{name:'PUBLISHED_HTML',type:'r2_bucket',bucket_name:html},{name:'ASSETS_R2',type:'r2_bucket',bucket_name:assets},{name:'SOURCE',type:'assets'}]
 if(!Array.isArray(rows)||rows.length!==want.length||want.some(w=>rows.filter(r=>Object.entries(w).every(([k,v])=>r[k]===v)).length!==1))throw Error('Modern static version bindings not verified')
 const c=version.assets?.config,r=c?.run_worker_first
 if(!c||c.base_path!=='/'||c.html_handling!=='none'||c.not_found_handling!=='none'||!(r===true||Array.isArray(r)&&r.length===1&&r[0]==='/*')||Object.keys(c).some(k=>!['base_path','html_handling','not_found_handling','run_worker_first'].includes(k)))throw Error('Exact static asset worker-first configuration not verified')
 if(version.annotations?.['workers/tag']!==staticGuestTag||version.annotations?.['workers/message']!==staticGuestMessage(release))throw Error('Static version source annotation not verified')
}
