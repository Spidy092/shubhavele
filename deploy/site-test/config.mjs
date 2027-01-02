import fs from 'node:fs';
const id=process.argv[2];
if(!/^[a-f0-9-]{36}$/.test(id))throw Error('Dedicated Test D1 ID required');
const {account_id,routes:[{zone_id}],name:service}=JSON.parse(fs.readFileSync('ops/cloudflare/apex-primary-locked/wrangler.app.json'));
const name='shubhavele-team-test-customer';
console.log(JSON.stringify({
 name,account_id,main:process.cwd()+'/deploy/site-test/worker.mjs',compatibility_date:'2026-12-01',
 compatibility_flags:['nodejs_compat','fetch_redirect_error'],workers_dev:false,preview_urls:false,
 services:[{binding:'CUSTOMER_APP',service}],
 d1_databases:[{binding:'TEST_DB',database_name:name+'-db',database_id:id}],
 r2_buckets:[{binding:'TEST_HTML',bucket_name:name+'-publication-hold'},{binding:'TEST_MEDIA',bucket_name:name+'-assets'}],
 routes:process.argv[3]==='--route'?['api/site-test/*','i/test/*'].map(path=>({pattern:'https://shubhavele.life/'+path,zone_id})):[],
 observability:{enabled:false}
},null,2));
