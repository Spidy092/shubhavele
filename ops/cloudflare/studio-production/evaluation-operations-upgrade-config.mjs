// Pure local configuration preparation for the *already active* owner evaluation.
// Never invokes Cloudflare or establishes that supplied receipt facts are true.
import {readFileSync,writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {basename} from 'node:path';
const origin='https://shubhavele.life';
const migration='0018_evaluation_booking_directory.sql';
const path=fileURLToPath(new URL('../../../studio-source/service/optional/owner-evaluation/'+migration,import.meta.url));
const sha256=createHash('sha256').update(readFileSync(path)).digest('hex');
const fail=m=>{throw Error(m)};
export function prepareEvaluationOperations(current,mode,receipt) {
  if(!['off','on'].includes(mode))fail('Select off or on');
  const cfg=structuredClone(current),vars=cfg.vars,db=cfg.d1_databases?.filter(x=>x.binding==='EVALUATION_STUDIO_DB');
  if(cfg.name!=='shubhavele-live-studio'||cfg.workers_dev!==false||cfg.preview_urls!==false||
     vars?.STUDIO_ENV!=='production'||vars.AUTH_ORIGIN!==origin||vars.STUDIO_OWNER_EVALUATION!=='enabled'||
     vars.STUDIO_EVALUATION_SHARED_ALBUM_QUOTA!=='enabled'||vars.STUDIO_EVALUATION_HOSTED_ALBUM_LAYOUT!=='enabled'||
     vars.STUDIO_EVALUATION_REVIEW_ONLY!=='enabled'||typeof vars.STUDIO_EVALUATION_SUBJECT!=='string'||!vars.STUDIO_EVALUATION_SUBJECT)fail('Require the currently active evaluated Studio release');
  if(db?.length!==1||db[0].database_name!=='shubhavele-owner-evaluation'||
     !cfg.d1_databases.some(x=>x.binding==='DB'&&x.database_name==='shubhavele-live-studio')||
     db[0].database_id===cfg.d1_databases.find(x=>x.binding==='DB').database_id||
     !cfg.d1_databases.some(x=>x.binding==='FOUNDER_STUDIO_DB')||
     !cfg.r2_buckets?.some(x=>x.binding==='EVALUATION_STUDIO_PROOFS')||
     !cfg.r2_buckets.some(x=>x.binding==='PROOFS')||
     !cfg.services?.some(x=>x.binding==='IDENTITY'&&x.service==='shubhavele-live-application')||
     cfg.assets?.binding!=='ALBUM_UI'||cfg.assets?.run_worker_first!==true)fail('Missing existing isolated paid/evaluation/identity/assets bindings');
  if(['STUDIO_REQUESTS','STUDIO_OPERATIONS','STUDIO_BOOKINGS','STUDIO_DIRECTORY','STUDIO_COSTING','STUDIO_GUEST_PILOT','STUDIO_ALBUM_PILOT','STUDIO_SHARED_ALBUM_QUOTA','STUDIO_HOSTED_ALBUM_LAYOUT','STUDIO_EVALUATION_BOOKINGS','STUDIO_EVALUATION_DIRECTORY_ONLY','STUDIO_EVALUATION_BOOKINGS_SCOPE','STUDIO_EVALUATION_DIRECTORY_SCOPE'].some(k=>vars[k]==='enabled'))fail('Do not change an already activated operations or paid feature');
  const desk=cfg.routes?.find(x=>x.pattern===origin+'/desk/*');
  if(!desk?.zone_id||!cfg.routes.some(x=>x.pattern===origin+'/api/studios/*'&&x.zone_id===desk.zone_id)||
     !cfg.routes.some(x=>x.pattern===origin+'/api/review/*'&&x.zone_id===desk.zone_id))fail('Prior routes not confirmed');
  if(cfg.routes.some(x=>/^https:\/\/shubhavele\.life\/api\/directory(?:\/|\*|$)/.test(x.pattern)))fail('Existing directory route requires separate owner/route review');
  vars.STUDIO_EVALUATION_BOOKINGS='disabled';
  vars.STUDIO_EVALUATION_DIRECTORY_ONLY='disabled';
  if(mode==='on'){
    // These are independently reviewed operator receipts, not generated or
    // fetched by this helper. Remote schema, exact zone ownership and previous
    // immutable version must actually be verified before invoking on.
    if(receipt?.migration!==migration||receipt.migrationSha256!==sha256||receipt.databaseName!==db[0].database_name||
       receipt.databaseId!==db[0].database_id||receipt.schemaVerified!==true||receipt.foreignKeyCheckEmpty!==true||
       receipt.noPurchaseOrTeamRows!==true||receipt.paidUnchanged!==true||receipt.canonicalDirectoryRouteUnowned!==true)fail('Evaluation migration, paid and route receipts required');
    vars.STUDIO_EVALUATION_BOOKINGS='enabled';
    vars.STUDIO_EVALUATION_DIRECTORY_ONLY='enabled';
    cfg.routes.push({pattern:origin+'/api/directory/*',zone_id:desk.zone_id});
  }
  return cfg;
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 try{
  const [current,receipt,out,mode]=process.argv.slice(2);
  if(!current||!out||basename(out)!=='.evaluation-operations-'+mode+'.wrangler.local.json')fail('Use an explicitly ignored local config filename');
  const cfg=prepareEvaluationOperations(JSON.parse(readFileSync(current,'utf8')),mode,receipt==='-'?null:JSON.parse(readFileSync(receipt,'utf8')));
  writeFileSync(out,JSON.stringify(cfg,null,2)+'\n',{mode:0o600,flag:'wx'});
  console.log('Prepared local configuration. No deployment or account mutation.');
 }catch(e){console.error(e.message);process.exitCode=1;}
}
