import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { createRequire } from 'node:module';
import { mkdtemp,readFile,rm } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { LocalCaseDesk,caseDeskSource } from '../tools/rehearsal/operator-case-desk.mjs';
const {chromium}=createRequire(import.meta.url)('playwright');
test('actual existing desk → exact SQLite case → audited update → fresh grant denial',{timeout:45000},async t=>{
 const dir=await mkdtemp(join(tmpdir(),'shv-case-browser-'));t.after(()=>rm(dir,{recursive:true,force:true}));
 const f=join(dir,'desk.sqlite'), reference='CASE-XY1234',now=1800000000000;let active=true;
 const service=new LocalCaseDesk({file:f,now:()=>now,verifySession:()=>({id:5,kind:'platform-operator',mfaVerified:true,mfaUntil:now+1000}),
  authorizeCase:({action,actor,tenant,reason,reference:r})=>active && actor===5 && tenant===41 && reason===21 && r===reference?
   {id:17,tenant:41,actor,action,reason,reference,fields:['reference','category','status','updatedAt'],
    transitions:[{from:'open',to:'review'}],validFrom:now-1,validUntil:now+1000}:null});
 const local=new DatabaseSync(f);t.after(()=>{local.close();service.close();});
 local.prepare("INSERT INTO operator_fixture_case VALUES(1,41,?,'publishing','open',1,?)").run(reference,now);
 const read=caseDeskSource(service,()=>({session:'local-staff-session',tenant:41,reason:21}));
 const b=await chromium.launch({executablePath:process.env.CHROME_BINARY||undefined,headless:true,args:['--no-sandbox']});t.after(()=>b.close());
 const ctx=await b.newContext({viewport:{width:320,height:800}}),page=await ctx.newPage(),net=[];t.after(()=>ctx.close());
 await ctx.route('**/*',r=>{net.push(r.request().url());return r.abort()});
 await page.exposeFunction('fixtureCaseRead',r=>read(r));
 const dirURL=new URL('./fixtures/operator-case-desk/',import.meta.url);
 await page.setContent(await readFile(new URL('index.html',dirURL),'utf8'));
 await page.addScriptTag({content:(await readFile(new URL('case-desk.js',dirURL),'utf8'))+
  '\nmountOperatorCaseDesk(document, ref => window.fixtureCaseRead(ref));'});
 const input=page.getByRole('textbox',{name:'Case reference'}),info=page.getByRole('region',{name:'Case summary'});
 await input.fill(reference);await input.press('Enter');await info.waitFor();
 assert.equal((await info.locator('dd').allTextContents())[2],'Open');
 const change=service.change('local-staff-session',{tenant:41,reference,reason:21,command:19,expectedRevision:1,from:'open',to:'review'});
 assert.deepEqual(change,{status:'recorded',revision:2});
 await input.press('Enter');await page.getByText('Under review',{exact:true}).waitFor();
 active=false;await input.press('Enter');await page.getByText('Case unavailable. Check the reference or request authorized access.').waitFor();
 assert.equal(await info.isVisible(),false);
 assert.deepEqual(await page.locator('#case-result dd').allTextContents(),['','','','']);
 assert.deepEqual(local.prepare('SELECT action FROM operator_fixture_audit ORDER BY id').all().map(r=>r.action),['read','transition','read']);
 assert.deepEqual(net,[]);
});
