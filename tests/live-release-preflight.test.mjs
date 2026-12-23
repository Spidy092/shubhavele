import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,mkdirSync,writeFileSync,readFileSync,copyFileSync,rmSync,symlinkSync,existsSync,readdirSync,statSync} from 'node:fs';
import {execFileSync, spawnSync} from 'node:child_process';
import {join,dirname} from 'node:path';
import {tmpdir} from 'node:os';
import {fileURLToPath} from 'node:url';
import {createHash,randomUUID} from 'node:crypto';
import {validateRelease,inspectBuild,buildRelease,MIGRATIONS,ORIGIN,LIVE_ALIAS} from '../tools/rehearsal/live-release-preflight.mjs';
const cli=fileURLToPath(new URL('../tools/rehearsal/live-release-preflight.mjs',import.meta.url));
const id=s=>createHash('sha256').update('fictional/'+s).digest('hex').slice(0,32);
const baseRefs=['ownerOriginApproval','pagesDomainActiveAndProxied','accountAndZoneInventory','newResourceReceipt','migrationReview','assetBuildReview','rollbackPlan','apexRouteCollisionReview','aliasContinuityReview'];
const googleRefs=['ownerGoogleEnable','domainOwnership','publicPoliciesChecked','oauthClientAndRedirect','appAuthAndLimits','approvedScopeReview'];
const evidence=names=>Object.fromEntries(names.map(k=>[k,'Fictional local receipt for '+k]));
const git=(dir,...args)=>execFileSync('git',['-C',dir,...args],{stdio:'pipe'});
export function syntheticCheckout(dir) {
 // A real Git commit, exact 4 verified release migrations, synthetic Worker entrypoints and static build.
 function put(f,data){const path=join(dir,f);mkdirSync(dirname(path),{recursive:true});writeFileSync(path,data);}
 for(const f of Object.keys(MIGRATIONS)){
  const src=new URL('../workers/application/migrations/'+f,import.meta.url);put('workers/application/migrations/'+f,readFileSync(src));
 }
 put('workers/application/index.mjs','export default {fetch(){return new Response("local fixture")}};\n');
 put('workers/delivery/index.mjs','export default {fetch(){return new Response("local delivery")}};\n');
 put('.gitignore','dist/\n');
 put('dist/index.html','<link rel="canonical" href="'+ORIGIN+'/"><h1>Local-only homepage fixture</h1>');put('dist/app/index.html','<h1>Local-only editor fixture</h1>');
 git(dir,'init','-q');git(dir,'add','.');git(dir,'-c','user.name=Local Fixture','-c','user.email=fixture@localhost','commit','-qm','Local-only synthetic release candidate');
}
const wrap=t=>{const d=mkdtempSync(join(tmpdir(),'shv-live-config-test-'));t.after(()=>rmSync(d,{force:true,recursive:true}));return d;};
async function fixture(t) {
 const dir=wrap(t);syntheticCheckout(dir);const b=await inspectBuild(dir);
 const m={schema:1,origin:ORIGIN,stage:'locked',revision:b.revision,assetDigest:b.assetDigest,accountId:id('account'),zoneId:id('zone'),databaseId:randomUUID(),
  resources:{appWorker:'shubhavele-live-app',deliveryWorker:'shubhavele-live-delivery',databaseName:'shubhavele-live-metadata',
  draftBucket:'shubhavele-live-drafts',publishedBucket:'shubhavele-live-published',assetBucket:'shubhavele-live-assets'},
  otherInventory:{databaseIds:[randomUUID()],resourceNames:['shubhavele-staging']},evidence:evidence(baseRefs)};
 return {dir,m};
}
test('actual exact four SQL files and owner-pinned source+assets; altered migration, set, source and build fail',async t=>{
 const {dir,m}=await fixture(t);assert.equal(Object.keys((await buildRelease(m,dir)).receipt.migrationFiles).length,4);
 await assert.rejects(buildRelease({...m,revision:'1a'.repeat(20)},dir),/approved-build-mismatch/);
 writeFileSync(join(dir,'dist/index.html'),'Different');await assert.rejects(buildRelease(m,dir),/approved-build-mismatch/);
 const extra=join(dir,'workers/application/migrations/0005_unknown.sql');writeFileSync(extra,'SELECT 1;');
 await assert.rejects(inspectBuild(dir),/dirty-release-checkout/);
 git(dir,'add','.');git(dir,'-c','user.name=Fixture','-c','user.email=fixture@localhost','commit','-qm','extra');
 await assert.rejects(inspectBuild(dir),/unreviewed-migration-set/);
 rmSync(extra);writeFileSync(join(dir,'workers/application/migrations/0001_auth.sql'),'SELECT 42;');
 git(dir,'add','.');git(dir,'-c','user.name=Fixture','-c','user.email=fixture@localhost','commit','-qm','drift');
 await assert.rejects(inspectBuild(dir),/migration-content-drift/);
});
test('renders narrow path-only HTTPS routes preserving Pages and one independently bound delivery Worker',async t=>{
 const {dir,m}=await fixture(t);const {app,delivery,receipt}=await buildRelease(m,dir);
 assert.deepEqual(app.routes.map(x=>x.pattern),[ORIGIN,LIVE_ALIAS].flatMap(h=>['/api/*','/preview/*','/share-preview/*'].map(x=>h+x)));
 assert.deepEqual(delivery.routes,[ORIGIN,LIVE_ALIAS].map(origin=>({pattern:origin+'/i/*',zone_id:m.zoneId})));
 assert.equal('assets' in app,false);assert.ok(app.routes.every(x=>!x.custom_domain));
 assert.equal(app.workers_dev,false);assert.equal(delivery.preview_urls,false);
 assert.equal(app.vars.APP_ENV,'production');assert.equal(app.vars.AUTH_PRODUCTION_APPROVED,'false');
 assert.deepEqual(app.triggers,{crons:[]});assert.deepEqual(delivery.r2_buckets,[{binding:'PUBLISHED_HTML',bucket_name:m.resources.publishedBucket}]);
 assert.ok(!('vars' in delivery)&&!('d1_databases' in delivery)&&!('services' in app)&&!('queues' in app));
 assert.deepEqual(receipt.appSecretNames,[]);assert.equal(receipt.remoteStateVerified,false);
 assert.doesNotMatch(JSON.stringify([app,delivery]),/CASHFREE|BIOMETRIC|RESEND|GOOGLE_CLIENT_SECRET|AUTH_LOCAL_DEV/);
});
test('rejects alternative hosts, placeholders, colliding/reused resources and injected credentials',async t=>{
 const {m}=await fixture(t);
 for(const override of [{origin:'https://foreign.example.org'},{origin:'https://stage.shubhavele.life'},{stage:'production'},
  {accountId:'a'.repeat(32)},{databaseId:'00000000-0000-0000-0000-000000000001'},
  {resources:{...m.resources,appWorker:'shubhavele-staging'}},{resources:{...m.resources,draftBucket:m.resources.assetBucket}},
  {otherInventory:{...m.otherInventory,databaseIds:[m.databaseId]}},{otherInventory:{...m.otherInventory,resourceNames:[m.resources.draftBucket]}},
  {googleClientSecret:'not-real'},{evidence:{...m.evidence,newResourceReceipt:'TBD'}}])assert.throws(()=>validateRelease({...m,...override}));
});
test('Google-only is separately attested and requires review of both policy files; no password/Cashfree/biometrics',async t=>{
 const {dir,m}=await fixture(t);const toGoogle={...m,stage:'google-only'};
 assert.throws(()=>validateRelease(toGoogle),/evidence/);
 toGoogle.evidence=evidence([...baseRefs,...googleRefs]);
 await assert.rejects(buildRelease(toGoogle,dir),/missing-static-policy-files/);
 for(const route of ['privacy','terms','contact']){mkdirSync(join(dir,'dist',route));writeFileSync(join(dir,'dist',route,'index.html'),'<h1>Fixture '+route+'</h1>');}
 toGoogle.assetDigest=(await inspectBuild(dir)).assetDigest;
 const {app,delivery,receipt}=await buildRelease(toGoogle,dir);
 assert.equal(app.vars.AUTH_PRODUCTION_APPROVED,'true');assert.equal(receipt.googleCallback,ORIGIN+'/api/auth/callback/google');
 assert.deepEqual(receipt.appSecretNames,['BETTER_AUTH_SECRET','GOOGLE_CLIENT_ID','GOOGLE_CLIENT_SECRET']);
 assert.deepEqual(receipt.deliverySecretNames,[]);assert.equal(receipt.publicLaunchAuthorized,false);assert.deepEqual(Object.keys(app.vars).sort(),['APP_ENV','APP_ORIGIN','APP_PRIMARY_HOST_TARGET','AUTH_PRODUCTION_APPROVED']);
});
test('legacy-primary locked rollback is exact only; root receipt requires collision/continuity review',async t=>{
 const {dir,m}=await fixture(t);
 const wrong={...m,origin:LIVE_ALIAS};await assert.rejects(buildRelease(wrong,dir),/selected-origin-artifact-mismatch/);
 writeFileSync(join(dir,'dist/index.html'),'<link rel="canonical" href="'+LIVE_ALIAS+'/">');
 const legacy={...wrong,assetDigest:(await inspectBuild(dir)).assetDigest};
 const {app,delivery}=await buildRelease(legacy,dir);
 assert.equal(app.vars.APP_ORIGIN,LIVE_ALIAS);assert.equal(app.vars.APP_PRIMARY_HOST_TARGET,'live');assert.equal(app.vars.AUTH_PRODUCTION_APPROVED,'false');
 assert.deepEqual(delivery.routes.map(x=>x.pattern),[LIVE_ALIAS+'/i/*',ORIGIN+'/i/*']);
 assert.throws(()=>validateRelease({...legacy,stage:'google-only',evidence:evidence([...baseRefs,...googleRefs])}));
 const {apexRouteCollisionReview,...missing}=m.evidence;assert.throws(()=>validateRelease({...m,evidence:missing}),/evidence/);
});
test('static site symlinks and hidden outputs fail instead of silently packaging them',async t=>{
 const {dir}=await fixture(t);const target=join(dir,'dist/outside');symlinkSync(join(dir,'.git/config'),target);
 await assert.rejects(inspectBuild(dir),/nonregular-static-file/);
 rmSync(target);writeFileSync(join(dir,'dist/.env'),'fictional');await assert.rejects(inspectBuild(dir),/unexpected-static-file/);
});
test('CLI writes review-only private files outside checkout and never contacts Cloudflare',async t=>{
 const {dir,m}=await fixture(t);const input=join(wrap(t),'manifest.json');writeFileSync(input,JSON.stringify(m));
 const r=spawnSync(process.execPath,[cli,'render',input,dir],{encoding:'utf8'});assert.equal(r.status,0,r.stderr);
 const out=JSON.parse(r.stdout);t.after(()=>rmSync(out.directory,{recursive:true,force:true}));
 assert.equal(out.status,'local-review-only');assert.equal(statSync(out.directory).mode & 0o077,0);
 assert.deepEqual(readdirSync(out.directory).sort(),['app.review.json','delivery.review.json','receipt.json']);
 assert.ok(!out.directory.startsWith(dir+'/'));assert.ok(!existsSync(join(dir,'wrangler.toml')));
 assert.equal(git(dir,'status','--porcelain').toString(),'');
 writeFileSync(input,JSON.stringify({...m,zoneId:'unknown'}));const bad=spawnSync(process.execPath,[cli,'render',input,dir],{encoding:'utf8'});
 assert.equal(bad.status,2);assert.equal(bad.stdout,'');assert.match(bad.stderr,/identifier/);
});

test('Wrangler dry-run bundles the review configs without contacting a Cloudflare account', {
 skip: !process.env.SHUBHAVELE_WRANGLER_CLI && 'Set SHUBHAVELE_WRANGLER_CLI to the project-pinned Wrangler JS CLI.'
},async t=>{
 const {dir,m}=await fixture(t), {app,delivery}=await buildRelease(m,dir), out=wrap(t);
 for(const [kind,config] of Object.entries({app,delivery})){
  const f=join(out,kind+'.review.json');writeFileSync(f,JSON.stringify(config));
  const env={PATH:process.env.PATH,HOME:out,TMPDIR:out,WRANGLER_SEND_METRICS:'false',CI:'1',LANG:'C'};
  const r=spawnSync(process.execPath,[process.env.SHUBHAVELE_WRANGLER_CLI,'deploy','--dry-run','--config',f,'--outdir',join(out,kind)],{env,encoding:'utf8',cwd:out});
  assert.equal(r.status,0,r.stdout+' '+r.stderr);assert.ok(readdirSync(join(out,kind)).some(x=>x.endsWith('.js')));
 }
});
