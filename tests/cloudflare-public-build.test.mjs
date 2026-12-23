import {test} from 'node:test';
import assert from 'node:assert/strict';
import {resolvePublicBuild} from '../src/lib/public-site-target.mjs';
const cli={SHUBHAVELE_PAGES_SITE_TARGET:'apex'},cloud={CF_PAGES:'1',CF_PAGES_BRANCH:'main',CF_PAGES_URL:'https://shubhavele.pages.dev'};
const apex='https://shubhavele.life/',live='https://live.shubhavele.life/';
test('local default or explicit apex keeps the local research copy; a mere branch/URL is not proof of Pages',()=>{
 for(const c of [{},cli,{CI:'1',GITHUB_REF_NAME:'main',CF_PAGES_BRANCH:'main',CF_PAGES_URL:cloud.CF_PAGES_URL}])assert.deepEqual(resolvePublicBuild(c),{target:'apex',origin:apex,includeResearch:true});
});
test('only exact project plus exact main may automatically select final origin; all actual Pages branches exclude internal notes',()=>{
 for(const url of ['https://shubhavele.pages.dev','https://shubhavele.pages.dev/','https://f3ca5128.shubhavele.pages.dev','https://feature-a.shubhavele.pages.dev/'])assert.deepEqual(resolvePublicBuild({...cloud,CF_PAGES_URL:url}),{target:'apex-primary',origin:apex,includeResearch:false});
 for(const branch of ['review/shubhavele-foundation','Main','main-next'])assert.deepEqual(resolvePublicBuild({...cloud,CF_PAGES_BRANCH:branch}),{target:'apex',origin:apex,includeResearch:false});
});
test('foreign or ambiguous hostname, malformed origin, marker and branch refuse implicit selection',()=>{
 for(const u of ['http://shubhavele.pages.dev','https://live.shubhavele.life','https://notshubhavele.pages.dev','https://shubhavele.pages.dev.other.example','https://project.pages.dev','https://user@shubhavele.pages.dev','https://shubhavele.pages.dev:443','https://foo.bar.shubhavele.pages.dev','https://shubhavele.pages.dev/?q=1','https://shubhavele.pages.dev/#ref','https://shubhavele.pages.dev/main','https://shubhavele.pages.dev.','https://-foo.shubhavele.pages.dev','https://foo-.shubhavele.pages.dev','https://shubhavele.pages.dev\n','https://shubhavele.pages.dev/%2e','https://'+('a'.repeat(64))+'.shubhavele.pages.dev',null,undefined])assert.throws(()=>resolvePublicBuild({...cloud,CF_PAGES_URL:u}),/Unrecognized/);
 for(const [key,val] of [['CF_PAGES',false],['CF_PAGES','0'],['CF_PAGES','true'],['CF_PAGES_BRANCH',''],['CF_PAGES_BRANCH','main '],['CF_PAGES_BRANCH','main\n'],['CF_PAGES_BRANCH',undefined]])assert.throws(()=>resolvePublicBuild({...cloud,[key]:val}),/Unrecognized/);
});
test('an explicit approved origin overrides the build decision, but never exposes research in hosted context',()=>{
 for(const c of [cloud,{...cloud,CF_PAGES_URL:'https://wrong.pages.dev'}, {...cloud,CF_PAGES_BRANCH:'review'}]){
 assert.deepEqual(resolvePublicBuild({...c,...cli}),{target:'apex',origin:apex,includeResearch:false});
 assert.deepEqual(resolvePublicBuild({...c,SHUBHAVELE_PAGES_SITE_TARGET:'live'}),{target:'live',origin:live,includeResearch:false});
 assert.throws(()=>resolvePublicBuild({...c,SHUBHAVELE_PAGES_SITE_TARGET:''}),/must be unset/);}
});
