// Local release helper; does not contact Cloudflare, create resources, or issue a grant.
// Usage: node founder-release-config.mjs <repo-root> <before.json> <after.json> off|on
import {readFileSync,writeFileSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {createHash} from 'node:crypto';
const [root,beforeFile,afterFile,mode]=process.argv.slice(2);
const fail=message=>{throw Error(message)};
if(!root||!beforeFile||!afterFile||!['off','on'].includes(mode)||process.argv.length!==6)fail('Expected the private checkout root, two verified D1 inventories, and off/on');
const dir=join(resolve(root),'ops/cloudflare/studio-production');
const raw=readFileSync(join(dir,'wrangler.json'));
if(createHash('sha256').update(raw).digest('hex')!=='28e1d2c05d6eb32a5286b835f31eddbe19d82d78e9df008c60fa59994fe57eca')fail('Unexpected Studio base manifest. Review again; do not generate.');
const base=JSON.parse(raw);
const name='shubhavele-founder-qa';
const uuid=/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/;
function inventory(file){
 const raw=JSON.parse(readFileSync(file,'utf8'));
 if(!Array.isArray(raw)||raw.length===0||raw.length>10)fail('Incomplete or inconsistent free-plan inventory');
 const rows=raw.map(r=>({name:r.name,id:r.uuid??r.id??r.database_id}));
 if(rows.some(r=>typeof r.name!=='string'||!uuid.test(r.id)))fail('Malformed inventory');
 if(new Set(rows.map(r=>r.id)).size!==rows.length||new Set(rows.map(r=>r.name)).size!==rows.length)fail('Duplicate inventory entry');
 return rows;
}
const before=inventory(beforeFile), after=inventory(afterFile);
if(before.length>=10||before.some(x=>x.name===name))fail('Founder already existed or Free D1 account was full; stop');
if(after.length!==before.length+1)fail('Inventory changed beyond one D1; stop');
if(!before.every(x=>after.some(y=>x.name===y.name&&x.id===y.id)))fail('Unexpected existing D1 change');
const dependencies=[
 ...base.d1_databases,
 ...JSON.parse(readFileSync(join(resolve(root),'ops/cloudflare/apex-primary-locked/wrangler.app.json'),'utf8')).d1_databases,
 ...JSON.parse(readFileSync(join(resolve(root),'deploy/customer-staging/wrangler.jsonc'),'utf8')).d1_databases,
];
if(!dependencies.every(x=>before.some(y=>y.name===x.database_name&&y.id===x.database_id)))fail('Inventory does not match expected existing DBs');
const [founder]=after.filter(x=>x.name===name);
if(!founder||before.some(x=>x.id===founder.id))fail('Separate newly provisioned founder database required');
const cfg=structuredClone(base);
cfg.d1_databases.push({binding:'FOUNDER_STUDIO_DB',database_name:name,database_id:founder.id,migrations_dir:'../../../studio-source/service/optional/founder-qa'});
cfg.vars.STUDIO_FOUNDER_QA='disabled';
if(mode==='on'){
 // Site owner identity must be independently verified through the actual apex auth database
 // and current session. Neither email addresses nor an invented subject are acceptable.
 const owner=process.env.SHUBHAVELE_VERIFIED_OWNER_SUBJECT??'';
 if(!/^[A-Za-z0-9_.:@-]{1,128}$/.test(owner)||owner.includes('@'))fail('Missing separately verified immutable subject');
 cfg.vars.STUDIO_FOUNDER_SUBJECT=owner;
 cfg.vars.STUDIO_FOUNDER_QA='enabled';
}
const target=join(dir,'.founder-'+mode+'.wrangler.local.json');
// Unique creation; never overwrite release configs or commit owner subject.
writeFileSync(target,JSON.stringify(cfg,null,2)+'\n',{mode:0o600,flag:'wx'});
console.log('Wrote '+target+' (private release cfg; '+mode+'). No remote actions performed.');
