#!/usr/bin/env node
// Migration-free native app refresh configuration. Offline, no credentials, no cloud API.
import fs from 'node:fs';
import path from 'node:path';
const fail=m=>{throw new Error(m)},check=(v,m)=>{if(!v)fail(m)};
const [freshPath,reviewedPath,targetPath,source,out]=process.argv.slice(2);
check(process.argv.length===7&&freshPath&&reviewedPath&&targetPath&&source&&out,'Expected fresh active metadata, reviewed baseline, private target, exact checkout, NEW private config file');
const read=p=>JSON.parse(fs.readFileSync(p,'utf8'));
const fresh=read(freshPath),reviewed=read(reviewedPath),target=read(targetPath);
const uuid=/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
check(/^[0-9a-f]{32}$/i.test(target.account_id)&&uuid.test(target.active_version_id)&&uuid.test(target.app_database_id)&&target.app_database_name==='shubhavele-live-app','Invalid verified target');
check(fresh.id===target.active_version_id&&reviewed.id===target.active_version_id,'Prior active version changed; re-review');
const keys=['APP_ENV','APP_ORIGIN','APP_PRIMARY_HOST_TARGET','AUTH_EMAIL_OUTBOX_KEY','AUTH_FROM','AUTH_PRODUCTION_APPROVED','BETTER_AUTH_SECRET','DB','DRAFTS','GOOGLE_CLIENT_ID','GOOGLE_CLIENT_SECRET','NATIVE_SUPPORT_CASE_ENABLED','NATIVE_TEMPLATE_REVIEW_ENABLED','OPERATOR_ACCESS','OPERATOR_MFA_MODE','OPERATOR_PRICING_UI_ENABLED','OPERATOR_TOTP_ENABLED','OPERATOR_TOTP_OWNER_ID','PUBLIC_ASSETS','PUBLISHED_HTML','RESEND_API_KEY','SUPER_ADMIN_ENABLED'];
const exact=(a,b)=>Array.isArray(a)&&a.length===b.length&&[...a].sort().join(',')===[...b].sort().join(',');
const canonical=x=>Array.isArray(x)?x.map(canonical):x&&typeof x==='object'?Object.fromEntries(Object.keys(x).sort().map(k=>[k,canonical(x[k])])):x;
const same=(a,b)=>JSON.stringify(canonical(a))===JSON.stringify(canonical(b));
const sortedBindings=o=>{const b=o.resources?.bindings;check(Array.isArray(b)&&exact(b.map(x=>x.name),keys),'Unexpected exact 22-binding inventory; stop and reconcile');return [...b].sort((a,b)=>a.name.localeCompare(b.name))};
const bindings=sortedBindings(fresh),old=sortedBindings(reviewed);
check(same(bindings,old),'Current binding values/types differ from reviewed active version; no overwrite');
const g=n=>bindings.find(x=>x.name===n);
const expected={APP_ENV:'production',APP_ORIGIN:'https://shubhavele.life',APP_PRIMARY_HOST_TARGET:'apex-primary',AUTH_PRODUCTION_APPROVED:'true',OPERATOR_TOTP_ENABLED:'true',OPERATOR_MFA_MODE:'native-owner',SUPER_ADMIN_ENABLED:'true',OPERATOR_PRICING_UI_ENABLED:'true',NATIVE_SUPPORT_CASE_ENABLED:'true',NATIVE_TEMPLATE_REVIEW_ENABLED:'true'};
const plainNames=[...Object.keys(expected),'GOOGLE_CLIENT_ID','AUTH_FROM','OPERATOR_TOTP_OWNER_ID'];
check(exact(bindings.filter(x=>x.type==='plain_text').map(x=>x.name),plainNames)&&Object.entries(expected).every(([k,v])=>g(k)?.text===v),'Existing production or native owner flags differ');
check(['GOOGLE_CLIENT_ID','AUTH_FROM'].every(k=>typeof g(k)?.text==='string'&&g(k).text.trim())&&/^[A-Za-z0-9_-]{1,128}$/.test(g('OPERATOR_TOTP_OWNER_ID')?.text||''),'Required existing identity/provider configuration is incomplete');
check(exact(bindings.filter(x=>x.type==='secret_text').map(x=>x.name),['GOOGLE_CLIENT_SECRET','AUTH_EMAIL_OUTBOX_KEY','BETTER_AUTH_SECRET','RESEND_API_KEY']),'Existing four secret names differ');
check(bindings.filter(x=>x.type==='secret_text').every(x=>Object.keys(x).length===2),'Unexpected secret metadata; stop');
check(g('DB')?.type==='d1'&&g('DB').id===target.app_database_id&&g('DB').database_id===target.app_database_id,'Application database mismatch');
check(exact(bindings.filter(x=>x.type==='r2_bucket').map(x=>x.name),['DRAFTS','PUBLIC_ASSETS','PUBLISHED_HTML'])&&bindings.filter(x=>x.type==='r2_bucket').every(x=>typeof x.bucket_name==='string'&&/^[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$/.test(x.bucket_name)),'Existing R2 bindings differ');
check(g('OPERATOR_ACCESS')?.type==='service'&&g('OPERATOR_ACCESS').service==='shubhavele-live-operator-access'&&g('OPERATOR_ACCESS').environment==='production','Existing private operator service differs');
const runtime=fresh.resources?.script_runtime;
check(same(runtime,reviewed.resources?.script_runtime)&&exact(Object.keys(runtime||{}),['compatibility_date','compatibility_flags','usage_model'])&&runtime.compatibility_date==='2026-12-01'&&exact(runtime.compatibility_flags,['nodejs_compat'])&&runtime.usage_model==='standard','Runtime changed; stop and reconcile before upload');
const main=path.resolve(source,'workers/application/index.mjs');
check(fs.existsSync(main),'Exact reviewed checkout required');
check(!fs.existsSync(out),'Refusing to overwrite existing private config');
const vars=Object.fromEntries(bindings.filter(x=>x.type==='plain_text').map(x=>[x.name,x.text]));
// Wrangler 4.173.1 uses the service name for the production environment and defaults usage_model to standard;
// provider post-upload verification MUST compare these exact values again. Secret values are never copied.
const config={name:'shubhavele-live-application',account_id:target.account_id,main,
 compatibility_date:runtime.compatibility_date,compatibility_flags:runtime.compatibility_flags,workers_dev:false,preview_urls:false,
 keep_vars:true,vars,d1_databases:[{binding:'DB',database_name:target.app_database_name,database_id:target.app_database_id}],
 r2_buckets:bindings.filter(x=>x.type==='r2_bucket').map(x=>({binding:x.name,bucket_name:x.bucket_name})),
 services:[{binding:'OPERATOR_ACCESS',service:g('OPERATOR_ACCESS').service}]};
fs.mkdirSync(path.dirname(out),{recursive:true,mode:0o700});
fs.writeFileSync(out,JSON.stringify(config,null,2)+'\n',{flag:'wx',mode:0o600});
console.log('Prepared migration-free app refresh configuration: 22 exact current bindings (4 encrypted names retained), no new routes, feature flags, or database changes.');
