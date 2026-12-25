import {fileURLToPath} from 'node:url';
import {printableLocalBuild} from './normal-entry-contract.mjs';
// Default-off: no route and no private candidate script in ordinary Pages
// artifacts. Only the explicitly local build adds these entry points.
export function printableOwnerLinkBuild(env){return env.PRINTABLE_OWNER_LINK_BUILD==='true'&&env.SHUBHAVELE_PAGES_SITE_TARGET==='apex-primary'&&env.PRINTABLE_ACCOUNT_REVIEW_BUILD===undefined;}
export function printableAccountIntegrations(env){
 if(!printableLocalBuild(env)){
  if(!printableOwnerLinkBuild(env))return [];
  // The explicit owner-link build emits only a tiny general account UI probe,
  // never private art, the atelier bundle or an actual public route.
  return [{name:'shubhavele-private-printable-owner-entry',hooks:{'astro:config:setup'({injectScript}){injectScript('page','import '+JSON.stringify(fileURLToPath(new URL('../studio/printable-owner-account-entry.mjs',import.meta.url)))+';');}}}];
 }
 return [{
  name:'shubhavele-private-printable-review',
  hooks:{'astro:config:setup'({injectRoute,injectScript}){
   injectRoute({pattern:'/app/printable',entrypoint:fileURLToPath(new URL('./normal/AccountEntry.astro',import.meta.url))});
   injectScript('page','import '+JSON.stringify(fileURLToPath(new URL('../studio/printable-account-entry.mjs',import.meta.url)))+';');
  }}
 }];
}
