// Local-only configuration assembly; never invokes Wrangler or Cloudflare.
// Inputs are verified inventory receipts, not guessed production identifiers.
import {readFileSync,writeFileSync} from 'node:fs';
import {basename} from 'node:path';
const [active, beforeD1, afterD1, beforeR2, afterR2, target, mode] = process.argv.slice(2);
const fail=m=>{throw Error(m)};
if(!active||!beforeD1||!afterD1||!beforeR2||!afterR2||!target||!['off','on'].includes(mode)||process.argv.length!==9)fail('Expected prior config, before/after inventory receipts, output path and off|on');
if(basename(target)!=='.evaluation-'+mode+'.wrangler.local.json')fail('Output must be the ignored private local config filename');
const read=f=>JSON.parse(readFileSync(f,'utf8'));
const cfg=read(active), origin='https://shubhavele.life', name='shubhavele-owner-evaluation', bucket='shubhavele-owner-evaluation-proofs';
const uuid=/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/;
function d1(f){const a=read(f);if(!Array.isArray(a)||a.length>10||a.length<1)fail('D1 inventory is not within Free limit');const rows=a.map(x=>({name:x.name,id:x.uuid??x.database_id??x.id}));if(rows.some(x=>!x.name||!uuid.test(x.id))||new Set(rows.map(x=>x.name)).size!==rows.length||new Set(rows.map(x=>x.id)).size!==rows.length)fail('Invalid D1 inventory');return rows;}
function r2(f){const a=read(f);if(!Array.isArray(a)||!a.length)fail('Incomplete R2 inventory');const rows=a.map(x=>({name:x.name,storageClass:x.storageClass??x.storage_class??x.default_storage_class??null}));if(rows.some(x=>!x.name)||new Set(rows.map(x=>x.name)).size!==rows.length)fail('Invalid R2 inventory');return rows;}
if(cfg.name!=='shubhavele-live-studio'||cfg.vars?.STUDIO_ENV!=='production'||cfg.vars?.AUTH_ORIGIN!==origin||cfg.workers_dev!==false||cfg.preview_urls!==false)fail('Wrong production Worker manifest');
if(!cfg.d1_databases?.some(x=>x.binding==='DB'&&x.database_name==='shubhavele-live-studio')||!cfg.d1_databases?.some(x=>x.binding==='FOUNDER_STUDIO_DB')||!cfg.r2_buckets?.some(x=>x.binding==='PROOFS')||!cfg.services?.some(x=>x.binding==='IDENTITY'&&x.service==='shubhavele-live-application'))fail('Existing paid/founder/identity binding absent');
if(cfg.d1_databases.some(x=>x.binding==='EVALUATION_STUDIO_DB')||cfg.r2_buckets.some(x=>x.binding==='EVALUATION_STUDIO_PROOFS')||cfg.assets)fail('Evaluation/asset configuration already present; review exact current release instead');
if(cfg.vars.STUDIO_SHARED_ALBUM_QUOTA==='enabled'||cfg.vars.STUDIO_HOSTED_ALBUM_LAYOUT==='enabled'||cfg.vars.STUDIO_ALBUM_PILOT==='enabled'||cfg.r2_buckets.some(x=>x.binding==='ALBUM_FILES'))fail('Paid hosted album already changed; stop to review current release');
const bD=d1(beforeD1),aD=d1(afterD1),bR=r2(beforeR2),aR=r2(afterR2);
if(bD.length>=10||bD.some(x=>x.name===name)||aD.length!==bD.length+1||!bD.every(x=>aD.some(y=>y.name===x.name&&y.id===x.id)))fail('D1 inventory not one new resource');
if(bR.some(x=>x.name===bucket)||aR.length!==bR.length+1||!bR.every(x=>aR.some(y=>y.name===x.name&&y.storageClass===x.storageClass)))fail('R2 inventory not one new resource');
const db=aD.find(x=>x.name===name), r=aR.find(x=>x.name===bucket);
if(!db||bD.some(x=>x.id===db.id)||!r||!['standard','Standard'].includes(r.storageClass))fail('Expected new distinct private Standard R2 and D1');
if(!cfg.d1_databases.every(x=>bD.some(y=>y.name===x.database_name&&y.id===x.database_id))||!cfg.r2_buckets.every(x=>bR.some(y=>y.name===x.bucket_name)))fail('Inventory differs from current Worker bindings');
if(cfg.routes.some(x=>/^https:\/\/shubhavele\.life\/(?:api\/review|review)(?:\/|$)/.test(x.pattern)))fail('Prior review route exists: inspect owner before adding eval-only fence');
const zone=cfg.routes.find(x=>x.pattern===origin+'/desk/*')?.zone_id;
if(!zone)fail('Expected existing desk route absent');
cfg.d1_databases.push({binding:'EVALUATION_STUDIO_DB',database_name:name,database_id:db.id,migrations_dir:'./evaluation-migrations'});
cfg.r2_buckets.push({binding:'EVALUATION_STUDIO_PROOFS',bucket_name:bucket});
cfg.assets={directory:'./private-album-assets',binding:'ALBUM_UI',run_worker_first:true,not_found_handling:'none'};
cfg.vars.STUDIO_OWNER_EVALUATION='disabled';
cfg.vars.STUDIO_EVALUATION_SHARED_ALBUM_QUOTA='disabled';
cfg.vars.STUDIO_EVALUATION_HOSTED_ALBUM_LAYOUT='disabled';
cfg.vars.STUDIO_EVALUATION_REVIEW_ONLY='disabled';
cfg.vars.STUDIO_ALBUM_EDITOR='enabled';
cfg.vars.STUDIO_SHARED_ALBUM_QUOTA='disabled';
cfg.vars.STUDIO_HOSTED_ALBUM_LAYOUT='disabled';
cfg.vars.STUDIO_ALBUM_PILOT='disabled';
if(mode==='on'){
 const owner=process.env.SHUBHAVELE_VERIFIED_OWNER_SUBJECT??'';
 if(!/^[A-Za-z0-9_.:-]{1,128}$/.test(owner))fail('Missing independently verified immutable owner subject, not an email');
 cfg.vars.STUDIO_EVALUATION_SUBJECT=owner;
 cfg.vars.STUDIO_OWNER_EVALUATION='enabled';
 cfg.vars.STUDIO_EVALUATION_SHARED_ALBUM_QUOTA='enabled';
 cfg.vars.STUDIO_EVALUATION_HOSTED_ALBUM_LAYOUT='enabled';
 cfg.vars.STUDIO_EVALUATION_REVIEW_ONLY='enabled';
 // Only after independent zone route ownership verified, exact source review and owner-private browser tests.
 for(const path of ['/review/*','/api/review/*'])cfg.routes.push({pattern:origin+path,zone_id:zone});
}
writeFileSync(target,JSON.stringify(cfg,null,2)+'\n',{mode:0o600,flag:'wx'});
console.log('Prepared local config, no remote operations, '+mode+' mode');
