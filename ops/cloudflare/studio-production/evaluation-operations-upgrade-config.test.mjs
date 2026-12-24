import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {prepareEvaluationOperations} from './evaluation-operations-upgrade-config.mjs';
const origin='https://shubhavele.life',migration='0018_evaluation_booking_directory.sql';
const cfg=()=>({name:'shubhavele-live-studio',workers_dev:false,preview_urls:false,vars:{STUDIO_ENV:'production',AUTH_ORIGIN:origin,STUDIO_OWNER_EVALUATION:'enabled',STUDIO_EVALUATION_SUBJECT:'synthetic-owner',STUDIO_EVALUATION_SHARED_ALBUM_QUOTA:'enabled',STUDIO_EVALUATION_HOSTED_ALBUM_LAYOUT:'enabled',STUDIO_EVALUATION_REVIEW_ONLY:'enabled',STUDIO_AUTH_UI:'enabled'},d1_databases:[{binding:'DB',database_name:'shubhavele-live-studio',database_id:'fixture-paid'},{binding:'FOUNDER_STUDIO_DB',database_name:'fixture-founder',database_id:'fixture-founder'},{binding:'EVALUATION_STUDIO_DB',database_name:'shubhavele-owner-evaluation',database_id:'fixture-eval'}],r2_buckets:[{binding:'PROOFS',bucket_name:'fixture-paid'},{binding:'EVALUATION_STUDIO_PROOFS',bucket_name:'fixture-eval'}],services:[{binding:'IDENTITY',service:'shubhavele-live-application'}],assets:{binding:'ALBUM_UI',run_worker_first:true},routes:['/desk/*','/api/studios/*','/api/review/*'].map(path=>({pattern:origin+path,zone_id:'fixture-zone'}))});
const receipt=()=>({migration,migrationSha256:createHash('sha256').update(readFileSync(new URL('../../../studio-source/service/optional/owner-evaluation/'+migration,import.meta.url))).digest('hex'),databaseName:'shubhavele-owner-evaluation',databaseId:'fixture-eval',schemaVerified:true,foreignKeyCheckEmpty:true,noPurchaseOrTeamRows:true,paidUnchanged:true,canonicalDirectoryRouteUnowned:true});
test('scope-only off/on preserves current resources, flags and existing routes',()=>{
 const before=cfg(),snapshot=structuredClone(before),off=prepareEvaluationOperations(before,'off');
 assert.deepEqual(before,snapshot);assert.deepEqual(off.routes,before.routes);assert.equal(off.vars.STUDIO_EVALUATION_BOOKINGS,'disabled');assert.equal(off.vars.STUDIO_EVALUATION_DIRECTORY_ONLY,'disabled');
 const on=prepareEvaluationOperations(before,'on',receipt());
 assert.deepEqual(on.d1_databases,before.d1_databases);assert.deepEqual(on.r2_buckets,before.r2_buckets);assert.deepEqual(on.assets,before.assets);assert.deepEqual(on.services,before.services);assert.deepEqual(on.routes.slice(0,-1),before.routes);
 assert.equal(on.vars.STUDIO_EVALUATION_BOOKINGS,'enabled');assert.equal(on.vars.STUDIO_EVALUATION_DIRECTORY_ONLY,'enabled');
 for(const k of Object.keys(before.vars))assert.equal(on.vars[k],before.vars[k]);
 const p=on.routes.at(-1).pattern;assert.equal(p,origin+'/api/directory/*');
 const matches=url=>url.startsWith(p.slice(0,-1));
 assert.ok(matches(origin+'/api/directory/'));assert.ok(matches(origin+'/api/directory/studio/project?q=one'));
 assert.equal(matches(origin+'/api/directory?x=1'),false);assert.equal(matches(origin+'/api/directory-other/'),false);
});
test('refuses missing/wrong receipts, global activation, existing routes and mismatched databases',()=>{
 assert.throws(()=>prepareEvaluationOperations(cfg(),'on'),/receipts/);
 assert.throws(()=>prepareEvaluationOperations(cfg(),'on',{...receipt(),migrationSha256:'wrong'}),/receipts/);
 assert.throws(()=>prepareEvaluationOperations(cfg(),'on',{...receipt(),databaseId:'fixture-paid'}),/receipts/);
 const paid=cfg();paid.vars.STUDIO_DIRECTORY='enabled';assert.throws(()=>prepareEvaluationOperations(paid,'on',receipt()),/already activated/);
 const prior=cfg();prior.routes.push({pattern:origin+'/api/directory/*',zone_id:'fixture-zone'});assert.throws(()=>prepareEvaluationOperations(prior,'on',receipt()),/separate/);
 const shared=cfg();shared.d1_databases[2].database_id='fixture-paid';assert.throws(()=>prepareEvaluationOperations(shared,'on',receipt()),/Missing existing/);
});
