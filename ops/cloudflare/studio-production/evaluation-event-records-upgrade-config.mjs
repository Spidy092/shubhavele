// Pure local configuration preparation; no Cloudflare/account writes.
import {readFileSync,writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {pathToFileURL} from 'node:url';
import {basename} from 'node:path';
const origin='https://shubhavele.life',route=origin+'/api/events/*';
const migration='0019_evaluation_event_records.sql';
const sha256=createHash('sha256').update(readFileSync(new URL('../../../studio-source/service/optional/owner-evaluation/'+migration,import.meta.url))).digest('hex');
const fail=message=>{throw Error(message)};
export function prepareEvaluationEventRecords(current,mode,receipt){
 if(!['off','on','rollback'].includes(mode))fail('Select off, on or rollback');
 const cfg=structuredClone(current),v=cfg.vars,db=cfg.d1_databases?.filter(x=>x.binding==='EVALUATION_STUDIO_DB');
 if(cfg.name!=='shubhavele-live-studio'||cfg.workers_dev!==false||cfg.preview_urls!==false||v?.STUDIO_ENV!=='production'||v.AUTH_ORIGIN!==origin||
    ['STUDIO_OWNER_EVALUATION','STUDIO_EVALUATION_SHARED_ALBUM_QUOTA','STUDIO_EVALUATION_HOSTED_ALBUM_LAYOUT','STUDIO_EVALUATION_REVIEW_ONLY','STUDIO_EVALUATION_BOOKINGS','STUDIO_EVALUATION_DIRECTORY_ONLY','STUDIO_PROOF_ALLOWANCE'].some(k=>v[k]!=='enabled')||
    typeof v.STUDIO_EVALUATION_SUBJECT!=='string'||!v.STUDIO_EVALUATION_SUBJECT)fail('Require the currently active Studio evaluation through 0018');
 const paid=cfg.d1_databases?.filter(x=>x.binding==='DB'),founder=cfg.d1_databases?.filter(x=>x.binding==='FOUNDER_STUDIO_DB');
 const paidProof=cfg.r2_buckets?.filter(x=>x.binding==='PROOFS'),evalProof=cfg.r2_buckets?.filter(x=>x.binding==='EVALUATION_STUDIO_PROOFS');
 if(db?.length!==1||db[0].database_name!=='shubhavele-owner-evaluation'||!db[0].database_id||
    paid?.length!==1||paid[0].database_name!=='shubhavele-live-studio'||founder?.length!==1||
    !paid[0].database_id||!founder[0].database_id||new Set([db[0].database_id,paid[0].database_id,founder[0].database_id]).size!==3||
    paidProof?.length!==1||evalProof?.length!==1||!paidProof[0].bucket_name||!evalProof[0].bucket_name||paidProof[0].bucket_name===evalProof[0].bucket_name||
    !cfg.services?.some(x=>x.binding==='IDENTITY'&&x.service==='shubhavele-live-application')||
    cfg.assets?.binding!=='ALBUM_UI'||cfg.assets?.run_worker_first!==true)fail('Require all existing isolated paid, evaluation, Founder, identity and album bindings');
 if(['STUDIO_REQUESTS','STUDIO_OPERATIONS','STUDIO_BOOKINGS','STUDIO_DIRECTORY','STUDIO_COSTING','STUDIO_GUEST_PILOT','STUDIO_ALBUM_PILOT','STUDIO_SHARED_ALBUM_QUOTA','STUDIO_HOSTED_ALBUM_LAYOUT','STUDIO_EVALUATION_BOOKINGS_SCOPE','STUDIO_EVALUATION_DIRECTORY_SCOPE','STUDIO_EVALUATION_EVENT_RECORDS_SCOPE'].some(k=>v[k]==='enabled'))fail('Do not activate any global or internal-scope feature flags');
 const desk=cfg.routes?.filter(x=>x.pattern===origin+'/desk/*');
 if(desk?.length!==1||!desk[0].zone_id||['/api/studios/*','/api/review/*','/api/directory/*'].some(path=>!cfg.routes.some(x=>x.pattern===origin+path&&x.zone_id===desk[0].zone_id)))fail('Prior approved owner evaluation routes not confirmed');
 const events=cfg.routes.filter(x=>/^https:\/\/shubhavele\.life\/api\/events(?:\/|\*|$)/.test(x.pattern));
 if(cfg.routes.some(x=>/^https:\/\/shubhavele\.life\/photos(?:\/|\*|$)/.test(x.pattern)))fail('Do not attach or modify public photo routes');
 if(mode==='rollback'){
  if(v.STUDIO_EVALUATION_EVENT_RECORDS_ONLY!=='enabled'||events.length!==1||events[0].pattern!==route||events[0].zone_id!==desk[0].zone_id||
     receipt?.ownedExactEventRoute!==true||receipt.previousVersionRetained!==true)fail('Require reviewed rollback receipt and exact owned event route');
  cfg.routes=cfg.routes.filter(x=>x!==events[0]);v.STUDIO_EVALUATION_EVENT_RECORDS_ONLY='disabled';return cfg;
 }
 if(v.STUDIO_EVALUATION_EVENT_RECORDS_ONLY==='enabled'||events.length)fail('Existing event flag or route requires separate rollback/review');
 v.STUDIO_EVALUATION_EVENT_RECORDS_ONLY='disabled';
 if(mode==='on'){
  if(receipt?.migration!==migration||receipt.migrationSha256!==sha256||receipt.databaseName!==db[0].database_name||receipt.databaseId!==db[0].database_id||
     receipt.schemaVerified!==true||receipt.foreignKeyCheckEmpty!==true||receipt.noGuestOrPurchaseTeamRows!==true||
     receipt.paidUnchanged!==true||receipt.canonicalEventRouteUnowned!==true||receipt.previousVersionRetained!==true)fail('Exact 0019 evaluation and route receipts required');
  v.STUDIO_EVALUATION_EVENT_RECORDS_ONLY='enabled';cfg.routes.push({pattern:route,zone_id:desk[0].zone_id});
 }
 return cfg;
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 try{
  const [current,receipt,out,mode]=process.argv.slice(2);
  if(!current||!out||basename(out)!=='.evaluation-event-records-'+mode+'.wrangler.local.json')fail('Use an explicitly ignored local config filename');
  const cfg=prepareEvaluationEventRecords(JSON.parse(readFileSync(current,'utf8')),mode,receipt==='-'?null:JSON.parse(readFileSync(receipt,'utf8')));
  writeFileSync(out,JSON.stringify(cfg,null,2)+'\n',{mode:0o600,flag:'wx'});
  console.log('Prepared local configuration. No deployment or account mutation.');
 }catch(e){console.error(e.message);process.exitCode=1}
}
