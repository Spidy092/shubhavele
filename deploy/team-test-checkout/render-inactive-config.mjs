// Render an INACTIVE config from controller-reviewed resource metadata.
// Never creates infrastructure, routes, credentials, or an active config.
import fs from 'node:fs/promises';
import {resolve} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
const root=fileURLToPath(new URL('../../',import.meta.url));
const samplePath=fileURLToPath(new URL('./wrangler.example.jsonc',import.meta.url));
const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/;
const exact=(x,keys)=>x&&typeof x==='object'&&!Array.isArray(x)&&Object.keys(x).length===keys.length&&keys.every(k=>Object.hasOwn(x,k));
export function renderInactiveConfig(spec,sample){
 const slug=spec?.slug;
 if(!exact(spec,['slug','origin','databaseId','databaseName','buckets'])||typeof slug!=='string'||! /^[a-z0-9](?:[a-z0-9-]{0,22}[a-z0-9])?$/.test(slug))throw Error('Invalid dedicated team resource metadata');
 const worker='shubhavele-team-test-'+slug,namespace='team-test-'+slug;
 if(spec.origin!=='https://'+namespace+'.shubhavele.life'||spec.databaseName!==worker+'-db'||
    !uuid.test(spec.databaseId||'')||spec.databaseId==='00000000-0000-0000-0000-000000000000'||
    !exact(spec.buckets,['drafts','publicationHold','assets'])||
    spec.buckets.drafts!==worker+'-drafts'||spec.buckets.publicationHold!==worker+'-publication-hold'||spec.buckets.assets!==worker+'-assets')
   throw Error('Resource names must be separately designated team TEST resources');
 if(!sample||sample.workers_dev!==false||sample.preview_urls!==false||sample.assets?.run_worker_first!==true)throw Error('Unsafe sample');
 return {
  name:worker,main:resolve(root,'deploy/team-test-checkout/entry.mjs'),compatibility_date:sample.compatibility_date,
  compatibility_flags:['nodejs_compat','fetch_redirect_error'],workers_dev:false,preview_urls:false,routes:[],
  observability:{enabled:false},assets:{directory:resolve(root,'.team-test-dist'),binding:'TEAM_TEST_STATIC',run_worker_first:true,not_found_handling:'none'},
  vars:{APP_ENV:'staging',APP_ORIGIN:spec.origin,TEAM_TEST_NAMESPACE:namespace,TEAM_TEST_ONLY:'true',
   TEAM_TEST_PILOT_APPROVED:'false',PAYMENT_TEST_PROVIDER:'razorpay',RAZORPAY_TEST_ENABLED:'false'},
  d1_databases:[{binding:'TEAM_TEST_DB',database_name:spec.databaseName,database_id:spec.databaseId,migrations_dir:resolve(root,'workers/application/migrations')}],
  r2_buckets:[{binding:'TEAM_TEST_DRAFTS',bucket_name:spec.buckets.drafts},{binding:'TEAM_TEST_PUBLISHED_HTML',bucket_name:spec.buckets.publicationHold},{binding:'TEAM_TEST_PUBLIC_ASSETS',bucket_name:spec.buckets.assets}]
 };
}
async function cli(args){
 if(args.length!==2)throw Error('Usage: render-inactive-config.mjs PRIVATE_RESOURCE_JSON PRIVATE_OUTPUT_JSONC');
 const spec=JSON.parse(await fs.readFile(args[0],'utf8')),sample=JSON.parse(await fs.readFile(samplePath,'utf8'));
 const config=renderInactiveConfig(spec,sample);
 await fs.writeFile(args[1],JSON.stringify(config,null,2)+'\n',{flag:'wx',mode:0o600});
 console.log('Inactive team TEST config written; no route, approval, secrets or deploy.');
}
if(process.argv[1]&&pathToFileURL(resolve(process.argv[1])).href===import.meta.url){
 try{await cli(process.argv.slice(2))}catch{console.error('Inactive config unavailable. Check private metadata, paths and new output.');process.exitCode=1}
}
