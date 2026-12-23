// Only advertise designs that support both a local guest draft and an account claim.
export const GUEST_DRAFT_TEMPLATE_ID = 'naadu';
export const GUEST_DRAFT_ENTRY_URL = `/app/?template=${GUEST_DRAFT_TEMPLATE_ID}`;

// Both custom domains may serve the same Pages artifact. Only public, explicit
// editor-entry links of the final build use its designated account origin.
const LIVE_STUDIO_ORIGIN = 'https://live.shubhavele.life';
const APEX_STUDIO_ORIGIN = 'https://shubhavele.life';
/**
 * @param {{origin:string}|null|undefined} site
 * @param {{customize?:boolean,target?:string}} [options]
 */
export function publicStudioEntry(site, options = {}) {
  const { customize = false, target } = options;
  const path = customize ? GUEST_DRAFT_ENTRY_URL : '/app/';
  const selected=target==='apex-primary'?APEX_STUDIO_ORIGIN:(target==='live'||target===undefined)?LIVE_STUDIO_ORIGIN:null;
  return selected && site?.origin===selected ? selected+path : path;
}
