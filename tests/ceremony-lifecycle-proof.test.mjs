import {test} from 'node:test';import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';import {mkdtemp,writeFile,readFile,rm} from 'node:fs/promises';import {tmpdir} from 'node:os';import {join} from 'node:path';import {chromium} from 'playwright';
import {emptyInvitation,normalizeInvitation} from '../workers/shared/invitations.mjs';
import {createStatusSheet,withEventStatus,withFunctionStatus,compileStatusProof,renderStatusProof} from '../src/studio/ceremony-lifecycle-proof.mjs';
const scope={projectRef:'ee7a7344-fb31-46fc-af4e-c0f1347e113a',revision:3},asOf='2027-01-01T00:00:00Z';
const row=(id,extra={})=>({id,enabled:true,title:'Ceremony '+id,date:'2027-02-14',time:'23:50',timeZone:'Asia/Kolkata',venue:'Fictional Hall',...extra});
const invitation=()=>({...emptyInvitation('naadu'),title:'Fictional family',venue:'Old private house',mapUrl:'https://maps.google.com/maps?q=fictional',ceremonies:[row('a'),row('b',{title:'Archana',date:'2027-02-15',time:'00:10'}),row('c',{enabled:false,title:'Private family function',venue:'Hidden address'})]});
const start=(i)=>createStatusSheet(scope,i,'scheduled');const proof=(i,s,clock=asOf)=>({scope,invitation:i,sheet:s,asOf:clock});
test('structured source is not mutated; hidden functions, parent address and obsolete details never leave the status projection',()=>{
 const i=invitation(),raw=JSON.stringify(i);let s=start(i);s=withFunctionStatus(scope,i,s,'a','postponed');s=withFunctionStatus(scope,i,s,'b','canceled');const html=renderStatusProof(proof(i,s));
 assert.match(html,/Postponed/);assert.match(html,/Canceled/);assert.doesNotMatch(html,/Fictional Hall|Old private house|Hidden address|Private family function|maps.google|2027-02-14|23:50|data:text\/calendar/);assert.equal(JSON.stringify(i),raw);
 const hidden=compileStatusProof(proof(i,s)).functions;assert.equal(hidden.length,2);
 for(const state of ['tba','postponed','canceled','completed']){const paused=withEventStatus(scope,i,s,state),v=compileStatusProof(proof(i,paused));
 assert.deepEqual(v.functions,[]);assert.doesNotMatch(renderStatusProof(proof(i,paused)),/Archana|2027-02-14|Fictional Hall|data:text\/calendar/);
 assert.throws(()=>withFunctionStatus(scope,i,paused,'a','scheduled'));const back=withEventStatus(scope,i,paused,'scheduled');assert.deepEqual(compileStatusProof(proof(i,back)).functions.map(f=>f.status),['unconfirmed','unconfirmed']);}
});
test('future confirmed starts yield a stable distinct calendar UID and rollover in UTC; past, date-only, unconfirmed and incomplete times never generate bogus calendar output',()=>{
 const i=invitation();let s=start(i);s=withFunctionStatus(scope,i,s,'a','scheduled','2027-02-14T18:20:00Z');s=withFunctionStatus(scope,i,s,'b','scheduled','2027-02-14T18:40:00Z');
 const v=compileStatusProof(proof(i,s,'2027-02-14T18:19:45Z'));assert.deepEqual(v.functions.map(f=>f.countdownMinutes),[1,21]);
 assert.match(v.functions[0].ics,/DTSTART:20270214T182000Z/);assert.match(v.functions[1].ics,/DTSTART:20270214T184000Z/);assert.match(v.functions[0].ics,new RegExp('UID:'+scope.projectRef+'\\.a@shubhavele'));assert.doesNotMatch(v.functions[0].ics,/DTEND| wedding/);
 const late=compileStatusProof(proof(i,s,'2027-02-16T18:19:45Z'));assert.ok(late.functions.every(f=>!f.ics&&f.countdownMinutes===null&&f.label==='Scheduled start has passed'));
 const changed=structuredClone(i);changed.ceremonies[0].time='';changed.ceremonies[1].time=changed.ceremonies[1].date='';let d=start(changed);
 for(const id of ['a','b'])d=withFunctionStatus(scope,changed,d,id,'scheduled');const out=compileStatusProof(proof(changed,d));assert.match(out.functions[0].when,/time to be announced/);assert.equal(out.functions[1].when,null);assert.ok(out.functions.every(f=>f.ics===null&&f.countdownMinutes===null));assert.equal(out.functions[1].venue,null);
 const reordered={...i,ceremonies:[i.ceremonies[1],i.ceremonies[0],i.ceremonies[2]]};let reorderedSheet=createStatusSheet({...scope,revision:4},reordered,'scheduled');reorderedSheet=withFunctionStatus({...scope,revision:4},reordered,reorderedSheet,'a','scheduled','2027-02-14T18:20:00Z');const newA=compileStatusProof({scope:{...scope,revision:4},invitation:reordered,sheet:reorderedSheet,asOf}).functions[1];assert.equal(newA.ics.match(/UID:.+/)[0],v.functions[0].ics.match(/UID:.+/)[0]);});
test('explicit timezone roundtrip rejects impossible DST wall times; both halves of a repeated hour require the owner-supplied UTC offset',()=>{
 const i=invitation();Object.assign(i.ceremonies[0],{date:'2027-11-07',time:'01:30',timeZone:'America/New_York'});const s=start(i);
 for(const utc of ['2027-11-07T05:30:00Z','2027-11-07T06:30:00Z'])assert.ok(compileStatusProof(proof(i,withFunctionStatus(scope,i,s,'a','scheduled',utc))).functions[0].ics.includes(utc.replace(/[:-]/g,'')));
 assert.throws(()=>withFunctionStatus(scope,i,s,'a','scheduled','2027-11-07T07:30:00Z'));assert.throws(()=>withFunctionStatus(scope,i,s,'a','scheduled','2027-11-07T05:30:15Z'));
 Object.assign(i.ceremonies[0],{date:'2027-03-14',time:'02:30'});assert.throws(()=>withFunctionStatus(scope,i,start(i),'a','scheduled','2027-03-14T07:30:00Z'));});
test('fails closed for stale snapshots, mismatched projects, unknown or duplicate function, mixed entitlement fields, malformed clock and forged states',()=>{
 const i=invitation(),s=start(i);assert.throws(()=>createStatusSheet(scope,i,'paid'));assert.throws(()=>withFunctionStatus(scope,i,s,'unknown','scheduled'));
 const once=withFunctionStatus(scope,i,s,'b','scheduled');for(const sheet of [{...once,functions:[...once.functions,...once.functions]},{...once,endsAt:asOf},{...once,eventState:'archived'},{...once,eventState:'postponed'},{...once,scope:{...scope,revision:4}}])assert.throws(()=>compileStatusProof(proof(i,sheet)));
 assert.throws(()=>compileStatusProof({...proof(i,s),scope:{...scope,projectRef:'a41ee5b1-3091-4a80-8b1d-d06e274e09d9'}}));
 const changed=structuredClone(i);changed.ceremonies[1].venue='Changed place';assert.throws(()=>compileStatusProof(proof(changed,s)));
 assert.throws(()=>compileStatusProof(proof(i,s,'2027-02-31T00:00:00Z')));assert.throws(()=>withFunctionStatus(scope,i,s,'b','canceled','2027-02-14T18:40:00Z'));
});
test('the offline CLI outputs a real scriptless proof; a downloaded calendar matches the visible event, then disappears completely when postponed',{timeout:60000},async t=>{
 const dir=await mkdtemp(join(tmpdir(),'shv-event-proof-'));t.after(()=>rm(dir,{recursive:true,force:true}));
 const i=invitation();i.ceremonies[0].title='Garden <b>ceremony</b>';const s=withFunctionStatus(scope,i,start(i),'a','scheduled','2027-02-14T18:20:00Z');
 async function render(sheet){const inFile=join(dir,'in.json');await writeFile(inFile,JSON.stringify(proof(i,sheet)));const result=spawnSync(process.execPath,['scripts/qa/ceremony-lifecycle-proof.mjs',inFile],{encoding:'utf8'});assert.equal(result.status,0,result.stderr);return result.stdout;}
 const fixtureUrl='http://ceremony-proof.invalid/',remote=[];let html='';
 const b=await chromium.launch({executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE||undefined});t.after(()=>b.close());const ctx=await b.newContext({javaScriptEnabled:false,viewport:{width:320,height:720}});const p=await ctx.newPage();await ctx.route(/^https?:\/\//,r=>{if(r.request().url()===fixtureUrl)return r.fulfill({status:200,contentType:'text/html; charset=utf-8',body:html});remote.push(r.request().url());return r.abort();});
 html=await render(s);await p.goto(fixtureUrl);assert.equal(await p.getByRole('heading',{name:'Garden <b>ceremony</b>'}).count(),1);assert.equal(await p.locator('h3 b').count(),0);assert.equal(await p.locator('a[download]').count(),1);const d=p.waitForEvent('download');await p.getByRole('link',{name:/Download calendar entry/}).click();const file=await d;assert.equal(file.suggestedFilename(),'ceremony.ics');assert.match(await readFile(await file.path(),'utf8'),/DTSTART:20270214T182000Z/);
 html=await render(withFunctionStatus(scope,i,s,'a','postponed'));await p.goto(fixtureUrl);await p.reload();assert.equal(await p.locator('a[download]').count(),0);assert.doesNotMatch(await p.locator('body').innerText(),/Fictional Hall|23:50|Hidden address/);assert.deepEqual(remote,[]);
});
