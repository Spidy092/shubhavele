#!/usr/bin/env node
// Offline config generator. Never contacts Cloudflare or prints binding values.
// Supply verified private provider metadata and matching private target receipt.
import fs from 'node:fs';
import path from 'node:path';
const [metadata, target, source, out] = process.argv.slice(2);
const ok=(x,m)=>{if(!x)throw Error(m)};
ok(metadata && target && source && out && process.argv.length===6,'Expected active version metadata, verified target, exact checkout, new private output directory');
const v=JSON.parse(fs.readFileSync(metadata,'utf8')), t=JSON.parse(fs.readFileSync(target,'utf8'));
const uuid=/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
ok(/^[a-f0-9]{32}$/i.test(t.account_id)&&uuid.test(t.app_database_id)&&uuid.test(t.active_version_id)&&t.app_database_name==='shubhavele-live-app','Invalid verified target receipt');
ok(v.id===t.active_version_id,'Active version receipt mismatch');
const bindings=v.resources?.bindings;
ok(Array.isArray(bindings)&&bindings.length===19&&new Set(bindings.map(x=>x.name)).size===19,'Unexpected binding inventory; independently reconcile');
const g=n=>bindings.find(x=>x.name===n);
ok(g('APP_ENV')?.text==='production'&&g('APP_ORIGIN')?.text==='https://shubhavele.life'&&g('APP_PRIMARY_HOST_TARGET')?.text==='apex-primary'&&g('AUTH_PRODUCTION_APPROVED')?.text==='true','Production apex authentication configuration mismatch');
ok(g('OPERATOR_TOTP_ENABLED')?.text==='true'&&g('OPERATOR_MFA_MODE')?.text==='native-owner'&&g('SUPER_ADMIN_ENABLED')?.text==='false'&&/^[A-Za-z0-9_-]{1,128}$/.test(g('OPERATOR_TOTP_OWNER_ID')?.text||''),'Owner-native enrollment stage mismatch');
ok(g('OPERATOR_ACCESS')?.type==='service'&&g('OPERATOR_ACCESS')?.service==='shubhavele-live-operator-access','Private operator service mismatch');
ok(g('GOOGLE_CLIENT_ID')?.type==='plain_text'&&g('GOOGLE_CLIENT_ID').text?.trim()&&g('GOOGLE_CLIENT_SECRET')?.type==='secret_text','Existing Google configuration missing; do not alter');
ok(['AUTH_EMAIL_OUTBOX_KEY','BETTER_AUTH_SECRET','RESEND_API_KEY'].every(k=>g(k)?.type==='secret_text')&&g('AUTH_FROM')?.type==='plain_text'&&g('AUTH_FROM').text?.trim(),'Password/email binding mismatch');
ok(!bindings.some(x=>['GOOGLE_OWNER_PILOT','REQUIRE_CLOUDFLARE_ACCESS','AUTH_LOCAL_DEV','TEST_COMMERCE','AUTH_EMAIL_MODE','NATIVE_SUPPORT_CASE_ENABLED','NATIVE_TEMPLATE_REVIEW_ENABLED','OPERATOR_PRICING_UI_ENABLED'].includes(x.name)),'Unexpected prior flag; do not guess or drop');
ok(g('DB')?.type==='d1'&&g('DB').database_id===t.app_database_id,'Wrong application D1; never substitute a Studio or operator D1');
ok(bindings.filter(x=>x.type==='d1').length===1&&bindings.filter(x=>x.type==='r2_bucket').length===3&&['DRAFTS','PUBLIC_ASSETS','PUBLISHED_HTML'].every(k=>g(k)?.type==='r2_bucket'&&g(k).bucket_name),'Existing R2/D1 bindings differ');
ok(bindings.filter(x=>x.type==='secret_text').length===4&&bindings.every(x=>['plain_text','secret_text','r2_bucket','d1','service'].includes(x.type)),'Unexpected binding type or secret inventory');
const main=path.resolve(source,'workers/application/index.mjs');
ok(fs.existsSync(main),'Missing independently verified app checkout');
const runtime=v.resources.script_runtime;
ok(runtime?.compatibility_date&&!runtime.assets,'Unexpected Worker runtime; reconcile before deployment');
const vars=Object.fromEntries(bindings.filter(x=>x.type==='plain_text').map(x=>[x.name,x.text]));
const config={name:'shubhavele-live-application',account_id:t.account_id,main,
 compatibility_date:runtime.compatibility_date,compatibility_flags:runtime.compatibility_flags,
 workers_dev:false,preview_urls:false,keep_vars:true,vars,
 d1_databases:[{binding:'DB',database_name:t.app_database_name,database_id:t.app_database_id}],
 r2_buckets:bindings.filter(x=>x.type==='r2_bucket').map(x=>({binding:x.name,bucket_name:x.bucket_name})),
 services:bindings.filter(x=>x.type==='service').map(x=>({binding:x.name,service:x.service}))};
fs.mkdirSync(out,{mode:0o700});
const write=(name,c)=>fs.writeFileSync(path.join(out,name),JSON.stringify(c,null,2)+'\n',{mode:0o600,flag:'wx'});
write('native-controls-locked.json',{...config,vars:{...vars,OPERATOR_PRICING_UI_ENABLED:'false',NATIVE_SUPPORT_CASE_ENABLED:'false',NATIVE_TEMPLATE_REVIEW_ENABLED:'false'}});
write('native-controls-no-grants.json',{...config,vars:{...vars,SUPER_ADMIN_ENABLED:'true',OPERATOR_PRICING_UI_ENABLED:'true',NATIVE_SUPPORT_CASE_ENABLED:'true',NATIVE_TEMPLATE_REVIEW_ENABLED:'true'}});
console.log('Prepared private locked/no-grant configs. Existing auth and resource bindings preserved; no routes or cloud actions.');
