import {fileURLToPath} from 'node:url';
import {printableLocalBuild} from './normal-entry-contract.mjs';
// Default-off: no route and no private candidate script in ordinary Pages
// artifacts. Only the explicitly local build adds these entry points.
export function printableAccountIntegrations(env){
 if(!printableLocalBuild(env))return [];
 return [{
  name:'shubhavele-private-printable-review',
  hooks:{'astro:config:setup'({injectRoute,injectScript}){
   injectRoute({pattern:'/app/printable',entrypoint:fileURLToPath(new URL('./normal/AccountEntry.astro',import.meta.url))});
   injectScript('page','import '+JSON.stringify(fileURLToPath(new URL('../studio/printable-account-entry.mjs',import.meta.url)))+';');
  }}
 }];
}
